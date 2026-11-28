package main

import (
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestCheckHTTPAcceptsOnly2xx(t *testing.T) {
	status := http.StatusOK
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(status)
	}))
	defer server.Close()

	if err := check(server.URL, "", time.Second); err != nil {
		t.Fatalf("200 must pass: %v", err)
	}
	status = http.StatusServiceUnavailable
	if err := check(server.URL, "", time.Second); err == nil || !strings.Contains(err.Error(), "503") {
		t.Fatalf("503 must fail with its status, got %v", err)
	}
}

func TestCheckHTTPFailsOnABadURL(t *testing.T) {
	if err := check("://nope", "", time.Second); err == nil {
		t.Fatal("a malformed URL must fail")
	}
}

func TestCheckTCP(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	address := listener.Addr().String()

	if err := check("", address, time.Second); err != nil {
		t.Fatalf("an open port must pass: %v", err)
	}
	_ = listener.Close()
	if err := check("", address, 200*time.Millisecond); err == nil {
		t.Fatal("a closed port must fail")
	}
}
