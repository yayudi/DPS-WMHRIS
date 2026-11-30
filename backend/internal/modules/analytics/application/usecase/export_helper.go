package usecase

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	catalog_dto "github.com/dps-wmhris/backend/internal/modules/catalog/application/dto"
	system_port "github.com/dps-wmhris/backend/internal/modules/system/port"
	"github.com/dps-wmhris/backend/internal/shared/utils"
	"github.com/xuri/excelize/v2"
)

const (
	exportDateLayout                  = "2006-01-02"
	defaultTimelineExportLookbackDays = 365
	defaultBatchLogExportLookbackDays = 90
	excelMaxDataRows                  = 1048575 // Excel worksheet hard limit is 1,048,576 rows (1 header + 1,048,575 data rows)
	excelContentType                  = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
	zipContentType                    = "application/zip"
)

var (
	batchLogExportChunkSize = 5000
	productExportChunkSize  = 5000
	maxRowsPerExcelPart     = 250000
	maxExportParts          = 10
	wibLocation             = time.FixedZone("WIB", 7*3600)
)

// exportPartEntry holds a completed Excel workbook part and its metadata for single-file or ZIP packaging.
type exportPartEntry struct {
	PartNumber int
	FileName   string
	MinDate    string
	MaxDate    string
	RowCount   int
	Data       []byte
}

// multiPartExportMeta carries job metadata embedded in README.txt when an export is packaged as a multi-part ZIP.
type multiPartExportMeta struct {
	JobID       int
	ExportType  string
	BaseName    string
	StartDate   string
	EndDate     string
	GeneratedAt time.Time
}

func effectiveMaxRowsPerExcelPart() int {
	if maxRowsPerExcelPart <= 0 {
		return 250000
	}
	if maxRowsPerExcelPart > excelMaxDataRows {
		return excelMaxDataRows
	}
	return maxRowsPerExcelPart
}

func effectiveMaxExportParts() int {
	if maxExportParts <= 0 {
		return 10
	}
	return maxExportParts
}

// parseExcelDateTimeWIB parses RFC3339 or MySQL datetime strings and returns a UTC-tagged time.Time carrying
// WIB (UTC+7) wall-clock components so excelize writes the true numeric Excel serial timestamp in WIB.
func parseExcelDateTimeWIB(raw string) (time.Time, bool) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return time.Time{}, false
	}

	var localTime time.Time
	switch {
	case func() bool {
		t, err := time.Parse(time.RFC3339Nano, trimmed)
		if err == nil {
			localTime = t.In(wibLocation)
			return true
		}
		return false
	}():
	case func() bool {
		for _, layout := range []string{"2006-01-02 15:04:05.999999", "2006-01-02 15:04:05", exportDateLayout} {
			if t, err := time.ParseInLocation(layout, trimmed, wibLocation); err == nil {
				localTime = t
				return true
			}
		}
		return false
	}():
	default:
		return time.Time{}, false
	}

	// excelize computes serial dates via t.Sub(1899-12-31 00:00:00 UTC), so preserve WIB wall-clock in UTC.
	wall := time.Date(
		localTime.Year(), localTime.Month(), localTime.Day(),
		localTime.Hour(), localTime.Minute(), localTime.Second(), localTime.Nanosecond(),
		time.UTC,
	)
	return wall, true
}

// parseExcelDateWIB parses an exact YYYY-MM-DD date string into a UTC-tagged midnight time.Time
// so excelize writes a chronologically sortable Excel serial date without timezone offset drift.
func parseExcelDateWIB(raw string) (time.Time, bool) {
	trimmed := strings.TrimSpace(raw)
	if len(trimmed) != len(exportDateLayout) {
		return time.Time{}, false
	}
	parsed, err := time.Parse(exportDateLayout, trimmed)
	if err != nil {
		return time.Time{}, false
	}
	return time.Date(parsed.Year(), parsed.Month(), parsed.Day(), 0, 0, 0, 0, time.UTC), true
}

func formatManifestDateTime(t time.Time) string {
	if t.IsZero() {
		t = time.Now()
	}
	return t.In(wibLocation).Format("02 Jan 2006, 15:04:05") + " WIB"
}

func formatManifestDate(raw string) string {
	tok := extractDateToken(raw)
	if tok == "" {
		return strings.TrimSpace(raw)
	}
	parsed, err := time.Parse(exportDateLayout, tok)
	if err != nil {
		return tok
	}
	return parsed.Format("02 Jan 2006")
}

