package domain

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"
)

const (
	// MaxMediaBatchSize caps how many files can be presigned or confirmed in one request.
	MaxMediaBatchSize = 20
	// MaxMediaFileSizeBytes caps an individual uploaded media asset at 5 MB.
	MaxMediaFileSizeBytes int64 = 5 << 20
	// MaxGenericUploadSizeBytes caps an individual generic presigned upload at 20 MB.
	MaxGenericUploadSizeBytes int64 = 20 << 20
)

func normalizeMIME(mimeType string) string {
	base := strings.SplitN(mimeType, ";", 2)[0]
	return strings.ToLower(strings.TrimSpace(base))
}

// IsAllowedMediaMIME returns true only for safe raster image MIME types supported by the media gallery.
func IsAllowedMediaMIME(mimeType string) bool {
	switch normalizeMIME(mimeType) {
	case "image/webp", "image/jpeg", "image/png", "image/gif":
		return true
	default:
		return false
	}
}

// IsAllowedUploadMIME returns true for safe image and document MIME types permitted on generic presigned uploads.
func IsAllowedUploadMIME(mimeType string) bool {
	if IsAllowedMediaMIME(mimeType) {
		return true
	}
	switch normalizeMIME(mimeType) {
	case "application/pdf",
		"text/csv",
		"application/vnd.ms-excel",
		"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
		return true
	default:
		return false
	}
}

// ValidateMediaObjectKey verifies that an R2 object key stays strictly inside requiredPrefix (e.g. "main/" or "thumb/").
func ValidateMediaObjectKey(key, requiredPrefix string) bool {
	if requiredPrefix == "" || !strings.HasPrefix(key, requiredPrefix) {
		return false
	}
	rest := strings.TrimPrefix(key, requiredPrefix)
	if rest == "" || rest == "." || rest == ".." {
		return false
	}
	if strings.Contains(rest, "..") || strings.ContainsAny(rest, `/\`) {
		return false
	}
	for _, r := range rest {
		if r <= 0x20 || r == 0x7f {
			return false
		}
	}
	return true
}

// MediaAsset represents a row in the media_assets table matching schema.sql.
type MediaAsset struct {
	ID            int              `db:"id" json:"id"`
	Title         *string          `db:"title" json:"title"`
	MainPath      *string          `db:"main_path" json:"main_path"`
	ThumbnailPath *string          `db:"thumbnail_path" json:"thumbnail_path"`
	Status        *string          `db:"status" json:"status"`
	SizeBytes     *int             `db:"size_bytes" json:"size_bytes"`
	Width         *int             `db:"width" json:"width"`
	Height        *int             `db:"height" json:"height"`
	UploaderID    *int             `db:"uploader_id" json:"uploader_id"`
	CreatedAt     time.Time        `db:"created_at" json:"created_at"`
	UpdatedAt     time.Time        `db:"updated_at" json:"updated_at"`
	Tags          *json.RawMessage `db:"tags" json:"tags"`
	Hash          *string          `db:"hash" json:"hash"`
	DuplicateOf   *int             `db:"duplicate_of" json:"duplicate_of"`
}

// R2TrashItem represents a pending object key deletion row in r2_trash_queue.
type R2TrashItem struct {
	ID        int       `db:"id" json:"id"`
	R2Key     string    `db:"r2_key" json:"r2_key"`
	CreatedAt time.Time `db:"created_at" json:"created_at"`
}

// DuplicateMediaError indicates that an uploaded media file matches the SHA-256 hash of an existing asset.
type DuplicateMediaError struct {
	DuplicateOf int
	Title       string
	Hash        string
}

// Error implements the error interface.
func (e DuplicateMediaError) Error() string {
	return fmt.Sprintf("Duplicate media of %d", e.DuplicateOf)
}
