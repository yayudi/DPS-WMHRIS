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


