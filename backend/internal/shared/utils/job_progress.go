package utils

import (
	"context"
	"sync"
	"time"
)

// ProgressReportFunc reports processed and total record counts for a running background job.
type ProgressReportFunc func(processed, total int)

type jobProgressContextKey struct{}

// WithJobProgress attaches a progress reporting callback to ctx.
// If fn is nil, ctx is returned unchanged.
func WithJobProgress(ctx context.Context, fn ProgressReportFunc) context.Context {
	if ctx == nil {
		ctx = context.Background()
	}
	if fn == nil {
		return ctx
	}
	return context.WithValue(ctx, jobProgressContextKey{}, fn)
}

// ReportJobProgress invokes the ProgressReportFunc attached to ctx, if present.
// Negative counts are clamped to zero and processed is capped at total when total > 0.
func ReportJobProgress(ctx context.Context, processed, total int) {
	if ctx == nil {
		return
	}
	fn, ok := ctx.Value(jobProgressContextKey{}).(ProgressReportFunc)
	if !ok || fn == nil {
		return
	}
	if total < 0 {
		total = 0
	}
	if processed < 0 {
		processed = 0
	}
	if total > 0 && processed > total {
		processed = total
	}
	fn(processed, total)
}

// NewThrottledProgressReporter wraps fn so intermediate updates fire at most once per minInterval,
// while always emitting the initial call and final completion milestone (processed >= total).
func NewThrottledProgressReporter(minInterval time.Duration, fn ProgressReportFunc) ProgressReportFunc {
	return newThrottledProgressReporterWithClock(minInterval, time.Now, fn)
}

func newThrottledProgressReporterWithClock(minInterval time.Duration, nowFn func() time.Time, fn ProgressReportFunc) ProgressReportFunc {
	if fn == nil {
		return func(_, _ int) {}
	}
	if nowFn == nil {
		nowFn = time.Now
	}

	var (
		mu            sync.Mutex
		hasEmitted    bool
		lastEmitAt    time.Time
		lastProcessed = -1
		lastTotal     = -1
	)

	return func(processed, total int) {
		if total < 0 {
			total = 0
		}
		if processed < 0 {
			processed = 0
		}
		if total > 0 && processed > total {
			processed = total
		}

		mu.Lock()
		if processed == lastProcessed && total == lastTotal {
			mu.Unlock()
			return
		}

		now := nowFn()
		isInitial := !hasEmitted
		isTerminal := total > 0 && processed >= total
		intervalElapsed := minInterval <= 0 || now.Sub(lastEmitAt) >= minInterval

		if !isInitial && !isTerminal && !intervalElapsed {
			mu.Unlock()
			return
		}

		hasEmitted = true
		lastEmitAt = now
		lastProcessed = processed
		lastTotal = total
		mu.Unlock()

		fn(processed, total)
	}
}
