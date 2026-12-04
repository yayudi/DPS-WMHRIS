package main

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	system_usecase "github.com/dps-wmhris/backend/internal/modules/system/application/usecase"
	system_domain "github.com/dps-wmhris/backend/internal/modules/system/domain"
	"github.com/dps-wmhris/backend/internal/shared/kernel"
	"github.com/dps-wmhris/backend/internal/shared/utils"
)

type mockTxManager struct {
	withTxFunc func(ctx context.Context, fn func(ctx context.Context) error) error
}

func (m *mockTxManager) WithTransaction(ctx context.Context, fn func(ctx context.Context) error) error {
	if m.withTxFunc != nil {
		return m.withTxFunc(ctx, fn)
	}
	return fn(ctx)
}

type dummyJob struct {
	ID   int
	Name string
}

func TestDispatchJobs_NilClaim_NoProcess(t *testing.T) {
	ctx := context.Background()
	txManager := &mockTxManager{}
	cfg := dispatchConfig{
		Concurrency: 2,
		JobTimeout:  time.Second,
		Name:        "test-nil",
	}

	claimCalls := 0
	claim := func(ctx context.Context) (*dummyJob, error) {
		claimCalls++
		return nil, nil // No jobs pending
	}

	processCalls := 0
	process := func(ctx context.Context, job *dummyJob) error {
		processCalls++
		return nil
	}

	dispatchJobs(ctx, txManager, cfg, claim, process)

	if claimCalls != 1 {
		t.Errorf("expected 1 claim call, got %d", claimCalls)
	}
	if processCalls != 0 {
		t.Errorf("expected 0 process calls when claim returns nil, got %d", processCalls)
	}
}

func TestDispatchJobs_ClaimError_StopsDispatch(t *testing.T) {
	ctx := context.Background()
	txManager := &mockTxManager{}
	cfg := dispatchConfig{
		Concurrency: 2,
		JobTimeout:  time.Second,
		Name:        "test-claim-err",
	}

	claimErr := errors.New("database connection refused")
	claim := func(ctx context.Context) (*dummyJob, error) {
		return nil, claimErr
	}

	processCalls := 0
	process := func(ctx context.Context, job *dummyJob) error {
		processCalls++
		return nil
	}

	dispatchJobs(ctx, txManager, cfg, claim, process)

	if processCalls != 0 {
		t.Errorf("expected 0 process calls on claim error, got %d", processCalls)
	}
}

func TestDispatchJobs_ProcessErrorDoesNotStopOthers(t *testing.T) {
	ctx := context.Background()
	txManager := &mockTxManager{}
	cfg := dispatchConfig{
		Concurrency: 2,
		JobTimeout:  time.Second,
		Name:        "test-resilient",
	}

	jobs := []*dummyJob{
		{ID: 1, Name: "failing-job"},
		{ID: 2, Name: "successful-job-1"},
		{ID: 3, Name: "successful-job-2"},
	}

	idx := 0
	var mu sync.Mutex
	claim := func(ctx context.Context) (*dummyJob, error) {
		mu.Lock()
		defer mu.Unlock()
		if idx < len(jobs) {
			j := jobs[idx]
			idx++
			return j, nil
		}
		return nil, nil
	}

	processedJobs := make([]int, 0, len(jobs))
	var procMu sync.Mutex
	process := func(ctx context.Context, job *dummyJob) error {
		procMu.Lock()
		processedJobs = append(processedJobs, job.ID)
		procMu.Unlock()

		if job.ID == 1 {
			return errors.New("simulated job failure")
		}
		return nil
	}

	dispatchJobs(ctx, txManager, cfg, claim, process)

	procMu.Lock()
	defer procMu.Unlock()
	if len(processedJobs) != 3 {
		t.Fatalf("expected 3 jobs to be processed, got %d", len(processedJobs))
	}
}

func TestDispatchJobs_ConcurrencyLimit(t *testing.T) {
	ctx := context.Background()
	txManager := &mockTxManager{}
	limit := 2
	cfg := dispatchConfig{
		Concurrency: limit,
		JobTimeout:  2 * time.Second,
		Name:        "test-concurrency",
	}

	totalJobs := 6
	jobCh := make(chan *dummyJob, totalJobs)
	for i := 1; i <= totalJobs; i++ {
		jobCh <- &dummyJob{ID: i, Name: "load"}
	}
	close(jobCh)

	claim := func(ctx context.Context) (*dummyJob, error) {
		j, ok := <-jobCh
		if !ok {
			return nil, nil
		}
		return j, nil
	}

	var active int32
	var maxActive int32
	var completed int32

	process := func(ctx context.Context, job *dummyJob) error {
		cur := atomic.AddInt32(&active, 1)

		// Record maximum active concurrency
		for {
			oldMax := atomic.LoadInt32(&maxActive)
			if cur <= oldMax {
				break
			}
			if atomic.CompareAndSwapInt32(&maxActive, oldMax, cur) {
				break
			}
		}

		time.Sleep(30 * time.Millisecond)
		atomic.AddInt32(&active, -1)
		atomic.AddInt32(&completed, 1)
		return nil
	}

	dispatchJobs(ctx, txManager, cfg, claim, process)

	if atomic.LoadInt32(&completed) != int32(totalJobs) {
		t.Errorf("expected %d completed jobs, got %d", totalJobs, completed)
	}
	if maxActive > int32(limit) {
		t.Errorf("concurrency exceeded limit: max observed %d, limit %d", maxActive, limit)
	}
}

