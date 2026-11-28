package gateway

import (
	"context"
	"log"
	"sync"
	"time"

	"github.com/dimbo1324/ttron-ttr20-time-r/internal/clock"
	"github.com/dimbo1324/ttron-ttr20-time-r/internal/config"
	"github.com/dimbo1324/ttron-ttr20-time-r/internal/health"
	"github.com/dimbo1324/ttron-ttr20-time-r/internal/observability/events"
	"github.com/dimbo1324/ttron-ttr20-time-r/internal/protocol/checksum"
	"github.com/dimbo1324/ttron-ttr20-time-r/internal/protocol/codec"
	"github.com/dimbo1324/ttron-ttr20-time-r/internal/protocol/command"
	"github.com/dimbo1324/ttron-ttr20-time-r/internal/retry"
	"github.com/dimbo1324/ttron-ttr20-time-r/internal/schedule"
)

type Service struct {
	cfg    *config.GatewayConfig
	mode   checksum.Mode
	wire   codec.Codec
	logger *log.Logger

	history  *events.Ring
	commands *command.Registry
	skew     *clock.Monitor
	health   *health.Tracker

	deviceID   string
	deviceName string

	// reschedule wakes a session parked on a long wait when the schedule
	// changes under it. Buffered by one: a second update arriving before the
	// session woke needs no second token.
	reschedule chan struct{}

	mu sync.RWMutex
	// settings, schedule and retry can all change while the poll loop is
	// running, so they live behind the same lock as status and are read
	// through the accessors in settings.go rather than off the struct.
	settings Settings
	schedule schedule.Schedule
	retry    retry.Policy
	status   Status

	runMu sync.Mutex
	run   *pollRun
}

// pollRun is one Start..Stop lifetime of the poll loop. finished is closed
// (not sent on) once err is set, so any number of Stop calls can wait on it.
type pollRun struct {
	cancel   context.CancelFunc
	finished chan struct{}
	err      error
}

func NewService(cfg *config.GatewayConfig, logger *log.Logger) (*Service, error) {
	mode, err := checksum.ParseMode(cfg.CRCMode)
	if err != nil {
		return nil, err
	}
	plan, err := cfg.Schedule()
	if err != nil {
		return nil, err
	}
	retryPolicy := cfg.RetryPolicy().Normalize()
	if err := retryPolicy.Validate(); err != nil {
		return nil, err
	}

	thresholds := cfg.ClockThresholds().Normalize()
	policy := cfg.HealthPolicy().Normalize()

	s := &Service{
		cfg:        cfg,
		mode:       mode,
		wire:       codec.ForAdapter(mode, cfg.AdapterAddr),
		logger:     logger,
		history:    events.NewRing(cfg.RecentSize),
		commands:   command.DefaultRegistry(),
		skew:       clock.NewMonitor(thresholds, cfg.ClockWindowSize),
		health:     health.NewTracker(policy),
		reschedule: make(chan struct{}, 1),
		schedule:   plan,
		retry:      retryPolicy,
		settings: Settings{
			ScheduleMode:   string(plan.Mode()),
			PollInterval:   cfg.PollInterval,
			PollOffset:     cfg.PollOffset,
			RequestTimeout: cfg.RequestTimeout,
			RetryAttempts:  retryPolicy.Attempts,
			RetryDelay:     retryPolicy.Delay,
			ClockWarn:      thresholds.Warn,
			ClockCritical:  thresholds.Critical,
			DegradeAfter:   policy.DegradeAfter,
			OfflineAfter:   policy.OfflineAfter,
			RecoverAfter:   policy.RecoverAfter,
		},
	}
	s.status = Status{
		TargetAddress:   cfg.Target,
		ChecksumMode:    string(mode),
		PollingInterval: cfg.PollInterval,
		RequestTimeout:  cfg.RequestTimeout,
		ConnectTimeout:  cfg.ConnectTimeout,
		Schedule: ScheduleStatus{
			Mode:        string(plan.Mode()),
			Interval:    plan.Interval(),
			Offset:      cfg.PollOffset,
			Description: plan.String(),
		},
		Retry: RetryStatus{
			Attempts: retryPolicy.Attempts,
			Delay:    retryPolicy.Delay,
			MaxDelay: retryPolicy.MaxDelay,
		},
		Identity: IdentityStatus{Supported: true},
	}
	return s, nil
}

func (s *Service) WithDeviceIdentity(id, name string) *Service {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.deviceID = id
	s.deviceName = name
	s.status.DeviceID = id
	s.status.DeviceName = name
	return s
}

