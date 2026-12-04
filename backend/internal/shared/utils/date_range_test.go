package utils_test

import (
	"errors"
	"net/http"
	"testing"

	"github.com/dps-wmhris/backend/internal/shared/apperror"
	"github.com/dps-wmhris/backend/internal/shared/utils"
)

func TestValidateISODateRange(t *testing.T) {
	t.Run("required mode validates missing, malformed, inverted, and max span", func(t *testing.T) {
		opts := utils.DateRangeOptions{MaxSpanDays: 366}

		invalidCases := []struct {
			name    string
			start   string
			end     string
			wantKey string
		}{
			{"missing start", "", "2026-11-30", "wms.investigation.err_date_range"},
			{"missing end", "2026-11-01", "", "wms.investigation.err_date_range"},
			{"malformed start", "30-11-2026", "2026-11-30", "wms.investigation.err_date_range"},
			{"malformed end", "2026-11-01", "invalid", "wms.investigation.err_date_range"},
			{"inverted range", "2026-11-30", "2026-11-01", "wms.investigation.err_date_range"},
			{"exceeds 366 days", "2025-01-01", "2026-01-03", "wms.stock.err_export_date_range_too_large"},
		}

		for _, tc := range invalidCases {
			t.Run(tc.name, func(t *testing.T) {
				_, _, err := utils.ValidateISODateRange(tc.start, tc.end, opts)
				if err == nil {
					t.Fatalf("expected validation error for (%q, %q)", tc.start, tc.end)
				}
				var appErr *apperror.AppError
				if !errors.As(err, &appErr) {
					t.Fatalf("expected *apperror.AppError, got %T", err)
				}
				if appErr.HTTPStatus != http.StatusBadRequest || appErr.I18nKey != tc.wantKey {
					t.Fatalf("got status=%d key=%q, want status=400 key=%q", appErr.HTTPStatus, appErr.I18nKey, tc.wantKey)
				}
			})
		}

		// Exact 366-day leap-year range is accepted
		start, end, err := utils.ValidateISODateRange(" 2024-01-01 ", " 2025-01-01 ", opts)
		if err != nil {
			t.Fatalf("expected exact 366-day range to pass, got %v", err)
		}
		if start.Format(utils.ISODateLayout) != "2024-01-01" || end.Format(utils.ISODateLayout) != "2025-01-01" {
			t.Fatalf("unexpected parsed times: start=%v end=%v", start, end)
		}
	})

	t.Run("optional mode permits empty bounds while still validating provided dates", func(t *testing.T) {
		opts := utils.DateRangeOptions{AllowEmpty: true}

		if s, e, err := utils.ValidateISODateRange("", "", opts); err != nil || !s.IsZero() || !e.IsZero() {
			t.Fatalf("expected empty range to pass with zero times, got s=%v e=%v err=%v", s, e, err)
		}
		if s, e, err := utils.ValidateISODateRange("2026-11-01", "", opts); err != nil || s.IsZero() || !e.IsZero() {
			t.Fatalf("expected start-only to pass, got s=%v e=%v err=%v", s, e, err)
		}
		if s, e, err := utils.ValidateISODateRange("", "2026-11-30", opts); err != nil || !s.IsZero() || e.IsZero() {
			t.Fatalf("expected end-only to pass, got s=%v e=%v err=%v", s, e, err)
		}
		if _, _, err := utils.ValidateISODateRange("", "bad-date", opts); err == nil {
			t.Fatal("expected error for malformed end-only date")
		}
		if _, _, err := utils.ValidateISODateRange("2026-11-30", "2026-11-01", opts); err == nil {
			t.Fatal("expected error for inverted dates in optional mode")
		}
	})
}
