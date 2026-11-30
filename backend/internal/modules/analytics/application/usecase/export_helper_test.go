package usecase

import (
	"archive/zip"
	"bytes"
	"context"
	"io"
	"strings"
	"testing"
	"time"

	system_port "github.com/dps-wmhris/backend/internal/modules/system/port"
)

func TestParseCatalogExportFilter(t *testing.T) {
	tests := []struct {
		name             string
		filtersJSON      string
		forcePackageOnly bool
		wantSearch       string
		wantStatus       string
		wantPkgOnly      bool
		wantErr          bool
	}{
		{
			name:             "Empty JSON fallback defaults",
			filtersJSON:      "",
			forcePackageOnly: false,
			wantSearch:       "",
			wantStatus:       "active",
			wantPkgOnly:      false,
			wantErr:          false,
		},
		{
			name:             "Custom filters parsed successfully",
			filtersJSON:      `{"search":"ABC","status":"inactive","isPackage":true}`,
			forcePackageOnly: false,
			wantSearch:       "ABC",
			wantStatus:       "inactive",
			wantPkgOnly:      true,
			wantErr:          false,
		},
		{
			name:             "Force package only flag overrides false isPackage",
			filtersJSON:      `{"search":"XYZ","status":"all","isPackage":false}`,
			forcePackageOnly: true,
			wantSearch:       "XYZ",
			wantStatus:       "all",
			wantPkgOnly:      true,
			wantErr:          false,
		},
		{
			name:             "Invalid JSON returns error",
			filtersJSON:      `{invalid-json}`,
			forcePackageOnly: false,
			wantErr:          true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			res, err := parseCatalogExportFilter(tt.filtersJSON, tt.forcePackageOnly)
			if (err != nil) != tt.wantErr {
				t.Fatalf("parseCatalogExportFilter() error = %v, wantErr %v", err, tt.wantErr)
			}
			if tt.wantErr {
				return
			}
			if res.FilterReq.Search != tt.wantSearch {
				t.Errorf("Search = %v, want %v", res.FilterReq.Search, tt.wantSearch)
			}
			if res.Status != tt.wantStatus {
				t.Errorf("Status = %v, want %v", res.Status, tt.wantStatus)
			}
			isPkg := res.FilterReq.PackageOnly != nil && *res.FilterReq.PackageOnly
			if isPkg != tt.wantPkgOnly {
				t.Errorf("PackageOnly = %v, want %v", isPkg, tt.wantPkgOnly)
			}
		})
	}

	t.Run("Preserves location, building, floor, minusOnly, and string is_package/packageOnly filters", func(t *testing.T) {
		res, err := parseCatalogExportFilter(`{"location":"gudang","building":"A19","floor":2,"minusOnly":"true","is_package":"false","categoryId":7}`, false)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if res.FilterReq.Location != "gudang" || res.FilterReq.Building != "A19" || res.FilterReq.Floor != "2" || res.FilterReq.CategoryID != "7" {
			t.Fatalf("unexpected location/category filters: %+v", res.FilterReq)
		}
		if res.FilterReq.StockStatus != "negative" {
			t.Fatalf("expected minusOnly=true to map to StockStatus='negative', got %q", res.FilterReq.StockStatus)
		}
		if res.FilterReq.IsPackage == nil || *res.FilterReq.IsPackage {
			t.Fatalf("expected is_package='false' to set IsPackage=&false, got %v", res.FilterReq.IsPackage)
		}

		resPkg, err := parseCatalogExportFilter(`{"packageOnly":"true"}`, false)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if resPkg.FilterReq.PackageOnly == nil || !*resPkg.FilterReq.PackageOnly {
			t.Fatalf("expected packageOnly='true' to set PackageOnly=&true")
		}
	})
}

func TestResolveRollingDateRange(t *testing.T) {
	now := time.Date(2026, 11, 28, 10, 0, 0, 0, time.UTC)

	tests := []struct {
		name      string
		start     string
		end       string
		lookback  int
		wantStart string
		wantEnd   string
	}{
		{
			name:      "both omitted uses rolling window ending today",
			lookback:  90,
			wantStart: "2026-08-30",
			wantEnd:   "2026-11-28",
		},
		{
			name:      "only startDate provided defaults endDate to today",
			start:     "2026-10-01",
			lookback:  90,
			wantStart: "2026-10-01",
			wantEnd:   "2026-11-28",
		},
		{
			name:      "only endDate provided anchors lookback to endDate",
			end:       "2025-12-31",
			lookback:  365,
			wantStart: "2024-12-31",
			wantEnd:   "2025-12-31",
		},
		{
			name:      "both provided preserved verbatim",
			start:     "2026-01-01",
			end:       "2026-06-30",
			lookback:  90,
			wantStart: "2026-01-01",
			wantEnd:   "2026-06-30",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			gotStart, gotEnd := resolveRollingDateRange(tc.start, tc.end, tc.lookback, now)
			if gotStart != tc.wantStart || gotEnd != tc.wantEnd {
				t.Fatalf("resolveRollingDateRange(%q, %q, %d) = (%q, %q), want (%q, %q)",
					tc.start, tc.end, tc.lookback, gotStart, gotEnd, tc.wantStart, tc.wantEnd)
			}
		})
	}
}

