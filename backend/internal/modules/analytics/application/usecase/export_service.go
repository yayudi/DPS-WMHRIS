package usecase

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"math"
	"time"

	analytics_dto "github.com/dps-wmhris/backend/internal/modules/analytics/application/dto"
	analytics_port "github.com/dps-wmhris/backend/internal/modules/analytics/port"
	catalog_port "github.com/dps-wmhris/backend/internal/modules/catalog/port"
	inventory_dto "github.com/dps-wmhris/backend/internal/modules/inventory/application/dto"
	inventory_port "github.com/dps-wmhris/backend/internal/modules/inventory/port"
	system_port "github.com/dps-wmhris/backend/internal/modules/system/port"
	"github.com/dps-wmhris/backend/internal/shared/i18n"
	"github.com/dps-wmhris/backend/internal/shared/utils"
	"github.com/xuri/excelize/v2"
)

func translateStockMovementStatus(ctx context.Context, status string) string {
	switch status {
	case "SAFE":
		return utils.TranslateOrFallback(ctx, "analytics.movement.status_safe", "")
	case "NEGATIVE":
		return utils.TranslateOrFallback(ctx, "analytics.movement.status_negative", "")
	case "EMPTY":
		return utils.TranslateOrFallback(ctx, "analytics.movement.status_empty", "")
	case "CRITICAL":
		return utils.TranslateOrFallback(ctx, "analytics.movement.status_critical", "")
	case "WARNING":
		return utils.TranslateOrFallback(ctx, "analytics.movement.status_warning", "")
	case "OVERSTOCK":
		return utils.TranslateOrFallback(ctx, "analytics.movement.status_overstock", "")
	default:
		return status
	}
}

// ExportService is a compatibility alias for analytics/port.ExportService.
type ExportService = analytics_port.ExportService

type exportServiceImpl struct {
	jobRepo          system_port.JobRepository
	statisticService analytics_port.StatisticService
	storageService   system_port.StorageService
	stockRepo        inventory_port.StockRepository
	reportRepo       analytics_port.ReportRepository
	productRepo      catalog_port.ProductRepository
	categoryRepo     catalog_port.CategoryRepository
}

// NewExportService creates an ExportService wired with ports for background worker Excel exports.
func NewExportService(
	jobRepo system_port.JobRepository,
	statisticService analytics_port.StatisticService,
	storageService system_port.StorageService,
	stockRepo inventory_port.StockRepository,
	reportRepo analytics_port.ReportRepository,
	productRepo catalog_port.ProductRepository,
	categoryRepo catalog_port.CategoryRepository,
) analytics_port.ExportService {
	return &exportServiceImpl{
		jobRepo:          jobRepo,
		statisticService: statisticService,
		storageService:   storageService,
		stockRepo:        stockRepo,
		reportRepo:       reportRepo,
		productRepo:      productRepo,
		categoryRepo:     categoryRepo,
	}
}

func closeWorkbook(f *excelize.File) {
	if err := f.Close(); err != nil {
		log.Printf("failed to close excel workbook: %v", err)
	}
}