func TestDispatchJobs_ContextCancellation(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel() // Cancel immediately

	txManager := &mockTxManager{}
	cfg := dispatchConfig{
		Concurrency: 2,
		JobTimeout:  time.Second,
		Name:        "test-cancel",
	}

	claimCalls := 0
	claim := func(ctx context.Context) (*dummyJob, error) {
		claimCalls++
		return &dummyJob{ID: 1}, nil
	}

	processCalls := 0
	process := func(ctx context.Context, job *dummyJob) error {
		processCalls++
		return nil
	}

	dispatchJobs(ctx, txManager, cfg, claim, process)

	if processCalls != 0 {
		t.Errorf("expected 0 process calls on canceled context, got %d", processCalls)
	}
}

func TestDispatchJobs_PanicDoesNotStopOthers(t *testing.T) {
	ctx := context.Background()
	txManager := &mockTxManager{}
	cfg := dispatchConfig{
		Concurrency: 2,
		JobTimeout:  time.Second,
		Name:        "test-panic",
	}

	jobs := []*dummyJob{
		{ID: 1, Name: "panicking-job"},
		{ID: 2, Name: "healthy-job"},
	}

	idx := 0
	var mu sync.Mutex
	claim := func(ctx context.Context) (*dummyJob, error) {
		mu.Lock()
		defer mu.Unlock()
		if idx < len(jobs) {
			j := jobs[idx]
			idx++
			return j, nil
		}
		return nil, nil
	}

	var completed int32
	process := func(ctx context.Context, job *dummyJob) error {
		if job.ID == 1 {
			panic("simulated worker panic")
		}
		atomic.AddInt32(&completed, 1)
		return nil
	}

	dispatchJobs(ctx, txManager, cfg, claim, process)

	if got := atomic.LoadInt32(&completed); got != 1 {
		t.Fatalf("expected 1 healthy job completed after sibling panic, got %d", got)
	}
}

func TestExtractLocaleFromJSON(t *testing.T) {
	valid := `{"_locale":"en-US","other":true}`
	empty := `   `
	invalid := `{bad-json`

	if got := extractLocaleFromJSON(&valid); got != "en-US" {
		t.Fatalf("expected en-US, got %q", got)
	}
	if got := extractLocaleFromJSON(&empty); got == "" {
		t.Fatalf("expected default locale for empty string, got empty")
	}
	if got := extractLocaleFromJSON(&invalid); got == "" {
		t.Fatalf("expected default locale for invalid JSON, got empty")
	}
	if got := extractLocaleFromJSON(nil); got == "" {
		t.Fatalf("expected default locale for nil pointer, got empty")
	}
}

type mockWorkerJobService struct {
	system_usecase.JobService
	progressCalls []struct {
		id, processed, total int
	}
}

func (m *mockWorkerJobService) UpdateImportJobProgress(ctx context.Context, id int, processed int, total int) error {
	if ctx.Err() != nil {
		return ctx.Err()
	}
	m.progressCalls = append(m.progressCalls, struct{ id, processed, total int }{id, processed, total})
	return nil
}

type mockWorkerFirebaseSignal struct {
	system_usecase.FirebaseSignalService
	sharedSignals []string
}

func (m *mockWorkerFirebaseSignal) EmitSharedTaskSignal(ctx context.Context, permission string, action string) error {
	if ctx.Err() != nil {
		return ctx.Err()
	}
	m.sharedSignals = append(m.sharedSignals, permission+":"+action)
	return nil
}

func TestWorkerStartAndProgressSignals(t *testing.T) {
	// Cancelled parent ctx proves progress and signal helpers detach via context.WithoutCancel.
	parentCtx, cancel := context.WithCancel(context.Background())
	cancel()

	fb := &mockWorkerFirebaseSignal{}
	emitBackgroundJobSignal(parentCtx, fb, "EXPORT_STARTED")
	if len(fb.sharedSignals) != 1 || fb.sharedSignals[0] != "BACKGROUND_JOBS:EXPORT_STARTED" {
		t.Fatalf("unexpected start signals: %+v", fb.sharedSignals)
	}

	jobSvc := &mockWorkerJobService{}
	job := &system_domain.ImportJob{
		BaseEntity: kernel.BaseEntity{ID: 77},
		JobType:    "IMPORT_ATTENDANCE",
	}
	report := newImportProgressReporter(parentCtx, job, jobSvc, fb)
	ctx := utils.WithJobProgress(context.Background(), report)

	utils.ReportJobProgress(ctx, 0, 10)
	utils.ReportJobProgress(ctx, 5, 10)  // throttled
	utils.ReportJobProgress(ctx, 10, 10) // terminal: always emitted

	if len(jobSvc.progressCalls) != 2 {
		t.Fatalf("expected 2 DB progress updates (initial + completion), got %+v", jobSvc.progressCalls)
	}
	if jobSvc.progressCalls[0].processed != 0 || jobSvc.progressCalls[1].processed != 10 {
		t.Fatalf("unexpected progress payloads: %+v", jobSvc.progressCalls)
	}
	if len(fb.sharedSignals) != 3 || fb.sharedSignals[1] != "BACKGROUND_JOBS:JOB_PROGRESS" || fb.sharedSignals[2] != "BACKGROUND_JOBS:JOB_PROGRESS" {
		t.Fatalf("unexpected Firebase signals: %+v", fb.sharedSignals)
	}
}
