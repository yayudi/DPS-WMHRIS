// Package firebase implements outbound Firebase Admin adapters for the IAM module.
package firebase

import (
	"context"
	"errors"
	"strings"

	"github.com/dps-wmhris/backend/internal/modules/iam/domain"
	"github.com/dps-wmhris/backend/internal/modules/iam/port"
	"github.com/dps-wmhris/backend/internal/shared/config"
)

type tokenProviderImpl struct{}

// NewFirebaseTokenProvider constructs a FirebaseTokenProvider backed by the Firebase Admin Auth client.
func NewFirebaseTokenProvider() port.FirebaseTokenProvider {
	return &tokenProviderImpl{}
}

// CreateCustomToken mints a Firebase Custom Auth token for the given uid and optional custom claims.
func (p *tokenProviderImpl) CreateCustomToken(ctx context.Context, uid string, claims map[string]any) (string, error) {
	if !config.IsFirebaseInitialized || config.FirebaseAuth == nil {
		return "", domain.ErrFirebaseAuthUnavailable
	}

	cleanUID := strings.TrimSpace(uid)
	if cleanUID == "" {
		return "", errors.New("firebase custom token uid must not be empty")
	}

	if len(claims) > 0 {
		return config.FirebaseAuth.CustomTokenWithClaims(ctx, cleanUID, claims)
	}
	return config.FirebaseAuth.CustomToken(ctx, cleanUID)
}
