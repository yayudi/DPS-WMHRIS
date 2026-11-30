package usecase

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"io"
	"strconv"
	"strings"
	"testing"
	"time"

	analytics_dto "github.com/dps-wmhris/backend/internal/modules/analytics/application/dto"
	analytics_port "github.com/dps-wmhris/backend/internal/modules/analytics/port"
	inventory_dto "github.com/dps-wmhris/backend/internal/modules/inventory/application/dto"
	inventory_port "github.com/dps-wmhris/backend/internal/modules/inventory/port"
	system_domain "github.com/dps-wmhris/backend/internal/modules/system/domain"
	system_port "github.com/dps-wmhris/backend/internal/modules/system/port"
	"github.com/dps-wmhris/backend/internal/shared/kernel"
	"github.com/dps-wmhris/backend/internal/shared/utils"
	"github.com/xuri/excelize/v2"
)

type mockReportRepo7C struct {
	analytics_port.ReportRepository
	buildings  []string
	purposes   []string
	relations  []map[string]any
	exportJobs []system_domain.ExportJob
	reportRows []analytics_dto.StockReportRow
}

func (m *mockReportRepo7C) GetDistinctBuildings(_ context.Context) ([]string, error) {
	return m.buildings, nil
}

func (m *mockReportRepo7C) GetDistinctPurposes(_ context.Context) ([]string, error) {
	return m.purposes, nil
}

func (m *mockReportRepo7C) GetBuildingPurposeRelations(_ context.Context) ([]map[string]any, error) {
	return m.relations, nil
}

func (m *mockReportRepo7C) GetUserExportJobs(_ context.Context, _ int) ([]system_domain.ExportJob, error) {
	return m.exportJobs, nil
}

func (m *mockReportRepo7C) GetStockReportData(_ context.Context, _ analytics_dto.StockReportFilter) ([]analytics_dto.StockReportRow, error) {
	return m.reportRows, nil
}

type mockStatRepo7C struct {
	analytics_port.StatisticRepository
	invValues  []analytics_dto.InventoryValueResponse
	pkgRows    []analytics_dto.PackageComponentDBRow
	locLoads   []analytics_dto.LocationLoad
	locDetErr  error
}

func (m *mockStatRepo7C) GetInventoryValueStats(_ context.Context, _ analytics_dto.StatisticFilterRequest) ([]analytics_dto.InventoryValueResponse, error) {
	return m.invValues, nil
}

func (m *mockStatRepo7C) GetPackageComponentAnalysis(_ context.Context, _ analytics_dto.StatisticFilterRequest) ([]analytics_dto.PackageComponentDBRow, error) {
	return m.pkgRows, nil
}

func (m *mockStatRepo7C) GetLocationLoads(_ context.Context, _ analytics_dto.StatisticFilterRequest) ([]analytics_dto.LocationLoad, error) {
	return m.locLoads, nil
}

func (m *mockStatRepo7C) GetDuplicateLocations(_ context.Context, _ analytics_dto.StatisticFilterRequest) ([]analytics_dto.DuplicateProductLocation, error) {
	return []analytics_dto.DuplicateProductLocation{}, nil
}

func (m *mockStatRepo7C) GetLocationCapacityDetails(_ context.Context, _ int, _ analytics_dto.StatisticFilterRequest) ([]analytics_dto.LocationCapacityDetailResponse, error) {
	return nil, m.locDetErr
}

type mockJobRepo7C struct {
	system_port.JobRepository
	updateErr    error
	updatedState string
}

func (m *mockJobRepo7C) UpdateExportJobStatus(_ context.Context, _ int, status string, _ *string, _ *string) error {
	m.updatedState = status
	return m.updateErr
}

type mockStorageSvc7C struct {
	system_port.StorageService
	uploadedBytes       []byte
	uploadedKey         string
	uploadedContentType string
}

func (m *mockStorageSvc7C) UploadFile(_ context.Context, data []byte, fileName string, contentType string, _ string) (string, error) {
	m.uploadedBytes = append([]byte(nil), data...)
	m.uploadedKey = fileName
	m.uploadedContentType = contentType
	return "exports/" + fileName, nil
}

