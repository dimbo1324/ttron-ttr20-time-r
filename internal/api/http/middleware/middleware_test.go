package middleware

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

type captureLogger struct {
	mu    sync.Mutex
	lines []string
}

func (l *captureLogger) Printf(format string, v ...any) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.lines = append(l.lines, fmt.Sprintf(format, v...))
}

func serve(handler http.Handler, req *http.Request) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	return rec
}

func get(path string) *http.Request {
	return httptest.NewRequest(http.MethodGet, path, nil)
}

func TestChainRunsMiddlewareInTheOrderGiven(t *testing.T) {
	var order []string
	mark := func(name string) func(http.Handler) http.Handler {
		return func(next http.Handler) http.Handler {
			return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				order = append(order, name)
				next.ServeHTTP(w, r)
			})
		}
	}
	final := http.HandlerFunc(func(http.ResponseWriter, *http.Request) { order = append(order, "handler") })

	serve(Chain(final, mark("first"), mark("second")), get("/"))

	if got := strings.Join(order, ","); got != "first,second,handler" {
		t.Fatalf("order = %s", got)
	}
}

func TestRequestIDKeepsTheCallersAndMintsUniqueOnes(t *testing.T) {
	var seen string
	handler := RequestID()(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		seen = RequestIDFromContext(r.Context())
	}))

	req := get("/")
	req.Header.Set("X-Request-ID", "abc")
	if rec := serve(handler, req); rec.Header().Get("X-Request-ID") != "abc" || seen != "abc" {
		t.Fatalf("caller id lost: header=%q context=%q", rec.Header().Get("X-Request-ID"), seen)
	}

	first := serve(handler, get("/")).Header().Get("X-Request-ID")
	second := serve(handler, get("/")).Header().Get("X-Request-ID")
	if first == "" || first == second {
		t.Fatalf("minted ids must be unique: %q %q", first, second)
	}
}

func TestRequestIDFromContextWithoutAnID(t *testing.T) {
	if id := RequestIDFromContext(get("/").Context()); id != "" {
		t.Fatalf("id = %q, want empty", id)
	}
}

func TestSecurityHeaders(t *testing.T) {
	rec := serve(SecurityHeaders()(http.NotFoundHandler()), get("/"))
	for header, want := range map[string]string{
		"X-Content-Type-Options": "nosniff",
		"X-Frame-Options":        "DENY",
		"Referrer-Policy":        "no-referrer",
	} {
		if got := rec.Header().Get(header); got != want {
			t.Fatalf("%s = %q, want %q", header, got, want)
		}
	}
}

func TestRecoveryTurnsAPanicIntoA500AndLogsIt(t *testing.T) {
	logger := &captureLogger{}
	panics := http.HandlerFunc(func(http.ResponseWriter, *http.Request) { panic("boom") })

	rec := serve(Recovery(logger)(panics), get("/x"))

	if rec.Code != http.StatusInternalServerError || !strings.Contains(rec.Body.String(), "INTERNAL_ERROR") {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
	if len(logger.lines) != 1 || !strings.Contains(logger.lines[0], "panic=boom") {
		t.Fatalf("log = %v", logger.lines)
	}
	if rec := serve(Recovery(nil)(panics), get("/")); rec.Code != http.StatusInternalServerError {
		t.Fatal("a nil logger must still recover")
	}
}

func TestLoggingAndMetricsSeeTheWrittenStatus(t *testing.T) {
	logger := &captureLogger{}
	var observed int
	handler := Chain(
		http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusTeapot) }),
		Logging(logger),
		Metrics(func(_, path string, status int, elapsed time.Duration) {
			if path != "/tea" || elapsed < 0 {
				t.Errorf("observed path=%q elapsed=%s", path, elapsed)
			}
			observed = status
		}),
	)

	serve(handler, get("/tea"))

	if observed != http.StatusTeapot {
		t.Fatalf("metrics saw %d", observed)
	}
	if len(logger.lines) != 1 || !strings.Contains(logger.lines[0], "status=418") {
		t.Fatalf("log = %v", logger.lines)
	}
	if rec := serve(Metrics(nil)(Logging(nil)(http.NotFoundHandler())), get("/")); rec.Code != http.StatusNotFound {
		t.Fatal("nil observers must pass the response through")
	}
}

func TestCORS(t *testing.T) {
	next := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusAccepted) })

	open := serve(CORS("https://console.example")(next), get("/"))
	if open.Header().Get("Access-Control-Allow-Origin") != "https://console.example" || open.Code != http.StatusAccepted {
		t.Fatalf("headers=%v code=%d", open.Header(), open.Code)
	}

	if closed := serve(CORS("")(next), get("/")); closed.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Fatal("an empty origin must disable CORS")
	}

	preflight := serve(CORS("")(next), httptest.NewRequest(http.MethodOptions, "/", nil))
	if preflight.Code != http.StatusNoContent {
		t.Fatalf("preflight status = %d, want 204", preflight.Code)
	}
}
