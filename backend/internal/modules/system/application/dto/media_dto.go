package system_dto

import (
	"encoding/json"
	"strings"
)

const (
	// MediaSearchByMedia searches media title and tags only (default).
	MediaSearchByMedia = "media"
	// MediaSearchByProduct searches linked product names and SKUs only.
	MediaSearchByProduct = "product"
)

// NormalizeMediaSearchBy normalizes and whitelists the media searchBy filter value.
func NormalizeMediaSearchBy(raw string) string {
	if strings.EqualFold(strings.TrimSpace(raw), MediaSearchByProduct) {
		return MediaSearchByProduct
	}
	return MediaSearchByMedia
}

// MediaFilter defines search and product-link status filters for querying media assets.
type MediaFilter struct {
	Search     string
	SearchBy   string              // "media" (default) or "product"
	LinkStatus map[string][]string // e.g. {"include": ["linked"], "exclude": ["orphaned"]}
	RawStatus  string              // fallback: "linked" or "orphaned"
}

// MediaAssetResponse represents a media asset item returned by list, detail, or status endpoints.
type MediaAssetResponse struct {
	ID             int              `json:"id" db:"id"`
	Title          string           `json:"title" db:"title"`
	MainPath       string           `json:"main_path" db:"main_path"`
	ThumbnailPath  *string          `json:"thumbnail_path" db:"thumbnail_path"`
	Status         string           `json:"status" db:"status"`
	UploaderID     *int             `json:"uploader_id" db:"uploader_id"`
	Tags           *json.RawMessage `json:"tags" db:"tags"`
	Hash           string           `json:"hash" db:"hash"`
	DuplicateOf    *int             `json:"duplicate_of" db:"duplicate_of"`
	SizeBytes      *int             `json:"size_bytes" db:"size_bytes"`
	Width          *int             `json:"width" db:"width"`
	Height         *int             `json:"height" db:"height"`
	CreatedAt      string           `json:"created_at" db:"created_at"`
	UpdatedAt      string           `json:"updated_at" db:"updated_at"`
	UsageCount     *int             `json:"usage_count,omitempty" db:"usage_count"`
	LinkedProducts *string          `json:"linked_products,omitempty" db:"linked_products"` // GROUP_CONCAT result
	Products       any              `json:"products,omitempty"`                             // For detailed view
}

// UpdateMediaTagsRequest defines the payload for updating a media asset's tags.
type UpdateMediaTagsRequest struct {
	Tags []string `json:"tags" binding:"required"`
}

// UpdateMediaTitleRequest defines the payload for renaming a media asset's title.
type UpdateMediaTitleRequest struct {
	Title string `json:"title" binding:"required"`
}

// PresignedUrlRequest defines a batch request for R2 presigned upload URLs.
type PresignedUrlRequest struct {
	Files []PresignedUrlFile `json:"files" binding:"required,min=1,max=20,dive"`
}

// PresignedUrlFile describes a single file entry inside PresignedUrlRequest.
type PresignedUrlFile struct {
	Name           string `json:"name" binding:"required,max=255"`
	Type           string `json:"type" binding:"required,max=100"`
	SizeBytes      int64  `json:"sizeBytes" binding:"omitempty,gt=0,lte=5242880"`
	ThumbSizeBytes int64  `json:"thumbSizeBytes" binding:"omitempty,gt=0,lte=5242880"`
}

// SinglePresignedUrlRequest defines a single-file presigned upload URL request.
type SinglePresignedUrlRequest struct {
	FileName  string `json:"fileName" binding:"required,max=255"`
	MimeType  string `json:"mimeType" binding:"required,max=100"`
	Folder    string `json:"folder" binding:"omitempty,max=100"`
	SizeBytes int64  `json:"sizeBytes" binding:"omitempty,gt=0,lte=20971520"`
}

// CheckMediaHashesRequest checks which SHA-256 file hashes already exist before uploading to R2.
type CheckMediaHashesRequest struct {
	Hashes []string `json:"hashes" binding:"required,min=1,max=20,dive,len=64,hexadecimal"`
}

// ConfirmUploadRequest defines the payload confirming completed client-side R2 uploads.
type ConfirmUploadRequest struct {
	Assets   []ConfirmUploadAsset `json:"assets" binding:"required,min=1,max=20,dive"`
	Products any                  `json:"products"` // can be int/float64 or []int/[]any
}

// ConfirmUploadAsset carries metadata for a single uploaded asset being registered in the database.
type ConfirmUploadAsset struct {
	Title         string   `json:"title" binding:"required,max=255"`
	MainPath      string   `json:"mainPath" binding:"required,max=255"`
	ThumbnailPath string   `json:"thumbnailPath" binding:"omitempty,max=255"`
	Tags          []string `json:"tags" binding:"omitempty,max=30,dive,max=64"`
	Hash          string   `json:"hash" binding:"required,len=64,hexadecimal"`
	SizeBytes     int      `json:"sizeBytes" binding:"required,gt=0,lte=5242880"`
	Width         int      `json:"width" binding:"gte=0,lte=20000"`
	Height        int      `json:"height" binding:"gte=0,lte=20000"`
}
