package utils

import (
	"bytes"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"

	"github.com/dps-wmhris/backend/internal/shared/config"
)

func TestSaveImportUpload(t *testing.T) {
	gin.SetMode(gin.TestMode)

	// Set temporary directory as storage path
	tempStorage := t.TempDir()
	origStorage := config.AppConfig.StoragePath
	config.AppConfig.StoragePath = tempStorage
	defer func() { config.AppConfig.StoragePath = origStorage }()

	t.Run("Successfully saves valid file upload", func(t *testing.T) {
		body := &bytes.Buffer{}
		writer := multipart.NewWriter(body)
		part, err := writer.CreateFormFile("file", "test_stock.xlsx")
		if err != nil {
			t.Fatalf("CreateFormFile error: %v", err)
		}
		part.Write([]byte("dummy content"))
		writer.Close()

		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		req, _ := http.NewRequest(http.MethodPost, "/upload", body)
		req.Header.Set("Content-Type", writer.FormDataContentType())
		c.Request = req

		savedPath, origName, ok := SaveImportUpload(c, "file", "stock")
		if !ok {
			t.Fatalf("SaveImportUpload returned ok = false, response: %s", w.Body.String())
		}
		if origName != "test_stock.xlsx" {
			t.Errorf("expected origName 'test_stock.xlsx', got '%s'", origName)
		}

		if _, err := os.Stat(savedPath); os.IsNotExist(err) {
			t.Fatalf("saved file does not exist at path: %s", savedPath)
		}

		// Ensure it was saved in expected subdirectory
		expectedDir := filepath.Join(tempStorage, "uploads", "stock")
		if filepath.Dir(savedPath) != expectedDir {
			t.Errorf("expected file in '%s', got '%s'", expectedDir, filepath.Dir(savedPath))
		}
	})

	t.Run("Fails when file form field is missing", func(t *testing.T) {
		body := &bytes.Buffer{}
		writer := multipart.NewWriter(body)
		writer.Close()

		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		req, _ := http.NewRequest(http.MethodPost, "/upload", body)
		req.Header.Set("Content-Type", writer.FormDataContentType())
		c.Request = req

		_, _, ok := SaveImportUpload(c, "file", "stock")
		if ok {
			t.Errorf("expected ok = false for missing file")
		}
		if w.Code != http.StatusBadRequest {
			t.Errorf("expected status 400, got %d", w.Code)
		}
	})

	t.Run("Sanitizes directory traversal in filename", func(t *testing.T) {
		body := &bytes.Buffer{}
		writer := multipart.NewWriter(body)
		part, _ := writer.CreateFormFile("file", "../../malicious.xlsx")
		part.Write([]byte("malicious content"))
		writer.Close()

		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		req, _ := http.NewRequest(http.MethodPost, "/upload", body)
		req.Header.Set("Content-Type", writer.FormDataContentType())
		c.Request = req

		savedPath, _, ok := SaveImportUpload(c, "file", "stock")
		if !ok {
			t.Fatalf("expected ok = true with sanitized filename, got false: %s", w.Body.String())
		}

		// Verify the file was stored inside the safe upload directory, not traversed outside
		expectedDir := filepath.Join(tempStorage, "uploads", "stock")
		if filepath.Dir(savedPath) != expectedDir {
			t.Errorf("path traversal not sanitized; expected dir '%s', got '%s'", expectedDir, filepath.Dir(savedPath))
		}
	})

	t.Run("Rejects invalid file extension", func(t *testing.T) {
		body := &bytes.Buffer{}
		writer := multipart.NewWriter(body)
		part, _ := writer.CreateFormFile("file", "script.sh")
		part.Write([]byte("echo malicious"))
		writer.Close()

		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		req, _ := http.NewRequest(http.MethodPost, "/upload", body)
		req.Header.Set("Content-Type", writer.FormDataContentType())
		c.Request = req

		_, _, ok := SaveImportUpload(c, "file", "stock")
		if ok {
			t.Errorf("expected ok = false for disallowed extension .sh")
		}
		if w.Code != http.StatusBadRequest {
			t.Errorf("expected status 400, got %d", w.Code)
		}
	})

	t.Run("Rejects file exceeding MaxImportUploadSize", func(t *testing.T) {
		body := &bytes.Buffer{}
		writer := multipart.NewWriter(body)
		part, _ := writer.CreateFormFile("file", "huge.xlsx")
		_, _ = part.Write(bytes.Repeat([]byte("A"), MaxImportUploadSize+1))
		writer.Close()

		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		req, _ := http.NewRequest(http.MethodPost, "/upload", body)
		req.Header.Set("Content-Type", writer.FormDataContentType())
		c.Request = req

		_, _, ok := SaveImportUpload(c, "file", "stock")
		if ok {
			t.Errorf("expected ok = false for oversized file")
		}
		if w.Code != http.StatusRequestEntityTooLarge {
			t.Errorf("expected status 413, got %d", w.Code)
		}
	})
}

