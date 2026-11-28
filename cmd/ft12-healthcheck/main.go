// Command ft12-healthcheck probes a service from inside its own container,
// where distroless images have neither a shell nor curl. It exits 0 when the
// HTTP URL answers 2xx (or the TCP address accepts a connection) and 1 when not.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"net"
	"net/http"
	"os"
	"time"
)

const defaultTimeout = 2 * time.Second

func main() {
	url := flag.String("url", "http://127.0.0.1:8080/health", "HTTP URL to check")
	tcp := flag.String("tcp", "", "TCP host:port to check instead of HTTP")
	timeout := flag.Duration("timeout", defaultTimeout, "request timeout")
	flag.Parse()

	if err := check(*url, *tcp, *timeout); err != nil {
		fmt.Fprintf(os.Stderr, "healthcheck failed: %v\n", err)
		os.Exit(1)
	}
}

func check(url, tcp string, timeout time.Duration) error {
	if tcp != "" {
		return checkTCP(tcp, timeout)
	}
	return checkHTTP(url, timeout)
}

func checkTCP(address string, timeout time.Duration) error {
	conn, err := net.DialTimeout("tcp", address, timeout)
	if err != nil {
		return err
	}
	return conn.Close()
}

func checkHTTP(url string, timeout time.Duration) error {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return err
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < http.StatusOK || resp.StatusCode >= http.StatusMultipleChoices {
		return errors.New("status " + resp.Status)
	}
	return nil
}
