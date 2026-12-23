package usecase_test

import (
	"context"
	"errors"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/dps-wmhris/backend/internal/modules/iam/application/dto"
	"github.com/dps-wmhris/backend/internal/modules/iam/application/usecase"
	"github.com/dps-wmhris/backend/internal/modules/iam/domain"
	"github.com/dps-wmhris/backend/internal/modules/iam/port"
	"github.com/dps-wmhris/backend/internal/shared/apperror"
	"github.com/dps-wmhris/backend/internal/shared/config"
	"github.com/go-sql-driver/mysql"
	"github.com/golang-jwt/jwt/v5"
	"golang.org/x/crypto/bcrypt"
)

type stubTokenSessionManager struct {
	revokedJTIs       []string
	revokedUserIDs    []int
	invalidatedUsers  []int
	revokeErr         error
}

func (s *stubTokenSessionManager) RevokeToken(_ context.Context, jti string, userID int, _ time.Time) error {
	if s.revokeErr != nil {
		return s.revokeErr
	}
	s.revokedJTIs = append(s.revokedJTIs, jti)
	s.revokedUserIDs = append(s.revokedUserIDs, userID)
	return nil
}

func (s *stubTokenSessionManager) InvalidateUserSession(userID int) {
	s.invalidatedUsers = append(s.invalidatedUsers, userID)
}

func (s *stubTokenSessionManager) IsTokenRevoked(_ context.Context, _ string) (bool, error) {
	return false, nil
}

func (s *stubTokenSessionManager) ValidateUserSession(_ context.Context, _ int, _ int) (bool, error) {
	return true, nil
}

func (s *stubTokenSessionManager) CleanupExpired(_ context.Context) error {
	return nil
}

func (s *stubTokenSessionManager) StartCleanupLoop(_ context.Context, _ time.Duration) {}

type stubTxManager struct{}

func (s *stubTxManager) WithTransaction(ctx context.Context, fn func(ctx context.Context) error) error {
	return fn(ctx)
}

type failingPrefRepo struct{}

func (f *failingPrefRepo) GetByUserID(ctx context.Context, userID int) (*domain.UserPreference, error) {
	return nil, errors.New("simulated user_preferences table outage")
}
func (f *failingPrefRepo) Upsert(ctx context.Context, pref *domain.UserPreference) error {
	return errors.New("simulated user_preferences table outage")
}

type fullMockUserRepo struct {
	port.UserRepository
	user        *domain.User
	updatedNick *string
	updatedHash *string
}

func (m *fullMockUserRepo) FindByUsername(ctx context.Context, username string) (*domain.User, error) {
	if m.user == nil || m.user.Username != username {
		return nil, errors.New("not found")
	}
	return m.user, nil
}

func (m *fullMockUserRepo) FindByID(ctx context.Context, id int) (*domain.User, error) {
	if m.user == nil || m.user.ID != id {
		return nil, errors.New("not found")
	}
	return m.user, nil
}

func (m *fullMockUserRepo) GetRoleAndPermissions(ctx context.Context, roleID int) (string, []string, error) {
	return "Supervisor", []string{"stock.manage"}, nil
}

func (m *fullMockUserRepo) UpdateProfile(ctx context.Context, userID int, nickname *string, hashedPassword *string) error {
	m.updatedNick = nickname
	m.updatedHash = hashedPassword
	if nickname != nil {
		m.user.Nickname = *nickname
	}
	if hashedPassword != nil {
		m.user.PasswordHash = *hashedPassword
		if m.user.TokenVersion <= 0 {
			m.user.TokenVersion = 1
		}
		m.user.TokenVersion++
	}
	return nil
}

type mockFirebaseTokenProvider struct {
	token      string
	err        error
	lastUID    string
	lastClaims map[string]any
}

func (m *mockFirebaseTokenProvider) CreateCustomToken(_ context.Context, uid string, claims map[string]any) (string, error) {
	m.lastUID = uid
	m.lastClaims = claims
	if m.err != nil {
		return "", m.err
	}
	return m.token, nil
}