func formatIntWithCommas(n int) string {
	neg := n < 0
	if neg {
		n = -n
	}
	s := fmt.Sprintf("%d", n)
	if len(s) <= 3 {
		if neg {
			return "-" + s
		}
		return s
	}
	var out strings.Builder
	if neg {
		out.WriteByte('-')
	}
	rem := len(s) % 3
	if rem > 0 {
		out.WriteString(s[:rem])
		if len(s) > rem {
			out.WriteByte(',')
		}
	}
	for i := rem; i < len(s); i += 3 {
		if i > rem {
			out.WriteByte(',')
		}
		out.WriteString(s[i : i+3])
	}
	return out.String()
}

func extractDateToken(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	if t, err := time.Parse(time.RFC3339Nano, trimmed); err == nil {
		return t.In(wibLocation).Format(exportDateLayout)
	}
	if len(trimmed) < len(exportDateLayout) {
		return ""
	}
	candidate := trimmed[:len(exportDateLayout)]
	if _, err := time.Parse(exportDateLayout, candidate); err != nil {
		return ""
	}
	return candidate
}

// formatExportPartFileName generates a deterministic .xlsx filename for one part inside a multi-part ZIP archive.
func formatExportPartFileName(baseName string, partNumber int, minDate, maxDate string) string {
	stem := utils.GenerateExportBaseName(baseName, "export")
	if partNumber <= 0 {
		partNumber = 1
	}
	fromTok := extractDateToken(minDate)
	toTok := extractDateToken(maxDate)

	if fromTok != "" && toTok != "" {
		if fromTok == toTok {
			return fmt.Sprintf("%s_part_%02d_%s.xlsx", stem, partNumber, fromTok)
		}
		if fromTok > toTok {
			fromTok, toTok = toTok, fromTok
		}
		return fmt.Sprintf("%s_part_%02d_%s_to_%s.xlsx", stem, partNumber, fromTok, toTok)
	}
	return fmt.Sprintf("%s_part_%02d.xlsx", stem, partNumber)
}

func buildMultiPartManifest(meta multiPartExportMeta, parts []exportPartEntry) string {
	generatedAt := meta.GeneratedAt
	if generatedAt.IsZero() {
		generatedAt = time.Now()
	}

	totalRows := 0
	for _, p := range parts {
		totalRows += p.RowCount
	}

	var sb strings.Builder
	sb.WriteString("DPS-WMHRIS Multi-Part Export Manifest\n")
	sb.WriteString("=====================================\n")
	fmt.Fprintf(&sb, "Job ID       : %d\n", meta.JobID)
	if meta.ExportType != "" {
		fmt.Fprintf(&sb, "Export Type  : %s\n", meta.ExportType)
	}
	if meta.StartDate != "" || meta.EndDate != "" {
		fmt.Fprintf(&sb, "Date Filter  : %s - %s\n", formatManifestDate(meta.StartDate), formatManifestDate(meta.EndDate))
	}
	fmt.Fprintf(&sb, "Generated At : %s\n", formatManifestDateTime(generatedAt))
	fmt.Fprintf(&sb, "Total Parts  : %d\n", len(parts))
	fmt.Fprintf(&sb, "Total Rows   : %s\n\n", formatIntWithCommas(totalRows))
	sb.WriteString("Included Files:\n")

	for i, p := range parts {
		partNo := p.PartNumber
		if partNo <= 0 {
			partNo = i + 1
		}
		fileName := p.FileName
		if fileName == "" {
			fileName = formatExportPartFileName(meta.BaseName, partNo, p.MinDate, p.MaxDate)
		}
		dateSpan := ""
		fromTok := extractDateToken(p.MinDate)
		toTok := extractDateToken(p.MaxDate)
		if fromTok != "" && toTok != "" {
			if fromTok > toTok {
				fromTok, toTok = toTok, fromTok
			}
			if fromTok == toTok {
				dateSpan = fmt.Sprintf(" | Date: %s", formatManifestDate(fromTok))
			} else {
				dateSpan = fmt.Sprintf(" | Dates: %s - %s", formatManifestDate(fromTok), formatManifestDate(toTok))
			}
		}
		fmt.Fprintf(&sb, "%02d. %s (Rows: %s%s)\n", partNo, fileName, formatIntWithCommas(p.RowCount), dateSpan)
	}

	return sb.String()
}

