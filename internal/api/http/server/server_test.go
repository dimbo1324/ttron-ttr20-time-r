package server

import (
	"context"
	"errors"
	"io"
	"net/http"
	"testing"
	"time"
)

func TestNewFillsUnsetTimeouts(t *testing.T) {
	srv := New(Config{Address: "127.0.0.1:0"}, http.NotFoundHandler(), nil)

	if srv.server.ReadTimeout != DefaultReadTimeout ||
		srv.server.ReadHeaderTimeout != DefaultReadTimeout ||
		srv.server.WriteTimeout != DefaultWriteTimeout ||
		srv.server.IdleTimeout != DefaultIdleTimeout {
		t.Fatalf("timeouts = %+v", srv.server)
	}
	if srv.Addr() != nil {
		t.Fatal("Addr must be nil before Run")
	}
}

func TestRunServesThroughTheMiddlewareAndStopsCleanly(t *testing.T) {
	handler := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = io.WriteString(w, "pong")
	})
	srv := New(Config{Address: "127.0.0.1:0", ReadTimeout: time.Second}, handler, nil)

	ctx, cancel := context.WithCancel(context.Background())
	result := make(chan error, 1)
	go func() { result <- srv.Run(ctx) }()

	addr := waitForAddr(t, srv)
	resp, err := http.Get("http://" + addr + "/ping")
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(resp.Body)
	_ = resp.Body.Close()
	if string(body) != "pong" {
		t.Fatalf("body = %q, want pong", body)
	}
	if resp.Header.Get("X-Content-Type-Options") != "nosniff" {
		t.Fatal("security headers must be applied")
	}
	if resp.Header.Get("X-Request-Id") == "" {
		t.Fatal("a request id must be assigned")
	}

	cancel()
	select {
	case err := <-result:
		if err != nil {
			t.Fatalf("Run after cancel = %v, want nil", err)
		}
	case <-time.After(ShutdownTimeout + time.Second):
		t.Fatal("Run did not return after cancel")
	}
}

func TestRunReportsABindFailure(t *testing.T) {
	srv := New(Config{Address: "256.0.0.1:1"}, http.NotFoundHandler(), nil)
	if err := srv.Run(context.Background()); err == nil {
		t.Fatal("binding an impossible address must fail")
	} else if errors.Is(err, http.ErrServerClosed) {
		t.Fatalf("unexpected error %v", err)
	}
}

func waitForAddr(t *testing.T, srv *Server) string {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		if addr := srv.Addr(); addr != nil {
			return addr.String()
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("server never bound")
	return ""
}