func TestUserUseCase_LoginAndProfile_Resilience(t *testing.T) {
	origSecret := config.AppConfig.JWTSecret
	config.AppConfig.JWTSecret = "test-login-secret"
	t.Cleanup(func() { config.AppConfig.JWTSecret = origSecret })

	hash, err := bcrypt.GenerateFromPassword([]byte("Secret123!"), bcrypt.MinCost)
	if err != nil {
		t.Fatalf("bcrypt error: %v", err)
	}

	activeUser := &domain.User{
		Username:     "budi",
		Nickname:     "Budi Gudang",
		IsActive:     true,
		TokenVersion: 3,
		PasswordHash: string(hash),
		RoleID:       2,
	}
	activeUser.ID = 21

	userRepo := &fullMockUserRepo{user: activeUser}
	sessionMgr := &stubTokenSessionManager{}
	// Inject a failing preference repository to verify Login does NOT nil-pointer panic on pref.Locale!
	uc := usecase.NewUserUseCase(&stubTxManager{}, userRepo, &failingPrefRepo{}, nil, nil, sessionMgr)

	t.Run("Login succeeds, embeds jti and tv claims, and falls back to default preferences when preference repo fails", func(t *testing.T) {
		res, err := uc.Login(context.Background(), iam_dto.LoginRequest{
			Username: "budi",
			Password: "Secret123!",
		})
		if err != nil {
			t.Fatalf("expected Login to succeed despite preference repo error, got: %v", err)
		}
		if res.Token == "" || res.UserInfo.Preferences == nil || res.UserInfo.Preferences.Locale != domain.DefaultPreferenceLocale {
			t.Errorf("unexpected LoginResponse: %+v", res)
		}

		parsed, err := jwt.Parse(res.Token, func(token *jwt.Token) (any, error) {
			return []byte(config.AppConfig.JWTSecret), nil
		})
		if err != nil || !parsed.Valid {
			t.Fatalf("failed to parse minted JWT: %v", err)
		}
		claims := parsed.Claims.(jwt.MapClaims)
		if jti, _ := claims["jti"].(string); strings.TrimSpace(jti) == "" {
			t.Errorf("expected non-empty jti claim, got %v", claims["jti"])
		}
		if tv, _ := claims["tv"].(float64); int(tv) != 3 {
			t.Errorf("expected tv=3 claim, got %v", claims["tv"])
		}
	})

	t.Run("Logout revokes signed non-expired JWT jti and ignores tampered or empty tokens", func(t *testing.T) {
		loginRes, err := uc.Login(context.Background(), iam_dto.LoginRequest{
			Username: "budi",
			Password: "Secret123!",
		})
		if err != nil {
			t.Fatalf("Login failed: %v", err)
		}

		if err := uc.Logout(context.Background(), ""); err != nil {
			t.Fatalf("empty token logout should be no-op, got %v", err)
		}
		if err := uc.Logout(context.Background(), "not.a.valid.jwt"); err != nil {
			t.Fatalf("malformed token logout should be no-op, got %v", err)
		}
		if len(sessionMgr.revokedJTIs) != 0 {
			t.Fatalf("expected 0 revocations for invalid tokens, got %d", len(sessionMgr.revokedJTIs))
		}

		if err := uc.Logout(context.Background(), loginRes.Token); err != nil {
			t.Fatalf("valid token logout failed: %v", err)
		}
		if len(sessionMgr.revokedJTIs) != 1 || sessionMgr.revokedUserIDs[0] != 21 {
			t.Fatalf("expected 1 revoked jti for user 21, got jtis=%v users=%v", sessionMgr.revokedJTIs, sessionMgr.revokedUserIDs)
		}
	})

	t.Run("Login rejects wrong password with 401 AppError", func(t *testing.T) {
		_, err := uc.Login(context.Background(), iam_dto.LoginRequest{
			Username: "budi",
			Password: "WrongPassword",
		})
		var appErr *apperror.AppError
		if !errors.As(err, &appErr) || appErr.HTTPStatus != http.StatusUnauthorized {
			t.Fatalf("expected 401 AppError, got %v", err)
		}
	})

	t.Run("Login rejects inactive account with 403 AppError", func(t *testing.T) {
		activeUser.IsActive = false
		t.Cleanup(func() { activeUser.IsActive = true })

		_, err := uc.Login(context.Background(), iam_dto.LoginRequest{
			Username: "budi",
			Password: "Secret123!",
		})
		var appErr *apperror.AppError
		if !errors.As(err, &appErr) || appErr.HTTPStatus != http.StatusForbidden {
			t.Fatalf("expected 403 AppError for inactive user, got %v", err)
		}
	})

	t.Run("UpdateProfile updates nickname without rotating token", func(t *testing.T) {
		newNick := "Budi Lead"
		prof, err := uc.UpdateProfile(context.Background(), 21, iam_dto.UpdateProfileRequest{
			CurrentPassword: "Secret123!",
			Nickname:        &newNick,
		}, "127.0.0.1", "UnitTest")
		if err != nil {
			t.Fatalf("UpdateProfile failed: %v", err)
		}
		if prof.Nickname != "Budi Lead" || len(prof.Permissions) != 1 || prof.Preferences == nil {
			t.Errorf("expected full UserProfile after UpdateProfile, got %+v", prof)
		}
		if prof.NewToken != "" {
			t.Errorf("expected no token rotation when password unchanged, got %q", prof.NewToken)
		}
	})

	t.Run("UpdateProfile with newPassword invalidates old sessions and mints fresh token with incremented tv", func(t *testing.T) {
		sessionMgr.invalidatedUsers = nil
		newPass := "NewSecret456!"
		prof, err := uc.UpdateProfile(context.Background(), 21, iam_dto.UpdateProfileRequest{
			CurrentPassword: "Secret123!",
			NewPassword:     &newPass,
		}, "127.0.0.1", "UnitTest")
		if err != nil {
			t.Fatalf("UpdateProfile with newPassword failed: %v", err)
		}
		if len(sessionMgr.invalidatedUsers) != 1 || sessionMgr.invalidatedUsers[0] != 21 {
			t.Fatalf("expected user 21 session invalidation, got %v", sessionMgr.invalidatedUsers)
		}
		if prof.NewToken == "" {
			t.Fatal("expected refreshed JWT in prof.NewToken after password change")
		}
		parsed, err := jwt.Parse(prof.NewToken, func(token *jwt.Token) (any, error) {
			return []byte(config.AppConfig.JWTSecret), nil
		})
		if err != nil || !parsed.Valid {
			t.Fatalf("failed to parse rotated JWT: %v", err)
		}
		claims := parsed.Claims.(jwt.MapClaims)
		if tv, _ := claims["tv"].(float64); int(tv) != 4 {
			t.Errorf("expected rotated JWT tv=4, got %v", claims["tv"])
		}
	})
}

