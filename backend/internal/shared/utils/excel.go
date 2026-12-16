package utils

import (
	"context"
	"fmt"
	"net/http"
	"strings"

	"github.com/dps-wmhris/backend/internal/shared/i18n"
	"github.com/gin-gonic/gin"
	"github.com/xuri/excelize/v2"
)

// ExcelStyles holds reusable excelize style IDs created by InitExcelStyles.
type ExcelStyles struct {
	Header   int
	Total    int
	TotalInt int
	TotalDec int
	NumInt   int
	NumDec   int
	Date     int
	DateTime int
}

type localizedHeaderFallback struct {
	id string
	en string
}

// defaultExcelLabelFallbacks protects Excel exports from emitting raw i18n dot-keys when a key is not seeded in the DB.
var defaultExcelLabelFallbacks = map[string]localizedHeaderFallback{
	"common.label.building":                  {id: "Gedung", en: "Building"},
	"common.label.category":                  {id: "Kategori", en: "Category"},
	"common.label.current_stock":             {id: "Stok Saat Ini", en: "Current Stock"},
	"common.label.date":                      {id: "Tanggal", en: "Date"},
	"common.label.floor":                     {id: "Lantai", en: "Floor"},
	"common.label.from_location":             {id: "Dari Lokasi", en: "From Location"},
	"common.label.location":                  {id: "Lokasi", en: "Location"},
	"common.label.package_name":              {id: "Nama Paket", en: "Package Name"},
	"common.label.price":                     {id: "Harga", en: "Price"},
	"common.label.product_name":              {id: "Nama Produk", en: "Product Name"},
	"common.label.purpose":                   {id: "Purpose", en: "Purpose"},
	"common.label.quantity":                  {id: "Jumlah", en: "Quantity"},
	"common.label.sku":                       {id: "SKU", en: "SKU"},
	"common.label.status":                    {id: "Status", en: "Status"},
	"common.label.to_location":               {id: "Ke Lokasi", en: "To Location"},
	"common.label.user":                      {id: "Pengguna", en: "User"},
	"common.status.active":                   {id: "Aktif", en: "Active"},
	"analytics.capacity.col_location_code":   {id: "Kode Lokasi", en: "Location Code"},
	"analytics.capacity.col_sku_count":       {id: "Jumlah SKU", en: "SKU Count"},
	"analytics.capacity.col_weight":          {id: "Berat (kg)", en: "Weight (kg)"},
	"analytics.export.col_category_name_ref": {id: "Nama Kategori (Gunakan Ini)", en: "Category Name (Use This)"},
	"analytics.export.col_daily_avg_sold":    {id: "Rata-rata Terjual Harian", en: "Avg Daily Sales"},
	"analytics.export.col_est_days_out":      {id: "Estimasi Hari Habis", en: "Est. Days Out of Stock"},
	"analytics.export.col_grand_total":       {id: "Grand Total", en: "Grand Total"},
	"analytics.export.col_id":                {id: "ID", en: "ID"},
	"analytics.export.col_is_package":        {id: "Is Package", en: "Is Package"},
	"analytics.export.col_mutation_type":     {id: "Tipe Mutasi", en: "Mutation Type"},
	"analytics.export.col_net_change":        {id: "Net Perubahan", en: "Net Change"},
	"analytics.export.col_no":                {id: "No", en: "No"},
	"analytics.export.col_notes":             {id: "Keterangan", en: "Notes"},
	"analytics.export.col_selling_price":     {id: "Harga Jual", en: "Selling Price"},
	"analytics.export.col_total_inbound":     {id: "Total Masuk", en: "Total Inbound"},
	"analytics.export.col_total_outbound":    {id: "Total Keluar", en: "Total Outbound"},
	"analytics.export.col_total_sold":        {id: "Total Terjual", en: "Total Sold"},
	"analytics.export.col_total_stock":       {id: "Total Stock", en: "Total Stock"},
	"analytics.export.col_volume_cbm":        {id: "Kubikasi (m3)", en: "Volume (m3)"},
	"analytics.export.col_weight_g":          {id: "Berat (g)", en: "Weight (g)"},
	"analytics.export.title_stock_summary":   {id: "Laporan Ringkasan Stok (Per Lokasi)", en: "Stock Summary Report (By Location)"},
	"analytics.movement.status_safe":         {id: "Aman", en: "Safe"},
	"analytics.movement.status_negative":     {id: "Stok Minus", en: "Negative Stock"},
	"analytics.movement.status_empty":        {id: "Stok Kosong", en: "Empty Stock"},
	"analytics.movement.status_critical":     {id: "Kritis (Restock)", en: "Critical (Restock)"},
	"analytics.movement.status_warning":      {id: "Warning", en: "Warning"},
	"analytics.movement.status_overstock":    {id: "Overstock", en: "Overstock"},
}