func (s *exportServiceImpl) ProcessExportStockMovement(ctx context.Context, jobID int, filtersJSON string) error {
	var exportReq analytics_dto.ExportStatisticRequest
	if filtersJSON != "" {
		if err := json.Unmarshal([]byte(filtersJSON), &exportReq); err != nil {
			return fmt.Errorf("invalid stock movement export filters: %w", err)
		}
	}
	req := exportReq.ToStatisticFilter()
	req.StartDate, req.EndDate = resolveRollingDateRange(req.StartDate, req.EndDate, defaultBatchLogExportLookbackDays, time.Now())

	data, err := s.statisticService.GetStockMovementStatistics(ctx, req)
	if err != nil {
		return err
	}

	f := excelize.NewFile()
	defer closeWorkbook(f)
	styles := utils.InitExcelStyles(f)

	sheetName := sanitizeExcelSheetName(i18n.T(ctx, "analytics.export.sheet_stock_movements"), "Stock Movements")
	_ = f.SetSheetName("Sheet1", sheetName) // #nosec G104

	headers := []string{
		"common.label.sku",
		"common.label.product_name",
		"common.label.current_stock",
		"analytics.export.col_total_sold",
		"analytics.export.col_total_inbound",
		"analytics.export.col_daily_avg_sold",
		"analytics.export.col_est_days_out",
		"common.label.status",
	}
	utils.SetLocalizedHeaders(ctx, f, sheetName, headers, styles.Header)

	for r, row := range data.Summary {
		var estimasi any = ""
		if row.DaysOfInventory != nil {
			if *row.DaysOfInventory == -1 {
				estimasi = "N/A"
			} else {
				estimasi = math.Round(*row.DaysOfInventory*10) / 10
			}
		}

		_ = f.SetSheetRow(sheetName, fmt.Sprintf("A%d", r+2), &[]any{ // #nosec G104
			row.SKU, row.Name, row.CurrentStock, row.TotalSold, row.TotalInbound, row.AvgDailySales, estimasi, translateStockMovementStatus(ctx, row.Status),
		})
	}

	utils.SetDataColStyles(f, sheetName, map[string]int{
		"C": styles.NumInt,
		"D": styles.NumInt,
		"E": styles.NumInt,
		"F": styles.NumDec,
		"G": styles.NumDec,
	}, len(headers), styles.Header)

	utils.SetColWidths(f, sheetName, map[string]float64{
		"A": 15, "B": 40, "C": 15, "D": 15,
		"E": 15, "F": 25, "G": 20, "H": 20,
	})

	fileName := utils.GenerateExportFileName(req.ExportName, "stock_movement_export")
	return finalizeExportJob(ctx, f, jobID, fileName, "exports", s.jobRepo, s.storageService)
}

func (s *exportServiceImpl) ProcessExportStockTimeline(ctx context.Context, jobID int, filtersJSON string) error {
	var exportReq analytics_dto.ExportTimelineRequest
	if filtersJSON != "" {
		if err := json.Unmarshal([]byte(filtersJSON), &exportReq); err != nil {
			return fmt.Errorf("invalid stock timeline export filters: %w", err)
		}
	}
	req := exportReq.ToStatisticFilter()

	req.StartDate, req.EndDate = resolveRollingDateRange(req.StartDate, req.EndDate, defaultTimelineExportLookbackDays, time.Now())

	data, err := s.statisticService.GetStockTimelineStatistics(ctx, req)
	if err != nil {
		return err
	}

	f := excelize.NewFile()
	defer closeWorkbook(f)
	styles := utils.InitExcelStyles(f)

	sheetName := sanitizeExcelSheetName(i18n.T(ctx, "analytics.timeline.title"), "Stock Timeline")
	_ = f.SetSheetName("Sheet1", sheetName) // #nosec G104

	headers := []string{
		"common.label.date",
		"analytics.export.col_total_inbound",
		"analytics.export.col_total_outbound",
		"analytics.export.col_net_change",
	}
	utils.SetLocalizedHeaders(ctx, f, sheetName, headers, styles.Header)

	hasDailyDates := false
	for r, row := range data {
		var dateCell any = row.Date
		if serialDate, ok := parseExcelDateWIB(row.Date); ok {
			dateCell = serialDate
			hasDailyDates = true
		}
		_ = f.SetSheetRow(sheetName, fmt.Sprintf("A%d", r+2), &[]any{dateCell, row.TotalIn, row.TotalOut, row.NetChange}) // #nosec G104
	}

	colStyles := map[string]int{
		"B": styles.NumInt,
		"C": styles.NumInt,
		"D": styles.NumInt,
	}
	if hasDailyDates {
		colStyles["A"] = styles.Date
	}
	utils.SetDataColStyles(f, sheetName, colStyles, len(headers), styles.Header)

	utils.SetColWidths(f, sheetName, map[string]float64{"A": 20, "B": 20, "C": 20, "D": 20})

	fileName := utils.GenerateExportFileName(req.ExportName, "stock_timeline_export")
	return finalizeExportJob(ctx, f, jobID, fileName, "exports", s.jobRepo, s.storageService)
}

type batchLogPartState struct {
	partNumber int
	f          *excelize.File
	sw         *excelize.StreamWriter
	styles     utils.ExcelStyles
	rowCount   int
	minDate    string
	maxDate    string
}

