package utils_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/dps-wmhris/backend/internal/shared/i18n"
	"github.com/dps-wmhris/backend/internal/shared/utils"
	"github.com/gin-gonic/gin"
	"github.com/xuri/excelize/v2"
)

func TestGenerateTemplateWithDropdown(t *testing.T) {
	cfg := utils.TemplateConfig{
		SheetName:        "Input Stok",
		Headers:          []string{"SKU", "LT (Lokasi)", "ACTUAL", "NOTES"},
		ColWidths:        map[string]float64{"A": 25, "B": 20, "C": 10, "D": 35},
		ValidationSheet:  "DataValidasi",
		ValidationCol:    "B",
		ValidationList:   []string{"LOC-01", "LOC-02", "LOC-03"},
		ValidationTitle:  "Lokasi Tidak Valid",
		ValidationMsg:    "Silakan pilih lokasi yang valid dari daftar dropdown.",
		ValidationMaxRow: 500,
	}

	f := utils.GenerateTemplateWithDropdown(cfg)
	if f == nil {
		t.Fatal("expected non-nil excelize.File")
	}
	defer f.Close()

	// Verify main sheet
	sheetList := f.GetSheetList()
	hasMainSheet := false
	hasValidSheet := false
	for _, s := range sheetList {
		if s == "Input Stok" {
			hasMainSheet = true
		}
		if s == "DataValidasi" {
			hasValidSheet = true
		}
	}

	if !hasMainSheet {
		t.Errorf("expected sheet 'Input Stok' in %v", sheetList)
	}
	if !hasValidSheet {
		t.Errorf("expected validation sheet 'DataValidasi' in %v", sheetList)
	}

	// Verify headers
	cellA1, _ := f.GetCellValue("Input Stok", "A1")
	cellB1, _ := f.GetCellValue("Input Stok", "B1")
	cellC1, _ := f.GetCellValue("Input Stok", "C1")
	cellD1, _ := f.GetCellValue("Input Stok", "D1")

	if cellA1 != "SKU" || cellB1 != "LT (Lokasi)" || cellC1 != "ACTUAL" || cellD1 != "NOTES" {
		t.Errorf("unexpected headers: %s, %s, %s, %s", cellA1, cellB1, cellC1, cellD1)
	}

	// Verify validation values
	val1, _ := f.GetCellValue("DataValidasi", "A1")
	val2, _ := f.GetCellValue("DataValidasi", "A2")
	val3, _ := f.GetCellValue("DataValidasi", "A3")

	if val1 != "LOC-01" || val2 != "LOC-02" || val3 != "LOC-03" {
		t.Errorf("unexpected validation values: %s, %s, %s", val1, val2, val3)
	}
}

func TestSetLocalizedHeaders(t *testing.T) {
	f := excelize.NewFile()
	defer f.Close()

	sheetName := "TestSheet"
	_ = f.SetSheetName("Sheet1", sheetName)
	styles := utils.InitExcelStyles(f)

	ctx := context.WithValue(context.Background(), i18n.LocaleContextKey, "id-ID")
	headers := []string{"common.label.sku", "common.label.product_name", "Raw Literal"}

	utils.SetLocalizedHeaders(ctx, f, sheetName, headers, styles.Header)

	cellA1, _ := f.GetCellValue(sheetName, "A1")
	cellB1, _ := f.GetCellValue(sheetName, "B1")
	cellC1, _ := f.GetCellValue(sheetName, "C1")

	if cellA1 == "" {
		t.Errorf("expected cell A1 to be populated, got empty")
	}
	if cellB1 == "" {
		t.Errorf("expected cell B1 to be populated, got empty")
	}
	if cellC1 != "Raw Literal" {
		t.Errorf("expected cell C1 to be 'Raw Literal', got '%s'", cellC1)
	}
}

