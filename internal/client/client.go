// Package client is the standalone single-device poller behind ft12-client:
// it reads the device clock on a calendar-aligned schedule and logs it.
//
// Everything runs on one goroutine. A poll finishes (or gives up) before the
// next one is scheduled, so two exchanges can never interleave on the line,
// and the connection needs no lock because only that goroutine touches it.
package client

import (
	"context"
	"fmt"
	"net"
	"strconv"
	"time"

	"github.com/dimbo1324/ttron-ttr20-time-r/internal/config"
	"github.com/dimbo1324/ttron-ttr20-time-r/internal/protocol/checksum"
	"github.com/dimbo1324/ttron-ttr20-time-r/internal/protocol/codec"
	"github.com/dimbo1324/ttron-ttr20-time-r/internal/protocol/frame"
	"github.com/dimbo1324/ttron-ttr20-time-r/internal/schedule"
	"github.com/dimbo1324/ttron-ttr20-time-r/internal/util"
)

const (
	// DialTimeout bounds one connection attempt.
	DialTimeout = 2 * time.Second
	// RetryPause separates a failed attempt from the next one.
	RetryPause = 200 * time.Millisecond
	// readChunkSize is how much one socket read asks for; frames are far smaller.
	readChunkSize = 1024
)

type Logger interface {
	Printf(format string, v ...any)
}

// Dialer opens a connection; replaceable in tests.
type Dialer func(ctx context.Context, address string) (net.Conn, error)

type Client struct {
	cfg     config.ClientConfig
	logger  Logger
	mode    checksum.Mode
	wire    codec.Codec
	address string
	dial    Dialer
	conn    net.Conn
}

func New(cfg config.ClientConfig, logger Logger) (*Client, error) {
	mode, err := checksum.ParseMode(cfg.CRCMode)
	if err != nil {
		return nil, err
	}
	dialer := net.Dialer{Timeout: DialTimeout}
	return &Client{
		cfg:     cfg,
		logger:  logger,
		mode:    mode,
		wire:    codec.ForAdapter(mode, cfg.AdapterAddr),
		address: net.JoinHostPort(cfg.Host, strconv.Itoa(cfg.Port)),
		dial: func(ctx context.Context, address string) (net.Conn, error) {
			return dialer.DialContext(ctx, "tcp", address)
		},
	}, nil
}

// WithDialer replaces how connections are opened.
func (c *Client) WithDialer(dial Dialer) *Client {
	c.dial = dial
	return c
}

// Run polls on an aligned schedule until ctx is cancelled.
func (c *Client) Run(ctx context.Context) error {
	interval := time.Duration(c.cfg.PollEverySec) * time.Second
	aligned, err := schedule.NewAligned(interval, 0)
	if err != nil {
		return err
	}
	defer c.disconnect()

	ticker := schedule.NewTicker(aligned)
	for {
		if _, ok := ticker.Wait(ctx); !ok {
			c.logger.Printf("poll loop stopping")
			return nil
		}
		deviceTime, err := c.Poll(ctx)
		if err != nil {
			c.logger.Printf("poll failed: %v", err)
			continue
		}
		c.logger.Printf("device time: %s", deviceTime.Format(time.RFC3339))
	}
}

// Poll reads the device clock once, retrying a failed attempt on a fresh
// connection up to the configured number of times.
func (c *Client) Poll(ctx context.Context) (time.Time, error) {
	request, err := c.wire.EncodeReadTimeRequest()
	if err != nil {
		return time.Time{}, fmt.Errorf("encode read-time request: %w", err)
	}

	var lastErr error
	for attempt := 0; attempt <= c.cfg.Retries; attempt++ {
		if attempt > 0 {
			c.logger.Printf("retry attempt %d", attempt)
			if !sleep(ctx, RetryPause) {
				return time.Time{}, ctx.Err()
			}
		}
		deviceTime, err := c.exchange(ctx, request)
		if err == nil {
			return deviceTime, nil
		}
		lastErr = err
		c.logger.Printf("attempt %d failed: %v", attempt, err)
		c.disconnect()
	}
	return time.Time{}, fmt.Errorf("all %d attempts failed: %w", c.cfg.Retries+1, lastErr)
}

func (c *Client) exchange(ctx context.Context, request []byte) (time.Time, error) {
	if err := c.connect(ctx); err != nil {
		return time.Time{}, err
	}
	c.logger.Printf("TX request: %s", util.HexDump(request))
	if _, err := c.conn.Write(request); err != nil {
		return time.Time{}, fmt.Errorf("write: %w", err)
	}
	response, err := c.readFrame(time.Duration(c.cfg.TimeoutMs) * time.Millisecond)
	if err != nil {
		return time.Time{}, fmt.Errorf("read: %w", err)
	}
	c.logger.Printf("RX response: %s", util.HexDump(response))
	_, parsed, err := c.wire.DecodeReadTimeResponse(response)
	if err != nil {
		return time.Time{}, fmt.Errorf("decode: %w", err)
	}
	return parsed.Time, nil
}

func (c *Client) readFrame(timeout time.Duration) ([]byte, error) {
	if err := c.conn.SetReadDeadline(time.Now().Add(timeout)); err != nil {
		return nil, err
	}
	parser := frame.NewStreamParser(c.mode)
	chunk := make([]byte, readChunkSize)
	for {
		n, err := c.conn.Read(chunk)
		if err != nil {
			return nil, err
		}
		result := parser.Push(chunk[:n])
		for _, parseErr := range result.Errors {
			c.logger.Printf("protocol parse error: %v", parseErr)
		}
		if len(result.Frames) > 0 {
			return result.Frames[0].RawBytes(), nil
		}
	}
}

func (c *Client) connect(ctx context.Context) error {
	if c.conn != nil {
		return nil
	}
	c.logger.Printf("[dial] connecting to %s", c.address)
	conn, err := c.dial(ctx, c.address)
	if err != nil {
		return fmt.Errorf("dial %s: %w", c.address, err)
	}
	c.conn = conn
	return nil
}

func (c *Client) disconnect() {
	if c.conn != nil {
		_ = c.conn.Close()
		c.conn = nil
	}
}

// sleep waits for d or until ctx ends, reporting whether the full wait elapsed.
func sleep(ctx context.Context, d time.Duration) bool {
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-timer.C:
		return true
	}
}