func (s *exportServiceImpl) ProcessExportBatchLog(ctx context.Context, jobID int, filtersJSON string) error {
	var filter inventory_dto.BatchLogFilter
	if filtersJSON != "" {
		if err := json.Unmarshal([]byte(filtersJSON), &filter); err != nil {
			return fmt.Errorf("invalid batch log export filters: %w", err)
		}
	}

	filter.StartDate, filter.EndDate = resolveRollingDateRange(filter.StartDate, filter.EndDate, defaultBatchLogExportLookbackDays, time.Now())

	chunkSize := batchLogExportChunkSize
	if chunkSize <= 0 {
		chunkSize = 5000
	}
	maxPartRows := effectiveMaxRowsPerExcelPart()
	maxParts := effectiveMaxExportParts()
	baseName := utils.GenerateExportBaseName(filter.ExportName, "batch_log_export")

	filter.Page = 1
	filter.Limit = chunkSize
	filter.BeforeID = 0
	filter.SkipCount = true

	sheetName := sanitizeExcelSheetName(i18n.T(ctx, "analytics.export.sheet_batch_log"), "Batch Log")
	colWidths := []float64{5, 24, 15, 35, 30, 15, 15, 15, 35, 25}
	headerLabels := utils.ResolveLocalizedHeaders(ctx, []string{
		"analytics.export.col_no",
		"common.label.date",
		"common.label.sku",
		"common.label.product_name",
		"analytics.export.col_mutation_type",
		"common.label.quantity",
		"common.label.from_location",
		"common.label.to_location",
		"analytics.export.col_notes",
		"common.label.user",
	})

	openPart := func(partNo int) (*batchLogPartState, error) {
		f := excelize.NewFile()
		styles := utils.InitExcelStyles(f)
		_ = f.SetSheetName("Sheet1", sheetName) // #nosec G104

		sw, err := f.NewStreamWriter(sheetName)
		if err != nil {
			closeWorkbook(f)
			return nil, fmt.Errorf("failed to initialize batch log stream writer (part %d): %w", partNo, err)
		}

		for i, width := range colWidths {
			if err := sw.SetColWidth(i+1, i+1, width); err != nil {
				closeWorkbook(f)
				return nil, fmt.Errorf("failed to configure batch log column %d width (part %d): %w", i+1, partNo, err)
			}
		}

		headerRow := make([]any, len(headerLabels))
		for i, label := range headerLabels {
			headerRow[i] = excelize.Cell{StyleID: styles.Header, Value: label}
		}
		if err := sw.SetRow("A1", headerRow); err != nil {
			closeWorkbook(f)
			return nil, fmt.Errorf("failed to write batch log header row (part %d): %w", partNo, err)
		}

		return &batchLogPartState{
			partNumber: partNo,
			f:          f,
			sw:         sw,
			styles:     styles,
		}, nil
	}

	sealPart := func(part *batchLogPartState) (exportPartEntry, error) {
		defer closeWorkbook(part.f)
		if err := part.sw.Flush(); err != nil {
			return exportPartEntry{}, fmt.Errorf("failed to flush batch log stream writer (part %d): %w", part.partNumber, err)
		}
		data, err := serializeWorkbookBytes(part.f)
		if err != nil {
			return exportPartEntry{}, fmt.Errorf("failed to serialize batch log workbook (part %d): %w", part.partNumber, err)
		}
		return exportPartEntry{
			PartNumber: part.partNumber,
			FileName:   formatExportPartFileName(baseName, part.partNumber, part.minDate, part.maxDate),
			MinDate:    part.minDate,
			MaxDate:    part.maxDate,
			RowCount:   part.rowCount,
			Data:       data,
		}, nil
	}

	activePart, err := openPart(1)
	if err != nil {
		return err
	}
	defer func() {
		if activePart != nil {
			closeWorkbook(activePart.f)
		}
	}()

	var parts []exportPartEntry
	globalRowIdx := 0

	for {
		if err := ctx.Err(); err != nil {
			return err
		}

		result, err := s.stockRepo.GetBatchLogs(ctx, filter)
		if err != nil {
			return err
		}
		if len(result.Data) == 0 {
			break
		}

		lastID := 0
		for _, logItem := range result.Data {
			if activePart.rowCount >= maxPartRows {
				sealed, err := sealPart(activePart)
				activePart = nil
				if err != nil {
					return err
				}
				parts = append(parts, sealed)

				if len(parts) >= maxParts {
					return fmt.Errorf(
						"batch log export exceeds maximum capacity of %d parts (%d rows); please narrow the date range",
						maxParts,
						maxParts*maxPartRows,
					)
				}

				nextPart, err := openPart(len(parts) + 1)
				if err != nil {
					return err
				}
				activePart = nextPart
			}

			globalRowIdx++
			activePart.rowCount++
			cell, err := excelize.CoordinatesToCellName(1, activePart.rowCount+1)
			if err != nil {
				return fmt.Errorf("failed to build cell coordinate for row %d (part %d): %w", activePart.rowCount+1, activePart.partNumber, err)
			}
			var dateCell any = logItem.CreatedAt
			if excelTime, ok := parseExcelDateTimeWIB(logItem.CreatedAt); ok {
				dateCell = excelize.Cell{StyleID: activePart.styles.DateTime, Value: excelTime}
			}
			if err := activePart.sw.SetRow(cell, []any{
				globalRowIdx,
				dateCell,
				logItem.SKU,
				logItem.ProductName,
				logItem.MovementType,
				excelize.Cell{StyleID: activePart.styles.NumInt, Value: logItem.Quantity},
				logItem.FromLocation,
				logItem.ToLocation,
				logItem.Notes,
				logItem.User,
			}); err != nil {
				return fmt.Errorf("failed to stream batch log row %d (part %d): %w", globalRowIdx, activePart.partNumber, err)
			}

			if tok := extractDateToken(logItem.CreatedAt); tok != "" {
				if activePart.minDate == "" || tok < activePart.minDate {
					activePart.minDate = tok
				}
				if activePart.maxDate == "" || tok > activePart.maxDate {
					activePart.maxDate = tok
				}
			}
			lastID = logItem.ID
		}

		if len(result.Data) < filter.Limit || lastID <= 0 {
			break
		}
		if filter.BeforeID > 0 && lastID >= filter.BeforeID {
			return fmt.Errorf("batch log keyset cursor did not advance (lastID=%d, beforeID=%d)", lastID, filter.BeforeID)
		}
		filter.BeforeID = lastID
	}

	sealedFinal, err := sealPart(activePart)
	activePart = nil
	if err != nil {
		return err
	}
	parts = append(parts, sealedFinal)

	meta := multiPartExportMeta{
		JobID:       jobID,
		ExportType:  "BATCH_LOG_EXPORT",
		BaseName:    baseName,
		StartDate:   filter.StartDate,
		EndDate:     filter.EndDate,
		GeneratedAt: time.Now().UTC(),
	}
	return finalizeMultiPartExportJob(ctx, meta, parts, "exports", s.jobRepo, s.storageService)
}