// buildMultiPartZipArchive packages multiple completed .xlsx parts using zip.Store (avoiding redundant re-compression
// of already compressed OOXML files) alongside a deflated README.txt manifest.
func buildMultiPartZipArchive(meta multiPartExportMeta, parts []exportPartEntry) ([]byte, error) {
	if len(parts) == 0 {
		return nil, fmt.Errorf("cannot build zip archive with zero export parts")
	}

	generatedAt := meta.GeneratedAt
	if generatedAt.IsZero() {
		generatedAt = time.Now().UTC()
	}

	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)

	for i, part := range parts {
		partNo := part.PartNumber
		if partNo <= 0 {
			partNo = i + 1
		}
		entryName := part.FileName
		if entryName == "" {
			entryName = formatExportPartFileName(meta.BaseName, partNo, part.MinDate, part.MaxDate)
		}
		header := &zip.FileHeader{
			Name:     entryName,
			Method:   zip.Store,
			Modified: generatedAt,
		}
		w, err := zw.CreateHeader(header)
		if err != nil {
			_ = zw.Close()
			return nil, fmt.Errorf("failed to create zip entry %s: %w", entryName, err)
		}
		if _, err := w.Write(part.Data); err != nil {
			_ = zw.Close()
			return nil, fmt.Errorf("failed to write zip entry %s: %w", entryName, err)
		}
	}

	manifestHeader := &zip.FileHeader{
		Name:     "README.txt",
		Method:   zip.Deflate,
		Modified: generatedAt,
	}
	mw, err := zw.CreateHeader(manifestHeader)
	if err != nil {
		_ = zw.Close()
		return nil, fmt.Errorf("failed to create manifest entry: %w", err)
	}
	if _, err := mw.Write([]byte(buildMultiPartManifest(meta, parts))); err != nil {
		_ = zw.Close()
		return nil, fmt.Errorf("failed to write manifest entry: %w", err)
	}

	if err := zw.Close(); err != nil {
		return nil, fmt.Errorf("failed to finalize zip archive: %w", err)
	}

	return buf.Bytes(), nil
}

// resolveRollingDateRange fills missing startDate/endDate bounds using a dynamic rolling window
// anchored to now (or endDate when only endDate is supplied), avoiding hardcoded calendar sentinels.
func resolveRollingDateRange(startDate, endDate string, defaultLookbackDays int, now time.Time) (string, string) {
	start := strings.TrimSpace(startDate)
	end := strings.TrimSpace(endDate)

	if start != "" && end != "" {
		return start, end
	}
	if defaultLookbackDays <= 0 {
		defaultLookbackDays = defaultBatchLogExportLookbackDays
	}

	if end == "" {
		end = now.Format(exportDateLayout)
	}
	if start == "" {
		anchor := now
		if parsedEnd, err := time.Parse(exportDateLayout, end); err == nil {
			anchor = parsedEnd
		}
		start = anchor.AddDate(0, 0, -defaultLookbackDays).Format(exportDateLayout)
	}
	return start, end
}

var excelSheetReplacer = strings.NewReplacer(
	":", " ", "\\", " ", "/", " ", "?", " ", "*", " ", "[", " ", "]", " ",
)

// sanitizeExcelSheetName enforces Excel's 31-character and forbidden-character rules for worksheet names,
// falling back to a concise default when an i18n key is untranslated.
func sanitizeExcelSheetName(name, fallback string) string {
	trimmed := strings.TrimSpace(name)
	if trimmed == "" || strings.HasPrefix(trimmed, "analytics.") {
		trimmed = fallback
	}
	trimmed = strings.TrimSpace(excelSheetReplacer.Replace(trimmed))
	if trimmed == "" {
		trimmed = "Sheet1"
	}
	runes := []rune(trimmed)
	if len(runes) > 31 {
		trimmed = strings.TrimSpace(string(runes[:31]))
	}
	return trimmed
}

// CatalogExportFilterResult holds parsed product/package filter criteria and custom export naming.
type CatalogExportFilterResult struct {
	FilterReq  catalog_dto.ProductFilterRequest
	Status     string
	ExportName string
}

type catalogExportFilterPayload struct {
	Search      string                     `json:"search"`
	SearchBy    string                     `json:"searchBy"`
	Location    string                     `json:"location"`
	Status      string                     `json:"status"`
	Building    utils.FlexibleFilterString `json:"building"`
	Floor       utils.FlexibleFilterString `json:"floor"`
	CategoryID  utils.FlexibleFilterString `json:"category_id"`
	CategoryID2 utils.FlexibleFilterString `json:"categoryId"`
	StockStatus string                     `json:"stockStatus"`
	MinusOnly   utils.FlexibleFilterString `json:"minusOnly"`
	IsPackage   utils.FlexibleFilterString `json:"isPackage"`
	IsPackage2  utils.FlexibleFilterString `json:"is_package"`
	PackageOnly utils.FlexibleFilterString `json:"packageOnly"`
	SortBy      string                     `json:"sortBy"`
	SortOrder   string                     `json:"sortOrder"`
	ExportName  string                     `json:"exportName"`
}

