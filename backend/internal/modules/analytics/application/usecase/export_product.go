package usecase

import (
	"context"
	"fmt"
	"time"

	"github.com/dps-wmhris/backend/internal/shared/i18n"
	"github.com/dps-wmhris/backend/internal/shared/utils"
	"github.com/xuri/excelize/v2"
)

type productPartState struct {
	partNumber int
	f          *excelize.File
	sw         *excelize.StreamWriter
	styles     utils.ExcelStyles
	rowCount   int
}

// ProcessExportProduct streams a product master export via chunked pagination and excelize.StreamWriter,
// uploading a single .xlsx when <= maxRowsPerExcelPart or an auto-packaged multi-part .zip otherwise.
func (s *exportServiceImpl) ProcessExportProduct(ctx context.Context, jobID int, filtersJSON string) error {
	parsedFilter, err := parseCatalogExportFilter(filtersJSON, false)
	if err != nil {
		return fmt.Errorf("invalid filters: %w", err)
	}
	req := parsedFilter.FilterReq
	status := parsedFilter.Status
	exportName := parsedFilter.ExportName

	chunkSize := productExportChunkSize
	if chunkSize <= 0 {
		chunkSize = 5000
	}
	maxPartRows := effectiveMaxRowsPerExcelPart()
	maxParts := effectiveMaxExportParts()

	defaultPrefix := "Product_Master"
	if status != "" && status != "all" {
		defaultPrefix += "_" + status
	}
	baseName := utils.GenerateExportBaseName(exportName, defaultPrefix)

	sheetName := sanitizeExcelSheetName(i18n.T(ctx, "analytics.export.sheet_product_master"), "Product Master")
	colWidths := []float64{18, 45, 22, 16, 15, 15, 12, 14}
	headerLabels := utils.ResolveLocalizedHeaders(ctx, []string{
		"common.label.sku",
		"common.label.product_name",
		"common.label.category",
		"common.label.price",
		"analytics.export.col_weight_g",
		"analytics.export.col_total_stock",
		"common.status.active",
		"analytics.export.col_is_package",
	})

	openPart := func(partNo int) (*productPartState, error) {
		f := excelize.NewFile()
		styles := utils.InitExcelStyles(f)
		_ = f.SetSheetName("Sheet1", sheetName) // #nosec G104

		sw, err := f.NewStreamWriter(sheetName)
		if err != nil {
			closeWorkbook(f)
			return nil, fmt.Errorf("failed to initialize product export stream writer (part %d): %w", partNo, err)
		}

		for i, width := range colWidths {
			if err := sw.SetColWidth(i+1, i+1, width); err != nil {
				closeWorkbook(f)
				return nil, fmt.Errorf("failed to configure product export column %d width (part %d): %w", i+1, partNo, err)
			}
		}

		headerRow := make([]any, len(headerLabels))
		for i, label := range headerLabels {
			headerRow[i] = excelize.Cell{StyleID: styles.Header, Value: label}
		}
		if err := sw.SetRow("A1", headerRow); err != nil {
			closeWorkbook(f)
			return nil, fmt.Errorf("failed to write product export header row (part %d): %w", partNo, err)
		}

		return &productPartState{
			partNumber: partNo,
			f:          f,
			sw:         sw,
			styles:     styles,
		}, nil
	}

	closePart := func(state *productPartState) (exportPartEntry, error) {
		defer closeWorkbook(state.f)
		if err := state.sw.Flush(); err != nil {
			return exportPartEntry{}, fmt.Errorf("failed to flush product export stream (part %d): %w", state.partNumber, err)
		}
		data, err := serializeWorkbookBytes(state.f)
		if err != nil {
			return exportPartEntry{}, fmt.Errorf("failed to serialize product export workbook (part %d): %w", state.partNumber, err)
		}
		return exportPartEntry{
			PartNumber: state.partNumber,
			FileName:   formatExportPartFileName(baseName, state.partNumber, "", ""),
			RowCount:   state.rowCount,
			Data:       data,
		}, nil
	}

	activePart, err := openPart(1)
	if err != nil {
		return err
	}
	defer func() {
		if activePart != nil && activePart.f != nil {
			closeWorkbook(activePart.f)
		}
	}()

	parts := make([]exportPartEntry, 0, 1)
	exportedRows := 0
	req.Page = 1
	req.Limit = chunkSize

	for {
		res, total, err := s.productRepo.GetProductsWithFilters(ctx, req)
		if err != nil {
			return fmt.Errorf("failed to fetch products (page %d): %w", req.Page, err)
		}
		if len(res) == 0 {
			break
		}

		for _, row := range res {
			if activePart.rowCount >= maxPartRows {
				completedPart, err := closePart(activePart)
				activePart = nil
				if err != nil {
					return err
				}
				parts = append(parts, completedPart)
				if len(parts) >= maxParts {
					return fmt.Errorf("product export exceeds maximum allowed limit (%d parts / %d rows); please narrow filters", maxParts, maxParts*maxPartRows)
				}
				activePart, err = openPart(len(parts) + 1)
				if err != nil {
					return err
				}
			}

			catName := ""
			if row.CategoryName != nil {
				catName = *row.CategoryName
			}
			isActive := 0
			if row.IsActive {
				isActive = 1
			}
			isPkg := 0
			if row.IsPackage {
				isPkg = 1
			}

			activePart.rowCount++
			exportedRows++
			cell, _ := excelize.CoordinatesToCellName(1, activePart.rowCount+1)
			if err := activePart.sw.SetRow(cell, []any{
				row.SKU,
				row.Name,
				catName,
				excelize.Cell{StyleID: activePart.styles.NumDec, Value: row.Price},
				excelize.Cell{StyleID: activePart.styles.NumDec, Value: row.Weight},
				excelize.Cell{StyleID: activePart.styles.NumInt, Value: row.TotalStock},
				excelize.Cell{StyleID: activePart.styles.NumInt, Value: isActive},
				excelize.Cell{StyleID: activePart.styles.NumInt, Value: isPkg},
			}); err != nil {
				return fmt.Errorf("failed to stream product row %d (part %d): %w", activePart.rowCount, activePart.partNumber, err)
			}
		}

		if len(res) < chunkSize || (total > 0 && exportedRows >= total) {
			break
		}
		req.Page++
	}

	finalPart, err := closePart(activePart)
	activePart = nil
	if err != nil {
		return err
	}
	parts = append(parts, finalPart)

	meta := multiPartExportMeta{
		JobID:       jobID,
		ExportType:  "PRODUCT_MASTER",
		BaseName:    baseName,
		GeneratedAt: time.Now(),
	}
	return finalizeMultiPartExportJob(ctx, meta, parts, "exports/products", s.jobRepo, s.storageService)
}
