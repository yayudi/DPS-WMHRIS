// Package domain contains core entities, value objects, and domain invariants for the IAM bounded context.
package domain

import (
	"errors"
	"time"

	"github.com/dps-wmhris/backend/internal/shared/kernel"
)

// ErrFirebaseAuthUnavailable indicates Firebase Admin Auth is not initialized or configured.
var ErrFirebaseAuthUnavailable = errors.New("firebase auth client is not initialized")

// User represents an application account in the users table.
type User struct {
	kernel.BaseEntity
	Username              string `db:"username" json:"username"`
	Nickname              string `db:"nickname" json:"nickname"`
	IsActive              bool   `db:"is_active" json:"is_active"`
	TokenVersion          int    `db:"token_version" json:"-"`
	PasswordHash          string `db:"password_hash" json:"-"`
	RoleID                int    `db:"role_id" json:"role_id"`
	ShiftID               *int   `db:"shift_id" json:"shift_id"`
	ExcludeFromAttendance bool   `db:"exclude_from_attendance" json:"exclude_from_attendance"`
}

// UserAuthState represents the minimal session validation state loaded from users.
type UserAuthState struct {
	IsActive     bool `db:"is_active"`
	TokenVersion int  `db:"token_version"`
}

// RevokedTokenEntry represents an active denylisted JWT identifier and its expiry timestamp.
type RevokedTokenEntry struct {
	JTI       string    `db:"jti"`
	ExpiresAt time.Time `db:"expires_at"`
}

// UserUpdateParams defines typed mutable fields for administrative user updates,
// keeping raw SQL column expressions out of the application use-case layer.
type UserUpdateParams struct {
	Username              *string
	Nickname              *string
	PasswordHash          *string
	RoleID                *int
	ShiftID               *int
	ExcludeFromAttendance *bool
	IncrementTokenVersion bool
}

// HasUpdates reports whether at least one field in UserUpdateParams is set for modification.
func (p UserUpdateParams) HasUpdates() bool {
	return p.Username != nil ||
		p.Nickname != nil ||
		p.PasswordHash != nil ||
		p.RoleID != nil ||
		p.ShiftID != nil ||
		p.ExcludeFromAttendance != nil ||
		p.IncrementTokenVersion
}