func TestReportService_NilSafeRelationsAndExportJobs(t *testing.T) {
	fp := "exports/test.xlsx"
	filters := `{"exportType":"CUSTOM_REPORT"}`
	repo := &mockReportRepo7C{
		buildings: []string{"B1"},
		purposes:  []string{"DISPLAY"},
		relations: []map[string]any{
			{"purpose": nil, "building": "B1"},       // Must skip safely without panic
			{"purpose": "DISPLAY", "building": "B1"}, // Valid
		},
		exportJobs: []system_domain.ExportJob{
			{ImmutableEntity: kernel.ImmutableEntity{ID: 10, CreatedAt: time.Now()}, Status: "COMPLETED", FilePath: &fp, Filters: &filters},
		},
	}

	svc := NewReportService(repo)
	ctx := context.Background()

	fRes, err := svc.GetReportFilters(ctx)
	if err != nil {
		t.Fatalf("GetReportFilters failed: %v", err)
	}
	if len(fRes.BuildingsByPurpose["DISPLAY"]) != 1 || fRes.BuildingsByPurpose["DISPLAY"][0] != "B1" {
		t.Fatalf("unexpected BuildingsByPurpose: %+v", fRes.BuildingsByPurpose)
	}

	jobs, err := svc.GetUserExportJobs(ctx, 1)
	if err != nil || len(jobs) != 1 || jobs[0].JobType != "CUSTOM_REPORT" || jobs[0].DownloadURL == nil || *jobs[0].DownloadURL != "/api/exports/download/10" {
		t.Fatalf("unexpected export jobs: %+v err=%v", jobs, err)
	}
}

func TestStatisticService_InventoryBoundariesAndDeterministicPackageSort(t *testing.T) {
	statRepo := &mockStatRepo7C{
		invValues: []analytics_dto.InventoryValueResponse{
			{ProductID: 1, SKU: "NEG", TotalQuantity: -2, TotalValue: 0},
			{ProductID: 2, SKU: "EMP", TotalQuantity: 0, TotalValue: 0},
			{ProductID: 3, SKU: "CRT", TotalQuantity: 49, TotalValue: 490},
			{ProductID: 4, SKU: "WRN", TotalQuantity: 50, TotalValue: 500},
			{ProductID: 5, SKU: "OVR100", TotalQuantity: 100, TotalValue: 1000},
		},
		pkgRows: []analytics_dto.PackageComponentDBRow{
			{ComponentProductID: 1, ComponentSKU: "SKU-B", CurrentStock: 5, SubtotalNeeded: 20},
			{ComponentProductID: 2, ComponentSKU: "SKU-A", CurrentStock: 5, SubtotalNeeded: 20},
			{ComponentProductID: 3, ComponentSKU: "SKU-TOP", CurrentStock: 5, SubtotalNeeded: 50},
		},
	}

	svc := NewStatisticService(statRepo, nil)
	ctx := context.Background()

	vals, err := svc.GetInventoryValueStatistics(ctx, analytics_dto.StatisticFilterRequest{})
	if err != nil || len(vals) != 5 {
		t.Fatalf("GetInventoryValueStatistics failed: len=%d err=%v", len(vals), err)
	}
	wantStatuses := []string{"NEGATIVE", "EMPTY", "CRITICAL", "WARNING", "OVERSTOCK"}
	for i, want := range wantStatuses {
		if vals[i].Status != want {
			t.Errorf("item %s (qty=%.0f): got status %q, want %q", vals[i].SKU, vals[i].TotalQuantity, vals[i].Status, want)
		}
	}

	pkgs, err := svc.GetPackageComponentAnalysis(ctx, analytics_dto.StatisticFilterRequest{})
	if err != nil || len(pkgs) != 3 {
		t.Fatalf("GetPackageComponentAnalysis failed: len=%d err=%v", len(pkgs), err)
	}
	if pkgs[0].SKU != "SKU-TOP" || pkgs[1].SKU != "SKU-A" || pkgs[2].SKU != "SKU-B" {
		t.Fatalf("expected deterministic order [SKU-TOP, SKU-A, SKU-B], got [%s, %s, %s]", pkgs[0].SKU, pkgs[1].SKU, pkgs[2].SKU)
	}
}

