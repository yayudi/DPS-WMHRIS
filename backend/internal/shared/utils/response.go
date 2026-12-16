package utils

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/go-playground/validator/v10"

	"github.com/dps-wmhris/backend/internal/shared/apperror"
	"github.com/dps-wmhris/backend/internal/shared/database"
	"github.com/dps-wmhris/backend/internal/shared/i18n"
)

// extractContextAndLocale extracts context.Context and resolved locale from gin.Context.
func extractContextAndLocale(c *gin.Context) (context.Context, string) {
	locale := c.GetString(i18n.GinLocaleKey)
	var ctx context.Context
	if c.Request != nil {
		ctx = c.Request.Context()
		if locale == "" {
			locale = i18n.GetLocaleFromContext(ctx)
		}
	} else {
		ctx = context.Background()
	}
	if locale == "" {
		locale = i18n.DefaultLocale
	}
	return ctx, locale
}

// SuccessResponse mengirimkan respons JSON standar untuk operasi yang berhasil.
// Mendukung penerjemahan otomatis jika message berupa key kamus (e.g. "common.status.success").
func SuccessResponse(c *gin.Context, statusCode int, message string, data any) {
	ctx, locale := extractContextAndLocale(c)
	resolvedMsg := message
	if i18n.IsKeyFormat(message) {
		resolvedMsg = i18n.TranslateByLocale(ctx, locale, message)
	}
	response := gin.H{
		"success": true,
		"message": resolvedMsg,
	}
	if data != nil {
		response["data"] = data
	}
	c.JSON(statusCode, response)
}

// LocalizedSuccess mengirimkan respons JSON sukses dengan key terjemahan dan parameter dinamis.
func LocalizedSuccess(c *gin.Context, statusCode int, i18nKey string, params map[string]any, data any) {
	ctx, locale := extractContextAndLocale(c)
	msg := i18n.TranslateByLocale(ctx, locale, i18nKey, params)
	response := gin.H{
		"success": true,
		"message": msg,
	}
	if data != nil {
		response["data"] = data
	}
	c.JSON(statusCode, response)
}

// JobCreatedResponse mengirimkan respons JSON terstandar untuk pembuatan background job (import/export)
// yang kompatibel dengan seluruh variasi pembacaan di frontend (top-level jobId, data.jobId, dan data.job_id).
func JobCreatedResponse(c *gin.Context, statusCode int, message string, jobID int) {
	ctx, locale := extractContextAndLocale(c)
	resolvedMsg := message
	if i18n.IsKeyFormat(message) {
		resolvedMsg = i18n.TranslateByLocale(ctx, locale, message)
	}
	c.JSON(statusCode, gin.H{
		"success": true,
		"message": resolvedMsg,
		"jobId":   jobID,
		"data": gin.H{
			"jobId":  jobID,
			"job_id": jobID,
		},
	})
}

// ErrorResponse mengirimkan respons JSON standar untuk operasi yang gagal.
// Mendukung resolusi otomatis ke kamus "errors.*" jika locale aktif bukan default (id-ID).
func ErrorResponse(c *gin.Context, statusCode int, message string, errorCode string) {
	ctx, locale := extractContextAndLocale(c)
	resolvedMsg := i18n.TranslateErrorCode(ctx, locale, errorCode, message)

	c.JSON(statusCode, gin.H{
		"success":    false,
		"message":    resolvedMsg,
		"error_code": errorCode,
	})
}

// LocalizedError mengirimkan respons error dengan key terjemahan custom dan interpolasi parameter dinamis.
func LocalizedError(c *gin.Context, statusCode int, i18nKey string, params map[string]any, errorCode string) {
	ctx, locale := extractContextAndLocale(c)
	msg := i18n.TranslateByLocale(ctx, locale, i18nKey, params)

	c.JSON(statusCode, gin.H{
		"success":    false,
		"message":    msg,
		"error_code": errorCode,
	})
}

// localizedValidationError writes a 400 VALIDATION_ERROR response using i18nKey when registered,
// falling back to ErrorResponse with fallbackID when the dictionary hook has no matching entry.
func localizedValidationError(c *gin.Context, i18nKey string, params map[string]any, fallbackID string) {
	ctx, locale := extractContextAndLocale(c)
	msg := i18n.TranslateByLocale(ctx, locale, i18nKey, params)
	if msg != i18nKey {
		c.JSON(http.StatusBadRequest, gin.H{
			"success":    false,
			"message":    msg,
			"error_code": "VALIDATION_ERROR",
		})
		return
	}
	ErrorResponse(c, http.StatusBadRequest, fallbackID, "VALIDATION_ERROR")
}

// formatBindingErrorDetail translates go-playground validator.ValidationErrors into localized field-level
// messages using the locale stored in ctx, falling back to err.Error() for syntax or type-binding errors.
func formatBindingErrorDetail(ctx context.Context, err error) string {
	var valErrs validator.ValidationErrors
	if !errors.As(err, &valErrs) || len(valErrs) == 0 {
		return err.Error()
	}

	parts := make([]string, 0, len(valErrs))
	for _, fe := range valErrs {
		parts = append(parts, formatFieldValidationError(ctx, fe))
	}
	return strings.Join(parts, "; ")
}