func TestGenerateExportFileName(t *testing.T) {
	tests := []struct {
		customName    string
		defaultPrefix string
		wantSuffix    string
	}{
		{"custom_export", "stock", "custom_export.xlsx"},
		{"custom_export.xlsx", "stock", "custom_export.xlsx"},
		{"", "stock_summary", "stock_summary.xlsx"},
		{"evil\r\nSet-Cookie: a=b\"/../../report", "stock", "evilSet-Cookie: a=breport.xlsx"},
	}

	for _, tt := range tests {
		got := utils.GenerateExportFileName(tt.customName, tt.defaultPrefix)
		if !strings.HasSuffix(got, tt.wantSuffix) {
			t.Errorf("GenerateExportFileName(%q, %q) = %q, want suffix %q", tt.customName, tt.defaultPrefix, got, tt.wantSuffix)
		}
	}
}

func TestGenerateExportZipFileName(t *testing.T) {
	tests := []struct {
		customName    string
		defaultPrefix string
		want          string
	}{
		{"custom_export", "batch_log_export", "custom_export.zip"},
		{"custom_export.xlsx", "batch_log_export", "custom_export.zip"},
		{"custom_export.XLSX", "batch_log_export", "custom_export.zip"},
		{"custom_export.ZIP", "batch_log_export", "custom_export.zip"},
		{"", "batch_log_export", "batch_log_export.zip"},
		{"", "", "Export.zip"},
		{"evil\r\n\"/../../report.xlsx", "batch_log_export", "evilreport.zip"},
	}

	for _, tt := range tests {
		got := utils.GenerateExportZipFileName(tt.customName, tt.defaultPrefix)
		if got != tt.want {
			t.Errorf("GenerateExportZipFileName(%q, %q) = %q, want %q", tt.customName, tt.defaultPrefix, got, tt.want)
		}
	}
}

func TestWriteExcelResponse(t *testing.T) {
	gin.SetMode(gin.TestMode)

	t.Run("Streams excel file with proper headers and closes file", func(t *testing.T) {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)

		f := excelize.NewFile()
		_ = f.SetCellValue("Sheet1", "A1", "Test Header")

		utils.WriteExcelResponse(c, f, "test_template.xlsx")

		if w.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d", w.Code)
		}
		contentType := w.Header().Get("Content-Type")
		expectedCT := "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
		if contentType != expectedCT {
			t.Errorf("expected Content-Type %q, got %q", expectedCT, contentType)
		}
		contentDisp := w.Header().Get("Content-Disposition")
		expectedCD := "attachment; filename=test_template.xlsx"
		if contentDisp != expectedCD {
			t.Errorf("expected Content-Disposition %q, got %q", expectedCD, contentDisp)
		}
		if w.Body.Len() == 0 {
			t.Errorf("expected non-empty response body")
		}
	})

	t.Run("Returns 500 when file is nil", func(t *testing.T) {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)

		utils.WriteExcelResponse(c, nil, "nil_template.xlsx")

		if w.Code != http.StatusInternalServerError {
			t.Errorf("expected status 500, got %d", w.Code)
		}
	})
}

func TestTranslateOrFallback_And_ResolveLocalizedHeaders(t *testing.T) {
	i18n.RegisterLookupHook(nil)
	defer i18n.RegisterLookupHook(nil)

	ctxID := i18n.WithLocale(context.Background(), "id-ID")
	ctxEN := i18n.WithLocale(context.Background(), "en-US")

	// Built-in fallback dictionary activates when DB lookup hook is unset or misses a key.
	gotID := utils.ResolveLocalizedHeaders(ctxID, []string{
		"common.label.product_name",
		"analytics.export.col_weight_g",
		"analytics.capacity.col_location_code",
		"Component_1",
	})
	wantID := []string{"Nama Produk", "Berat (g)", "Kode Lokasi", "Component_1"}
	for i := range wantID {
		if gotID[i] != wantID[i] {
			t.Errorf("id-ID header[%d]: got %q, want %q", i, gotID[i], wantID[i])
		}
	}

	gotEN := utils.ResolveLocalizedHeaders(ctxEN, []string{
		"common.label.product_name",
		"analytics.export.col_weight_g",
		"analytics.capacity.col_location_code",
		"Component_1",
	})
	wantEN := []string{"Product Name", "Weight (g)", "Location Code", "Component_1"}
	for i := range wantEN {
		if gotEN[i] != wantEN[i] {
			t.Errorf("en-US header[%d]: got %q, want %q", i, gotEN[i], wantEN[i])
		}
	}

	// Explicit fallback beats built-in dictionary when DB key is missing.
	if got := utils.TranslateOrFallback(ctxID, "analytics.export.col_notes", "Catatan Khusus"); got != "Catatan Khusus" {
		t.Errorf("expected explicit fallback 'Catatan Khusus', got %q", got)
	}

	// DB translation hook takes precedence over both explicit fallback and built-in dictionary.
	i18n.RegisterLookupHook(func(_ context.Context, locale, fullKey string) (string, bool) {
		if locale == "id-ID" && fullKey == "common.label.product_name" {
			return "Nama Barang (DB)", true
		}
		return "", false
	})
	if got := utils.TranslateOrFallback(ctxID, "common.label.product_name", "Fallback"); got != "Nama Barang (DB)" {
		t.Errorf("expected DB lookup 'Nama Barang (DB)', got %q", got)
	}
}

