package tcp

import (
	"context"
	"net"
	"time"
)

// DefaultDialTimeout applies when a ClientConfig leaves ConnectTimeout unset.
const DefaultDialTimeout = 5 * time.Second

type ClientConfig struct {
	Address        string
	ConnectTimeout time.Duration
}

func Dial(ctx context.Context, cfg ClientConfig) (net.Conn, error) {
	timeout := cfg.ConnectTimeout
	if timeout <= 0 {
		timeout = DefaultDialTimeout
	}
	dialer := net.Dialer{Timeout: timeout}
	return dialer.DialContext(ctx, "tcp", cfg.Address)
}
