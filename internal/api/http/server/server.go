package server

import (
	"context"
	"errors"
	"net"
	"net/http"
	"sync"
	"time"

	"github.com/dimbo1324/ttron-ttr20-time-r/internal/api/http/metrics"
	"github.com/dimbo1324/ttron-ttr20-time-r/internal/api/http/middleware"
)

// Defaults for a Config that leaves a timeout unset.
const (
	DefaultReadTimeout  = 5 * time.Second
	DefaultWriteTimeout = 10 * time.Second
	DefaultIdleTimeout  = 60 * time.Second
	// ShutdownTimeout bounds how long in-flight requests get to finish.
	ShutdownTimeout = 5 * time.Second
)

type Logger interface {
	Printf(format string, v ...any)
}

type Config struct {
	Address      string
	CORSOrigin   string
	Metrics      *metrics.Registry
	ReadTimeout  time.Duration
	WriteTimeout time.Duration
	IdleTimeout  time.Duration
}

type Server struct {
	cfg    Config
	logger Logger
	server *http.Server

	mu sync.RWMutex
	ln net.Listener
}

func New(cfg Config, handler http.Handler, logger Logger) *Server {
	cfg.ReadTimeout = orDefault(cfg.ReadTimeout, DefaultReadTimeout)
	cfg.WriteTimeout = orDefault(cfg.WriteTimeout, DefaultWriteTimeout)
	cfg.IdleTimeout = orDefault(cfg.IdleTimeout, DefaultIdleTimeout)
	wrapped := middleware.Chain(
		handler,
		middleware.RequestID(),
		middleware.SecurityHeaders(),
		middleware.Recovery(logger),
		middleware.CORS(cfg.CORSOrigin),
		middleware.Metrics(func(method, path string, status int, elapsed time.Duration) {
			if cfg.Metrics != nil {
				cfg.Metrics.Observe(method, path, status, elapsed)
			}
		}),
		middleware.Logging(logger),
	)
	return &Server{
		cfg:    cfg,
		logger: logger,
		server: &http.Server{
			Addr:              cfg.Address,
			Handler:           wrapped,
			ReadHeaderTimeout: cfg.ReadTimeout,
			ReadTimeout:       cfg.ReadTimeout,
			WriteTimeout:      cfg.WriteTimeout,
			IdleTimeout:       cfg.IdleTimeout,
		},
	}
}

func (s *Server) Run(ctx context.Context) error {
	ln, err := net.Listen("tcp", s.cfg.Address)
	if err != nil {
		return err
	}
	s.mu.Lock()
	s.ln = ln
	s.mu.Unlock()
	if s.logger != nil {
		s.logger.Printf("http api listening on %s", ln.Addr().String())
	}

	done := make(chan struct{})
	go func() {
		select {
		case <-ctx.Done():
			shutdownCtx, cancel := context.WithTimeout(context.Background(), ShutdownTimeout)
			defer cancel()
			_ = s.server.Shutdown(shutdownCtx)
		case <-done:
		}
	}()

	err = s.server.Serve(ln)
	close(done)
	if ctx.Err() != nil || errors.Is(err, http.ErrServerClosed) {
		//nolint:nilerr // A server told to stop did not fail; reporting the
		// shutdown as an error would make every clean exit look like a crash.
		return nil
	}
	return err
}

// Addr is the address the server is listening on, nil before Run binds it.
// With a ":0" address it is the only way to learn the chosen port.
func (s *Server) Addr() net.Addr {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if s.ln == nil {
		return nil
	}
	return s.ln.Addr()
}

func orDefault(value, fallback time.Duration) time.Duration {
	if value <= 0 {
		return fallback
	}
	return value
}
