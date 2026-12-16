package hris_parser

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/dps-wmhris/backend/internal/parser"
	"github.com/dps-wmhris/backend/internal/shared/apperror"
	"github.com/dps-wmhris/backend/internal/shared/i18n"
	"github.com/dps-wmhris/backend/internal/shared/utils"
)

// ScheduleRow represents a single validated shift schedule entry extracted from an Excel import file.
type ScheduleRow struct {
	Username  string
	Date      string
	ShiftName string
	RowNumber int
}

// ParseScheduleExcel reads and validates shift schedule rows from an uploaded Excel workbook.
// Row 1 is treated as the header and row 2 as the template example row (skipped).
func ParseScheduleExcel(ctx context.Context, filepath string) ([]ScheduleRow, []string, error) {
	records, err := parser.ReadExcelFileWithContext(ctx, filepath)
	if err != nil {
		detail := utils.FormatLocalizedError(ctx, err)
		return nil, nil, apperror.Wrap(
			err,
			"VALIDATION_ERROR",
			"hris.schedule.err_excel_invalid",
			fmt.Sprintf("File Excel tidak valid atau rusak: %s", detail),
			http.StatusBadRequest,
			map[string]any{"error": detail},
		)
	}

	if len(records) == 0 {
		return nil, nil, apperror.Validation("hris.schedule.err_excel_empty", "file Excel kosong")
	}

	var schedules []ScheduleRow
	var errs []string

	for i, record := range records {
		rowNum := i + 2 // i=0 corresponds to row 2 in Excel (example row in template)
		if rowNum <= 2 {
			continue
		}

		username := strings.TrimSpace(parser.GetField(record, "Username", "username", "User", "user"))
		dateStr := strings.TrimSpace(parser.GetField(record, "Date (YYYY-MM-DD)", "Date", "date", "Tanggal", "tanggal"))
		shiftName := strings.TrimSpace(parser.GetField(record, "Shift Name", "Shift", "shift", "Nama Shift", "nama_shift"))

		if username == "" && dateStr == "" && shiftName == "" {
			continue // Skip completely empty rows
		}

		if username == "" {
			errs = append(errs, i18n.TFallback(ctx, "hris.schedule.err_row_username_required", "Baris {row}: Username wajib diisi.", map[string]any{
				"row": rowNum,
			}))
			continue
		}
		if dateStr == "" {
			errs = append(errs, i18n.TFallback(ctx, "hris.schedule.err_row_date_invalid", "Baris {row}: Format Tanggal salah (Gunakan YYYY-MM-DD).", map[string]any{
				"row": rowNum,
			}))
			continue
		}

		parsedDate, err := parseExcelDate(dateStr)
		if err != nil {
			errs = append(errs, i18n.TFallback(ctx, "hris.schedule.err_row_date_invalid", "Baris {row}: Format Tanggal salah (Gunakan YYYY-MM-DD).", map[string]any{
				"row": rowNum,
			}))
			continue
		}

		if shiftName == "" {
			errs = append(errs, i18n.TFallback(ctx, "hris.schedule.err_row_shift_required", "Baris {row}: Nama Shift wajib diisi.", map[string]any{
				"row": rowNum,
			}))
			continue
		}

		schedules = append(schedules, ScheduleRow{
			Username:  username,
			Date:      parsedDate,
			ShiftName: shiftName,
			RowNumber: rowNum,
		})
	}

	return schedules, errs, nil
}

func parseExcelDate(dateStr string) (string, error) {
	trimmed := strings.TrimSpace(dateStr)
	if _, err := time.Parse("2006-01-02", trimmed); err != nil {
		return "", fmt.Errorf("invalid date format %q", trimmed)
	}
	return trimmed, nil
}