func TestUserUseCase_IssueFirebaseToken(t *testing.T) {
	activeUser := &domain.User{
		Username: "budi",
		Nickname: "Budi Gudang",
		IsActive: true,
		RoleID:   2,
	}
	activeUser.ID = 21

	t.Run("mints custom token with string uid and bounded role claims", func(t *testing.T) {
		userRepo := &fullMockUserRepo{user: activeUser}
		fbProvider := &mockFirebaseTokenProvider{token: "fb-custom-token"}
		uc := usecase.NewUserUseCase(&stubTxManager{}, userRepo, &failingPrefRepo{}, nil, fbProvider, nil)

		res, err := uc.IssueFirebaseToken(context.Background(), 21)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}
		if res == nil || res.Token != "fb-custom-token" {
			t.Fatalf("unexpected token response: %+v", res)
		}
		if fbProvider.lastUID != "21" {
			t.Errorf("expected UID '21', got %q", fbProvider.lastUID)
		}
		if fbProvider.lastClaims["role_id"] != 2 || fbProvider.lastClaims["is_admin"] != false {
			t.Errorf("unexpected claims: %+v", fbProvider.lastClaims)
		}
	})

	t.Run("rejects invalid or missing user with 401", func(t *testing.T) {
		userRepo := &fullMockUserRepo{user: activeUser}
		uc := usecase.NewUserUseCase(&stubTxManager{}, userRepo, &failingPrefRepo{}, nil, &mockFirebaseTokenProvider{token: "t"}, nil)

		for _, id := range []int{0, 999} {
			_, err := uc.IssueFirebaseToken(context.Background(), id)
			var appErr *apperror.AppError
			if !errors.As(err, &appErr) || appErr.HTTPStatus != http.StatusUnauthorized {
				t.Fatalf("expected 401 for userID=%d, got %v", id, err)
			}
		}
	})

	t.Run("rejects inactive user with 403", func(t *testing.T) {
		inactiveUser := *activeUser
		inactiveUser.IsActive = false
		userRepo := &fullMockUserRepo{user: &inactiveUser}
		uc := usecase.NewUserUseCase(&stubTxManager{}, userRepo, &failingPrefRepo{}, nil, &mockFirebaseTokenProvider{token: "t"}, nil)

		_, err := uc.IssueFirebaseToken(context.Background(), 21)
		var appErr *apperror.AppError
		if !errors.As(err, &appErr) || appErr.HTTPStatus != http.StatusForbidden {
			t.Fatalf("expected 403 for inactive user, got %v", err)
		}
	})

	t.Run("returns 503 FIREBASE_UNAVAILABLE when provider is nil or uninitialized", func(t *testing.T) {
		userRepo := &fullMockUserRepo{user: activeUser}

		ucNil := usecase.NewUserUseCase(&stubTxManager{}, userRepo, &failingPrefRepo{}, nil, nil, nil)
		_, err := ucNil.IssueFirebaseToken(context.Background(), 21)
		var appErr *apperror.AppError
		if !errors.As(err, &appErr) || appErr.HTTPStatus != http.StatusServiceUnavailable || appErr.Code != "FIREBASE_UNAVAILABLE" {
			t.Fatalf("expected 503 FIREBASE_UNAVAILABLE for nil provider, got %v", err)
		}

		ucUninit := usecase.NewUserUseCase(&stubTxManager{}, userRepo, &failingPrefRepo{}, nil, &mockFirebaseTokenProvider{err: domain.ErrFirebaseAuthUnavailable}, nil)
		_, err = ucUninit.IssueFirebaseToken(context.Background(), 21)
		if !errors.As(err, &appErr) || appErr.HTTPStatus != http.StatusServiceUnavailable || appErr.Code != "FIREBASE_UNAVAILABLE" {
			t.Fatalf("expected 503 FIREBASE_UNAVAILABLE for uninitialized auth, got %v", err)
		}
	})

	t.Run("returns 500 on unexpected signing failure", func(t *testing.T) {
		userRepo := &fullMockUserRepo{user: activeUser}
		uc := usecase.NewUserUseCase(&stubTxManager{}, userRepo, &failingPrefRepo{}, nil, &mockFirebaseTokenProvider{err: errors.New("signing error")}, nil)

		_, err := uc.IssueFirebaseToken(context.Background(), 21)
		var appErr *apperror.AppError
		if !errors.As(err, &appErr) || appErr.HTTPStatus != http.StatusInternalServerError {
			t.Fatalf("expected 500 on signing failure, got %v", err)
		}
	})
}

