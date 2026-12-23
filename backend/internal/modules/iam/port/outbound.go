package port

import (
	"context"
	"time"

	iam_dto "github.com/dps-wmhris/backend/internal/modules/iam/application/dto"
	"github.com/dps-wmhris/backend/internal/modules/iam/domain"
	"github.com/dps-wmhris/backend/internal/shared/database"
)

// AdminUserRepository defines persistence operations for administrative user management.
type AdminUserRepository interface {
	FindAllActiveUsers(ctx context.Context) ([]iam_dto.AdminUserResponse, error)
	FindUserByID(ctx context.Context, userID int) (*domain.User, error)
	InsertUser(ctx context.Context, username, passwordHash string, roleID int, nickname *string, shiftID *int, excludeFromAttendance bool) (int, error)
	UpdateUserByID(ctx context.Context, userID int, params domain.UserUpdateParams) (int, error)
	SoftDeleteUser(ctx context.Context, userID int) (int, error)
	FindUserLocationIDs(ctx context.Context, userID int) ([]int, error)
	DeleteUserLocations(ctx context.Context, userID int) error
	InsertUserLocations(ctx context.Context, userID int, locationIDs []int) error
}

// RoleRepository defines persistence operations for roles and role-permission mappings.
type RoleRepository interface {
	database.BaseRepository[domain.Role]
	GetRoles(ctx context.Context) ([]iam_dto.RoleResponse, error)
	GetPermissions(ctx context.Context) ([]iam_dto.PermissionResponse, error)
	GetRolePermissions(ctx context.Context, roleID int) ([]int, error)
	DeleteRolePermissions(ctx context.Context, roleID int) error
	InsertRolePermissions(ctx context.Context, roleID int, permissionIDs []int) error
	CreateRole(ctx context.Context, name string, description *string) (int, error)
	UpdateRole(ctx context.Context, id int, name string, description *string) (bool, error)
	DeleteRole(ctx context.Context, id int) (bool, error)
}

// UserRepository defines persistence operations for user authentication and profile data.
type UserRepository interface {
	database.BaseRepository[domain.User]
	GetAll(ctx context.Context) ([]domain.User, error)
	FindByUsername(ctx context.Context, username string) (*domain.User, error)
	GetRoleAndPermissions(ctx context.Context, roleID int) (string, []string, error)
	UpdateProfile(ctx context.Context, userID int, nickname *string, hashedPassword *string) error
	GetUserLocations(ctx context.Context, userID int) ([]iam_dto.UserLocationResponse, error)
	CheckUserLocationPermission(ctx context.Context, userID int, locationID int) (bool, error)
}

// UserPreferenceRepository defines persistence operations for per-user UI and regional preferences.
type UserPreferenceRepository interface {
	GetByUserID(ctx context.Context, userID int) (*domain.UserPreference, error)
	Upsert(ctx context.Context, pref *domain.UserPreference) error
}

// FirebaseTokenProvider mints short-lived Firebase Custom Auth tokens for authenticated users.
type FirebaseTokenProvider interface {
	CreateCustomToken(ctx context.Context, uid string, claims map[string]any) (string, error)
}

// TokenRevocationRepository defines persistence operations for per-token revocation (jti denylist)
// and user session state lookups (is_active and token_version).
type TokenRevocationRepository interface {
	RevokeToken(ctx context.Context, jti string, userID int, expiresAt time.Time) error
	IsTokenRevoked(ctx context.Context, jti string, now time.Time) (bool, error)
	ListActiveRevokedTokens(ctx context.Context, now time.Time) ([]domain.RevokedTokenEntry, error)
	GetUserAuthState(ctx context.Context, userID int) (*domain.UserAuthState, error)
	DeleteExpiredTokens(ctx context.Context, now time.Time) (int64, error)
}

// TokenSessionManager coordinates cached JWT revocation (jti denylist) and user session
// validation (is_active and token_version).
type TokenSessionManager interface {
	RevokeToken(ctx context.Context, jti string, userID int, expiresAt time.Time) error
	InvalidateUserSession(userID int)
	IsTokenRevoked(ctx context.Context, jti string) (bool, error)
	ValidateUserSession(ctx context.Context, userID int, tokenVersion int) (bool, error)
	CleanupExpired(ctx context.Context) error
	StartCleanupLoop(ctx context.Context, interval time.Duration)
}