func TestSaveMultipleImportUploads(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tempStorage := t.TempDir()
	origStorage := config.AppConfig.StoragePath
	config.AppConfig.StoragePath = tempStorage
	defer func() { config.AppConfig.StoragePath = origStorage }()

	makeMultiRequest := func(t *testing.T, field string, files []struct {
		name    string
		content []byte
	}) (*httptest.ResponseRecorder, *gin.Context) {
		t.Helper()
		body := &bytes.Buffer{}
		writer := multipart.NewWriter(body)
		for _, f := range files {
			part, err := writer.CreateFormFile(field, f.name)
			if err != nil {
				t.Fatalf("CreateFormFile error: %v", err)
			}
			_, _ = part.Write(f.content)
		}
		_ = writer.Close()

		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		req, _ := http.NewRequest(http.MethodPost, "/upload-multi", body)
		req.Header.Set("Content-Type", writer.FormDataContentType())
		c.Request = req
		return w, c
	}

	t.Run("Saves multiple valid files with unique paths", func(t *testing.T) {
		w, c := makeMultiRequest(t, "files", []struct {
			name    string
			content []byte
		}{
			{name: "batch1.xlsx", content: []byte("excel-1")},
			{name: "batch2.csv", content: []byte("a,b\n1,2")},
		})

		saved, ok := SaveMultipleImportUploads(c, "files", "multi_ok", 5)
		if !ok {
			t.Fatalf("expected ok = true, got false: %s", w.Body.String())
		}
		if len(saved) != 2 {
			t.Fatalf("expected 2 saved files, got %d", len(saved))
		}
		if saved[0].SavedPath == saved[1].SavedPath {
			t.Fatalf("expected unique saved paths, both were %q", saved[0].SavedPath)
		}
		for _, item := range saved {
			if _, err := os.Stat(item.SavedPath); os.IsNotExist(err) {
				t.Fatalf("expected saved file at %s", item.SavedPath)
			}
		}
	})

	t.Run("Rejects missing field with 400", func(t *testing.T) {
		w, c := makeMultiRequest(t, "other", nil)
		if saved, ok := SaveMultipleImportUploads(c, "files", "multi_missing", 5); ok || saved != nil {
			t.Fatalf("expected ok=false, got ok=%v saved=%+v", ok, saved)
		}
		if w.Code != http.StatusBadRequest {
			t.Fatalf("expected status 400, got %d", w.Code)
		}
	})

	t.Run("Rejects batch exceeding maxFiles without writing files", func(t *testing.T) {
		w, c := makeMultiRequest(t, "files", []struct {
			name    string
			content []byte
		}{
			{name: "a.csv", content: []byte("1")},
			{name: "b.csv", content: []byte("2")},
			{name: "c.csv", content: []byte("3")},
		})

		if _, ok := SaveMultipleImportUploads(c, "files", "multi_cap", 2); ok {
			t.Fatalf("expected ok=false when exceeding maxFiles")
		}
		if w.Code != http.StatusBadRequest {
			t.Fatalf("expected status 400, got %d", w.Code)
		}
		if _, err := os.Stat(filepath.Join(tempStorage, "uploads", "multi_cap")); !os.IsNotExist(err) {
			t.Fatalf("expected no files/dir written when maxFiles exceeded")
		}
	})

	t.Run("Rejects batch atomically when second file has invalid extension or exceeds size limit", func(t *testing.T) {
		w1, c1 := makeMultiRequest(t, "files", []struct {
			name    string
			content []byte
		}{
			{name: "good.csv", content: []byte("ok")},
			{name: "bad.exe", content: []byte("nope")},
		})
		if _, ok := SaveMultipleImportUploads(c1, "files", "multi_bad_ext", 5); ok {
			t.Fatalf("expected ok=false for disallowed extension")
		}
		if w1.Code != http.StatusBadRequest {
			t.Fatalf("expected 400, got %d", w1.Code)
		}
		if _, err := os.Stat(filepath.Join(tempStorage, "uploads", "multi_bad_ext")); !os.IsNotExist(err) {
			t.Fatalf("expected zero files written when file #2 fails extension validation")
		}

		w2, c2 := makeMultiRequest(t, "files", []struct {
			name    string
			content []byte
		}{
			{name: "good.csv", content: []byte("ok")},
			{name: "huge.xlsx", content: bytes.Repeat([]byte("X"), MaxImportUploadSize+1)},
		})
		if _, ok := SaveMultipleImportUploads(c2, "files", "multi_oversize", 5); ok {
			t.Fatalf("expected ok=false for oversized file")
		}
		if w2.Code != http.StatusRequestEntityTooLarge {
			t.Fatalf("expected 413, got %d", w2.Code)
		}
		if _, err := os.Stat(filepath.Join(tempStorage, "uploads", "multi_oversize")); !os.IsNotExist(err) {
			t.Fatalf("expected zero files written when file #2 exceeds MaxImportUploadSize")
		}
	})
}