type mockAdminUserRepo struct {
	port.AdminUserRepository
	existingUser  *domain.User
	lastParams    domain.UserUpdateParams
	insertedLocs  []int
	softDelRows   int
	insertErr     error
}

func (m *mockAdminUserRepo) FindUserByID(ctx context.Context, userID int) (*domain.User, error) {
	return m.existingUser, nil
}

func (m *mockAdminUserRepo) InsertUser(ctx context.Context, username, passwordHash string, roleID int, nickname *string, shiftID *int, excludeFromAttendance bool) (int, error) {
	if m.insertErr != nil {
		return 0, m.insertErr
	}
	return 55, nil
}

func (m *mockAdminUserRepo) UpdateUserByID(ctx context.Context, userID int, params domain.UserUpdateParams) (int, error) {
	m.lastParams = params
	return 1, nil
}

func (m *mockAdminUserRepo) SoftDeleteUser(ctx context.Context, userID int) (int, error) {
	return m.softDelRows, nil
}

func (m *mockAdminUserRepo) DeleteUserLocations(ctx context.Context, userID int) error {
	return nil
}

func (m *mockAdminUserRepo) InsertUserLocations(ctx context.Context, userID int, locationIDs []int) error {
	m.insertedLocs = locationIDs
	return nil
}

func TestAdminUserUseCase_GuardsAndDeduplication(t *testing.T) {
	existing := &domain.User{
		Username: "staff1",
		Nickname: "Staff One",
		RoleID:   2,
	}
	existing.ID = 10

	repo := &mockAdminUserRepo{existingUser: existing, softDelRows: 1}
	sessionMgr := &stubTokenSessionManager{}
	uc := usecase.NewAdminUserUseCase(&stubTxManager{}, repo, nil, nil, sessionMgr)

	t.Run("DeleteUser blocks self-deletion", func(t *testing.T) {
		err := uc.DeleteUser(context.Background(), 10, 10, "127.0.0.1", "Test")
		var appErr *apperror.AppError
		if !errors.As(err, &appErr) || appErr.HTTPStatus != http.StatusForbidden {
			t.Fatalf("expected 403 when admin tries to delete self, got %v", err)
		}
	})

	t.Run("DeleteUser invalidates target user sessions on soft delete", func(t *testing.T) {
		sessionMgr.invalidatedUsers = nil
		if err := uc.DeleteUser(context.Background(), 10, 1, "127.0.0.1", "Test"); err != nil {
			t.Fatalf("DeleteUser failed: %v", err)
		}
		if len(sessionMgr.invalidatedUsers) != 1 || sessionMgr.invalidatedUsers[0] != 10 {
			t.Fatalf("expected session invalidation for target user 10, got %v", sessionMgr.invalidatedUsers)
		}
	})

	t.Run("UpdateUser increments token_version and invalidates session on role change", func(t *testing.T) {
		sessionMgr.invalidatedUsers = nil
		newRole := 3
		if err := uc.UpdateUser(context.Background(), 10, iam_dto.AdminUpdateUserRequest{
			RoleID: &newRole,
		}, 1, "127.0.0.1", "Test"); err != nil {
			t.Fatalf("UpdateUser failed: %v", err)
		}
		if !repo.lastParams.IncrementTokenVersion {
			t.Fatal("expected IncrementTokenVersion=true on role change")
		}
		if len(sessionMgr.invalidatedUsers) != 1 || sessionMgr.invalidatedUsers[0] != 10 {
			t.Fatalf("expected session invalidation for user 10, got %v", sessionMgr.invalidatedUsers)
		}
	})

	t.Run("UpdateUser does not rotate token_version when only nickname changes", func(t *testing.T) {
		sessionMgr.invalidatedUsers = nil
		newNick := "Staff Renamed"
		if err := uc.UpdateUser(context.Background(), 10, iam_dto.AdminUpdateUserRequest{
			Nickname: &newNick,
		}, 1, "127.0.0.1", "Test"); err != nil {
			t.Fatalf("UpdateUser failed: %v", err)
		}
		if repo.lastParams.IncrementTokenVersion {
			t.Fatal("expected IncrementTokenVersion=false for nickname-only update")
		}
		if len(sessionMgr.invalidatedUsers) != 0 {
			t.Fatalf("expected no session invalidation, got %v", sessionMgr.invalidatedUsers)
		}
	})

	t.Run("UpdateUser returns error when bcrypt fails on >72 byte password", func(t *testing.T) {
		tooLongPassword := strings.Repeat("A", 80)
		err := uc.UpdateUser(context.Background(), 10, iam_dto.AdminUpdateUserRequest{
			NewPassword: &tooLongPassword,
		}, 1, "127.0.0.1", "Test")
		if err == nil {
			t.Fatal("expected error when newPassword exceeds bcrypt 72-byte limit, got nil")
		}
	})

	t.Run("UpdateUserLocations deduplicates and strips non-positive location IDs", func(t *testing.T) {
		err := uc.UpdateUserLocations(context.Background(), 10, iam_dto.AdminUpdateUserLocationsRequest{
			LocationIDs: []int{3, 7, 3, 0, -5, 7, 9},
		}, 1, "127.0.0.1", "Test")
		if err != nil {
			t.Fatalf("UpdateUserLocations failed: %v", err)
		}
		if !reflect.DeepEqual(repo.insertedLocs, []int{3, 7, 9}) {
			t.Errorf("expected deduplicated locations [3, 7, 9], got %v", repo.insertedLocs)
		}
	})
}

