package utils

import (
	"fmt"
	"strings"
	"time"

	"github.com/dps-wmhris/backend/internal/shared/apperror"
)

// ISODateLayout is the canonical YYYY-MM-DD date format used across HTTP query and JSON contracts.
const ISODateLayout = "2006-01-02"

// DateRangeOptions configures validation rules for ValidateISODateRange.
type DateRangeOptions struct {
	// AllowEmpty permits omitting startDate and/or endDate without raising a validation error.
	AllowEmpty bool
	// MaxSpanDays caps the maximum difference in days (end - start) when > 0.
	MaxSpanDays int
	// InvalidDateKey overrides the default i18n key used for missing, malformed, or inverted dates.
	InvalidDateKey string
	// MaxSpanKey overrides the default i18n key used when the range exceeds MaxSpanDays.
	MaxSpanKey string
}

// ValidateISODateRange parses YYYY-MM-DD start/end strings, validates chronological ordering,
// and optionally enforces a maximum day span, returning structured apperror.Validation errors on failure.
func ValidateISODateRange(startDate, endDate string, opts DateRangeOptions) (time.Time, time.Time, error) {
	invalidKey := strings.TrimSpace(opts.InvalidDateKey)
	if invalidKey == "" {
		invalidKey = "wms.investigation.err_date_range"
	}
	maxSpanKey := strings.TrimSpace(opts.MaxSpanKey)
	if maxSpanKey == "" {
		maxSpanKey = "wms.stock.err_export_date_range_too_large"
	}

	startStr := strings.TrimSpace(startDate)
	endStr := strings.TrimSpace(endDate)

	if !opts.AllowEmpty && (startStr == "" || endStr == "") {
		return time.Time{}, time.Time{}, apperror.Validation(
			invalidKey,
			"Tanggal mulai dan tanggal akhir wajib diisi (YYYY-MM-DD).",
		)
	}

	var (
		startTime time.Time
		endTime   time.Time
		err       error
	)

	if startStr != "" {
		startTime, err = time.Parse(ISODateLayout, startStr)
		if err != nil {
			return time.Time{}, time.Time{}, apperror.Validation(
				invalidKey,
				"Format tanggal mulai tidak valid (YYYY-MM-DD).",
			)
		}
	}

	if endStr != "" {
		endTime, err = time.Parse(ISODateLayout, endStr)
		if err != nil {
			return time.Time{}, time.Time{}, apperror.Validation(
				invalidKey,
				"Format tanggal akhir tidak valid (YYYY-MM-DD).",
			)
		}
	}

	if startStr != "" && endStr != "" {
		if endTime.Before(startTime) {
			return time.Time{}, time.Time{}, apperror.Validation(
				invalidKey,
				"Tanggal mulai tidak boleh lebih besar dari tanggal akhir.",
			)
		}
		if opts.MaxSpanDays > 0 {
			spanDays := int(endTime.Sub(startTime) / (24 * time.Hour))
			if spanDays > opts.MaxSpanDays {
				return time.Time{}, time.Time{}, apperror.Validation(
					maxSpanKey,
					fmt.Sprintf("Rentang tanggal maksimal %d hari.", opts.MaxSpanDays),
					map[string]any{"maxDays": opts.MaxSpanDays},
				)
			}
		}
	}

	return startTime, endTime, nil
}