type mockMultiPartStorage struct {
	system_port.StorageService
	fileName    string
	contentType string
	folder      string
	payload     []byte
}

func (m *mockMultiPartStorage) UploadFile(_ context.Context, data []byte, fileName, contentType, folder string) (string, error) {
	m.fileName = fileName
	m.contentType = contentType
	m.folder = folder
	m.payload = append([]byte(nil), data...)
	return folder + "/" + fileName, nil
}

func TestFormatExportPartFileName(t *testing.T) {
	tests := []struct {
		name    string
		base    string
		partNo  int
		minDate string
		maxDate string
		want    string
	}{
		{
			name:    "date range normalized chronologically",
			base:    "batch_log.xlsx",
			partNo:  1,
			minDate: "2026-11-15 09:00:00",
			maxDate: "2026-11-01 08:00:00",
			want:    "batch_log_part_01_2026-11-01_to_2026-11-15.xlsx",
		},
		{
			name:    "same date omits redundant range suffix",
			base:    "batch_log",
			partNo:  2,
			minDate: "2026-11-28 08:00:00",
			maxDate: "2026-11-28 17:00:00",
			want:    "batch_log_part_02_2026-11-28.xlsx",
		},
		{
			name:   "missing dates falls back to part number only",
			base:   "",
			partNo: 3,
			want:   "export_part_03.xlsx",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if got := formatExportPartFileName(tc.base, tc.partNo, tc.minDate, tc.maxDate); got != tc.want {
				t.Fatalf("formatExportPartFileName() = %q, want %q", got, tc.want)
			}
		})
	}
}

func TestFinalizeMultiPartExportJob_SingleAndZip(t *testing.T) {
	ctx := context.Background()
	now := time.Date(2026, 11, 30, 9, 0, 0, 0, time.UTC)

	t.Run("single part uploads directly as xlsx without zip wrapper", func(t *testing.T) {
		storage := &mockMultiPartStorage{}
		jobRepo := &mockJobRepo7C{}
		meta := multiPartExportMeta{
			JobID:       101,
			ExportType:  "BATCH_LOG_EXPORT",
			BaseName:    "batch_log_nov.xlsx",
			StartDate:   "2026-11-01",
			EndDate:     "2026-11-30",
			GeneratedAt: now,
		}
		parts := []exportPartEntry{
			{PartNumber: 1, RowCount: 10, Data: []byte("fake-xlsx-bytes")},
		}

		if err := finalizeMultiPartExportJob(ctx, meta, parts, "exports", jobRepo, storage); err != nil {
			t.Fatalf("finalizeMultiPartExportJob single part failed: %v", err)
		}
		if storage.fileName != "batch_log_nov.xlsx" || storage.contentType != excelContentType {
			t.Fatalf("unexpected upload metadata: file=%q ct=%q", storage.fileName, storage.contentType)
		}
		if string(storage.payload) != "fake-xlsx-bytes" || jobRepo.updatedState != "COMPLETED" {
			t.Fatalf("unexpected payload or job state: payload=%q state=%q", string(storage.payload), jobRepo.updatedState)
		}
	})

	t.Run("multiple parts pack into zip with zip.Store for xlsx and README.txt manifest", func(t *testing.T) {
		storage := &mockMultiPartStorage{}
		jobRepo := &mockJobRepo7C{}
		meta := multiPartExportMeta{
			JobID:       102,
			ExportType:  "BATCH_LOG_EXPORT",
			BaseName:    "batch_log_nov.xlsx",
			StartDate:   "2026-11-01",
			EndDate:     "2026-11-30",
			GeneratedAt: now,
		}
		parts := []exportPartEntry{
			{
				PartNumber: 1,
				FileName:   formatExportPartFileName(meta.BaseName, 1, "2026-11-16", "2026-11-30"),
				MinDate:    "2026-11-16",
				MaxDate:    "2026-11-30",
				RowCount:   250000,
				Data:       []byte("xlsx-part-1"),
			},
			{
				PartNumber: 2,
				FileName:   formatExportPartFileName(meta.BaseName, 2, "2026-11-01", "2026-11-15"),
				MinDate:    "2026-11-01",
				MaxDate:    "2026-11-15",
				RowCount:   120000,
				Data:       []byte("xlsx-part-2"),
			},
		}

		if err := finalizeMultiPartExportJob(ctx, meta, parts, "exports", jobRepo, storage); err != nil {
			t.Fatalf("finalizeMultiPartExportJob zip failed: %v", err)
		}
		if storage.fileName != "batch_log_nov.zip" || storage.contentType != zipContentType {
			t.Fatalf("unexpected zip upload metadata: file=%q ct=%q", storage.fileName, storage.contentType)
		}
		if jobRepo.updatedState != "COMPLETED" {
			t.Fatalf("expected COMPLETED status, got %q", jobRepo.updatedState)
		}

		zr, err := zip.NewReader(bytes.NewReader(storage.payload), int64(len(storage.payload)))
		if err != nil {
			t.Fatalf("failed to open zip payload: %v", err)
		}
		if len(zr.File) != 3 {
			t.Fatalf("expected 3 zip entries (2 parts + README.txt), got %d", len(zr.File))
		}

		entries := make(map[string]*zip.File, len(zr.File))
		for _, f := range zr.File {
			entries[f.Name] = f
		}

		p1 := entries["batch_log_nov_part_01_2026-11-16_to_2026-11-30.xlsx"]
		p2 := entries["batch_log_nov_part_02_2026-11-01_to_2026-11-15.xlsx"]
		readme := entries["README.txt"]
		if p1 == nil || p2 == nil || readme == nil {
			t.Fatalf("missing expected zip entries: %+v", entries)
		}
		if p1.Method != zip.Store || p2.Method != zip.Store {
			t.Fatalf("expected zip.Store for xlsx entries, got p1=%d p2=%d", p1.Method, p2.Method)
		}
		if readme.Method != zip.Deflate {
			t.Fatalf("expected zip.Deflate for README.txt, got %d", readme.Method)
		}

		rc, err := readme.Open()
		if err != nil {
			t.Fatalf("failed to open README.txt: %v", err)
		}
		defer rc.Close()
		manifestBytes, err := io.ReadAll(rc)
		if err != nil {
			t.Fatalf("failed to read README.txt: %v", err)
		}
		manifest := string(manifestBytes)
		for _, want := range []string{
			"Job ID       : 102",
			"Date Filter  : 01 Nov 2026 - 30 Nov 2026",
			"Generated At : 30 Nov 2026, 16:00:00 WIB",
			"Total Parts  : 2",
			"Total Rows   : 370,000",
			p1.Name + " (Rows: 250,000 | Dates: 16 Nov 2026 - 30 Nov 2026)",
			p2.Name + " (Rows: 120,000 | Dates: 01 Nov 2026 - 15 Nov 2026)",
		} {
			if !strings.Contains(manifest, want) {
				t.Errorf("README.txt missing %q:\n%s", want, manifest)
			}
		}
	})

	t.Run("zero parts returns error", func(t *testing.T) {
		storage := &mockMultiPartStorage{}
		jobRepo := &mockJobRepo7C{}
		if err := finalizeMultiPartExportJob(ctx, multiPartExportMeta{JobID: 103}, nil, "exports", jobRepo, storage); err == nil {
			t.Fatal("expected error when finalizing zero parts")
		}
	})
}