func TestInitExcelStyles_DateAndSetDataColStyles(t *testing.T) {
	f := excelize.NewFile()
	defer f.Close()

	sheetName := "Timeline"
	_ = f.SetSheetName("Sheet1", sheetName)
	styles := utils.InitExcelStyles(f)

	if styles.Date <= 0 || styles.DateTime <= 0 {
		t.Fatalf("expected positive style IDs for Date (%d) and DateTime (%d)", styles.Date, styles.DateTime)
	}

	utils.SetLocalizedHeaders(context.Background(), f, sheetName, []string{
		"common.label.date",
		"analytics.export.col_total_inbound",
	}, styles.Header)
	_ = f.SetSheetRow(sheetName, "A2", &[]any{"2026-11-30", 1250})

	utils.SetDataColStyles(f, sheetName, map[string]int{
		"A": styles.Date,
		"B": styles.NumInt,
	}, 2, styles.Header)

	headerStyleA1, err := f.GetCellStyle(sheetName, "A1")
	if err != nil || headerStyleA1 != styles.Header {
		t.Fatalf("expected A1 header style %d to be preserved, got %d (err=%v)", styles.Header, headerStyleA1, err)
	}
	headerStyleB1, err := f.GetCellStyle(sheetName, "B1")
	if err != nil || headerStyleB1 != styles.Header {
		t.Fatalf("expected B1 header style %d to be preserved, got %d (err=%v)", styles.Header, headerStyleB1, err)
	}
	dataStyleB2, err := f.GetCellStyle(sheetName, "B2")
	if err != nil || dataStyleB2 != styles.NumInt {
		t.Fatalf("expected B2 data style %d, got %d (err=%v)", styles.NumInt, dataStyleB2, err)
	}
}

func TestWriteExcelResponse_NilFileReturnsLocalizedError(t *testing.T) {
	gin.SetMode(gin.TestMode)

	i18n.RegisterLookupHook(func(ctx context.Context, locale, key string) (string, bool) {
		if key == "errors.template_generate_failed" {
			if locale == "en-US" {
				return "Failed to generate Excel template.", true
			}
			return "Gagal membuat template Excel.", true
		}
		return "", false
	})
	t.Cleanup(func() { i18n.RegisterLookupHook(nil) })

	for locale, wantMsg := range map[string]string{
		"id-ID": "Gagal membuat template Excel.",
		"en-US": "Failed to generate Excel template.",
	} {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Set(i18n.GinLocaleKey, locale)

		utils.WriteExcelResponse(c, nil, "Template.xlsx")
		if w.Code != http.StatusInternalServerError {
			t.Fatalf("[%s] expected 500, got %d", locale, w.Code)
		}
		if !strings.Contains(w.Body.String(), wantMsg) {
			t.Errorf("[%s] expected body to contain %q, got %s", locale, wantMsg, w.Body.String())
		}
	}
}


