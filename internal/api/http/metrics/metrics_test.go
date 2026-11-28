package metrics

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestWriteRendersCountersInStableOrder(t *testing.T) {
	registry := NewRegistry()
	registry.Observe(http.MethodGet, "/b", http.StatusOK, 2*time.Millisecond)
	registry.Observe(http.MethodGet, "/a", http.StatusOK, time.Millisecond)
	registry.Observe(http.MethodGet, "/a", http.StatusOK, time.Millisecond)
	registry.Observe(http.MethodPost, "", http.StatusNotFound, 0)

	rec := httptest.NewRecorder()
	registry.Write(rec)
	body := rec.Body.String()

	if got := rec.Header().Get("Content-Type"); !strings.HasPrefix(got, "text/plain; version=0.0.4") {
		t.Fatalf("Content-Type = %q", got)
	}
	for _, want := range []string{
		`ft12_http_requests_total{method="GET",path="/a",status="200"} 2`,
		`ft12_http_requests_total{method="POST",path="/",status="404"} 1`,
		`ft12_http_request_duration_seconds_total{method="GET",path="/a",status="200"} 0.002000`,
		"# TYPE ft12_http_requests_total counter",
	} {
		if !strings.Contains(body, want) {
			t.Fatalf("output lacks %q:\n%s", want, body)
		}
	}
	if strings.Index(body, `path="/a"`) > strings.Index(body, `path="/b"`) {
		t.Fatal("series must be sorted")
	}
}

func TestObserveCapsTheNumberOfSeries(t *testing.T) {
	const extra = 100
	registry := NewRegistry()
	for i := range MaxSeries + extra {
		registry.Observe(http.MethodGet, fmt.Sprintf("/probe/%d", i), http.StatusNotFound, 0)
	}

	if len(registry.requests) > MaxSeries+1 {
		t.Fatalf("series = %d, want at most %d", len(registry.requests), MaxSeries+1)
	}
	if got := registry.requests[metricKey(http.MethodGet, OverflowPath, http.StatusNotFound)]; got != extra {
		t.Fatalf("overflow series = %d, want %d", got, extra)
	}

	registry.Observe(http.MethodGet, "/probe/0", http.StatusNotFound, 0)
	if registry.requests[metricKey(http.MethodGet, "/probe/0", http.StatusNotFound)] != 2 {
		t.Fatal("a series that already exists must keep counting past the cap")
	}
}

func TestObserveIsSafeForConcurrentUse(t *testing.T) {
	const workers, perWorker = 8, 250
	registry := NewRegistry()
	done := make(chan struct{})
	for range workers {
		go func() {
			defer func() { done <- struct{}{} }()
			for range perWorker {
				registry.Observe(http.MethodGet, "/x", http.StatusOK, time.Microsecond)
			}
		}()
	}
	for range workers {
		<-done
	}
	if got := registry.requests[metricKey(http.MethodGet, "/x", http.StatusOK)]; got != workers*perWorker {
		t.Fatalf("count = %d, want %d", got, workers*perWorker)
	}
}

func TestNilRegistryIsSafe(t *testing.T) {
	var registry *Registry
	registry.Observe(http.MethodGet, "/", http.StatusOK, 0)
	rec := httptest.NewRecorder()
	registry.Write(rec)
	if rec.Body.Len() != 0 {
		t.Fatal("a nil registry must write no series")
	}
}

func TestSplitMetricKeyRejectsMalformedKeys(t *testing.T) {
	if method, path, status := splitMetricKey("garbage"); method != "unknown" || path != "unknown" || status != "0" {
		t.Fatalf("splitMetricKey = %q %q %q", method, path, status)
	}
}