func TestExportService_PivotSKUPopulatedAndErrorPropagation(t *testing.T) {
	ctx := context.Background()
	locCode := "A-01"

	reportRepo := &mockReportRepo7C{
		reportRows: []analytics_dto.StockReportRow{
			{Sku: "SKU-PIVOT-1", NamaProduk: "Widget", Lokasi: &locCode, Kuantitas: 5},
		},
	}
	statRepo := &mockStatRepo7C{
		locLoads:  []analytics_dto.LocationLoad{{LocationID: 9, Code: "A-01"}},
		locDetErr: errors.New("db capacity timeout"),
	}
	statSvc := NewStatisticService(statRepo, nil)
	jobRepo := &mockJobRepo7C{}
	storageSvc := &mockStorageSvc7C{}
	exportSvc := NewExportService(jobRepo, statSvc, storageSvc, nil, reportRepo, nil, nil)

	// 1. Stock report Pivot Summary sheet MUST populate SKU column (regression test for pData["Sku"] bug)
	if err := exportSvc.ProcessExportStockReport(ctx, 1, `{}`); err != nil {
		t.Fatalf("ProcessExportStockReport failed: %v", err)
	}
	if len(storageSvc.uploadedBytes) == 0 || jobRepo.updatedState != "COMPLETED" {
		t.Fatalf("expected uploaded workbook and COMPLETED status, bytes=%d status=%q", len(storageSvc.uploadedBytes), jobRepo.updatedState)
	}
	wb, err := excelize.OpenReader(bytes.NewReader(storageSvc.uploadedBytes))
	if err != nil {
		t.Fatalf("failed to open exported xlsx: %v", err)
	}
	defer wb.Close()

	pivotSheet := wb.GetSheetName(wb.GetActiveSheetIndex())
	skuCell, err := wb.GetCellValue(pivotSheet, "A3")
	if err != nil || skuCell != "SKU-PIVOT-1" {
		t.Fatalf("Pivot sheet A3 must contain SKU-PIVOT-1, got %q err=%v", skuCell, err)
	}

	// 2. finalizeExportJob propagates jobRepo.UpdateExportJobStatus error
	jobRepo.updateErr = errors.New("db status write failed")
	if err := exportSvc.ProcessExportStockReport(ctx, 1, `{}`); !errors.Is(err, jobRepo.updateErr) {
		t.Fatalf("expected UpdateExportJobStatus error propagation, got %v", err)
	}
	jobRepo.updateErr = nil

	// 3. Malformed filtersJSON returns error instead of silently ignoring
	if err := exportSvc.ProcessExportStockMovement(ctx, 2, `{bad-json`); err == nil {
		t.Fatal("expected error on invalid filtersJSON")
	}

	// 4. Detailed location capacity export propagates GetLocationCapacityDetails DB error
	if err := exportSvc.ProcessExportLocationCapacity(ctx, 3, `{"exportFormat":"detailed"}`); err == nil {
		t.Fatal("expected error propagation when GetLocationCapacityDetails fails")
	}
}

type mockStockRepoBatchStream struct {
	inventory_port.StockRepository
	allLogs     []inventory_dto.BatchLogResponse
	calls       []inventory_dto.BatchLogFilter
	ignoreRange bool
}

func (m *mockStockRepoBatchStream) GetBatchLogs(_ context.Context, filter inventory_dto.BatchLogFilter) (utils.PaginatedResult[inventory_dto.BatchLogResponse], error) {
	m.calls = append(m.calls, filter)
	var out []inventory_dto.BatchLogResponse
	for _, item := range m.allLogs {
		if !m.ignoreRange && filter.BeforeID > 0 && item.ID >= filter.BeforeID {
			continue
		}
		out = append(out, item)
		if filter.Limit > 0 && len(out) >= filter.Limit {
			break
		}
	}
	return utils.PaginatedResult[inventory_dto.BatchLogResponse]{Data: out, Page: 1, Limit: filter.Limit}, nil
}

