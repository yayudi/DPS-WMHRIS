package usecase

import (
	"context"
	"errors"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"
	_ "time/tzdata"

	iam_dto "github.com/dps-wmhris/backend/internal/modules/iam/application/dto"
	"github.com/dps-wmhris/backend/internal/modules/iam/domain"
	"github.com/dps-wmhris/backend/internal/modules/iam/port"
	"github.com/dps-wmhris/backend/internal/shared/apperror"
	"github.com/dps-wmhris/backend/internal/shared/config"
	"github.com/dps-wmhris/backend/internal/shared/database"
	"github.com/dps-wmhris/backend/internal/shared/eventbus"
	"github.com/dps-wmhris/backend/internal/shared/i18n"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"
)

const authTokenTTL = 24 * time.Hour

type userServiceImpl struct {
	txManager             database.TransactionManager
	userRepo              port.UserRepository
	userPrefRepo          port.UserPreferenceRepository
	eventBus              eventbus.EventBus
	firebaseTokenProvider port.FirebaseTokenProvider
	sessionManager        port.TokenSessionManager
}

// NewUserUseCase constructs a UserUseCase implementation for authentication, profile, and preferences.
func NewUserUseCase(
	txManager database.TransactionManager,
	userRepo port.UserRepository,
	userPrefRepo port.UserPreferenceRepository,
	eventBus eventbus.EventBus,
	firebaseTokenProvider port.FirebaseTokenProvider,
	sessionManager port.TokenSessionManager,
) port.UserUseCase {
	return &userServiceImpl{
		txManager:             txManager,
		userRepo:              userRepo,
		userPrefRepo:          userPrefRepo,
		eventBus:              eventBus,
		firebaseTokenProvider: firebaseTokenProvider,
		sessionManager:        sessionManager,
	}
}

func toPreferenceDTO(pref *domain.UserPreference) *iam_dto.UserPreferenceDTO {
	if pref == nil {
		return nil
	}
	return &iam_dto.UserPreferenceDTO{
		UserID:     pref.UserID,
		Locale:     pref.Locale,
		Theme:      pref.Theme,
		Timezone:   pref.Timezone,
		DateFormat: pref.DateFormat,
		UpdatedAt:  pref.UpdatedAt,
	}
}

func (s *userServiceImpl) resolveUserPreference(ctx context.Context, userID int) (*domain.UserPreference, error) {
	if s.userPrefRepo == nil {
		return domain.NewDefaultUserPreference(userID), nil
	}
	pref, err := s.userPrefRepo.GetByUserID(ctx, userID)
	if err != nil {
		return nil, err
	}
	if pref == nil {
		return domain.NewDefaultUserPreference(userID), nil
	}
	return pref, nil
}

func (s *userServiceImpl) resolveUserPreferenceOrDefault(ctx context.Context, userID int) *domain.UserPreference {
	pref, err := s.resolveUserPreference(ctx, userID)
	if err != nil || pref == nil {
		return domain.NewDefaultUserPreference(userID)
	}
	return pref
}

func effectiveTokenVersion(version int) int {
	if version <= 0 {
		return 1
	}
	return version
}

func (s *userServiceImpl) mintAuthToken(user *domain.User, role string, locale string) (string, error) {
	now := time.Now()
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"jti":      uuid.NewString(),
		"tv":       effectiveTokenVersion(user.TokenVersion),
		"iat":      now.Unix(),
		"id":       user.ID,
		"user_id":  user.ID,
		"username": user.Username,
		"role_id":  user.RoleID,
		"role":     role,
		"locale":   locale,
		"exp":      now.Add(authTokenTTL).Unix(),
	})

	return token.SignedString([]byte(config.AppConfig.JWTSecret))
}

func (s *userServiceImpl) Login(ctx context.Context, req iam_dto.LoginRequest) (*iam_dto.LoginResponse, error) {
	user, err := s.userRepo.FindByUsername(ctx, req.Username)
	if err != nil || user == nil {
		return nil, apperror.Unauthorized("auth.login.invalid_credentials", "username atau password salah")
	}

	if !user.IsActive {
		return nil, apperror.Forbidden("auth.login.account_inactive", "akun tidak aktif")
	}

	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(req.Password)); err != nil {
		return nil, apperror.Unauthorized("auth.login.invalid_credentials", "username atau password salah")
	}

	role, permissions, _ := s.userRepo.GetRoleAndPermissions(ctx, user.RoleID)

	pref := s.resolveUserPreferenceOrDefault(ctx, user.ID)
	prefDTO := toPreferenceDTO(pref)
	locale := pref.Locale

	tokenString, err := s.mintAuthToken(user, role, locale)
	if err != nil {
		return nil, apperror.Internal("auth.login.auth_failed", "gagal memproses autentikasi", err)
	}

	return &iam_dto.LoginResponse{
		Token: tokenString,
		UserInfo: iam_dto.UserProfile{
			ID:          user.ID,
			Username:    user.Username,
			Nickname:    user.Nickname,
			RoleID:      user.RoleID,
			Permissions: permissions,
			Preferences: prefDTO,
		},
	}, nil
}

