package lifecycle

import (
	"bytes"
	"errors"
	"flag"
	"fmt"
	"strings"
	"testing"
)

func TestConfigExitCode(t *testing.T) {
	var stderr bytes.Buffer
	if code := configExitCode(&stderr, "gateway", fmt.Errorf("parse: %w", flag.ErrHelp)); code != ExitOK {
		t.Fatalf("help exit = %d, want %d", code, ExitOK)
	}
	if stderr.Len() != 0 {
		t.Fatal("help must print nothing extra")
	}

	if code := configExitCode(&stderr, "gateway", errors.New("bad interval")); code != ExitFailure {
		t.Fatalf("error exit = %d, want %d", code, ExitFailure)
	}
	if got := stderr.String(); !strings.Contains(got, "gateway config failed: bad interval") {
		t.Fatalf("stderr = %q", got)
	}
}

func TestSignalContextIsLiveUntilCancelled(t *testing.T) {
	ctx, cancel := SignalContext()
	if ctx.Err() != nil {
		t.Fatal("a fresh signal context must be live")
	}
	cancel()
	if ctx.Err() == nil {
		t.Fatal("cancel must end the context")
	}
}
