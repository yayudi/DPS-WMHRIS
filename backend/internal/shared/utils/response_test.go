package utils

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"

	"github.com/dps-wmhris/backend/internal/shared/apperror"
	"github.com/dps-wmhris/backend/internal/shared/i18n"
)

func TestParseIntParam(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name       string
		paramName  string
		paramVal   string
		expectVal  int
		expectOk   bool
		expectCode int
	}{
		{
			name:       "Valid integer param",
			paramName:  "id",
			paramVal:   "123",
			expectVal:  123,
			expectOk:   true,
			expectCode: http.StatusOK,
		},
		{
			name:       "Non-numeric param",
			paramName:  "id",
			paramVal:   "abc",
			expectVal:  0,
			expectOk:   false,
			expectCode: http.StatusBadRequest,
		},
		{
			name:       "Empty param",
			paramName:  "id",
			paramVal:   "",
			expectVal:  0,
			expectOk:   false,
			expectCode: http.StatusBadRequest,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)
			if tt.paramVal != "" {
				c.Params = gin.Params{{Key: tt.paramName, Value: tt.paramVal}}
			}

			val, ok := ParseIntParam(c, tt.paramName)
			if ok != tt.expectOk {
				t.Errorf("ParseIntParam() ok = %v, want %v", ok, tt.expectOk)
			}
			if val != tt.expectVal {
				t.Errorf("ParseIntParam() val = %v, want %v", val, tt.expectVal)
			}
			if !tt.expectOk && w.Code != tt.expectCode {
				t.Errorf("ParseIntParam() status code = %v, want %v", w.Code, tt.expectCode)
			}
		})
	}
}

func TestRequireUserID(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name       string
		setupCtx   func(c *gin.Context)
		expectID   int
		expectOk   bool
		expectCode int
	}{
		{
			name: "Valid integer user ID",
			setupCtx: func(c *gin.Context) {
				c.Set(ContextUserIDKey, 42)
			},
			expectID:   42,
			expectOk:   true,
			expectCode: http.StatusOK,
		},
		{
			name: "Valid float64 user ID",
			setupCtx: func(c *gin.Context) {
				c.Set(ContextUserIDKey, float64(99))
			},
			expectID:   99,
			expectOk:   true,
			expectCode: http.StatusOK,
		},
		{
			name: "Zero user ID",
			setupCtx: func(c *gin.Context) {
				c.Set(ContextUserIDKey, 0)
			},
			expectID:   0,
			expectOk:   false,
			expectCode: http.StatusUnauthorized,
		},
		{
			name:       "Missing user ID",
			setupCtx:   func(c *gin.Context) {},
			expectID:   0,
			expectOk:   false,
			expectCode: http.StatusUnauthorized,
		},
		{
			name: "Non-numeric user ID",
			setupCtx: func(c *gin.Context) {
				c.Set(ContextUserIDKey, "not-an-id")
			},
			expectID:   0,
			expectOk:   false,
			expectCode: http.StatusUnauthorized,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)
			tt.setupCtx(c)

			id, ok := RequireUserID(c)
			if ok != tt.expectOk {
				t.Errorf("RequireUserID() ok = %v, want %v", ok, tt.expectOk)
			}
			if id != tt.expectID {
				t.Errorf("RequireUserID() id = %v, want %v", id, tt.expectID)
			}
			if !tt.expectOk && w.Code != tt.expectCode {
				t.Errorf("RequireUserID() status code = %v, want %v", w.Code, tt.expectCode)
			}
		})
	}
}

func TestParsePagination(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name         string
		queryString  string
		defaultLimit int
		expectPage   int
		expectLimit  int
	}{
		{
			name:         "Default values when empty",
			queryString:  "",
			defaultLimit: 20,
			expectPage:   1,
			expectLimit:  20,
		},
		{
			name:         "Explicit page and limit",
			queryString:  "?page=3&limit=50",
			defaultLimit: 10,
			expectPage:   3,
			expectLimit:  50,
		},
		{
			name:         "Invalid values fallback to defaults",
			queryString:  "?page=-1&limit=0",
			defaultLimit: 15,
			expectPage:   1,
			expectLimit:  15,
		},
		{
			name:         "Limit exceeding upper bound (500) clamps to default",
			queryString:  "?page=1&limit=1000000",
			defaultLimit: 25,
			expectPage:   1,
			expectLimit:  25,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)
			req, _ := http.NewRequest(http.MethodGet, "/test"+tt.queryString, nil)
			c.Request = req

			page, limit := ParsePagination(c, tt.defaultLimit)
			if page != tt.expectPage {
				t.Errorf("ParsePagination() page = %v, want %v", page, tt.expectPage)
			}
			if limit != tt.expectLimit {
				t.Errorf("ParsePagination() limit = %v, want %v", limit, tt.expectLimit)
			}
		})
	}
}