func TestParseImportJobMeta(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name             string
		dryRunVal        string
		notesVal         string
		baseType         string
		defaultNotes     string
		dryRunNotes      string
		expectedJobType  string
		expectedNotes    string
		expectedIsDryRun bool
	}{
		{
			name:             "Standard run without notes",
			dryRunVal:        "",
			notesVal:         "",
			baseType:         "IMPORT_STOCK_INBOUND",
			defaultNotes:     "Import Inbound",
			dryRunNotes:      "Simulasi Inbound (Dry Run)",
			expectedJobType:  "IMPORT_STOCK_INBOUND",
			expectedNotes:    "Import Inbound",
			expectedIsDryRun: false,
		},
		{
			name:             "Standard run with user notes",
			dryRunVal:        "false",
			notesVal:         "Batch PO-1029",
			baseType:         "IMPORT_STOCK_INBOUND",
			defaultNotes:     "Import Inbound",
			dryRunNotes:      "Simulasi Inbound (Dry Run)",
			expectedJobType:  "IMPORT_STOCK_INBOUND",
			expectedNotes:    "Import Inbound | Batch PO-1029",
			expectedIsDryRun: false,
		},
		{
			name:             "Dry run with dryRun=true",
			dryRunVal:        "true",
			notesVal:         "Pengecekan stok awal",
			baseType:         "ADJUST_STOCK",
			defaultNotes:     "Penyesuaian Stok Massal",
			dryRunNotes:      "Simulasi Penyesuaian Stok (Dry Run)",
			expectedJobType:  "ADJUST_STOCK_DRY_RUN",
			expectedNotes:    "Simulasi Penyesuaian Stok (Dry Run) | Pengecekan stok awal",
			expectedIsDryRun: true,
		},
		{
			name:             "Dry run with dryRun=1",
			dryRunVal:        "1",
			notesVal:         "",
			baseType:         "ADJUST_STOCK",
			defaultNotes:     "Penyesuaian Stok Massal",
			dryRunNotes:      "Simulasi Penyesuaian Stok (Dry Run)",
			expectedJobType:  "ADJUST_STOCK_DRY_RUN",
			expectedNotes:    "Simulasi Penyesuaian Stok (Dry Run)",
			expectedIsDryRun: true,
		},
		{
			name:             "Dry run without dryRunNotes fallback",
			dryRunVal:        "true",
			notesVal:         "Testing shift",
			baseType:         "IMPORT_SCHEDULES",
			defaultNotes:     "Import Jadwal Shift",
			dryRunNotes:      "",
			expectedJobType:  "IMPORT_SCHEDULES_DRY_RUN",
			expectedNotes:    "Import Jadwal Shift | Testing shift",
			expectedIsDryRun: true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)

			form := url.Values{}
			if tt.dryRunVal != "" {
				form.Set("dryRun", tt.dryRunVal)
			}
			if tt.notesVal != "" {
				form.Set("notes", tt.notesVal)
			}

			req, _ := http.NewRequest(http.MethodPost, "/test", strings.NewReader(form.Encode()))
			req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
			c.Request = req

			jobType, finalNotes, isDryRun := ParseImportJobMeta(c, tt.baseType, tt.defaultNotes, tt.dryRunNotes)

			if jobType != tt.expectedJobType {
				t.Errorf("jobType = %q, want %q", jobType, tt.expectedJobType)
			}
			if finalNotes != tt.expectedNotes {
				t.Errorf("finalNotes = %q, want %q", finalNotes, tt.expectedNotes)
			}
			if isDryRun != tt.expectedIsDryRun {
				t.Errorf("isDryRun = %v, want %v", isDryRun, tt.expectedIsDryRun)
			}
		})
	}
}