func (s *Service) Start(ctx context.Context) {
	s.runMu.Lock()
	defer s.runMu.Unlock()
	if s.run != nil {
		s.logger.Printf("gateway polling already running")
		return
	}
	s.logger.Printf("gateway polling start schedule=%s retries=%d", s.currentSchedule().String(), s.currentRetry().Attempts)
	runCtx, cancel := context.WithCancel(ctx)
	run := &pollRun{cancel: cancel, finished: make(chan struct{})}
	s.run = run
	go func() {
		run.err = s.Run(runCtx)
		close(run.finished)
		s.runMu.Lock()
		if s.run == run {
			s.run = nil
		}
		s.runMu.Unlock()
	}()
}

// Stop cancels the poll loop and waits for it to finish. It is safe to call
// concurrently and repeatedly; every caller sees the loop's own result.
func (s *Service) Stop() error {
	s.runMu.Lock()
	run := s.run
	s.runMu.Unlock()
	if run == nil {
		s.logger.Printf("gateway polling stop requested while not running")
		s.setRunning(false)
		s.setConnected(false)
		return nil
	}
	s.logger.Printf("gateway polling stop")
	run.cancel()
	<-run.finished
	return run.err
}

func (s *Service) Status() Status {
	s.mu.RLock()
	out := s.status
	s.mu.RUnlock()

	out.RecentFramesCount = s.history.Len()
	out.Clock = s.clockStatus()
	out.Health = s.healthStatus()
	return out
}

func (s *Service) Snapshot() Snapshot {
	return Snapshot{Status: s.Status(), Recent: s.history.Snapshot()}
}

func (s *Service) Schedule() schedule.Schedule {
	return s.currentSchedule()
}

func (s *Service) Commands() *command.Registry {
	return s.commands
}

func (s *Service) ClockReport() clock.Report {
	return s.skew.Report()
}

func (s *Service) SetClockThresholds(thresholds clock.Thresholds) clock.Thresholds {
	applied := s.skew.SetThresholds(thresholds)
	s.logger.Printf("gateway clock thresholds updated warn=%s critical=%s", applied.Warn, applied.Critical)
	return applied
}

func (s *Service) HealthSnapshot() health.Snapshot {
	return s.health.Snapshot()
}

// History is the raw material behind the two aggregates -- the skew window and
// the outcome window, oldest first. Status reports what those windows add up
// to; this reports what is in them, for a caller that has to draw the run.
func (s *Service) History() History {
	return History{
		ClockSamples:   s.skew.Samples(),
		HealthOutcomes: s.health.Outcomes(),
	}
}

func (s *Service) DeviceID() string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.deviceID
}

func (s *Service) clockStatus() ClockStatus {
	report := s.skew.Report()
	observed, rejected := s.skew.Counters()
	thresholds := s.skew.Thresholds()

	status := ClockStatus{
		State:             string(s.skew.State()),
		WarnThreshold:     thresholds.Warn,
		CriticalThreshold: thresholds.Critical,
		ObservedSamples:   observed,
		RejectedSamples:   rejected,
	}
	if !report.Observed() {
		return status
	}
	status.Skew = report.Skew
	status.MedianSkew = report.MedianSkew
	status.MinSkew = report.MinSkew
	status.MaxSkew = report.MaxSkew
	status.DriftPerDay = report.Drift.PerDay
	status.DriftDetermined = report.Drift.Determined
	status.DriftFit = report.Drift.Fit
	status.Samples = report.SampleCount
	status.RoundTrip = report.RoundTrip
	status.UpdatedAt = report.At
	return status
}

func (s *Service) healthStatus() HealthStatus {
	snapshot := s.health.Snapshot()
	return HealthStatus{
		State:                string(snapshot.State),
		Since:                snapshot.Since,
		Availability:         snapshot.Availability,
		WindowSamples:        snapshot.WindowSamples,
		ConsecutiveFailures:  snapshot.ConsecutiveFailures,
		ConsecutiveSuccesses: snapshot.ConsecutiveSuccesses,
		LatencyP50:           snapshot.Latency.P50,
		LatencyP95:           snapshot.Latency.P95,
		LatencyP99:           snapshot.Latency.P99,
		LatencyMax:           snapshot.Latency.Max,
		LatencyMean:          snapshot.Latency.Mean,
		DegradeAfter:         snapshot.Policy.DegradeAfter,
		OfflineAfter:         snapshot.Policy.OfflineAfter,
		RecoverAfter:         snapshot.Policy.RecoverAfter,
	}
}

func (s *Service) nextPollAt(at time.Time) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.status.Schedule.NextPollAt = at
}
