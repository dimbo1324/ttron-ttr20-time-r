package lifecycle

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"os/signal"
	"syscall"
)

// Process exit codes shared by every command.
const (
	ExitOK      = 0
	ExitFailure = 1
)

// ConfigExitCode turns a configuration error into the exit code a command
// should return: -h/-help is a successful exit, anything else is reported to
// stderr and fails.
func ConfigExitCode(command string, err error) int {
	return configExitCode(os.Stderr, command, err)
}

func configExitCode(stderr io.Writer, command string, err error) int {
	if errors.Is(err, flag.ErrHelp) {
		return ExitOK
	}
	_, _ = fmt.Fprintf(stderr, "%s config failed: %v\n", command, err)
	return ExitFailure
}

// SignalContext is cancelled on Ctrl+C or SIGTERM, the two ways a terminal or
// a container runtime asks a process to stop.
func SignalContext() (context.Context, context.CancelFunc) {
	return signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
}