func TestHandleDomainError(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name         string
		err          error
		expectCode   int
		expectCodeStr string
	}{
		{
			name:         "Duplicate key error (MySQL 1062)",
			err:          errors.New("Error 1062: Duplicate entry 'admin' for key 'users.username'"),
			expectCode:   http.StatusConflict,
			expectCodeStr: "CONFLICT",
		},
		{
			name:         "Foreign key violation (MySQL 1452)",
			err:          errors.New("Error 1452: Cannot add or update a child row: a foreign key constraint fails"),
			expectCode:   http.StatusBadRequest,
			expectCodeStr: "INVALID_REFERENCE",
		},
		{
			name:         "Record not found error",
			err:          sql.ErrNoRows,
			expectCode:   http.StatusNotFound,
			expectCodeStr: "NOT_FOUND",
		},
		{
			name:         "Domain delete self constraint",
			err:          errors.New("anda tidak bisa menghapus akun anda sendiri"),
			expectCode:   http.StatusBadRequest,
			expectCodeStr: "DELETE_FAILED",
		},
		{
			name:         "Generic internal error",
			err:          errors.New("unexpected database connection pool timeout"),
			expectCode:   http.StatusInternalServerError,
			expectCodeStr: "INTERNAL_ERROR",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)

			HandleDomainError(c, tt.err)

			if w.Code != tt.expectCode {
				t.Errorf("HandleDomainError() status = %d, want %d", w.Code, tt.expectCode)
			}
		})
	}
}

func setupI18nMockForUtils() {
	i18n.RegisterLookupHook(func(ctx context.Context, locale, key string) (string, bool) {
		if locale == "en-US" {
			switch key {
			case "errors.forbidden":
				return "Access is forbidden", true
			case "errors.validation_error":
				return "Validation failed", true
			case "inventory.stock_insufficient":
				return "Insufficient stock for {sku} (only {available} left)", true
			}
		}
		return "", false
	})
}

func TestErrorResponse_Localization(t *testing.T) {
	gin.SetMode(gin.TestMode)
	setupI18nMockForUtils()

	t.Run("Translates FORBIDDEN error code when locale is en-US", func(t *testing.T) {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Set(i18n.GinLocaleKey, "en-US")

		ErrorResponse(c, http.StatusForbidden, "Akses ditolak", "FORBIDDEN")

		if w.Code != http.StatusForbidden {
			t.Errorf("expected status %d, got %d", http.StatusForbidden, w.Code)
		}

		var resp map[string]any
		if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
			t.Fatalf("failed to parse json response: %v", err)
		}

		if resp["success"] != false {
			t.Errorf("expected success false, got %v", resp["success"])
		}
		if resp["error_code"] != "FORBIDDEN" {
			t.Errorf("expected error_code FORBIDDEN, got %v", resp["error_code"])
		}
		if resp["message"] != "Access is forbidden" {
			t.Errorf("expected translated message 'Access is forbidden', got %v", resp["message"])
		}
	})

	t.Run("Preserves original message when locale is id-ID", func(t *testing.T) {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Set(i18n.GinLocaleKey, "id-ID")

		ErrorResponse(c, http.StatusForbidden, "Akses ditolak", "FORBIDDEN")

		var resp map[string]any
		_ = json.Unmarshal(w.Body.Bytes(), &resp)

		if resp["message"] != "Akses ditolak" {
			t.Errorf("expected original message 'Akses ditolak', got %v", resp["message"])
		}
	})

	t.Run("Falls back to original message when translation key is not found in en-US", func(t *testing.T) {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Set(i18n.GinLocaleKey, "en-US")

		ErrorResponse(c, http.StatusBadRequest, "Custom unmapped business error", "CUSTOM_UNKNOWN_CODE")

		var resp map[string]any
		_ = json.Unmarshal(w.Body.Bytes(), &resp)

		if resp["message"] != "Custom unmapped business error" {
			t.Errorf("expected fallback message 'Custom unmapped business error', got %v", resp["message"])
		}
	})

	t.Run("Falls through to errors.<errorCode> when key-formatted message is unregistered", func(t *testing.T) {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Set(i18n.GinLocaleKey, "en-US")

		ErrorResponse(c, http.StatusBadRequest, "settings.media.unregistered_key", "VALIDATION_ERROR")

		var resp map[string]any
		_ = json.Unmarshal(w.Body.Bytes(), &resp)

		if resp["message"] != "Validation failed" {
			t.Errorf("expected errors.validation_error fallback 'Validation failed', got %v", resp["message"])
		}
	})
}