func (s *exportServiceImpl) ProcessExportStockReport(ctx context.Context, jobID int, filtersJSON string) error {
	var filter analytics_dto.StockReportFilter
	if filtersJSON != "" {
		if err := json.Unmarshal([]byte(filtersJSON), &filter); err != nil {
			return fmt.Errorf("failed to parse filters: %w", err)
		}
	}

	data, err := s.reportRepo.GetStockReportData(ctx, filter)
	if err != nil {
		return err
	}

	f := excelize.NewFile()
	defer closeWorkbook(f)
	styles := utils.InitExcelStyles(f)

	rawSheet := sanitizeExcelSheetName(i18n.T(ctx, "analytics.export.sheet_raw_data"), "Raw Data")
	_ = f.SetSheetName("Sheet1", rawSheet) // #nosec G104

	utils.SetLocalizedHeaders(ctx, f, rawSheet, []string{
		"common.label.sku",
		"common.label.product_name",
		"common.label.location",
		"common.label.quantity",
	}, styles.Header)
	utils.SetColWidths(f, rawSheet, map[string]float64{"A": 20, "B": 50, "C": 15, "D": 12})

	numIntFmt := "#,##0"
	redIntStyle, _ := f.NewStyle(&excelize.Style{
		Font:         &excelize.Font{Color: "#9C0006"},
		CustomNumFmt: &numIntFmt,
	})
	boldRedIntStyle, _ := f.NewStyle(&excelize.Style{
		Font:         &excelize.Font{Color: "#9C0006", Bold: true},
		CustomNumFmt: &numIntFmt,
	})
	boldIntStyle, _ := f.NewStyle(&excelize.Style{
		Font:         &excelize.Font{Bold: true},
		CustomNumFmt: &numIntFmt,
	})

	pivotData := make(map[string]map[string]any)
	var skus []string
	var locationCodes []string
	locSet := make(map[string]bool)
	var negativeRawRows []int

	rowIdx := 2
	for _, row := range data {
		lokasi := "-"
		if row.Lokasi != nil && *row.Lokasi != "" {
			lokasi = *row.Lokasi
		}

		_ = f.SetSheetRow(rawSheet, fmt.Sprintf("A%d", rowIdx), &[]any{row.Sku, row.NamaProduk, lokasi, row.Kuantitas}) // #nosec G104

		if row.Kuantitas < 0 {
			negativeRawRows = append(negativeRawRows, rowIdx)
		}

		if _, exists := pivotData[row.Sku]; !exists {
			pivotData[row.Sku] = map[string]any{
				"SKU":        row.Sku,
				"NamaProduk": row.NamaProduk,
				"GrandTotal": 0,
			}
			skus = append(skus, row.Sku)
		}

		if lokasi != "-" {
			if !locSet[lokasi] {
				locSet[lokasi] = true
				locationCodes = append(locationCodes, lokasi)
			}
			val, _ := pivotData[row.Sku][lokasi].(int)
			pivotData[row.Sku][lokasi] = val + row.Kuantitas
		}

		total, _ := pivotData[row.Sku]["GrandTotal"].(int)
		pivotData[row.Sku]["GrandTotal"] = total + row.Kuantitas

		rowIdx++
	}

	utils.SetDataColStyles(f, rawSheet, map[string]int{"D": styles.NumInt}, 4, styles.Header)
	for _, negRow := range negativeRawRows {
		cell := fmt.Sprintf("D%d", negRow)
		_ = f.SetCellStyle(rawSheet, cell, cell, redIntStyle) // #nosec G104
	}

	// Create Pivot Summary Sheet
	pivotSheet := sanitizeExcelSheetName(i18n.T(ctx, "analytics.export.sheet_stock_summary"), "Stock Summary")
	_, _ = f.NewSheet(pivotSheet) // #nosec G104

	_ = f.MergeCell(pivotSheet, "A1", "B1")                                                                      // #nosec G104
	_ = f.SetCellValue(pivotSheet, "A1", utils.TranslateOrFallback(ctx, "analytics.export.title_stock_summary", "")) // #nosec G104
	titleStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Size: 14, Bold: true},
		Alignment: &excelize.Alignment{Horizontal: "center"},
	})
	_ = f.SetCellStyle(pivotSheet, "A1", "A1", titleStyle) // #nosec G104

	headers := []any{
		utils.TranslateOrFallback(ctx, "common.label.sku", ""),
		utils.TranslateOrFallback(ctx, "common.label.product_name", ""),
	}
	colIdx := 3
	for _, loc := range locationCodes {
		headers = append(headers, loc)
		colName, _ := excelize.ColumnNumberToName(colIdx)
		_ = f.SetColWidth(pivotSheet, colName, colName, 10) // #nosec G104
		colIdx++
	}
	headers = append(headers, utils.TranslateOrFallback(ctx, "analytics.export.col_grand_total", ""))
	colName, _ := excelize.ColumnNumberToName(colIdx)
	_ = f.SetColWidth(pivotSheet, colName, colName, 15) // #nosec G104

	_ = f.SetSheetRow(pivotSheet, "A2", &headers)                                     // #nosec G104
	_ = f.SetCellStyle(pivotSheet, "A2", fmt.Sprintf("%s2", colName), styles.Header) // #nosec G104
	_ = f.SetColWidth(pivotSheet, "A", "A", 20)                                       // #nosec G104
	_ = f.SetColWidth(pivotSheet, "B", "B", 50)                                       // #nosec G104

	pRowIdx := 3
	for _, sku := range skus {
		pData := pivotData[sku]
		row := []any{pData["SKU"], pData["NamaProduk"]}

		type styledPivotCell struct {
			cell    string
			styleID int
		}
		rowStyles := make([]styledPivotCell, 0, len(locationCodes))

		cIdx := 3
		for _, loc := range locationCodes {
			val, ok := pData[loc].(int)
			if ok && val != 0 {
				row = append(row, val)
				cName, _ := excelize.ColumnNumberToName(cIdx)
				cellName := fmt.Sprintf("%s%d", cName, pRowIdx)
				if val < 0 {
					rowStyles = append(rowStyles, styledPivotCell{cell: cellName, styleID: redIntStyle})
				} else {
					rowStyles = append(rowStyles, styledPivotCell{cell: cellName, styleID: styles.NumInt})
				}
			} else {
				row = append(row, "")
			}
			cIdx++
		}

		gt, _ := pData["GrandTotal"].(int)
		row = append(row, gt)
		_ = f.SetSheetRow(pivotSheet, fmt.Sprintf("A%d", pRowIdx), &row) // #nosec G104

		for _, sc := range rowStyles {
			_ = f.SetCellStyle(pivotSheet, sc.cell, sc.cell, sc.styleID) // #nosec G104
		}

		cName, _ := excelize.ColumnNumberToName(cIdx)
		cellName := fmt.Sprintf("%s%d", cName, pRowIdx)
		if gt < 0 {
			_ = f.SetCellStyle(pivotSheet, cellName, cellName, boldRedIntStyle) // #nosec G104
		} else {
			_ = f.SetCellStyle(pivotSheet, cellName, cellName, boldIntStyle) // #nosec G104
		}

		pRowIdx++
	}

	if idx, err := f.GetSheetIndex(pivotSheet); err == nil {
		f.SetActiveSheet(idx)
	}

	fileName := utils.GenerateExportFileName(filter.ExportName, "stock_report")
	return finalizeExportJob(ctx, f, jobID, fileName, "exports", s.jobRepo, s.storageService)
}

