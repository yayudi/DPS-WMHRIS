package usecase

import (
	"context"
	"log"
	"strings"
	"sync"
	"time"

	"github.com/dps-wmhris/backend/internal/modules/iam/port"
)

const (
	defaultUserAuthStateCacheTTL = 5 * time.Minute
	defaultRevocationCleanupTTL  = 15 * time.Minute
)

type cachedUserAuthState struct {
	isActive     bool
	tokenVersion int
	cachedAt     time.Time
}

type tokenSessionManagerImpl struct {
	repo            port.TokenRevocationRepository
	mu              sync.RWMutex
	hydrateMu       sync.Mutex
	revokedMap      map[string]time.Time
	revokedHydrated bool
	userStateMap    map[int]cachedUserAuthState
	userStateTTL    time.Duration
	nowFn           func() time.Time
}

// NewTokenSessionManager constructs a write-through cached TokenSessionManager backed by MySQL.
func NewTokenSessionManager(repo port.TokenRevocationRepository) port.TokenSessionManager {
	return newTokenSessionManagerWithOptions(repo, defaultUserAuthStateCacheTTL, time.Now)
}

func newTokenSessionManagerWithOptions(
	repo port.TokenRevocationRepository,
	userStateTTL time.Duration,
	nowFn func() time.Time,
) *tokenSessionManagerImpl {
	if userStateTTL <= 0 {
		userStateTTL = defaultUserAuthStateCacheTTL
	}
	if nowFn == nil {
		nowFn = time.Now
	}
	return &tokenSessionManagerImpl{
		repo:         repo,
		revokedMap:   make(map[string]time.Time),
		userStateMap: make(map[int]cachedUserAuthState),
		userStateTTL: userStateTTL,
		nowFn:        nowFn,
	}
}

func (s *tokenSessionManagerImpl) RevokeToken(ctx context.Context, jti string, userID int, expiresAt time.Time) error {
	jti = strings.TrimSpace(jti)
	if jti == "" || userID <= 0 {
		return nil
	}
	if !expiresAt.After(s.nowFn()) {
		return nil
	}

	if s.repo != nil {
		if err := s.repo.RevokeToken(ctx, jti, userID, expiresAt); err != nil {
			return err
		}
	}

	s.mu.Lock()
	s.revokedMap[jti] = expiresAt
	s.mu.Unlock()
	return nil
}

func (s *tokenSessionManagerImpl) InvalidateUserSession(userID int) {
	if userID <= 0 {
		return
	}
	s.mu.Lock()
	delete(s.userStateMap, userID)
	s.mu.Unlock()
}

func (s *tokenSessionManagerImpl) IsTokenRevoked(ctx context.Context, jti string) (bool, error) {
	jti = strings.TrimSpace(jti)
	if jti == "" {
		return true, nil
	}

	now := s.nowFn()
	s.mu.RLock()
	if exp, exists := s.revokedMap[jti]; exists && now.Before(exp) {
		s.mu.RUnlock()
		return true, nil
	}
	hydrated := s.revokedHydrated
	s.mu.RUnlock()

	if hydrated || s.repo == nil {
		return false, nil
	}

	// Hydrate active denylist entries once per process lifecycle so subsequent checks stay O(1) in memory.
	s.hydrateMu.Lock()
	defer s.hydrateMu.Unlock()

	s.mu.RLock()
	if exp, exists := s.revokedMap[jti]; exists && now.Before(exp) {
		s.mu.RUnlock()
		return true, nil
	}
	if s.revokedHydrated {
		s.mu.RUnlock()
		return false, nil
	}
	s.mu.RUnlock()

	entries, err := s.repo.ListActiveRevokedTokens(ctx, now)
	if err != nil {
		// Fallback to direct lookup on transient hydration failure; fail-closed if DB is unreachable.
		return s.repo.IsTokenRevoked(ctx, jti, now)
	}

	s.mu.Lock()
	for _, entry := range entries {
		if entry.JTI != "" && now.Before(entry.ExpiresAt) {
			s.revokedMap[entry.JTI] = entry.ExpiresAt
		}
	}
	s.revokedHydrated = true
	exp, exists := s.revokedMap[jti]
	s.mu.Unlock()

	return exists && now.Before(exp), nil
}

func (s *tokenSessionManagerImpl) ValidateUserSession(ctx context.Context, userID int, tokenVersion int) (bool, error) {
	if userID <= 0 || tokenVersion <= 0 {
		return false, nil
	}

	now := s.nowFn()
	s.mu.RLock()
	if cached, ok := s.userStateMap[userID]; ok && now.Sub(cached.cachedAt) < s.userStateTTL {
		s.mu.RUnlock()
		return cached.isActive && cached.tokenVersion == tokenVersion, nil
	}
	s.mu.RUnlock()

	if s.repo == nil {
		return true, nil
	}

	state, err := s.repo.GetUserAuthState(ctx, userID)
	if err != nil {
		return false, err
	}
	if state == nil {
		return false, nil
	}

	s.mu.Lock()
	s.userStateMap[userID] = cachedUserAuthState{
		isActive:     state.IsActive,
		tokenVersion: state.TokenVersion,
		cachedAt:     now,
	}
	s.mu.Unlock()

	return state.IsActive && state.TokenVersion == tokenVersion, nil
}

func (s *tokenSessionManagerImpl) CleanupExpired(ctx context.Context) error {
	now := s.nowFn()

	s.mu.Lock()
	for jti, exp := range s.revokedMap {
		if !now.Before(exp) {
			delete(s.revokedMap, jti)
		}
	}
	for userID, entry := range s.userStateMap {
		if now.Sub(entry.cachedAt) >= s.userStateTTL {
			delete(s.userStateMap, userID)
		}
	}
	s.mu.Unlock()

	if s.repo == nil {
		return nil
	}
	_, err := s.repo.DeleteExpiredTokens(ctx, now)
	return err
}

func (s *tokenSessionManagerImpl) StartCleanupLoop(ctx context.Context, interval time.Duration) {
	if interval <= 0 {
		interval = defaultRevocationCleanupTTL
	}
	go func() {
		ticker := time.NewTicker(interval)
		defer ticker.Stop()

		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				cleanupCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
				if err := s.CleanupExpired(cleanupCtx); err != nil {
					log.Printf("[AUTH] Failed to prune expired revoked tokens: %v", err)
				}
				cancel()
			}
		}
	}()
}