func TestLocalizedError(t *testing.T) {
	gin.SetMode(gin.TestMode)
	setupI18nMockForUtils()

	t.Run("Interpolates parameters correctly with en-US locale", func(t *testing.T) {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Set(i18n.GinLocaleKey, "en-US")

		LocalizedError(c, http.StatusBadRequest, "inventory.stock_insufficient", map[string]any{
			"sku":       "SKU-999",
			"available": 3,
		}, "STOCK_INSUFFICIENT")

		var resp map[string]any
		if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
			t.Fatalf("failed to parse json response: %v", err)
		}

		expected := "Insufficient stock for SKU-999 (only 3 left)"
		if resp["message"] != expected {
			t.Errorf("expected message %q, got %q", expected, resp["message"])
		}
		if resp["error_code"] != "STOCK_INSUFFICIENT" {
			t.Errorf("expected error_code STOCK_INSUFFICIENT, got %v", resp["error_code"])
		}
	})
}

type testSampleReq struct {
	Name string `json:"name" binding:"required"`
}

func TestBindAndValidate(t *testing.T) {
	gin.SetMode(gin.TestMode)
	setupI18nMockForUtils()

	t.Run("Returns localized validation error prefix for en-US", func(t *testing.T) {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		req := httptest.NewRequest(http.MethodPost, "/test", strings.NewReader(`{}`))
		req.Header.Set("Content-Type", "application/json")
		c.Request = req
		c.Set(i18n.GinLocaleKey, "en-US")

		val, ok := BindAndValidate[testSampleReq](c)
		if ok {
			t.Errorf("expected BindAndValidate to fail, but succeeded with %+v", val)
		}
		if w.Code != http.StatusBadRequest {
			t.Errorf("expected status 400, got %d", w.Code)
		}

		var resp map[string]any
		_ = json.Unmarshal(w.Body.Bytes(), &resp)

		msg, _ := resp["message"].(string)
		if !strings.HasPrefix(msg, "Validation failed:") {
			t.Errorf("expected message prefix 'Validation failed:', got %q", msg)
		}
	})

	t.Run("Succeeds when payload is valid", func(t *testing.T) {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		req := httptest.NewRequest(http.MethodPost, "/test", strings.NewReader(`{"name":"test-item"}`))
		req.Header.Set("Content-Type", "application/json")
		c.Request = req

		val, ok := BindAndValidate[testSampleReq](c)
		if !ok || val == nil {
			t.Fatalf("expected BindAndValidate to succeed, got ok=%v, val=%v", ok, val)
		}
		if val.Name != "test-item" {
			t.Errorf("expected Name 'test-item', got %q", val.Name)
		}
	})
}

func TestJobCreatedResponse(t *testing.T) {
	gin.SetMode(gin.TestMode)

	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)

	JobCreatedResponse(c, http.StatusAccepted, "Job created successfully", 42)

	if w.Code != http.StatusAccepted {
		t.Fatalf("expected status %d, got %d", http.StatusAccepted, w.Code)
	}

	var body struct {
		Success bool   `json:"success"`
		Message string `json:"message"`
		JobID   int    `json:"jobId"`
		Data    struct {
			JobIDUpper int `json:"jobId"`
			JobIDSnake int `json:"job_id"`
		} `json:"data"`
	}

	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatalf("failed to unmarshal response: %v", err)
	}

	if !body.Success {
		t.Errorf("expected success true, got false")
	}
	if body.Message != "Job created successfully" {
		t.Errorf("expected message 'Job created successfully', got %q", body.Message)
	}
	if body.JobID != 42 {
		t.Errorf("expected root jobId 42, got %d", body.JobID)
	}
	if body.Data.JobIDUpper != 42 || body.Data.JobIDSnake != 42 {
		t.Errorf("expected data.jobId and data.job_id to be 42, got upper=%d, snake=%d", body.Data.JobIDUpper, body.Data.JobIDSnake)
	}
}