func TestExportService_ProcessExportBatchLogStreamingChunks(t *testing.T) {
	origChunk := batchLogExportChunkSize
	batchLogExportChunkSize = 2
	t.Cleanup(func() { batchLogExportChunkSize = origChunk })

	ctx := context.Background()
	stockRepo := &mockStockRepoBatchStream{
		allLogs: []inventory_dto.BatchLogResponse{
			{ID: 30, SKU: "SKU-30", ProductName: "Prod 30", MovementType: "INBOUND", Quantity: 100, CreatedAt: "2026-11-30T06:30:57Z", User: "alice"},
			{ID: 20, SKU: "SKU-20", ProductName: "Prod 20", MovementType: "SALE", Quantity: 50, CreatedAt: "2026-11-28 08:00:00", User: "bob"},
			{ID: 10, SKU: "SKU-10", ProductName: "Prod 10", MovementType: "TRANSFER", Quantity: 25, CreatedAt: "2026-11-28 07:00:00", User: "carol"},
		},
	}
	jobRepo := &mockJobRepo7C{}
	storageSvc := &mockStorageSvc7C{}
	exportSvc := NewExportService(jobRepo, nil, storageSvc, stockRepo, nil, nil, nil)

	if err := exportSvc.ProcessExportBatchLog(ctx, 42, `{}`); err != nil {
		t.Fatalf("ProcessExportBatchLog failed: %v", err)
	}
	if len(stockRepo.calls) != 2 {
		t.Fatalf("expected 2 chunk queries (2 rows + 1 row), got %d", len(stockRepo.calls))
	}
	if !stockRepo.calls[0].SkipCount || stockRepo.calls[0].BeforeID != 0 || stockRepo.calls[0].Limit != 2 {
		t.Fatalf("unexpected first chunk filter: %+v", stockRepo.calls[0])
	}
	if !stockRepo.calls[1].SkipCount || stockRepo.calls[1].BeforeID != 20 || stockRepo.calls[1].Limit != 2 {
		t.Fatalf("unexpected second chunk filter: %+v", stockRepo.calls[1])
	}
	if jobRepo.updatedState != "COMPLETED" {
		t.Fatalf("expected job status COMPLETED, got %q", jobRepo.updatedState)
	}

	wb, err := excelize.OpenReader(bytes.NewReader(storageSvc.uploadedBytes))
	if err != nil {
		t.Fatalf("failed to open streamed batch log xlsx: %v", err)
	}
	defer wb.Close()

	sheet := wb.GetSheetName(wb.GetActiveSheetIndex())
	wantRows := []struct {
		row string
		no  string
		sku string
		qty string
	}{
		{row: "2", no: "1", sku: "SKU-30", qty: "100"},
		{row: "3", no: "2", sku: "SKU-20", qty: "50"},
		{row: "4", no: "3", sku: "SKU-10", qty: "25"},
	}
	for _, want := range wantRows {
		noVal, _ := wb.GetCellValue(sheet, "A"+want.row)
		skuVal, _ := wb.GetCellValue(sheet, "C"+want.row)
		qtyVal, _ := wb.GetCellValue(sheet, "F"+want.row)
		if noVal != want.no || skuVal != want.sku || qtyVal != want.qty {
			t.Fatalf("row %s mismatch: got (no=%q, sku=%q, qty=%q), want (%q, %q, %q)",
				want.row, noVal, skuVal, qtyVal, want.no, want.sku, want.qty)
		}
	}

	// Verify Row 1 headers never leak raw i18n keys even without a registered hook
	hA1, _ := wb.GetCellValue(sheet, "A1")
	hB1, _ := wb.GetCellValue(sheet, "B1")
	hE1, _ := wb.GetCellValue(sheet, "E1")
	if hA1 != "No" || hB1 != "Tanggal" || hE1 != "Tipe Mutasi" {
		t.Fatalf("unexpected fallback headers: A1=%q B1=%q E1=%q", hA1, hB1, hE1)
	}

	// Verify B2 stores a numeric Excel serial timestamp (chronologically sortable) rendered in WIB
	formattedDate, err := wb.GetCellValue(sheet, "B2")
	if err != nil || formattedDate != "30 Nov 2026, 13:30:57" {
		t.Fatalf("B2 formatted WIB date mismatch: got %q err=%v", formattedDate, err)
	}
	rawSerial, err := wb.GetCellValue(sheet, "B2", excelize.Options{RawCellValue: true})
	if err != nil {
		t.Fatalf("B2 raw serial read failed: %v", err)
	}
	if _, parseErr := strconv.ParseFloat(rawSerial, 64); parseErr != nil {
		t.Fatalf("B2 must store a numeric Excel serial date for chronological sorting, got raw %q", rawSerial)
	}

	// Non-advancing keyset cursor must abort instead of looping infinitely
	stuckRepo := &mockStockRepoBatchStream{
		allLogs:     stockRepo.allLogs,
		ignoreRange: true,
	}
	stuckSvc := NewExportService(jobRepo, nil, storageSvc, stuckRepo, nil, nil, nil)
	if err := stuckSvc.ProcessExportBatchLog(ctx, 43, `{}`); err == nil {
		t.Fatal("expected error when keyset cursor does not advance")
	}
}