// Logout verifies the caller's signed JWT and revokes its jti until expiration.
// Missing, malformed, or already-expired tokens are treated as idempotent no-ops.
func (s *userServiceImpl) Logout(ctx context.Context, rawToken string) error {
	rawToken = strings.TrimSpace(rawToken)
	if rawToken == "" || s.sessionManager == nil {
		return nil
	}

	token, err := jwt.Parse(rawToken, func(token *jwt.Token) (any, error) {
		if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, jwt.ErrSignatureInvalid
		}
		return []byte(config.AppConfig.JWTSecret), nil
	})
	if err != nil || !token.Valid {
		return nil
	}

	claims, ok := token.Claims.(jwt.MapClaims)
	if !ok {
		return nil
	}

	jti, _ := claims["jti"].(string)
	jti = strings.TrimSpace(jti)
	if jti == "" {
		return nil
	}

	var userID int
	switch v := claims["user_id"].(type) {
	case float64:
		userID = int(v)
	case int:
		userID = v
	}
	if userID <= 0 {
		return nil
	}

	expTime, err := claims.GetExpirationTime()
	if err != nil || expTime == nil || !expTime.Time.After(time.Now()) {
		return nil
	}

	return s.sessionManager.RevokeToken(ctx, jti, userID, expTime.Time)
}

// IssueFirebaseToken mints a short-lived Firebase Custom Auth token scoped to the authenticated user's ID and role.
func (s *userServiceImpl) IssueFirebaseToken(ctx context.Context, userID int) (*iam_dto.FirebaseTokenResponse, error) {
	if userID <= 0 {
		return nil, apperror.Unauthorized("errors.unauthorized", "sesi tidak valid")
	}

	user, err := s.userRepo.FindByID(ctx, userID)
	if err != nil || user == nil {
		return nil, apperror.Unauthorized("errors.unauthorized", "akun tidak ditemukan atau tidak aktif")
	}

	if !user.IsActive {
		return nil, apperror.Forbidden("auth.login.account_inactive", "akun tidak aktif")
	}

	if s.firebaseTokenProvider == nil {
		return nil, apperror.New("FIREBASE_UNAVAILABLE", "errors.service_unavailable", "Layanan real-time Firebase tidak tersedia", http.StatusServiceUnavailable)
	}

	uid := strconv.Itoa(user.ID)
	claims := map[string]any{
		"role_id":  user.RoleID,
		"is_admin": user.RoleID == domain.SuperAdminRoleID,
	}

	token, err := s.firebaseTokenProvider.CreateCustomToken(ctx, uid, claims)
	if err != nil {
		if errors.Is(err, domain.ErrFirebaseAuthUnavailable) {
			return nil, apperror.New("FIREBASE_UNAVAILABLE", "errors.service_unavailable", "Layanan real-time Firebase tidak tersedia", http.StatusServiceUnavailable)
		}
		return nil, apperror.Internal("auth.firebase.token_failed", "gagal membuat token autentikasi real-time", err)
	}

	return &iam_dto.FirebaseTokenResponse{Token: token}, nil
}

func (s *userServiceImpl) GetProfile(ctx context.Context, userID int) (*iam_dto.UserProfile, error) {
	user, err := s.userRepo.FindByID(ctx, userID)
	if err != nil || user == nil {
		return nil, apperror.NotFound("settings.user.user_not_found", "user tidak ditemukan")
	}

	_, permissions, _ := s.userRepo.GetRoleAndPermissions(ctx, user.RoleID)
	pref := s.resolveUserPreferenceOrDefault(ctx, userID)

	return &iam_dto.UserProfile{
		ID:          user.ID,
		Username:    user.Username,
		Nickname:    user.Nickname,
		RoleID:      user.RoleID,
		Permissions: permissions,
		Preferences: toPreferenceDTO(pref),
	}, nil
}