func formatFieldValidationError(ctx context.Context, fe validator.FieldError) string {
	param := fe.Param()
	if fe.Tag() == "oneof" {
		param = strings.Join(strings.Fields(param), ", ")
	}
	params := map[string]any{
		"field": fe.Field(),
		"param": param,
		"tag":   fe.Tag(),
	}

	switch fe.Tag() {
	case "required":
		return i18n.TFallback(ctx, "errors.validation_tag_required", "Field '{field}' wajib diisi", params)
	case "min":
		return i18n.TFallback(ctx, "errors.validation_tag_min", "Field '{field}' minimal {param}", params)
	case "max":
		return i18n.TFallback(ctx, "errors.validation_tag_max", "Field '{field}' maksimal {param}", params)
	case "oneof":
		return i18n.TFallback(ctx, "errors.validation_tag_oneof", "Field '{field}' harus salah satu dari: {param}", params)
	case "email":
		return i18n.TFallback(ctx, "errors.validation_tag_email", "Field '{field}' harus berupa alamat email yang valid", params)
	case "gt":
		return i18n.TFallback(ctx, "errors.validation_tag_gt", "Field '{field}' harus lebih besar dari {param}", params)
	case "gte":
		return i18n.TFallback(ctx, "errors.validation_tag_gte", "Field '{field}' harus lebih besar atau sama dengan {param}", params)
	case "lte":
		return i18n.TFallback(ctx, "errors.validation_tag_lte", "Field '{field}' harus kurang dari atau sama dengan {param}", params)
	case "len":
		return i18n.TFallback(ctx, "errors.validation_tag_len", "Field '{field}' harus memiliki panjang tepat {param}", params)
	case "datetime":
		return i18n.TFallback(ctx, "errors.validation_tag_datetime", "Field '{field}' harus sesuai format tanggal {param}", params)
	default:
		return i18n.TFallback(ctx, "errors.validation_tag_default", "Field '{field}' tidak memenuhi aturan '{tag}'", params)
	}
}

// BindAndValidate binds a JSON request body to T and writes a localized 400 validation response on failure.
func BindAndValidate[T any](c *gin.Context) (*T, bool) {
	var req T
	if err := c.ShouldBindJSON(&req); err != nil {
		ctx, locale := extractContextAndLocale(c)
		detail := formatBindingErrorDetail(i18n.WithLocale(ctx, locale), err)
		localizedValidationError(
			c,
			"errors.invalid_input_format",
			map[string]any{"detail": detail},
			fmt.Sprintf("Format input tidak valid: %s", detail),
		)
		return nil, false
	}
	return &req, true
}

// BindQueryAndValidate binds URL query parameters to T and writes a localized 400 validation response on failure.
func BindQueryAndValidate[T any](c *gin.Context) (*T, bool) {
	var req T
	if err := c.ShouldBindQuery(&req); err != nil {
		ctx, locale := extractContextAndLocale(c)
		detail := formatBindingErrorDetail(i18n.WithLocale(ctx, locale), err)
		localizedValidationError(
			c,
			"errors.invalid_query_param",
			map[string]any{"detail": detail},
			fmt.Sprintf("Parameter tidak valid: %s", detail),
		)
		return nil, false
	}
	return &req, true
}

// SuccessDataResponse mengirimkan respons JSON sukses tanpa pesan (hanya data).
func SuccessDataResponse(c *gin.Context, statusCode int, data any) {
	c.JSON(statusCode, gin.H{
		"success": true,
		"data":    data,
	})
}

// RawResponse mengirimkan respons data mentah (tanpa pembungkus standar).
func RawResponse(c *gin.Context, statusCode int, data any) {
	c.JSON(statusCode, data)
}

func PaginatedResponse(c *gin.Context, statusCode int, data any, page int, limit int, total int, totalPages int) {
	c.JSON(statusCode, gin.H{
		"success": true,
		"data":    data,
		"pagination": gin.H{
			"page":        page,
			"limit":       limit,
			"total":       total,
			"total_pages": totalPages,
		},
	})
}

// ParseIntParam parses an integer URL path parameter and writes a localized 400 response preserving paramName on error.
func ParseIntParam(c *gin.Context, paramName string) (int, bool) {
	valStr := c.Param(paramName)
	if valStr == "" {
		localizedValidationError(
			c,
			"errors.param_required",
			map[string]any{"param": paramName},
			fmt.Sprintf("Parameter '%s' wajib diisi", paramName),
		)
		return 0, false
	}
	val, err := strconv.Atoi(valStr)
	if err != nil {
		localizedValidationError(
			c,
			"errors.param_invalid_int",
			map[string]any{"param": paramName},
			fmt.Sprintf("Parameter '%s' harus berupa angka bulat valid", paramName),
		)
		return 0, false
	}
	return val, true
}