func TestLocalizedBindingHelpersAndFormatLocalizedError(t *testing.T) {
	gin.SetMode(gin.TestMode)

	mockDict := map[string]map[string]string{
		"id-ID": {
			"errors.invalid_input_format": "Format input tidak valid: {detail}",
			"errors.invalid_query_param":  "Parameter query tidak valid: {detail}",
			"errors.param_required":       "Parameter '{param}' wajib diisi.",
			"errors.param_invalid_int":    "Parameter '{param}' harus berupa angka bulat yang valid.",
			"wms.stock.err_sku_not_found": "SKU '{sku}' tidak ditemukan di database",
		},
		"en-US": {
			"errors.invalid_input_format": "Invalid input format: {detail}",
			"errors.invalid_query_param":  "Invalid query parameter: {detail}",
			"errors.param_required":       "Parameter '{param}' is required.",
			"errors.param_invalid_int":    "Parameter '{param}' must be a valid integer.",
			"wms.stock.err_sku_not_found": "SKU '{sku}' not found in database",
		},
	}
	i18n.RegisterLookupHook(func(ctx context.Context, locale, key string) (string, bool) {
		val, ok := mockDict[locale][key]
		return val, ok
	})
	t.Cleanup(func() { i18n.RegisterLookupHook(nil) })

	t.Run("ParseIntParam preserves paramName in en-US for missing and non-integer params", func(t *testing.T) {
		wMissing := httptest.NewRecorder()
		cMissing, _ := gin.CreateTestContext(wMissing)
		cMissing.Set(i18n.GinLocaleKey, "en-US")
		if _, ok := ParseIntParam(cMissing, "productId"); ok {
			t.Fatal("expected ParseIntParam to fail when param is empty")
		}
		var respMissing map[string]any
		_ = json.Unmarshal(wMissing.Body.Bytes(), &respMissing)
		if respMissing["message"] != "Parameter 'productId' is required." {
			t.Errorf("unexpected en-US missing param message: %v", respMissing["message"])
		}

		wBad := httptest.NewRecorder()
		cBad, _ := gin.CreateTestContext(wBad)
		cBad.Set(i18n.GinLocaleKey, "en-US")
		cBad.Params = gin.Params{{Key: "warehouseId", Value: "abc"}}
		if _, ok := ParseIntParam(cBad, "warehouseId"); ok {
			t.Fatal("expected ParseIntParam to fail on non-integer param")
		}
		var respBad map[string]any
		_ = json.Unmarshal(wBad.Body.Bytes(), &respBad)
		if respBad["message"] != "Parameter 'warehouseId' must be a valid integer." {
			t.Errorf("unexpected en-US invalid int message: %v", respBad["message"])
		}
	})

	t.Run("BindAndValidate and BindQueryAndValidate return localized detail prefixes", func(t *testing.T) {
		wBody := httptest.NewRecorder()
		cBody, _ := gin.CreateTestContext(wBody)
		reqBody := httptest.NewRequest(http.MethodPost, "/test", strings.NewReader(`{}`))
		reqBody.Header.Set("Content-Type", "application/json")
		cBody.Request = reqBody
		cBody.Set(i18n.GinLocaleKey, "en-US")
		if _, ok := BindAndValidate[testSampleReq](cBody); ok {
			t.Fatal("expected BindAndValidate to fail")
		}
		var respBody map[string]any
		_ = json.Unmarshal(wBody.Body.Bytes(), &respBody)
		msgBody, _ := respBody["message"].(string)
		if !strings.HasPrefix(msgBody, "Invalid input format: ") {
			t.Errorf("expected 'Invalid input format: ' prefix, got %q", msgBody)
		}

		type queryReq struct {
			Limit int `form:"limit" binding:"required"`
		}
		wQuery := httptest.NewRecorder()
		cQuery, _ := gin.CreateTestContext(wQuery)
		cQuery.Request = httptest.NewRequest(http.MethodGet, "/test?limit=abc", nil)
		cQuery.Set(i18n.GinLocaleKey, "en-US")
		if _, ok := BindQueryAndValidate[queryReq](cQuery); ok {
			t.Fatal("expected BindQueryAndValidate to fail")
		}
		var respQuery map[string]any
		_ = json.Unmarshal(wQuery.Body.Bytes(), &respQuery)
		msgQuery, _ := respQuery["message"].(string)
		if !strings.HasPrefix(msgQuery, "Invalid query parameter: ") {
			t.Errorf("expected 'Invalid query parameter: ' prefix, got %q", msgQuery)
		}
	})

	t.Run("FormatLocalizedError resolves AppError params in worker context locale", func(t *testing.T) {
		appErr := apperror.NotFound("wms.stock.err_sku_not_found", "SKU 'ABC-1' tidak ditemukan di database", map[string]any{"sku": "ABC-1"})

		ctxEN := i18n.WithLocale(context.Background(), "en-US")
		if got := FormatLocalizedError(ctxEN, appErr); got != "SKU 'ABC-1' not found in database" {
			t.Errorf("expected en-US worker error, got %q", got)
		}

		ctxID := i18n.WithLocale(context.Background(), "id-ID")
		if got := FormatLocalizedError(ctxID, appErr); got != "SKU 'ABC-1' tidak ditemukan di database" {
			t.Errorf("expected id-ID worker error, got %q", got)
		}

		unregisteredErr := apperror.Validation("unregistered.worker.key", "Fallback Indonesia")
		if got := FormatLocalizedError(ctxEN, unregisteredErr); got != "Fallback Indonesia" {
			t.Errorf("expected FallbackID on missing key, got %q", got)
		}

		plainErr := errors.New("plain db error")
		if got := FormatLocalizedError(ctxEN, plainErr); got != "plain db error" {
			t.Errorf("expected plain error unchanged, got %q", got)
		}
	})
}