func (s *userServiceImpl) UpdateProfile(ctx context.Context, userID int, req iam_dto.UpdateProfileRequest, ip, userAgent string) (*iam_dto.UserProfile, error) {
	user, err := s.userRepo.FindByID(ctx, userID)
	if err != nil || user == nil {
		return nil, apperror.NotFound("settings.user.user_not_found", "user tidak ditemukan")
	}

	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(req.CurrentPassword)); err != nil {
		return nil, apperror.Validation("auth.profile.wrong_current_password", "password saat ini salah")
	}

	var hashedNewPassword *string
	if req.NewPassword != nil && *req.NewPassword != "" {
		hash, err := bcrypt.GenerateFromPassword([]byte(*req.NewPassword), bcrypt.DefaultCost)
		if err != nil {
			return nil, apperror.Internal("auth.profile.hash_password_failed", "gagal memproses password baru", err)
		}
		hashStr := string(hash)
		hashedNewPassword = &hashStr
	}

	if err := s.userRepo.UpdateProfile(ctx, userID, req.Nickname, hashedNewPassword); err != nil {
		return nil, apperror.Internal("auth.profile.update_failed", "gagal memperbarui profil", err)
	}
	if hashedNewPassword != nil && s.sessionManager != nil {
		s.sessionManager.InvalidateUserSession(userID)
	}

	updatedUser, err := s.userRepo.FindByID(ctx, userID)
	if err != nil || updatedUser == nil {
		return nil, apperror.Internal("auth.profile.fetch_failed", "gagal mengambil data profil terbaru", err)
	}

	changes := map[string]any{
		"note": "Self Profile Update",
		"updates": map[string]any{
			"nickname":        req.Nickname,
			"passwordChanged": hashedNewPassword != nil,
		},
	}
	if errLog := eventbus.PublishAuditLog(ctx, s.eventBus, eventbus.AuditLogInput{
		UserID:     userID,
		Action:     "UPDATE",
		TargetType: "USER",
		TargetID:   strconv.Itoa(userID),
		Changes:    changes,
		IP:         ip,
		UserAgent:  userAgent,
	}); errLog != nil {
		log.Printf("Failed to save system log: %v", errLog)
	}

	role, permissions, _ := s.userRepo.GetRoleAndPermissions(ctx, updatedUser.RoleID)
	pref := s.resolveUserPreferenceOrDefault(ctx, userID)

	var newToken string
	if hashedNewPassword != nil {
		tok, err := s.mintAuthToken(updatedUser, role, pref.Locale)
		if err != nil {
			return nil, apperror.Internal("auth.login.auth_failed", "gagal memproses autentikasi", err)
		}
		newToken = tok
	}

	return &iam_dto.UserProfile{
		ID:          updatedUser.ID,
		Username:    updatedUser.Username,
		Nickname:    updatedUser.Nickname,
		RoleID:      updatedUser.RoleID,
		Permissions: permissions,
		Preferences: toPreferenceDTO(pref),
		NewToken:    newToken,
	}, nil
}

func (s *userServiceImpl) GetMyLocations(ctx context.Context, userID int) ([]iam_dto.UserLocationResponse, error) {
	return s.userRepo.GetUserLocations(ctx, userID)
}

func (s *userServiceImpl) GetPreferences(ctx context.Context, userID int) (*iam_dto.UserPreferenceDTO, error) {
	pref, err := s.resolveUserPreference(ctx, userID)
	if err != nil {
		return nil, err
	}
	return toPreferenceDTO(pref), nil
}

func (s *userServiceImpl) UpdatePreferences(ctx context.Context, userID int, req iam_dto.UpdatePreferenceRequest) (*iam_dto.UserPreferenceDTO, error) {
	if req.Locale != nil {
		normalized := i18n.NormalizeLocale(*req.Locale)
		if !i18n.IsValidLocale(normalized) {
			return nil, domain.ErrInvalidPreferenceLocale
		}
	}

	if req.Timezone != nil {
		tz := strings.TrimSpace(*req.Timezone)
		if _, err := time.LoadLocation(tz); err != nil {
			return nil, domain.ErrInvalidPreferenceTimezone
		}
	}

	if req.DateFormat != nil {
		df := strings.TrimSpace(*req.DateFormat)
		if !domain.IsValidDateFormat(df) {
			return nil, domain.ErrInvalidPreferenceDateFormat
		}
	}

	pref, err := s.resolveUserPreference(ctx, userID)
	if err != nil {
		return nil, err
	}

	if req.Locale != nil {
		pref.Locale = i18n.NormalizeLocale(*req.Locale)
	}
	if req.Theme != nil {
		pref.Theme = *req.Theme
	}
	if req.Timezone != nil {
		pref.Timezone = strings.TrimSpace(*req.Timezone)
	}
	if req.DateFormat != nil {
		pref.DateFormat = strings.TrimSpace(*req.DateFormat)
	}

	if err := s.userPrefRepo.Upsert(ctx, pref); err != nil {
		return nil, err
	}

	return &iam_dto.UserPreferenceDTO{
		UserID:     pref.UserID,
		Locale:     pref.Locale,
		Theme:      pref.Theme,
		Timezone:   pref.Timezone,
		DateFormat: pref.DateFormat,
		UpdatedAt:  time.Now(),
	}, nil
}
