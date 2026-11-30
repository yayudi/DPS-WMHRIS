package usecase

import (
	"context"
	"fmt"
	"log"

	catalog_dto "github.com/dps-wmhris/backend/internal/modules/catalog/application/dto"
	"github.com/dps-wmhris/backend/internal/shared/i18n"
	"github.com/dps-wmhris/backend/internal/shared/utils"
	"github.com/xuri/excelize/v2"
)

// ProcessExportPackage generates a package catalog Excel workbook with component columns and a category reference sheet.
func (s *exportServiceImpl) ProcessExportPackage(ctx context.Context, jobID int, filtersJSON string) error {
	parsedFilter, err := parseCatalogExportFilter(filtersJSON, true)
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
	req.Page = 1
	req.Limit = chunkSize

	var res []catalog_dto.ProductDetailResponse
	for {
		pageRows, total, err := s.productRepo.GetProductsWithFilters(ctx, req)
		if err != nil {
			return fmt.Errorf("failed to fetch packages (page %d): %w", req.Page, err)
		}
		if len(pageRows) == 0 {
			break
		}
		res = append(res, pageRows...)
		if len(pageRows) < chunkSize || (total > 0 && len(res) >= total) {
			break
		}
		req.Page++
	}

	maxComponentCount := 0
	for _, row := range res {
		if len(row.Components) > maxComponentCount {
			maxComponentCount = len(row.Components)
		}
	}
	if maxComponentCount < 5 {
		maxComponentCount = 5
	}

	f := excelize.NewFile()
	defer closeWorkbook(f)

	sheetName := sanitizeExcelSheetName(i18n.T(ctx, "analytics.export.sheet_package_data"), "Package Data")
	_ = f.SetSheetName("Sheet1", sheetName) // #nosec G104
	styles := utils.InitExcelStyles(f)

	headers := []string{
		"common.label.sku",
		"common.label.package_name",
		"common.label.category",
		"analytics.export.col_selling_price",
	}
	colWidths := map[string]float64{
		"A": 18,
		"B": 45,
		"C": 22,
		"D": 16,
	}
	colStyles := map[string]int{
		"D": styles.NumDec,
	}
	for i := 1; i <= maxComponentCount; i++ {
		headers = append(headers, fmt.Sprintf("Component_%d", i))
		headers = append(headers, fmt.Sprintf("Qty_%d", i))

		compCol, _ := excelize.ColumnNumberToName(4 + (i-1)*2 + 1)
		qtyCol, _ := excelize.ColumnNumberToName(4 + (i-1)*2 + 2)
		colWidths[compCol] = 18
		colWidths[qtyCol] = 10
		colStyles[qtyCol] = styles.NumInt
	}

	utils.SetLocalizedHeaders(ctx, f, sheetName, headers, styles.Header)
	_ = f.SetRowHeight(sheetName, 1, 20) // #nosec G104

	for r, row := range res {
		catName := ""
		if row.CategoryName != nil {
			catName = *row.CategoryName
		}

		_ = f.SetSheetRow(sheetName, fmt.Sprintf("A%d", r+2), &[]any{row.SKU, row.Name, catName, row.Price}) // #nosec G104

		compRow := make([]any, 0, len(row.Components)*2)
		for _, comp := range row.Components {
			compRow = append(compRow, comp.SKU, comp.Quantity)
		}
		if len(compRow) > 0 {
			_ = f.SetSheetRow(sheetName, fmt.Sprintf("E%d", r+2), &compRow) // #nosec G104
		}
	}

	utils.SetDataColStyles(f, sheetName, colStyles, len(headers), styles.Header)
	utils.SetColWidths(f, sheetName, colWidths)

	// Categories Reference Sheet
	catSheetName := sanitizeExcelSheetName(i18n.T(ctx, "analytics.export.sheet_category_reference"), "Category Reference")
	_, _ = f.NewSheet(catSheetName) // #nosec G104
	categories, err := s.categoryRepo.FindAllActive(ctx)
	if err == nil {
		catHeaders := []string{
			"analytics.export.col_id",
			"analytics.export.col_category_name_ref",
		}

		utils.SetLocalizedHeaders(ctx, f, catSheetName, catHeaders, styles.Header)
		_ = f.SetRowHeight(catSheetName, 1, 20) // #nosec G104

		for r, c := range categories {
			_ = f.SetSheetRow(catSheetName, fmt.Sprintf("A%d", r+2), &[]any{c.ID, c.Name}) // #nosec G104
		}
		utils.SetDataColStyles(f, catSheetName, map[string]int{"A": styles.NumInt}, len(catHeaders), styles.Header)
		utils.SetColWidths(f, catSheetName, map[string]float64{"A": 10, "B": 35})
	} else {
		log.Printf("Failed to fetch categories for export: %v", err)
	}

	defaultPrefix := "Data_Paket"
	if status != "" && status != "all" {
		defaultPrefix += "_" + status
	}
	fileName := utils.GenerateExportFileName(exportName, defaultPrefix)
	return finalizeExportJob(ctx, f, jobID, fileName, "exports/packages", s.jobRepo, s.storageService)
}
