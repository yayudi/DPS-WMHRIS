package firebase_test

import (
	"context"
	"errors"
	"testing"

	iam_firebase "github.com/dps-wmhris/backend/internal/modules/iam/adapter/outbound/firebase"
	"github.com/dps-wmhris/backend/internal/modules/iam/domain"
	"github.com/dps-wmhris/backend/internal/shared/config"
)

func TestTokenProvider_CreateCustomToken_Unavailable(t *testing.T) {
	origInit := config.IsFirebaseInitialized
	origAuth := config.FirebaseAuth
	t.Cleanup(func() {
		config.IsFirebaseInitialized = origInit
		config.FirebaseAuth = origAuth
	})

	provider := iam_firebase.NewFirebaseTokenProvider()

	t.Run("returns ErrFirebaseAuthUnavailable when Firebase is not initialized", func(t *testing.T) {
		config.IsFirebaseInitialized = false
		config.FirebaseAuth = nil

		_, err := provider.CreateCustomToken(context.Background(), "42", map[string]any{"role_id": 1})
		if !errors.Is(err, domain.ErrFirebaseAuthUnavailable) {
			t.Fatalf("expected ErrFirebaseAuthUnavailable, got %v", err)
		}
	})

	t.Run("returns ErrFirebaseAuthUnavailable when FirebaseAuth client is nil", func(t *testing.T) {
		config.IsFirebaseInitialized = true
		config.FirebaseAuth = nil

		_, err := provider.CreateCustomToken(context.Background(), "42", nil)
		if !errors.Is(err, domain.ErrFirebaseAuthUnavailable) {
			t.Fatalf("expected ErrFirebaseAuthUnavailable, got %v", err)
		}
	})
}
