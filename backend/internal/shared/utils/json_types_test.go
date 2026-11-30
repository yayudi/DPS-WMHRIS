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

func TestFlexibleFilterString_UnmarshalJSON(t *testing.T) {
	type payload struct {
		Building  utils.FlexibleFilterString `json:"building"`
		IsPackage utils.FlexibleFilterString `json:"isPackage"`
	}

	cases := []struct {
		name      string
		raw       string
		wantBld   string
		wantPkg   string
		wantOrDef string
	}{
		{"trimmed scalar string", `{"building":"  Gedung A  ","isPackage":"1"}`, "Gedung A", "1", "Gedung A"},
		{"empty and null", `{"building":"","isPackage":null}`, "", "", "all"},
		{"omitted fields", `{}`, "", "", "all"},
		{"zero and positive numbers preserved", `{"building":42,"isPackage":0}`, "42", "0", "42"},
		{"booleans preserved", `{"building":true,"isPackage":false}`, "true", "false", "true"},
		{
			"tri-state JSON object compacted",
			`{"building":{"include": ["Gedung A", "Gedung B"], "exclude": []}}`,
			`{"include":["Gedung A","Gedung B"],"exclude":[]}`,
			"",
			`{"include":["Gedung A","Gedung B"],"exclude":[]}`,
		},
		{
			"JSON array compacted",
			`{"building":["A", "B"]}`,
			`["A","B"]`,
			"",
			`["A","B"]`,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			var p payload
			if err := json.Unmarshal([]byte(tc.raw), &p); err != nil {
				t.Fatalf("unexpected error for %s: %v", tc.raw, err)
			}
			if p.Building.String() != tc.wantBld {
				t.Fatalf("building: got %q, want %q", p.Building.String(), tc.wantBld)
			}
			if p.IsPackage.String() != tc.wantPkg {
				t.Fatalf("isPackage: got %q, want %q", p.IsPackage.String(), tc.wantPkg)
			}
			if p.Building.OrDefault("all") != tc.wantOrDef {
				t.Fatalf("OrDefault: got %q, want %q", p.Building.OrDefault("all"), tc.wantOrDef)
			}
		})
	}
}

func TestFlexibleFilterString_GinQueryBinding(t *testing.T) {
	gin.SetMode(gin.TestMode)

	type queryDTO struct {
		Building utils.FlexibleFilterString `form:"building"`
		Status   utils.FlexibleFilterString `form:"status"`
	}

	var got queryDTO
	r := gin.New()
	r.GET("/stats", func(c *gin.Context) {
		if err := c.ShouldBindQuery(&got); err != nil {
			c.Status(http.StatusBadRequest)
			return
		}
		c.Status(http.StatusOK)
	})

	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, `/stats?building=%7B%22include%22%3A%5B%22A%22%5D%7D&status=all`, nil))
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", w.Code)
	}
	if got.Building.String() != `{"include":["A"]}` || got.Status.String() != "all" {
		t.Fatalf("unexpected bound filters: building=%q status=%q", got.Building.String(), got.Status.String())
	}
}
