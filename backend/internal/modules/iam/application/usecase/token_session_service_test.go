package usecase

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/dps-wmhris/backend/internal/modules/iam/domain"
)

type mockTokenRevocationRepo struct {
	revoked          map[string]time.Time
	userStates       map[int]*domain.UserAuthState
	revokeErr        error
	listErr          error
	isRevokedErr     error
	getStateErr      error
	deleteExpiredErr error
	listCalls        int
	getStateCalls    int
	deleteCalls      int
}

func newMockTokenRevocationRepo() *mockTokenRevocationRepo {
	return &mockTokenRevocationRepo{
		revoked:    make(map[string]time.Time),
		userStates: make(map[int]*domain.UserAuthState),
	}
}

func (m *mockTokenRevocationRepo) RevokeToken(_ context.Context, jti string, _ int, expiresAt time.Time) error {
	if m.revokeErr != nil {
		return m.revokeErr
	}
	m.revoked[jti] = expiresAt
	return nil
}

func (m *mockTokenRevocationRepo) IsTokenRevoked(_ context.Context, jti string, now time.Time) (bool, error) {
	if m.isRevokedErr != nil {
		return false, m.isRevokedErr
	}
	exp, ok := m.revoked[jti]
	return ok && now.Before(exp), nil
}

func (m *mockTokenRevocationRepo) ListActiveRevokedTokens(_ context.Context, now time.Time) ([]domain.RevokedTokenEntry, error) {
	m.listCalls++
	if m.listErr != nil {
		return nil, m.listErr
	}
	var entries []domain.RevokedTokenEntry
	for jti, exp := range m.revoked {
		if now.Before(exp) {
			entries = append(entries, domain.RevokedTokenEntry{JTI: jti, ExpiresAt: exp})
		}
	}
	return entries, nil
}

func (m *mockTokenRevocationRepo) GetUserAuthState(_ context.Context, userID int) (*domain.UserAuthState, error) {
	m.getStateCalls++
	if m.getStateErr != nil {
		return nil, m.getStateErr
	}
	state, ok := m.userStates[userID]
	if !ok {
		return nil, nil
	}
	copied := *state
	return &copied, nil
}

func (m *mockTokenRevocationRepo) DeleteExpiredTokens(_ context.Context, now time.Time) (int64, error) {
	m.deleteCalls++
	if m.deleteExpiredErr != nil {
		return 0, m.deleteExpiredErr
	}
	var deleted int64
	for jti, exp := range m.revoked {
		if !now.Before(exp) {
			delete(m.revoked, jti)
			deleted++
		}
	}
	return deleted, nil
}

func TestTokenSessionManager_RevocationHydrationAndCleanup(t *testing.T) {
	now := time.Date(2026, 12, 23, 10, 0, 0, 0, time.UTC)
	repo := newMockTokenRevocationRepo()
	repo.revoked["pre-revoked-jti"] = now.Add(30 * time.Minute)

	mgr := newTokenSessionManagerWithOptions(repo, 5*time.Minute, func() time.Time { return now })
	ctx := context.Background()

	// 1. Cold check hydrates active denylist from DB once
	revoked, err := mgr.IsTokenRevoked(ctx, "pre-revoked-jti")
	if err != nil || !revoked {
		t.Fatalf("expected pre-revoked-jti to be revoked, got revoked=%v err=%v", revoked, err)
	}
	if repo.listCalls != 1 {
		t.Fatalf("expected 1 hydration call, got %d", repo.listCalls)
	}

	// 2. Subsequent check stays purely in memory (no additional DB calls)
	revoked, err = mgr.IsTokenRevoked(ctx, "active-jti")
	if err != nil || revoked {
		t.Fatalf("expected active-jti not revoked, got revoked=%v err=%v", revoked, err)
	}
	if repo.listCalls != 1 {
		t.Fatalf("expected hydration to run once, got %d", repo.listCalls)
	}

	// 3. RevokeToken persists to DB and updates in-memory map immediately
	if err := mgr.RevokeToken(ctx, "active-jti", 42, now.Add(time.Hour)); err != nil {
		t.Fatalf("RevokeToken failed: %v", err)
	}
	revoked, err = mgr.IsTokenRevoked(ctx, "active-jti")
	if err != nil || !revoked {
		t.Fatalf("expected active-jti to be revoked immediately, got revoked=%v err=%v", revoked, err)
	}

	// 4. Advance clock past expiry and prune
	now = now.Add(2 * time.Hour)
	if err := mgr.CleanupExpired(ctx); err != nil {
		t.Fatalf("CleanupExpired failed: %v", err)
	}
	if repo.deleteCalls != 1 {
		t.Fatalf("expected DeleteExpiredTokens to be called once, got %d", repo.deleteCalls)
	}
	revoked, err = mgr.IsTokenRevoked(ctx, "active-jti")
	if err != nil || revoked {
		t.Fatalf("expected expired jti to be pruned, got revoked=%v err=%v", revoked, err)
	}
}

func TestTokenSessionManager_ValidateUserSessionAndInvalidation(t *testing.T) {
	now := time.Date(2026, 12, 23, 10, 0, 0, 0, time.UTC)
	repo := newMockTokenRevocationRepo()
	repo.userStates[7] = &domain.UserAuthState{IsActive: true, TokenVersion: 2}

	mgr := newTokenSessionManagerWithOptions(repo, 5*time.Minute, func() time.Time { return now })
	ctx := context.Background()

	// 1. Valid version is cached
	valid, err := mgr.ValidateUserSession(ctx, 7, 2)
	if err != nil || !valid {
		t.Fatalf("expected valid session for tv=2, got valid=%v err=%v", valid, err)
	}
	valid, err = mgr.ValidateUserSession(ctx, 7, 1)
	if err != nil || valid {
		t.Fatalf("expected stale tv=1 to be rejected, got valid=%v err=%v", valid, err)
	}
	if repo.getStateCalls != 1 {
		t.Fatalf("expected cached user state (1 DB hit), got %d", repo.getStateCalls)
	}

	// 2. Role/password update bumps token_version and evicts cache immediately
	repo.userStates[7].TokenVersion = 3
	mgr.InvalidateUserSession(7)

	valid, err = mgr.ValidateUserSession(ctx, 7, 2)
	if err != nil || valid {
		t.Fatalf("expected tv=2 rejected after invalidation, got valid=%v err=%v", valid, err)
	}
	if repo.getStateCalls != 2 {
		t.Fatalf("expected cache miss after invalidation (2 DB hits), got %d", repo.getStateCalls)
	}

	// 3. Deactivation after TTL expiry rejects session even without explicit eviction
	repo.userStates[7].IsActive = false
	now = now.Add(6 * time.Minute)
	valid, err = mgr.ValidateUserSession(ctx, 7, 3)
	if err != nil || valid {
		t.Fatalf("expected deactivated user rejected after TTL, got valid=%v err=%v", valid, err)
	}

	// 4. DB failure fails closed without poisoning cache
	mgr.InvalidateUserSession(7)
	repo.getStateErr = errors.New("mysql connection refused")
	valid, err = mgr.ValidateUserSession(ctx, 7, 3)
	if err == nil || valid {
		t.Fatalf("expected fail-closed error on DB failure, got valid=%v err=%v", valid, err)
	}
}