func TestParseExcelDateTimeWIB(t *testing.T) {
	tests := []struct {
		name   string
		raw    string
		wantOK bool
		want   string
	}{
		{"RFC3339 UTC converts +7h to WIB wall-clock", "2026-11-30T06:30:57Z", true, "2026-11-30 13:30:57"},
		{"RFC3339 with WIB offset preserves wall-clock", "2026-11-30T13:30:57+07:00", true, "2026-11-30 13:30:57"},
		{"MySQL datetime keeps wall-clock", "2026-11-30 09:15:00", true, "2026-11-30 09:15:00"},
		{"invalid string returns false", "not-a-timestamp", false, ""},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got, ok := parseExcelDateTimeWIB(tc.raw)
			if ok != tc.wantOK {
				t.Fatalf("parseExcelDateTimeWIB(%q) ok=%v, want %v", tc.raw, ok, tc.wantOK)
			}
			if ok && got.Format("2006-01-02 15:04:05") != tc.want {
				t.Fatalf("parseExcelDateTimeWIB(%q) = %q, want %q", tc.raw, got.Format("2006-01-02 15:04:05"), tc.want)
			}
		})
	}
}

func TestParseExcelDateWIB(t *testing.T) {
	tests := []struct {
		name   string
		raw    string
		wantOK bool
		want   string
	}{
		{"valid daily ISO date", "2026-11-30", true, "2026-11-30 00:00:00"},
		{"trimmed daily ISO date", " 2026-01-05 ", true, "2026-01-05 00:00:00"},
		{"monthly bucket stays string", "2026-11", false, ""},
		{"yearly bucket stays string", "2026", false, ""},
		{"datetime rejected by date-only parser", "2026-11-30 13:30:57", false, ""},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got, ok := parseExcelDateWIB(tc.raw)
			if ok != tc.wantOK {
				t.Fatalf("parseExcelDateWIB(%q) ok=%v, want %v", tc.raw, ok, tc.wantOK)
			}
			if ok && got.Format("2006-01-02 15:04:05") != tc.want {
				t.Fatalf("parseExcelDateWIB(%q) = %q, want %q", tc.raw, got.Format("2006-01-02 15:04:05"), tc.want)
			}
		})
	}
}