// ParsePagination membaca query parameter page dan limit dengan fallback default values serta batas atas aman (max 500).
func ParsePagination(c *gin.Context, defaultLimit int) (int, int) {
	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	if page < 1 {
		page = 1
	}

	const maxPageLimit = 500
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", strconv.Itoa(defaultLimit)))
	if limit < 1 || limit > maxPageLimit {
		limit = defaultLimit
	}
	return page, limit
}

// ContextUserIDKey represents the context key used by auth middleware for authenticated user ID.
const ContextUserIDKey = "user_id"

// RequireUserID extracts the authenticated user ID from gin.Context and writes a localized 401 response if missing or zero.
func RequireUserID(c *gin.Context) (int, bool) {
	val, exists := c.Get(ContextUserIDKey)
	if !exists {
		LocalizedError(c, http.StatusUnauthorized, "errors.unauthorized", nil, "UNAUTHORIZED")
		return 0, false
	}
	var userID int
	switch v := val.(type) {
	case int:
		userID = v
	case float64:
		userID = int(v)
	default:
		userID = 0
	}
	if userID == 0 {
		LocalizedError(c, http.StatusUnauthorized, "errors.unauthorized", nil, "UNAUTHORIZED")
		return 0, false
	}
	return userID, true
}

func mapCodeToHTTPStatus(code string) int {
	switch strings.ToUpper(strings.TrimSpace(code)) {
	case "NOT_FOUND":
		return http.StatusNotFound
	case "CONFLICT":
		return http.StatusConflict
	case "FORBIDDEN":
		return http.StatusForbidden
	case "UNAUTHORIZED":
		return http.StatusUnauthorized
	case "RATE_LIMIT_EXCEEDED":
		return http.StatusTooManyRequests
	case "VALIDATION_ERROR", "BAD_REQUEST", "INVALID_REFERENCE", "DELETE_FAILED", "CREATE_FAILED", "UPDATE_FAILED", "INVALID_ID", "INVALID_PRODUCT_ID", "INVALID_LOCATION_ID", "INVALID_SLOT_ID", "INVALID_REQUEST", "INVALID_REFERENCE_ID":
		return http.StatusBadRequest
	default:
		return http.StatusInternalServerError
	}
}

// FormatLocalizedError translates structured *apperror.AppError messages using the locale stored in ctx,
// falling back to FallbackID (or err.Error()) when lookup misses or err is not an AppError.
func FormatLocalizedError(ctx context.Context, err error) string {
	return formatLocalizedErrorByLocale(ctx, i18n.GetLocaleFromContext(ctx), err)
}

func formatLocalizedErrorByLocale(ctx context.Context, locale string, err error) string {
	if err == nil {
		return ""
	}
	var appErr *apperror.AppError
	if errors.As(err, &appErr) {
		if appErr.I18nKey != "" {
			msg := i18n.TranslateByLocale(ctx, locale, appErr.I18nKey, appErr.Params)
			if msg == appErr.I18nKey && appErr.FallbackID != "" {
				return appErr.FallbackID
			}
			return msg
		}
		return appErr.Error()
	}
	return err.Error()
}

// HandleDomainError maps domain & database errors to standard HTTP JSON error responses.
func HandleDomainError(c *gin.Context, err error) {
	if err == nil {
		return
	}

	var appErr *apperror.AppError
	if errors.As(err, &appErr) {
		status := appErr.HTTPStatus
		if status == 0 {
			status = mapCodeToHTTPStatus(appErr.Code)
		}
		ctx, locale := extractContextAndLocale(c)
		msg := formatLocalizedErrorByLocale(ctx, locale, appErr)
		c.JSON(status, gin.H{
			"success":    false,
			"message":    msg,
			"error_code": appErr.Code,
		})
		return
	}

	errStr := err.Error()
	errLower := strings.ToLower(errStr)

	if database.IsDuplicateKey(err) || strings.Contains(errLower, "1062") || strings.Contains(errLower, "duplicate") {
		LocalizedError(c, http.StatusConflict, "errors.conflict", nil, "CONFLICT")
		return
	}

	if database.IsForeignKeyViolation(err) || strings.Contains(errLower, "1452") || strings.Contains(errLower, "foreign key") {
		LocalizedError(c, http.StatusBadRequest, "errors.invalid_reference", nil, "INVALID_REFERENCE")
		return
	}

	if errors.Is(err, sql.ErrNoRows) || strings.Contains(errLower, "tidak ditemukan") || strings.Contains(errLower, "not found") {
		LocalizedError(c, http.StatusNotFound, "errors.not_found", nil, "NOT_FOUND")
		return
	}

	if strings.Contains(errLower, "tidak bisa menghapus") || strings.Contains(errLower, "cannot delete") {
		LocalizedError(c, http.StatusBadRequest, "errors.delete_failed", nil, "DELETE_FAILED")
		return
	}

	LocalizedError(c, http.StatusInternalServerError, "errors.internal_error", nil, "INTERNAL_ERROR")
}