func isTruthyFilter(val utils.FlexibleFilterString) bool {
	switch strings.ToLower(val.String()) {
	case "true", "1":
		return true
	default:
		return false
	}
}

func isFalsyFilter(val utils.FlexibleFilterString) bool {
	switch strings.ToLower(val.String()) {
	case "false", "0":
		return true
	default:
		return false
	}
}

func parseCatalogExportFilter(filtersJSON string, forcePackageOnly bool) (CatalogExportFilterResult, error) {
	var payload catalogExportFilterPayload
	if strings.TrimSpace(filtersJSON) != "" {
		if err := json.Unmarshal([]byte(filtersJSON), &payload); err != nil {
			return CatalogExportFilterResult{}, fmt.Errorf("invalid filters: %w", err)
		}
	}

	strOrDefault := func(val, def string) string {
		if trimmed := strings.TrimSpace(val); trimmed != "" {
			return trimmed
		}
		return def
	}

	status := strOrDefault(payload.Status, "active")
	stockStatus := strOrDefault(payload.StockStatus, "all")
	if stockStatus == "all" && isTruthyFilter(payload.MinusOnly) {
		stockStatus = "negative"
	}

	req := catalog_dto.ProductFilterRequest{
		Page:        1,
		Limit:       productExportChunkSize,
		Search:      strings.TrimSpace(payload.Search),
		SearchBy:    strOrDefault(payload.SearchBy, "name"),
		Location:    strOrDefault(payload.Location, "all"),
		Building:    payload.Building.OrDefault("all"),
		Floor:       payload.Floor.OrDefault("all"),
		CategoryID:  payload.CategoryID.OrDefault(payload.CategoryID2.String()),
		StockStatus: stockStatus,
		SortBy:      strOrDefault(payload.SortBy, "sku"),
		SortOrder:   strOrDefault(payload.SortOrder, "ASC"),
		Status:      status,
	}

	if forcePackageOnly {
		pkgOnly := true
		req.PackageOnly = &pkgOnly
	} else if isTruthyFilter(payload.PackageOnly) || isTruthyFilter(payload.IsPackage) || isTruthyFilter(payload.IsPackage2) {
		pkgOnly := true
		req.PackageOnly = &pkgOnly
	} else if isFalsyFilter(payload.IsPackage2) {
		isPkg := false
		req.IsPackage = &isPkg
	}

	return CatalogExportFilterResult{
		FilterReq:  req,
		Status:     status,
		ExportName: strings.TrimSpace(payload.ExportName),
	}, nil
}

func serializeWorkbookBytes(f *excelize.File) ([]byte, error) {
	var b bytes.Buffer
	if err := f.Write(&b); err != nil {
		return nil, err
	}
	return b.Bytes(), nil
}

// finalizeExportJob writes the Excel workbook to memory, uploads it to object storage, and marks the export job COMPLETED.
func finalizeExportJob(
	ctx context.Context,
	f *excelize.File,
	jobID int,
	fileName string,
	folder string,
	jobRepo system_port.JobRepository,
	storageService system_port.StorageService,
) error {
	payload, err := serializeWorkbookBytes(f)
	if err != nil {
		return err
	}

	url, err := storageService.UploadFile(ctx, payload, fileName, excelContentType, folder)
	if err != nil {
		return err
	}

	return jobRepo.UpdateExportJobStatus(ctx, jobID, "COMPLETED", &url, nil)
}

// finalizeMultiPartExportJob uploads a single-part export directly as .xlsx, or packages 2+ parts into
// a single .zip archive (using zip.Store for .xlsx entries plus README.txt) before marking the job COMPLETED.
func finalizeMultiPartExportJob(
	ctx context.Context,
	meta multiPartExportMeta,
	parts []exportPartEntry,
	folder string,
	jobRepo system_port.JobRepository,
	storageService system_port.StorageService,
) error {
	if len(parts) == 0 {
		return fmt.Errorf("cannot finalize export job %d with zero parts", meta.JobID)
	}

	var (
		payload     []byte
		fileName    string
		contentType string
		err         error
	)

	if len(parts) == 1 {
		payload = parts[0].Data
		fileName = utils.GenerateExportFileName(meta.BaseName, "export")
		contentType = excelContentType
	} else {
		payload, err = buildMultiPartZipArchive(meta, parts)
		if err != nil {
			return err
		}
		fileName = utils.GenerateExportZipFileName(meta.BaseName, "export")
		contentType = zipContentType
	}

	url, err := storageService.UploadFile(ctx, payload, fileName, contentType, folder)
	if err != nil {
		return err
	}

	return jobRepo.UpdateExportJobStatus(ctx, meta.JobID, "COMPLETED", &url, nil)
}