type mockRoleRepo struct {
	port.RoleRepository
	insertedPerms []int
	deleteErr     error
	deleteOk      bool
}

func (m *mockRoleRepo) DeleteRolePermissions(ctx context.Context, roleID int) error {
	return nil
}

func (m *mockRoleRepo) InsertRolePermissions(ctx context.Context, roleID int, permissionIDs []int) error {
	m.insertedPerms = permissionIDs
	return nil
}

func (m *mockRoleRepo) DeleteRole(ctx context.Context, id int) (bool, error) {
	return m.deleteOk, m.deleteErr
}

func TestRoleUseCase_SuperAdminGuardAndDeduplication(t *testing.T) {
	repo := &mockRoleRepo{deleteOk: true}
	uc := usecase.NewRoleUseCase(&stubTxManager{}, repo, nil)

	t.Run("DeleteRole blocks deleting SuperAdminRoleID (1)", func(t *testing.T) {
		err := uc.DeleteRole(context.Background(), domain.SuperAdminRoleID, 1, "127.0.0.1", "Test")
		var appErr *apperror.AppError
		if !errors.As(err, &appErr) || appErr.HTTPStatus != http.StatusForbidden {
			t.Fatalf("expected 403 when attempting to delete SuperAdmin role, got %v", err)
		}
	})

	t.Run("DeleteRole maps MySQL 1452 FK violation to 409 Conflict", func(t *testing.T) {
		repo.deleteErr = &mysql.MySQLError{Number: 1452, Message: "Cannot delete parent row"}
		t.Cleanup(func() { repo.deleteErr = nil })

		err := uc.DeleteRole(context.Background(), 4, 1, "127.0.0.1", "Test")
		var appErr *apperror.AppError
		if !errors.As(err, &appErr) || appErr.HTTPStatus != http.StatusConflict {
			t.Fatalf("expected 409 Conflict when role is still referenced by users, got %v", err)
		}
	})

	t.Run("UpdateRolePermissions deduplicates permission IDs", func(t *testing.T) {
		err := uc.UpdateRolePermissions(context.Background(), 4, iam_dto.AssignPermissionsRequest{
			PermissionIDs: []int{11, 12, 11, 0, -1, 15},
		}, 1, "127.0.0.1", "Test")
		if err != nil {
			t.Fatalf("UpdateRolePermissions failed: %v", err)
		}
		if !reflect.DeepEqual(repo.insertedPerms, []int{11, 12, 15}) {
			t.Errorf("expected deduplicated permission IDs [11, 12, 15], got %v", repo.insertedPerms)
		}
	})
}
