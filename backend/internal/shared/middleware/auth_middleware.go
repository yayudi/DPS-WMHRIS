package middleware

import (
	"context"
	"log"
	"net/http"
	"strings"

	"github.com/dps-wmhris/backend/internal/shared/config"
	"github.com/dps-wmhris/backend/internal/shared/utils"
	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

// TokenSessionValidator verifies per-token revocation (jti denylist) and user session state
// (is_active and token_version) for incoming JWTs.
type TokenSessionValidator interface {
	IsTokenRevoked(ctx context.Context, jti string) (bool, error)
	ValidateUserSession(ctx context.Context, userID int, tokenVersion int) (bool, error)
}

// Gin context key constants for authenticated user data.
const (
	ContextUserIDKey   = utils.ContextUserIDKey
	ContextUsernameKey = "username"
	ContextRoleIDKey   = "role_id"
)

// GetUserID extracts the authenticated user ID from gin.Context.
func GetUserID(c *gin.Context) int {
	val, exists := c.Get(ContextUserIDKey)
	if !exists {
		return 0
	}
	switch v := val.(type) {
	case int:
		return v
	case float64:
		return int(v)
	default:
		return 0
	}
}

// GetRoleID extracts the authenticated role ID from gin.Context.
func GetRoleID(c *gin.Context) int {
	val, exists := c.Get(ContextRoleIDKey)
	if !exists {
		return 0
	}
	switch v := val.(type) {
	case int:
		return v
	case float64:
		return int(v)
	default:
		return 0
	}
}

// GetUsername extracts the authenticated username from gin.Context.
func GetUsername(c *gin.Context) string {
	val, exists := c.Get(ContextUsernameKey)
	if !exists {
		return ""
	}
	if s, ok := val.(string); ok {
		return s
	}
	return ""
}

// AuthMiddleware validates the caller's JWT from the Authorization Bearer header or token cookie,
// optionally verifies per-token revocation (jti) and user session state (is_active, token_version)
// via TokenSessionValidator, populates user identity claims into gin.Context, and rejects
// unauthenticated requests with 401.
func AuthMiddleware(validators ...TokenSessionValidator) gin.HandlerFunc {
	var validator TokenSessionValidator
	for _, v := range validators {
		if v != nil {
			validator = v
			break
		}
	}

	return func(c *gin.Context) {
		authHeader := c.GetHeader("Authorization")
		var tokenString string

		if authHeader != "" && strings.HasPrefix(authHeader, "Bearer ") {
			tokenString = strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
		} else {
			cookieToken, err := c.Cookie("token")
			if err == nil && cookieToken != "" {
				tokenString = strings.TrimSpace(cookieToken)
			}
		}

		if tokenString == "" {
			log.Printf("[AUTH] Missing or invalid token header/cookie")
			utils.LocalizedError(c, http.StatusUnauthorized, "errors.unauthorized", nil, "UNAUTHORIZED")
			c.Abort()
			return
		}

		token, err := jwt.Parse(tokenString, func(token *jwt.Token) (any, error) {
			if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
				return nil, jwt.ErrSignatureInvalid
			}
			return []byte(config.AppConfig.JWTSecret), nil
		})

		if err != nil || !token.Valid {
			log.Printf("[AUTH] Token validation failed: %v", err)
			utils.LocalizedError(c, http.StatusUnauthorized, "errors.unauthorized", nil, "UNAUTHORIZED")
			c.Abort()
			return
		}

		claims, ok := token.Claims.(jwt.MapClaims)
		if !ok {
			log.Printf("[AUTH] Failed to parse JWT claims")
			utils.LocalizedError(c, http.StatusUnauthorized, "errors.unauthorized", nil, "UNAUTHORIZED")
			c.Abort()
			return
		}

		var userID int
		if v, ok := claims["user_id"].(float64); ok {
			userID = int(v)
		} else if v, ok := claims["user_id"].(int); ok {
			userID = v
		}
		if userID <= 0 {
			log.Printf("[AUTH] Rejecting token with invalid or missing user_id claim")
			utils.LocalizedError(c, http.StatusUnauthorized, "errors.unauthorized", nil, "UNAUTHORIZED")
			c.Abort()
			return
		}

		if validator != nil {
			jti, _ := claims["jti"].(string)
			jti = strings.TrimSpace(jti)

			var tokenVersion int
			if v, ok := claims["tv"].(float64); ok {
				tokenVersion = int(v)
			} else if v, ok := claims["tv"].(int); ok {
				tokenVersion = v
			}

			if jti == "" || tokenVersion <= 0 {
				log.Printf("[AUTH] Rejecting token missing required jti or tv claim for user_id=%d", userID)
				utils.LocalizedError(c, http.StatusUnauthorized, "errors.unauthorized", nil, "UNAUTHORIZED")
				c.Abort()
				return
			}

			reqCtx := context.Background()
			if c.Request != nil {
				reqCtx = c.Request.Context()
			}

			revoked, err := validator.IsTokenRevoked(reqCtx, jti)
			if err != nil {
				log.Printf("[AUTH] Token revocation check failed for user_id=%d: %v", userID, err)
				utils.LocalizedError(c, http.StatusUnauthorized, "errors.unauthorized", nil, "UNAUTHORIZED")
				c.Abort()
				return
			}
			if revoked {
				log.Printf("[AUTH] Rejecting revoked token jti=%s for user_id=%d", jti, userID)
				utils.LocalizedError(c, http.StatusUnauthorized, "errors.unauthorized", nil, "UNAUTHORIZED")
				c.Abort()
				return
			}

			validSession, err := validator.ValidateUserSession(reqCtx, userID, tokenVersion)
			if err != nil {
				log.Printf("[AUTH] User session validation failed for user_id=%d: %v", userID, err)
				utils.LocalizedError(c, http.StatusUnauthorized, "errors.unauthorized", nil, "UNAUTHORIZED")
				c.Abort()
				return
			}
			if !validSession {
				log.Printf("[AUTH] Rejecting invalidated or inactive session for user_id=%d (tv=%d)", userID, tokenVersion)
				utils.LocalizedError(c, http.StatusUnauthorized, "errors.unauthorized", nil, "UNAUTHORIZED")
				c.Abort()
				return
			}
		}

		var roleID int
		if v, ok := claims["role_id"].(float64); ok {
			roleID = int(v)
		} else if v, ok := claims["role_id"].(int); ok {
			roleID = v
		}

		c.Set(ContextUserIDKey, userID)
		if username, ok := claims["username"].(string); ok {
			c.Set(ContextUsernameKey, username)
		}
		c.Set(ContextRoleIDKey, roleID)
		if loc, ok := claims["locale"].(string); ok && loc != "" {
			c.Set(GinJWTLocaleKey, loc)
			ApplyResolvedLocale(c)
		}

		c.Next()
	}
}
