package utils_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/dps-wmhris/backend/internal/shared/utils"
	"github.com/gin-gonic/gin"
)

func TestFlexibleString_UnmarshalJSON(t *testing.T) {
	type payload struct {
		UserID utils.FlexibleString `json:"userId"`
	}

	validCases := []struct {
		name string
		raw  string
		want string
	}{
		{"plain username string", `{"userId":"yudi"}`, "yudi"},
		{"whitespace trimmed string", `{"userId":"  42  "}`, "42"},
		{"empty string", `{"userId":""}`, ""},
		{"positive integer", `{"userId":42}`, "42"},
		{"zero integer normalizes empty", `{"userId":0}`, ""},
		{"negative integer normalizes empty", `{"userId":-7}`, ""},
		{"null normalizes empty", `{"userId":null}`, ""},
		{"omitted field defaults empty", `{}`, ""},
	}

	for _, tc := range validCases {
		t.Run(tc.name, func(t *testing.T) {
			var p payload
			if err := json.Unmarshal([]byte(tc.raw), &p); err != nil {
				t.Fatalf("unexpected error for %s: %v", tc.raw, err)
			}
			if p.UserID.String() != tc.want {
				t.Fatalf("got %q, want %q", p.UserID.String(), tc.want)
			}
		})
	}

	invalidCases := []struct {
		name string
		raw  string
	}{
		{"json object", `{"userId":{"id":1}}`},
		{"json array", `{"userId":[1,2]}`},
		{"boolean", `{"userId":true}`},
		{"float number", `{"userId":12.5}`},
	}

	for _, tc := range invalidCases {
		t.Run("rejects "+tc.name, func(t *testing.T) {
			var p payload
			if err := json.Unmarshal([]byte(tc.raw), &p); err == nil {
				t.Fatalf("expected error for %s, got value %q", tc.raw, p.UserID)
			}
		})
	}
}

func TestFlexibleString_GinQueryBinding(t *testing.T) {
	gin.SetMode(gin.TestMode)

	type queryDTO struct {
		UserID utils.FlexibleString `form:"userId"`
	}

	var got string
	r := gin.New()
	r.GET("/test", func(c *gin.Context) {
		var q queryDTO
		if err := c.ShouldBindQuery(&q); err != nil {
			c.Status(http.StatusBadRequest)
			return
		}
		got = q.UserID.String()
		c.Status(http.StatusOK)
	})

	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/test?userId=+yudi+", nil))
	if w.Code != http.StatusOK || got != "yudi" {
		t.Fatalf("expected 200 with trimmed query value 'yudi', got status=%d value=%q", w.Code, got)
	}
}