func TestExportService_ProcessExportBatchLogMultiPartAutoZip(t *testing.T) {
	origChunk := batchLogExportChunkSize
	origMaxRows := maxRowsPerExcelPart
	origMaxParts := maxExportParts
	t.Cleanup(func() {
		batchLogExportChunkSize = origChunk
		maxRowsPerExcelPart = origMaxRows
		maxExportParts = origMaxParts
	})

	ctx := context.Background()
	fiveLogs := []inventory_dto.BatchLogResponse{
		{ID: 50, SKU: "SKU-50", ProductName: "Prod 50", MovementType: "INBOUND", Quantity: 50, CreatedAt: "2026-11-30 10:00:00", User: "u1"},
		{ID: 40, SKU: "SKU-40", ProductName: "Prod 40", MovementType: "SALE", Quantity: 40, CreatedAt: "2026-11-29 10:00:00", User: "u2"},
		{ID: 30, SKU: "SKU-30", ProductName: "Prod 30", MovementType: "TRANSFER", Quantity: 30, CreatedAt: "2026-11-20 10:00:00", User: "u3"},
		{ID: 20, SKU: "SKU-20", ProductName: "Prod 20", MovementType: "INBOUND", Quantity: 20, CreatedAt: "2026-11-18 10:00:00", User: "u4"},
		{ID: 10, SKU: "SKU-10", ProductName: "Prod 10", MovementType: "OUT", Quantity: 10, CreatedAt: "2026-11-05 10:00:00", User: "u5"},
	}

	t.Run("exact boundary row count stays single xlsx without empty part 2", func(t *testing.T) {
		batchLogExportChunkSize = 2
		maxRowsPerExcelPart = 2
		maxExportParts = 5

		stockRepo := &mockStockRepoBatchStream{allLogs: fiveLogs[:2]}
		jobRepo := &mockJobRepo7C{}
		storageSvc := &mockStorageSvc7C{}
		exportSvc := NewExportService(jobRepo, nil, storageSvc, stockRepo, nil, nil, nil)

		if err := exportSvc.ProcessExportBatchLog(ctx, 50, `{"exportName":"boundary_report"}`); err != nil {
			t.Fatalf("ProcessExportBatchLog boundary failed: %v", err)
		}
		if storageSvc.uploadedKey != "boundary_report.xlsx" || storageSvc.uploadedContentType != excelContentType {
			t.Fatalf("expected single xlsx upload, got key=%q ct=%q", storageSvc.uploadedKey, storageSvc.uploadedContentType)
		}
	})

	t.Run("rows exceeding threshold roll over into multi-part zip with README.txt and valid workbooks", func(t *testing.T) {
		batchLogExportChunkSize = 2
		maxRowsPerExcelPart = 2
		maxExportParts = 5

		stockRepo := &mockStockRepoBatchStream{allLogs: fiveLogs}
		jobRepo := &mockJobRepo7C{}
		storageSvc := &mockStorageSvc7C{}
		exportSvc := NewExportService(jobRepo, nil, storageSvc, stockRepo, nil, nil, nil)

		if err := exportSvc.ProcessExportBatchLog(ctx, 51, `{"exportName":"mega_log.xlsx","startDate":"2026-11-01","endDate":"2026-11-30"}`); err != nil {
			t.Fatalf("ProcessExportBatchLog multi-part failed: %v", err)
		}
		if storageSvc.uploadedKey != "mega_log.zip" || storageSvc.uploadedContentType != zipContentType {
			t.Fatalf("expected zip upload, got key=%q ct=%q", storageSvc.uploadedKey, storageSvc.uploadedContentType)
		}
		if jobRepo.updatedState != "COMPLETED" {
			t.Fatalf("expected COMPLETED status, got %q", jobRepo.updatedState)
		}

		zr, err := zip.NewReader(bytes.NewReader(storageSvc.uploadedBytes), int64(len(storageSvc.uploadedBytes)))
		if err != nil {
			t.Fatalf("failed to open zip archive: %v", err)
		}
		if len(zr.File) != 4 {
			t.Fatalf("expected 4 zip entries (3 parts + README.txt), got %d", len(zr.File))
		}

		expectedParts := []struct {
			fileName string
			row2No   string
			row2SKU  string
			row3No   string
			row3SKU  string
		}{
			{
				fileName: "mega_log_part_01_2026-11-29_to_2026-11-30.xlsx",
				row2No:   "1", row2SKU: "SKU-50",
				row3No:   "2", row3SKU: "SKU-40",
			},
			{
				fileName: "mega_log_part_02_2026-11-18_to_2026-11-20.xlsx",
				row2No:   "3", row2SKU: "SKU-30",
				row3No:   "4", row3SKU: "SKU-20",
			},
			{
				fileName: "mega_log_part_03_2026-11-05.xlsx",
				row2No:   "5", row2SKU: "SKU-10",
			},
		}

		entries := make(map[string]*zip.File, len(zr.File))
		for _, f := range zr.File {
			entries[f.Name] = f
		}

		for _, exp := range expectedParts {
			zf := entries[exp.fileName]
			if zf == nil {
				t.Fatalf("missing expected part %q in zip entries", exp.fileName)
			}
			if zf.Method != zip.Store {
				t.Fatalf("part %q must use zip.Store, got method %d", exp.fileName, zf.Method)
			}
			rc, err := zf.Open()
			if err != nil {
				t.Fatalf("open %q failed: %v", exp.fileName, err)
			}
			partBytes, err := io.ReadAll(rc)
			_ = rc.Close()
			if err != nil {
				t.Fatalf("read %q failed: %v", exp.fileName, err)
			}

			wb, err := excelize.OpenReader(bytes.NewReader(partBytes))
			if err != nil {
				t.Fatalf("excelize open %q failed: %v", exp.fileName, err)
			}
			sheet := wb.GetSheetName(wb.GetActiveSheetIndex())
			no2, _ := wb.GetCellValue(sheet, "A2")
			sku2, _ := wb.GetCellValue(sheet, "C2")
			if no2 != exp.row2No || sku2 != exp.row2SKU {
				t.Fatalf("%s row 2 mismatch: got (%q, %q), want (%q, %q)", exp.fileName, no2, sku2, exp.row2No, exp.row2SKU)
			}
			if exp.row3SKU != "" {
				no3, _ := wb.GetCellValue(sheet, "A3")
				sku3, _ := wb.GetCellValue(sheet, "C3")
				if no3 != exp.row3No || sku3 != exp.row3SKU {
					t.Fatalf("%s row 3 mismatch: got (%q, %q), want (%q, %q)", exp.fileName, no3, sku3, exp.row3No, exp.row3SKU)
				}
			}
			_ = wb.Close()
		}

		readme := entries["README.txt"]
		if readme == nil {
			t.Fatal("missing README.txt manifest in zip archive")
		}
		rc, err := readme.Open()
		if err != nil {
			t.Fatalf("open README.txt failed: %v", err)
		}
		manifestBytes, _ := io.ReadAll(rc)
		_ = rc.Close()
		manifest := string(manifestBytes)
		if !strings.Contains(manifest, "Total Parts  : 3") || !strings.Contains(manifest, "Total Rows   : 5") {
			t.Fatalf("unexpected manifest content:\n%s", manifest)
		}
	})

	t.Run("exceeding maxExportParts fails early without uploading partial output", func(t *testing.T) {
		batchLogExportChunkSize = 2
		maxRowsPerExcelPart = 2
		maxExportParts = 2

		stockRepo := &mockStockRepoBatchStream{allLogs: fiveLogs}
		jobRepo := &mockJobRepo7C{}
		storageSvc := &mockStorageSvc7C{}
		exportSvc := NewExportService(jobRepo, nil, storageSvc, stockRepo, nil, nil, nil)

		if err := exportSvc.ProcessExportBatchLog(ctx, 52, `{}`); err == nil {
			t.Fatal("expected error when dataset exceeds maxExportParts")
		}
		if storageSvc.uploadedKey != "" {
			t.Fatalf("must not upload partial archive on max-parts failure, uploaded=%q", storageSvc.uploadedKey)
		}
	})
}