// InitExcelStyles initializes standard header, total, numeric, date, and datetime styles on a workbook.
func InitExcelStyles(f *excelize.File) ExcelStyles {
	header, _ := f.NewStyle(&excelize.Style{
		Font:   &excelize.Font{Bold: true, Color: "#FFFFFF"},
		Fill:   excelize.Fill{Type: "pattern", Color: []string{"#003399"}, Pattern: 1},
		Border: []excelize.Border{{Type: "right", Color: "#ffffff", Style: 1}},
	})
	total, _ := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{Bold: true},
		Fill: excelize.Fill{Type: "pattern", Color: []string{"#FFF2CC"}, Pattern: 1},
	})
	totalInt, _ := f.NewStyle(&excelize.Style{
		Font:         &excelize.Font{Bold: true},
		Fill:         excelize.Fill{Type: "pattern", Color: []string{"#FFF2CC"}, Pattern: 1},
		CustomNumFmt: &[]string{"#,##0"}[0],
	})
	totalDec, _ := f.NewStyle(&excelize.Style{
		Font:         &excelize.Font{Bold: true},
		Fill:         excelize.Fill{Type: "pattern", Color: []string{"#FFF2CC"}, Pattern: 1},
		CustomNumFmt: &[]string{"#,##0.00"}[0],
	})
	numInt, _ := f.NewStyle(&excelize.Style{CustomNumFmt: &[]string{"#,##0"}[0]})
	numDec, _ := f.NewStyle(&excelize.Style{CustomNumFmt: &[]string{"#,##0.00"}[0]})
	dateFmt := "dd mmm yyyy"
	dateStyle, _ := f.NewStyle(&excelize.Style{CustomNumFmt: &dateFmt})
	dateTimeFmt := "dd mmm yyyy, hh:mm:ss"
	dateTime, _ := f.NewStyle(&excelize.Style{CustomNumFmt: &dateTimeFmt})

	return ExcelStyles{
		Header:   header,
		Total:    total,
		TotalInt: totalInt,
		TotalDec: totalDec,
		NumInt:   numInt,
		NumDec:   numDec,
		Date:     dateStyle,
		DateTime: dateTime,
	}
}

// TranslateOrFallback resolves an i18n key via ctx, falling back to fallback (if provided),
// then to the built-in locale-aware export label dictionary, and finally to the raw key.
// Non-key literal strings are returned unchanged.
func TranslateOrFallback(ctx context.Context, key, fallback string) string {
	if !i18n.IsKeyFormat(key) {
		return key
	}

	if translated := i18n.T(ctx, key); translated != "" && translated != key {
		return translated
	}

	if strings.TrimSpace(fallback) != "" {
		return fallback
	}

	if fb, ok := defaultExcelLabelFallbacks[key]; ok {
		if i18n.GetLocaleFromContext(ctx) == "en-US" && fb.en != "" {
			return fb.en
		}
		if fb.id != "" {
			return fb.id
		}
	}

	return key
}

