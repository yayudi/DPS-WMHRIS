package utils

import (
	"fmt"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/dps-wmhris/backend/internal/shared/config"
)

// MaxImportUploadSize defines the maximum allowed file size for spreadsheet imports (20 MB).
const MaxImportUploadSize = 20 << 20

// DefaultMaxMultiImportFiles defines the default upper bound for SaveMultipleImportUploads when maxFiles <= 0.
const DefaultMaxMultiImportFiles = 20

// SavedImportFile represents a single validated and persisted multipart import upload.
type SavedImportFile struct {
	SavedPath    string
	OriginalName string
}

func validateImportFileHeader(c *gin.Context, file *multipart.FileHeader) (string, bool) {
	if file.Size > MaxImportUploadSize {
		LocalizedError(c, http.StatusRequestEntityTooLarge, "errors.file_too_large", map[string]any{"max_mb": 20}, "VALIDATION_ERROR")
		return "", false
	}

	cleanBase := filepath.Base(file.Filename)
	if cleanBase == "" || cleanBase == "." || cleanBase == "/" || cleanBase == "\\" {
		LocalizedError(c, http.StatusBadRequest, "errors.invalid_filename", nil, "VALIDATION_ERROR")
		return "", false
	}

	ext := strings.ToLower(filepath.Ext(cleanBase))
	if ext != ".xlsx" && ext != ".xls" && ext != ".csv" {
		LocalizedError(c, http.StatusBadRequest, "errors.unsupported_file_format", nil, "VALIDATION_ERROR")
		return "", false
	}

	return cleanBase, true
}

func prepareImportUploadDir(c *gin.Context, subdir string) (string, bool) {
	storageBase := config.AppConfig.StoragePath
	if storageBase == "" {
		storageBase = "./storage"
	}

	uploadDir := filepath.Join(storageBase, "uploads", subdir)
	if err := os.MkdirAll(uploadDir, 0750); err != nil {
		LocalizedError(c, http.StatusInternalServerError, "errors.storage_dir_failed", map[string]any{"detail": err.Error()}, "INTERNAL_ERROR")
		return "", false
	}

	return uploadDir, true
}

// SaveImportUpload safely receives and persists a single multipart spreadsheet upload.
// It enforces MaxImportUploadSize (20 MB), sanitizes filenames via filepath.Base, validates allowed extensions
// (.xlsx, .xls, .csv), and stores the file under StoragePath/uploads/<subdir>.
// Returns (savedPath, originalName, ok); on failure it writes a localized error response and returns ok = false.
func SaveImportUpload(c *gin.Context, field, subdir string) (string, string, bool) {
	file, err := c.FormFile(field)
	if err != nil {
		LocalizedError(c, http.StatusBadRequest, "errors.no_file_uploaded", nil, "VALIDATION_ERROR")
		return "", "", false
	}

	cleanBase, ok := validateImportFileHeader(c, file)
	if !ok {
		return "", "", false
	}

	uploadDir, ok := prepareImportUploadDir(c, subdir)
	if !ok {
		return "", "", false
	}

	uniqueFilename := fmt.Sprintf("%d_%s", time.Now().UnixNano(), cleanBase)
	savePath := filepath.Join(uploadDir, uniqueFilename)

	if err := c.SaveUploadedFile(file, savePath); err != nil {
		LocalizedError(c, http.StatusInternalServerError, "errors.file_save_failed", map[string]any{"detail": err.Error()}, "INTERNAL_ERROR")
		return "", "", false
	}

	return savePath, file.Filename, true
}

// SaveMultipleImportUploads validates and persists up to maxFiles multipart spreadsheet uploads under field.
// All file headers are validated upfront before writing to disk; if a write fails mid-batch, any partially
// written files are removed before writing a localized error response and returning ok = false.
func SaveMultipleImportUploads(c *gin.Context, field, subdir string, maxFiles int) ([]SavedImportFile, bool) {
	if maxFiles <= 0 {
		maxFiles = DefaultMaxMultiImportFiles
	}

	form, err := c.MultipartForm()
	if err != nil || form == nil || len(form.File[field]) == 0 {
		LocalizedError(c, http.StatusBadRequest, "errors.no_file_uploaded", nil, "VALIDATION_ERROR")
		return nil, false
	}

	fileHeaders := form.File[field]
	if len(fileHeaders) > maxFiles {
		LocalizedError(c, http.StatusBadRequest, "errors.bad_request", nil, "VALIDATION_ERROR")
		return nil, false
	}

	cleanNames := make([]string, len(fileHeaders))
	for idx, header := range fileHeaders {
		cleanBase, ok := validateImportFileHeader(c, header)
		if !ok {
			return nil, false
		}
		cleanNames[idx] = cleanBase
	}

	uploadDir, ok := prepareImportUploadDir(c, subdir)
	if !ok {
		return nil, false
	}

	saved := make([]SavedImportFile, 0, len(fileHeaders))
	baseStamp := time.Now().UnixNano()
	for idx, header := range fileHeaders {
		uniqueFilename := fmt.Sprintf("%d_%d_%s", baseStamp, idx, cleanNames[idx])
		savePath := filepath.Join(uploadDir, uniqueFilename)

		if err := c.SaveUploadedFile(header, savePath); err != nil {
			for _, item := range saved {
				_ = os.Remove(item.SavedPath)
			}
			LocalizedError(c, http.StatusInternalServerError, "errors.file_save_failed", map[string]any{"detail": err.Error()}, "INTERNAL_ERROR")
			return nil, false
		}

		saved = append(saved, SavedImportFile{
			SavedPath:    savePath,
			OriginalName: header.Filename,
		})
	}

	return saved, true
}

// ParseImportJobMeta mengekstrak metadata form upload (dryRun & notes) secara konsisten.
// Mengembalikan (jobType, finalNotes, isDryRun).
func ParseImportJobMeta(c *gin.Context, baseJobType, defaultNotes, dryRunNotes string) (string, string, bool) {
	dryRunVal := strings.ToLower(strings.TrimSpace(c.PostForm("dryRun")))
	isDryRun := dryRunVal == "true" || dryRunVal == "1"

	jobType := baseJobType
	notes := defaultNotes
	if isDryRun {
		jobType = baseJobType + "_DRY_RUN"
		if dryRunNotes != "" {
			notes = dryRunNotes
		}
	}

	if userNotes := strings.TrimSpace(c.PostForm("notes")); userNotes != "" {
		if notes != "" {
			notes += " | " + userNotes
		} else {
			notes = userNotes
		}
	}

	return jobType, notes, isDryRun
}