func (s *exportServiceImpl) ProcessExportLocationCapacity(ctx context.Context, jobID int, filtersJSON string) error {
	var req analytics_dto.ExportLocationCapacityRequest
	if filtersJSON != "" {
		if err := json.Unmarshal([]byte(filtersJSON), &req); err != nil {
			return fmt.Errorf("invalid location capacity export filters: %w", err)
		}
	}

	statFilters := req.ToStatisticFilter()

	data, err := s.statisticService.GetLocationAnalysis(ctx, statFilters)
	if err != nil {
		return err
	}

	f := excelize.NewFile()
	defer closeWorkbook(f)
	styles := utils.InitExcelStyles(f)

	sheetName := sanitizeExcelSheetName(i18n.T(ctx, "analytics.export.sheet_location_capacity"), "Location Capacity")
	_ = f.SetSheetName("Sheet1", sheetName) // #nosec G104

	isDetailed := req.ExportFormat == "detailed"

	if !isDetailed {
		headers := []string{
			"analytics.capacity.col_location_code",
			"common.label.building",
			"common.label.floor",
			"common.label.purpose",
			"analytics.capacity.col_sku_count",
			"common.label.quantity",
			"analytics.capacity.col_weight",
			"analytics.export.col_volume_cbm",
		}
		utils.SetLocalizedHeaders(ctx, f, sheetName, headers, styles.Header)

		var totalSKU, totalQty float64
		var totalWeight, totalCBM float64

		for r, row := range data.LocationLoads {
			building := ""
			if row.Building != nil {
				building = *row.Building
			}
			floor := ""
			if row.Floor != nil {
				floor = *row.Floor
			}
			purpose := ""
			if row.Purpose != nil {
				purpose = *row.Purpose
			}

			_ = f.SetSheetRow(sheetName, fmt.Sprintf("A%d", r+2), &[]any{ // #nosec G104
				row.Code, building, floor, purpose, row.TotalProducts, row.TotalQuantity, row.TotalWeight / 1000, row.TotalCBM,
			})

			totalSKU += row.TotalProducts
			totalQty += row.TotalQuantity
			totalWeight += row.TotalWeight / 1000
			totalCBM += row.TotalCBM
		}

		lastRow := len(data.LocationLoads) + 2
		grandTotalLabel := utils.TranslateOrFallback(ctx, "analytics.export.col_grand_total", "Grand Total")
		_ = f.SetSheetRow(sheetName, fmt.Sprintf("A%d", lastRow), &[]any{grandTotalLabel, "", "", "", totalSKU, totalQty, totalWeight, totalCBM}) // #nosec G104
		_ = f.MergeCell(sheetName, fmt.Sprintf("A%d", lastRow), fmt.Sprintf("D%d", lastRow))                                                      // #nosec G104

		utils.SetDataColStyles(f, sheetName, map[string]int{
			"E": styles.NumInt, "F": styles.NumInt,
			"G": styles.NumDec, "H": styles.NumDec,
		}, len(headers), styles.Header)

		_ = f.SetCellStyle(sheetName, fmt.Sprintf("A%d", lastRow), fmt.Sprintf("D%d", lastRow), styles.Total)         // #nosec G104
		_ = f.SetCellStyle(sheetName, fmt.Sprintf("E%d", lastRow), fmt.Sprintf("F%d", lastRow), styles.TotalInt)      // #nosec G104
		_ = f.SetCellStyle(sheetName, fmt.Sprintf("G%d", lastRow), fmt.Sprintf("H%d", lastRow), styles.TotalDec)      // #nosec G104
		utils.SetColWidths(f, sheetName, map[string]float64{"A": 20, "B": 20, "C": 15, "D": 20, "E": 20, "F": 20, "G": 20, "H": 20})
	} else {
		headers := []string{
			"analytics.capacity.col_location_code",
			"common.label.building",
			"common.label.floor",
			"common.label.sku",
			"common.label.product_name",
			"common.label.category",
			"common.label.quantity",
			"analytics.capacity.col_weight",
			"analytics.export.col_volume_cbm",
		}
		utils.SetLocalizedHeaders(ctx, f, sheetName, headers, styles.Header)

		currentRow := 2
		var totalQty int
		var totalWeight, totalCBM float64

		for _, loc := range data.LocationLoads {
			details, err := s.statisticService.GetLocationCapacityDetails(ctx, loc.LocationID, statFilters)
			if err != nil {
				return fmt.Errorf("failed to fetch location capacity details for location %d: %w", loc.LocationID, err)
			}
			if len(details) == 0 {
				continue
			}

			building := ""
			if loc.Building != nil {
				building = *loc.Building
			}
			floor := ""
			if loc.Floor != nil {
				floor = *loc.Floor
			}

			for _, det := range details {
				_ = f.SetSheetRow(sheetName, fmt.Sprintf("A%d", currentRow), &[]any{ // #nosec G104
					loc.Code, building, floor, det.SKU, det.Name, det.CategoryName, det.Quantity, det.TotalWeight / 1000, det.TotalCBM,
				})

				totalQty += det.Quantity
				totalWeight += det.TotalWeight / 1000
				totalCBM += det.TotalCBM
				currentRow++
			}
		}

		grandTotalLabel := utils.TranslateOrFallback(ctx, "analytics.export.col_grand_total", "Grand Total")
		_ = f.SetSheetRow(sheetName, fmt.Sprintf("A%d", currentRow), &[]any{grandTotalLabel, "", "", "", "", "", totalQty, totalWeight, totalCBM}) // #nosec G104
		_ = f.MergeCell(sheetName, fmt.Sprintf("A%d", currentRow), fmt.Sprintf("F%d", currentRow))                                                 // #nosec G104

		utils.SetDataColStyles(f, sheetName, map[string]int{
			"G": styles.NumInt, "H": styles.NumDec, "I": styles.NumDec,
		}, len(headers), styles.Header)

		_ = f.SetCellStyle(sheetName, fmt.Sprintf("A%d", currentRow), fmt.Sprintf("F%d", currentRow), styles.Total)    // #nosec G104
		_ = f.SetCellStyle(sheetName, fmt.Sprintf("G%d", currentRow), fmt.Sprintf("G%d", currentRow), styles.TotalInt) // #nosec G104
		_ = f.SetCellStyle(sheetName, fmt.Sprintf("H%d", currentRow), fmt.Sprintf("I%d", currentRow), styles.TotalDec) // #nosec G104

		utils.SetColWidths(f, sheetName, map[string]float64{
			"A": 20, "B": 20, "C": 15, "D": 20,
			"E": 35, "F": 15, "G": 20, "H": 20, "I": 20,
		})
	}

	fileName := utils.GenerateExportFileName(req.ExportName, "location_capacity_export")
	return finalizeExportJob(ctx, f, jobID, fileName, "exports", s.jobRepo, s.storageService)
}
