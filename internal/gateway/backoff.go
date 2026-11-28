package gateway

import (
	"time"

	"github.com/dimbo1324/ttron-ttr20-time-r/internal/config"
)

type Backoff struct {
	initial time.Duration
	max     time.Duration
	current time.Duration
}

// NewBackoff doubles from initial up to limit; a non-positive value takes the
// gateway default, and a limit below initial is raised to it.
func NewBackoff(initial, limit time.Duration) Backoff {
	if initial <= 0 {
		initial = config.DefaultBackoffInitial
	}
	if limit <= 0 {
		limit = config.DefaultBackoffMax
	}
	limit = max(limit, initial)
	return Backoff{initial: initial, max: limit, current: initial}
}

func (b *Backoff) Next() time.Duration {
	out := b.current
	b.current *= 2
	if b.current > b.max {
		b.current = b.max
	}
	return out
}

func (b *Backoff) Reset() {
	b.current = b.initial
}
