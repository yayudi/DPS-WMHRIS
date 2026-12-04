package utils

import (
	"context"
	"testing"
	"time"
)

type progressCall struct{ processed, total int }

func TestReportJobProgress_ContextRoundTripAndClamping(t *testing.T) {
	var calls []progressCall
	ctx := WithJobProgress(context.Background(), func(p, total int) {
		calls = append(calls, progressCall{p, total})
	})

	ReportJobProgress(ctx, -5, 10)
	ReportJobProgress(ctx, 50, 10)
	ReportJobProgress(ctx, 3, -1)

	want := []progressCall{{0, 10}, {10, 10}, {3, 0}}
	if len(calls) != len(want) {
		t.Fatalf("got %d calls, want %d: %+v", len(calls), len(want), calls)
	}
	for i := range want {
		if calls[i] != want[i] {
			t.Errorf("call[%d] = %+v, want %+v", i, calls[i], want[i])
		}
	}

	// No-op safety: nil callback / bare context must not panic.
	ReportJobProgress(context.Background(), 1, 2)
	if got := WithJobProgress(context.Background(), nil); got == nil {
		t.Fatal("expected non-nil context for nil callback")
	}
}

func TestNewThrottledProgressReporter(t *testing.T) {
	now := time.Date(2026, 12, 1, 8, 0, 0, 0, time.UTC)
	clock := func() time.Time { return now }

	var calls []progressCall
	report := newThrottledProgressReporterWithClock(1500*time.Millisecond, clock, func(p, total int) {
		calls = append(calls, progressCall{p, total})
	})

	report(0, 100)  // initial: always emitted
	report(10, 100) // throttled (0ms elapsed)
	now = now.Add(500 * time.Millisecond)
	report(20, 100) // throttled (500ms elapsed)
	now = now.Add(1500 * time.Millisecond)
	report(30, 100)  // emitted (>= 1.5s)
	report(30, 100)  // duplicate suppressed
	report(100, 100) // terminal: always emitted even inside interval

	want := []progressCall{{0, 100}, {30, 100}, {100, 100}}
	if len(calls) != len(want) {
		t.Fatalf("got %+v, want %+v", calls, want)
	}
	for i := range want {
		if calls[i] != want[i] {
			t.Errorf("call[%d] = %+v, want %+v", i, calls[i], want[i])
		}
	}

	// nil fn returns a safe no-op.
	NewThrottledProgressReporter(time.Second, nil)(1, 2)
}