// ResolveLocalizedHeaders translates a slice of i18n keys (or literal strings) with automatic fallback labels.
func ResolveLocalizedHeaders(ctx context.Context, headerKeys []string) []string {
	translated := make([]string, len(headerKeys))
	for i, k := range headerKeys {
		translated[i] = TranslateOrFallback(ctx, k, "")
	}
	return translated
}

// SetHeaders writes a list of strings to the first row and applies the given styleID.
func SetHeaders(f *excelize.File, sheetName string, headers []string, styleID int) {
	for i, h := range headers {
		cell, _ := excelize.CoordinatesToCellName(i+1, 1)
		_ = f.SetCellValue(sheetName, cell, h) // #nosec G104
	}
	if len(headers) > 0 {
		lastCol, _ := excelize.CoordinatesToCellName(len(headers), 1)
		_ = f.SetCellStyle(sheetName, "A1", lastCol, styleID) // #nosec G104
	}
}

// SetLocalizedHeaders translates a slice of i18n keys (or literal strings) using ctx and writes them as styled Excel headers.
func SetLocalizedHeaders(ctx context.Context, f *excelize.File, sheetName string, headerKeys []string, styleID int) {
	SetHeaders(f, sheetName, ResolveLocalizedHeaders(ctx, headerKeys), styleID)
}

// SetColWidths sets the width of multiple columns at once using a map (e.g., map[string]float64{"A": 20, "B": 50}).
func SetColWidths(f *excelize.File, sheetName string, widths map[string]float64) {
	for col, width := range widths {
		_ = f.SetColWidth(sheetName, col, col, width) // #nosec G104
	}
}

// SetColStyles sets the style of multiple columns at once using a map (e.g., map[string]int{"A": styleID, "B": styleID}).
func SetColStyles(f *excelize.File, sheetName string, styles map[string]int) {
	for col, styleID := range styles {
		_ = f.SetColStyle(sheetName, col, styleID) // #nosec G104
	}
}

// SetDataColStyles applies column styles across the sheet and re-applies headerStyleID to row 1 (A1..headerCount)
// so excelize.SetColStyle does not overwrite header cell formatting.
func SetDataColStyles(f *excelize.File, sheetName string, colStyles map[string]int, headerCount int, headerStyleID int) {
	SetColStyles(f, sheetName, colStyles)
	if headerCount > 0 && headerStyleID > 0 {
		if lastCol, err := excelize.CoordinatesToCellName(headerCount, 1); err == nil {
			_ = f.SetCellStyle(sheetName, "A1", lastCol, headerStyleID) // #nosec G104
		}
	}
}

// TemplateConfig defines configuration options for generating dropdown-validated Excel templates.
type TemplateConfig struct {
	SheetName        string
	Headers          []string
	ColWidths        map[string]float64
	ValidationSheet  string
	ValidationCol    string // e.g., "B"
	ValidationList   []string
	ValidationTitle  string
	ValidationMsg    string
	ValidationMaxRow int // default 1002
}

