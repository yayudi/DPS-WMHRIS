package mysql

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/dps-wmhris/backend/internal/modules/iam/domain"
	"github.com/dps-wmhris/backend/internal/modules/iam/port"
	"github.com/dps-wmhris/backend/internal/shared/database"
	"github.com/jmoiron/sqlx"
)

type tokenRevocationRepositoryImpl struct {
	db *sqlx.DB
}

// NewTokenRevocationRepository constructs a MySQL-backed TokenRevocationRepository.
func NewTokenRevocationRepository(db *sqlx.DB) port.TokenRevocationRepository {
	return &tokenRevocationRepositoryImpl{db: db}
}

func (r *tokenRevocationRepositoryImpl) RevokeToken(ctx context.Context, jti string, userID int, expiresAt time.Time) error {
	const query = `
		INSERT IGNORE INTO revoked_tokens (jti, user_id, expires_at)
		VALUES (?, ?, ?)
	`
	ext := database.GetExt(ctx, r.db)
	_, err := ext.ExecContext(ctx, query, jti, userID, expiresAt.UTC())
	return err
}

func (r *tokenRevocationRepositoryImpl) IsTokenRevoked(ctx context.Context, jti string, now time.Time) (bool, error) {
	const query = `
		SELECT 1
		FROM revoked_tokens
		WHERE jti = ? AND expires_at > ?
		LIMIT 1
	`
	var exists int
	ext := database.GetExt(ctx, r.db)
	err := ext.GetContext(ctx, &exists, query, jti, now.UTC())
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return false, nil
		}
		return false, err
	}
	return true, nil
}

func (r *tokenRevocationRepositoryImpl) ListActiveRevokedTokens(ctx context.Context, now time.Time) ([]domain.RevokedTokenEntry, error) {
	const query = `
		SELECT jti, expires_at
		FROM revoked_tokens
		WHERE expires_at > ?
	`
	var entries []domain.RevokedTokenEntry
	ext := database.GetExt(ctx, r.db)
	if err := ext.SelectContext(ctx, &entries, query, now.UTC()); err != nil {
		return nil, err
	}
	if entries == nil {
		entries = []domain.RevokedTokenEntry{}
	}
	return entries, nil
}

func (r *tokenRevocationRepositoryImpl) GetUserAuthState(ctx context.Context, userID int) (*domain.UserAuthState, error) {
	const query = `
		SELECT is_active, token_version
		FROM users
		WHERE id = ?
		LIMIT 1
	`
	var state domain.UserAuthState
	ext := database.GetExt(ctx, r.db)
	if err := ext.GetContext(ctx, &state, query, userID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	return &state, nil
}

func (r *tokenRevocationRepositoryImpl) DeleteExpiredTokens(ctx context.Context, now time.Time) (int64, error) {
	const query = `DELETE FROM revoked_tokens WHERE expires_at <= ?`
	ext := database.GetExt(ctx, r.db)
	res, err := ext.ExecContext(ctx, query, now.UTC())
	if err != nil {
		return 0, err
	}
	return res.RowsAffected()
}
