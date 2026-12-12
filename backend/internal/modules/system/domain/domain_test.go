package domain_test

import (
	"testing"

	"github.com/dps-wmhris/backend/internal/modules/system/domain"
)

func TestDuplicateMediaErrorAndJobStatusConstants(t *testing.T) {
	err := domain.DuplicateMediaError{DuplicateOf: 42}
	if err.Error() != "Duplicate media of 42" {
		t.Fatalf("unexpected error string: %s", err.Error())
	}
	if domain.JobStatusPending != "PENDING" || domain.JobStatusProcessing != "PROCESSING" || domain.JobStatusCancelled != "CANCELLED" {
		t.Fatalf("unexpected job status constants")
	}
}

func TestMediaUploadValidators(t *testing.T) {
	validMedia := []string{"image/webp", "IMAGE/JPEG", "image/png; charset=utf-8", "image/gif"}
	for _, m := range validMedia {
		if !domain.IsAllowedMediaMIME(m) {
			t.Errorf("expected IsAllowedMediaMIME(%q) = true", m)
		}
		if !domain.IsAllowedUploadMIME(m) {
			t.Errorf("expected IsAllowedUploadMIME(%q) = true", m)
		}
	}

	blockedMedia := []string{"", "text/html", "image/svg+xml", "application/javascript", "application/pdf", "application/x-msdownload"}
	for _, m := range blockedMedia {
		if domain.IsAllowedMediaMIME(m) {
			t.Errorf("expected IsAllowedMediaMIME(%q) = false", m)
		}
	}

	validDocs := []string{
		"application/pdf",
		"text/csv; charset=utf-8",
		"application/vnd.ms-excel",
		"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
	}
	for _, m := range validDocs {
		if !domain.IsAllowedUploadMIME(m) {
			t.Errorf("expected IsAllowedUploadMIME(%q) = true", m)
		}
	}

	blockedUploads := []string{"", "text/html", "image/svg+xml", "application/javascript", "application/x-msdownload"}
	for _, m := range blockedUploads {
		if domain.IsAllowedUploadMIME(m) {
			t.Errorf("expected IsAllowedUploadMIME(%q) = false", m)
		}
	}

	validKeys := [][2]string{
		{"main/1700000000-uuid.webp", "main/"},
		{"thumb/1700000000-uuid.png", "thumb/"},
	}
	for _, tc := range validKeys {
		if !domain.ValidateMediaObjectKey(tc[0], tc[1]) {
			t.Errorf("expected ValidateMediaObjectKey(%q, %q) = true", tc[0], tc[1])
		}
	}

	invalidKeys := [][2]string{
		{"", "main/"},
		{"main/", "main/"},
		{"main/.", "main/"},
		{"main/..", "main/"},
		{"main/../secret.png", "main/"},
		{"main/sub/nested.png", "main/"},
		{`main\evil.png`, "main/"},
		{"thumb/123.png", "main/"},
		{"main/bad key.png", "main/"},
		{"main/ctrl\n.png", "main/"},
	}
	for _, tc := range invalidKeys {
		if domain.ValidateMediaObjectKey(tc[0], tc[1]) {
			t.Errorf("expected ValidateMediaObjectKey(%q, %q) = false", tc[0], tc[1])
		}
	}
}