func TestBindAndValidate_LocalizedValidatorTags(t *testing.T) {
	gin.SetMode(gin.TestMode)

	mockDict := map[string]map[string]string{
		"id-ID": {
			"errors.invalid_input_format":    "Format input tidak valid: {detail}",
			"errors.invalid_query_param":     "Parameter query tidak valid: {detail}",
			"errors.validation_tag_required": "Field '{field}' wajib diisi",
			"errors.validation_tag_min":      "Field '{field}' minimal {param}",
			"errors.validation_tag_max":      "Field '{field}' maksimal {param}",
			"errors.validation_tag_oneof":    "Field '{field}' harus salah satu dari: {param}",
			"errors.validation_tag_email":    "Field '{field}' harus berupa alamat email yang valid",
			"errors.validation_tag_gt":       "Field '{field}' harus lebih besar dari {param}",
			"errors.validation_tag_gte":      "Field '{field}' harus lebih besar atau sama dengan {param}",
			"errors.validation_tag_lte":      "Field '{field}' harus kurang dari atau sama dengan {param}",
			"errors.validation_tag_len":      "Field '{field}' harus memiliki panjang tepat {param}",
			"errors.validation_tag_datetime": "Field '{field}' harus sesuai format tanggal {param}",
			"errors.validation_tag_default":  "Field '{field}' tidak memenuhi aturan '{tag}'",
		},
		"en-US": {
			"errors.invalid_input_format":    "Invalid input format: {detail}",
			"errors.invalid_query_param":     "Invalid query parameter: {detail}",
			"errors.validation_tag_required": "Field '{field}' is required",
			"errors.validation_tag_min":      "Field '{field}' must be at least {param}",
			"errors.validation_tag_max":      "Field '{field}' must be at most {param}",
			"errors.validation_tag_oneof":    "Field '{field}' must be one of: {param}",
			"errors.validation_tag_email":    "Field '{field}' must be a valid email address",
			"errors.validation_tag_gt":       "Field '{field}' must be greater than {param}",
			"errors.validation_tag_gte":      "Field '{field}' must be greater than or equal to {param}",
			"errors.validation_tag_lte":      "Field '{field}' must be less than or equal to {param}",
			"errors.validation_tag_len":      "Field '{field}' must have length {param}",
			"errors.validation_tag_datetime": "Field '{field}' must match date format {param}",
			"errors.validation_tag_default":  "Field '{field}' failed validation on '{tag}'",
		},
	}
	i18n.RegisterLookupHook(func(_ context.Context, locale, key string) (string, bool) {
		val, ok := mockDict[locale][key]
		return val, ok
	})
	t.Cleanup(func() { i18n.RegisterLookupHook(nil) })

	type validatedPayload struct {
		Name     string `json:"name" binding:"required"`
		Code     string `json:"code" binding:"omitempty,min=3,max=6"`
		Status   string `json:"status" binding:"omitempty,oneof=APPROVE REJECT"`
		Email    string `json:"email" binding:"omitempty,email"`
		Qty      int    `json:"qty" binding:"omitempty,gt=0"`
		Score    *int   `json:"score" binding:"omitempty,gte=10,lte=100"`
		Hash     string `json:"hash" binding:"omitempty,len=4,hexadecimal"`
		WorkDate string `json:"work_date" binding:"omitempty,datetime=2006-01-02"`
	}

	cases := []struct {
		name      string
		locale    string
		body      string
		wantSubstr []string
	}{
		{
			name:       "id-ID required + min + oneof + email",
			locale:     "id-ID",
			body:       `{"code":"AB","status":"INVALID","email":"not-an-email"}`,
			wantSubstr: []string{"Format input tidak valid: ", "Field 'Name' wajib diisi", "Field 'Code' minimal 3", "Field 'Status' harus salah satu dari: APPROVE, REJECT", "Field 'Email' harus berupa alamat email yang valid"},
		},
		{
			name:       "en-US required + max + gte + datetime + default hexadecimal",
			locale:     "en-US",
			body:       `{"code":"TOOLONG","score":5,"work_date":"31-12-2026","hash":"ZZZZ"}`,
			wantSubstr: []string{"Invalid input format: ", "Field 'Name' is required", "Field 'Code' must be at most 6", "Field 'Score' must be greater than or equal to 10", "Field 'WorkDate' must match date format 2006-01-02", "Field 'Hash' failed validation on 'hexadecimal'"},
		},
		{
			name:       "en-US gt + lte + len",
			locale:     "en-US",
			body:       `{"name":"ok","qty":-2,"score":150,"hash":"ab"}`,
			wantSubstr: []string{"Field 'Qty' must be greater than 0", "Field 'Score' must be less than or equal to 100", "Field 'Hash' must have length 4"},
		},
		{
			name:       "malformed JSON syntax falls back cleanly without panic",
			locale:     "en-US",
			body:       `{"name":`,
			wantSubstr: []string{"Invalid input format: "},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)
			req := httptest.NewRequest(http.MethodPost, "/validate", strings.NewReader(tc.body))
			req.Header.Set("Content-Type", "application/json")
			c.Request = req
			c.Set(i18n.GinLocaleKey, tc.locale)

			if _, ok := BindAndValidate[validatedPayload](c); ok {
				t.Fatalf("expected validation failure for %s", tc.name)
			}
			var resp map[string]any
			if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
				t.Fatalf("failed to decode JSON: %v", err)
			}
			msg, _ := resp["message"].(string)
			for _, sub := range tc.wantSubstr {
				if !strings.Contains(msg, sub) {
					t.Errorf("expected message %q to contain %q", msg, sub)
				}
			}
			if strings.Contains(msg, "Field validation for") {
				t.Errorf("raw go-playground validator text leaked into localized message: %q", msg)
			}
		})
	}

	t.Run("BindQueryAndValidate localizes validator tag errors in id-ID and en-US", func(t *testing.T) {
		type queryFilter struct {
			Sort string `form:"sort" binding:"required,oneof=asc desc"`
		}
		for _, tc := range []struct {
			locale string
			want   string
		}{
			{locale: "id-ID", want: "Parameter query tidak valid: Field 'Sort' harus salah satu dari: asc, desc"},
			{locale: "en-US", want: "Invalid query parameter: Field 'Sort' must be one of: asc, desc"},
		} {
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)
			c.Request = httptest.NewRequest(http.MethodGet, "/items?sort=random", nil)
			c.Set(i18n.GinLocaleKey, tc.locale)
			if _, ok := BindQueryAndValidate[queryFilter](c); ok {
				t.Fatalf("expected BindQueryAndValidate to fail")
			}
			var resp map[string]any
			_ = json.Unmarshal(w.Body.Bytes(), &resp)
			if resp["message"] != tc.want {
				t.Errorf("locale %s: got %q, want %q", tc.locale, resp["message"], tc.want)
			}
		}
	})
}

