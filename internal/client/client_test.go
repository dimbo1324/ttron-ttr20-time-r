package client

import (
	"context"
	"errors"
	"net"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/dimbo1324/ttron-ttr20-time-r/internal/config"
	"github.com/dimbo1324/ttron-ttr20-time-r/internal/protocol/checksum"
	"github.com/dimbo1324/ttron-ttr20-time-r/internal/protocol/codec"
	"github.com/dimbo1324/ttron-ttr20-time-r/internal/protocol/frame"
)

type nopLogger struct{}

func (nopLogger) Printf(string, ...any) {}

var deviceTime = time.Date(2026, 9, 2, 22, 41, 15, 0, time.Local)

func testConfig() config.ClientConfig {
	cfg := config.DefaultClient()
	cfg.TimeoutMs = 500
	cfg.Retries = 2
	return cfg
}

// device answers every read-time request on the server end of a pipe.
func device(t *testing.T, server net.Conn) {
	t.Helper()
	wire := codec.New(checksum.ModeSum, 0x00, 0x01)
	parser := frame.NewStreamParser(checksum.ModeSum)
	buf := make([]byte, 256)
	for {
		n, err := server.Read(buf)
		if err != nil {
			return
		}
		for _, request := range parser.Push(buf[:n]).Frames {
			response, err := wire.EncodeReadTimeResponse(request, deviceTime)
			if err != nil {
				t.Errorf("encode response: %v", err)
				return
			}
			if _, err := server.Write(response); err != nil {
				return
			}
		}
	}
}

func pipeDialer(t *testing.T) (Dialer, *atomic.Int32) {
	var dials atomic.Int32
	return func(context.Context, string) (net.Conn, error) {
		dials.Add(1)
		clientEnd, serverEnd := net.Pipe()
		go device(t, serverEnd)
		t.Cleanup(func() { _ = serverEnd.Close() })
		return clientEnd, nil
	}, &dials
}

func TestPollReadsTheDeviceClock(t *testing.T) {
	dial, dials := pipeDialer(t)
	c, err := New(testConfig(), nopLogger{})
	if err != nil {
		t.Fatal(err)
	}
	c.WithDialer(dial)

	for range 2 {
		got, err := c.Poll(context.Background())
		if err != nil {
			t.Fatal(err)
		}
		if !got.Equal(deviceTime) {
			t.Fatalf("device time = %s, want %s", got, deviceTime)
		}
	}
	if dials.Load() != 1 {
		t.Fatalf("dials = %d, want one connection reused across polls", dials.Load())
	}
	c.disconnect()
}

func TestPollRetriesAndThenGivesUp(t *testing.T) {
	var dials atomic.Int32
	refused := errors.New("refused")
	c, err := New(testConfig(), nopLogger{})
	if err != nil {
		t.Fatal(err)
	}
	c.WithDialer(func(context.Context, string) (net.Conn, error) {
		dials.Add(1)
		return nil, refused
	})

	_, err = c.Poll(context.Background())
	if !errors.Is(err, refused) {
		t.Fatalf("err = %v, want it to wrap the dial error", err)
	}
	if got, want := dials.Load(), int32(testConfig().Retries+1); got != want {
		t.Fatalf("dials = %d, want %d", got, want)
	}
}

func TestPollTimesOutOnASilentDevice(t *testing.T) {
	cfg := testConfig()
	cfg.Retries = 0
	cfg.TimeoutMs = 50
	c, err := New(cfg, nopLogger{})
	if err != nil {
		t.Fatal(err)
	}
	var mu sync.Mutex
	var servers []net.Conn
	c.WithDialer(func(context.Context, string) (net.Conn, error) {
		clientEnd, serverEnd := net.Pipe()
		mu.Lock()
		servers = append(servers, serverEnd)
		mu.Unlock()
		go func() { _, _ = serverEnd.Read(make([]byte, 64)) }()
		return clientEnd, nil
	})
	t.Cleanup(func() {
		for _, server := range servers {
			_ = server.Close()
		}
	})

	var netErr net.Error
	if _, err := c.Poll(context.Background()); !errors.As(err, &netErr) || !netErr.Timeout() {
		t.Fatalf("err = %v, want a timeout", err)
	}
	if c.conn != nil {
		t.Fatal("a failed attempt must drop its connection")
	}
}

func TestRunStopsWhenTheContextEnds(t *testing.T) {
	cfg := testConfig()
	cfg.PollEverySec = 1
	c, err := New(cfg, nopLogger{})
	if err != nil {
		t.Fatal(err)
	}
	dial, _ := pipeDialer(t)
	c.WithDialer(dial)

	ctx, cancel := context.WithTimeout(context.Background(), 1500*time.Millisecond)
	defer cancel()
	done := make(chan error, 1)
	go func() { done <- c.Run(ctx) }()

	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("Run = %v, want nil on cancellation", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("Run did not stop after its context ended")
	}
}

func TestNewRejectsAnUnknownChecksumMode(t *testing.T) {
	cfg := testConfig()
	cfg.CRCMode = "crc32"
	if _, err := New(cfg, nopLogger{}); err == nil {
		t.Fatal("an unknown checksum mode must be rejected")
	}
}

func TestSleepReportsCancellation(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if sleep(ctx, time.Hour) {
		t.Fatal("a cancelled sleep must report false")
	}
	if !sleep(context.Background(), time.Millisecond) {
		t.Fatal("a completed sleep must report true")
	}
}