// GenerateTemplateWithDropdown generates an Excel file containing a main sheet with styling and headers,
// plus a hidden validation sheet with dropdown data validation applied to the target column.
func GenerateTemplateWithDropdown(cfg TemplateConfig) *excelize.File {
	f := excelize.NewFile()
	mainSheet := cfg.SheetName
	if mainSheet == "" {
		mainSheet = "Sheet1"
	}
	_ = f.SetSheetName("Sheet1", mainSheet) // #nosec G104

	validSheet := cfg.ValidationSheet
	if validSheet == "" {
		validSheet = "DataValidasi"
	}

	if len(cfg.ValidationList) > 0 {
		_, _ = f.NewSheet(validSheet)            // #nosec G104
		_ = f.SetSheetVisible(validSheet, false) // #nosec G104

		for i, val := range cfg.ValidationList {
			cell, _ := excelize.CoordinatesToCellName(1, i+1)
			_ = f.SetCellValue(validSheet, cell, val) // #nosec G104
		}

		col := cfg.ValidationCol
		if col == "" {
			col = "B"
		}
		maxRow := cfg.ValidationMaxRow
		if maxRow <= 0 {
			maxRow = 1002
		}

		dv := excelize.NewDataValidation(true)
		dv.Sqref = fmt.Sprintf("%s2:%s%d", col, col, maxRow)

		title := cfg.ValidationTitle
		if title == "" {
			title = "Pilihan Tidak Valid"
		}
		msg := cfg.ValidationMsg
		if msg == "" {
			msg = "Silakan pilih nilai yang valid dari daftar dropdown."
		}
		dv.SetError(excelize.DataValidationErrorStyleWarning, title, msg)

		formula := fmt.Sprintf("%s!$A$1:$A$%d", validSheet, len(cfg.ValidationList))
		dv.SetSqrefDropList(formula)
		_ = f.AddDataValidation(mainSheet, dv) // #nosec G104
	}

	styles := InitExcelStyles(f)
	SetHeaders(f, mainSheet, cfg.Headers, styles.Header)
	if len(cfg.ColWidths) > 0 {
		SetColWidths(f, mainSheet, cfg.ColWidths)
	}

	return f
}

// GenerateExportBaseName returns a sanitized filename stem without trailing .xlsx or .zip extensions.
// Characters that could corrupt Content-Disposition headers or inject paths (\r, \n, quotes, slashes) are stripped.
func GenerateExportBaseName(customName, defaultPrefix string) string {
	base := sanitizeExportFileName(customName)
	if base == "" {
		base = sanitizeExportFileName(defaultPrefix)
		if base == "" {
			base = "Export"
		}
	}

	for {
		lower := strings.ToLower(base)
		switch {
		case strings.HasSuffix(lower, ".xlsx"):
			base = strings.TrimSpace(base[:len(base)-len(".xlsx")])
		case strings.HasSuffix(lower, ".zip"):
			base = strings.TrimSpace(base[:len(base)-len(".zip")])
		default:
			base = strings.TrimLeft(base, ".")
			if base == "" {
				return "Export"
			}
			return base
		}
	}
}

// GenerateExportFileName returns a sanitized .xlsx filename from customName if provided,
// or falls back to defaultPrefix.xlsx. Characters that could corrupt Content-Disposition headers
// or inject paths (\r, \n, quotes, slashes) are stripped.
func GenerateExportFileName(customName, defaultPrefix string) string {
	return GenerateExportBaseName(customName, defaultPrefix) + ".xlsx"
}

// GenerateExportZipFileName returns a sanitized .zip archive filename from customName if provided,
// stripping any trailing .xlsx/.zip extension and falling back to defaultPrefix.zip.
func GenerateExportZipFileName(customName, defaultPrefix string) string {
	return GenerateExportBaseName(customName, defaultPrefix) + ".zip"
}

func sanitizeExportFileName(raw string) string {
	cleaned := strings.Map(func(r rune) rune {
		switch r {
		case '\r', '\n', '"', '\'', '/', '\\', ';':
			return -1
		default:
			if r < 32 {
				return -1
			}
			return r
		}
	}, strings.TrimSpace(raw))
	cleaned = strings.ReplaceAll(cleaned, "..", "")
	cleaned = strings.TrimLeft(cleaned, ".")
	return strings.TrimSpace(cleaned)
}

// WriteExcelResponse streams an *excelize.File to the Gin response writer with standard attachment headers
// and guarantees that f.Close() is called to prevent resource leaks.
func WriteExcelResponse(c *gin.Context, f *excelize.File, fileName string) {
	if f == nil {
		ErrorResponse(c, http.StatusInternalServerError, "errors.template_generate_failed", "INTERNAL_ERROR")
		return
	}
	defer func() {
		_ = f.Close()
	}()

	cleanName := GenerateExportFileName(fileName, "Template")
	c.Header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=%s", cleanName))

	if err := f.Write(c.Writer); err != nil {
		_ = c.Error(err)
	}
}

