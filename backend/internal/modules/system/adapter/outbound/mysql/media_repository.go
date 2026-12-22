package mysql

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	system_dto "github.com/dps-wmhris/backend/internal/modules/system/application/dto"
	"github.com/dps-wmhris/backend/internal/modules/system/domain"
	"github.com/dps-wmhris/backend/internal/modules/system/port"
	database "github.com/dps-wmhris/backend/internal/shared/database"
	"github.com/dps-wmhris/backend/internal/shared/utils"
	"github.com/jmoiron/sqlx"
)

// MediaFilter aliases system_dto.MediaFilter for backward compatibility.
type MediaFilter = system_dto.MediaFilter

// MediaRepository aliases the hexagonal outbound port for backward compatibility.
type MediaRepository = port.MediaRepository

type mediaRepositoryImpl struct {
	database.BaseRepository[domain.MediaAsset]
	db *sqlx.DB
}

// NewMediaRepository constructs a MySQL-backed MediaRepository.
func NewMediaRepository(db *sqlx.DB) port.MediaRepository {
	base := database.NewBaseRepository[domain.MediaAsset](db, "media_assets")
	return &mediaRepositoryImpl{
		BaseRepository: base,
		db:             db,
	}
}

func escapeLikePattern(raw string) string {
	return strings.NewReplacer(
		"!", "!!",
		"%", "!%",
		"_", "!_",
	).Replace(raw)
}

func buildFilterClause(filter MediaFilter) (string, []any) {
	var conditions []string
	var params []any

	if search := strings.TrimSpace(filter.Search); search != "" {
		keyword := "%" + escapeLikePattern(search) + "%"
		if system_dto.NormalizeMediaSearchBy(filter.SearchBy) == system_dto.MediaSearchByProduct {
			conditions = append(conditions, `EXISTS (
				SELECT 1 FROM product_images pi
				JOIN products prod ON pi.product_id = prod.id
				WHERE pi.media_id = m.id AND prod.deleted_at IS NULL AND (prod.name LIKE ? ESCAPE '!' OR prod.sku LIKE ? ESCAPE '!')
			)`)
			params = append(params, keyword, keyword)
		} else {
			conditions = append(conditions, `(m.title LIKE ? ESCAPE '!' OR m.tags LIKE ? ESCAPE '!')`)
			params = append(params, keyword, keyword)
		}
	}

	if filter.RawStatus != "" {
		if filter.RawStatus == "linked" {
			conditions = append(conditions, `EXISTS (SELECT 1 FROM product_images pi WHERE pi.media_id = m.id)`)
		} else if filter.RawStatus == "orphaned" {
			conditions = append(conditions, `NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.media_id = m.id)`)
		}
	} else if len(filter.LinkStatus) > 0 {
		inc := filter.LinkStatus["include"]
		exc := filter.LinkStatus["exclude"]

		contains := func(slice []string, val string) bool {
			for _, item := range slice {
				if item == val {
					return true
				}
			}
			return false
		}

		if len(inc) > 0 {
			if contains(inc, "linked") && !contains(inc, "orphaned") {
				conditions = append(conditions, `EXISTS (SELECT 1 FROM product_images pi WHERE pi.media_id = m.id)`)
			} else if contains(inc, "orphaned") && !contains(inc, "linked") {
				conditions = append(conditions, `NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.media_id = m.id)`)
			}
		} else if len(exc) > 0 {
			if contains(exc, "linked") && !contains(exc, "orphaned") {
				conditions = append(conditions, `NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.media_id = m.id)`)
			} else if contains(exc, "orphaned") && !contains(exc, "linked") {
				conditions = append(conditions, `EXISTS (SELECT 1 FROM product_images pi WHERE pi.media_id = m.id)`)
			}
		}
	}

	clause := ""
	if len(conditions) > 0 {
		clause = " WHERE " + strings.Join(conditions, " AND ")
	}
	return clause, params
}

func (r *mediaRepositoryImpl) GetMediaAssets(ctx context.Context, page, limit int, filter MediaFilter) (utils.PaginatedResult[system_dto.MediaAssetResponse], error) {
	if page < 1 {
		page = 1
	}
	if limit < 1 {
		limit = 20
	}

	clause, params := buildFilterClause(filter)
	ext := database.GetExt(ctx, r.db)

	// Lightweight count avoids evaluating usage_count and GROUP_CONCAT across all matching rows.
	countQuery := `SELECT COUNT(*) FROM media_assets m` + clause
	var total int
	if err := ext.GetContext(ctx, &total, countQuery, params...); err != nil {
		return utils.PaginatedResult[system_dto.MediaAssetResponse]{}, fmt.Errorf("failed to count media assets: %w", err)
	}

	if total == 0 {
		return utils.PaginatedResult[system_dto.MediaAssetResponse]{
			Data:       []system_dto.MediaAssetResponse{},
			Total:      0,
			Page:       page,
			Limit:      limit,
			TotalPages: 0,
		}, nil
	}

	offset := (page - 1) * limit
	dataQuery := `
		SELECT m.id, COALESCE(m.title, '') AS title, COALESCE(m.main_path, '') AS main_path, m.thumbnail_path,
			COALESCE(m.status, 'PENDING') AS status, m.uploader_id, m.tags, COALESCE(m.hash, '') AS hash,
			m.duplicate_of, m.size_bytes, m.width, m.height, m.created_at, m.updated_at,
			(SELECT COUNT(p.id) FROM product_images p WHERE p.media_id = m.id) AS usage_count,
			(SELECT GROUP_CONCAT(CONCAT('[', prod.sku, '] ', prod.name) SEPARATOR '||') FROM product_images p JOIN products prod ON p.product_id = prod.id WHERE p.media_id = m.id AND prod.deleted_at IS NULL) AS linked_products
		FROM media_assets m
		` + clause + `
		ORDER BY m.created_at DESC
		LIMIT ? OFFSET ?
	`

	fetchArgs := make([]any, 0, len(params)+2)
	fetchArgs = append(fetchArgs, params...)
	fetchArgs = append(fetchArgs, limit, offset)

	var data []system_dto.MediaAssetResponse
	if err := ext.SelectContext(ctx, &data, dataQuery, fetchArgs...); err != nil {
		return utils.PaginatedResult[system_dto.MediaAssetResponse]{}, fmt.Errorf("failed to fetch media assets: %w", err)
	}
	if data == nil {
		data = []system_dto.MediaAssetResponse{}
	}

	totalPages := (total + limit - 1) / limit
	return utils.PaginatedResult[system_dto.MediaAssetResponse]{
		Data:       data,
		Total:      total,
		Page:       page,
		Limit:      limit,
		TotalPages: totalPages,
	}, nil
}

func (r *mediaRepositoryImpl) GetMediaDetailsWithProducts(ctx context.Context, mediaID int) (*system_dto.MediaAssetResponse, error) {
	ext := database.GetExt(ctx, r.db)
	var media system_dto.MediaAssetResponse
	err := ext.GetContext(ctx, &media, `
		SELECT id, COALESCE(title, '') AS title, COALESCE(main_path, '') AS main_path, thumbnail_path,
			COALESCE(status, 'PENDING') AS status, uploader_id, tags, COALESCE(hash, '') AS hash,
			duplicate_of, size_bytes, width, height, created_at, updated_at
		FROM media_assets
		WHERE id = ?
	`, mediaID)
	if err != nil {
		return nil, err
	}

	type ProductItem struct {
		ID        int    `json:"id" db:"id"`
		SKU       string `json:"sku" db:"sku"`
		Name      string `json:"name" db:"name"`
		IsActive  bool   `json:"is_active" db:"is_active"`
		PivotID   int    `json:"pivot_id" db:"pivot_id"`
		IsPrimary bool   `json:"is_primary" db:"is_primary"`
	}

	var products []ProductItem
	query := `
		SELECT p.id, p.sku, p.name, p.is_active, pi.id as pivot_id, pi.is_primary
		FROM product_images pi
		JOIN products p ON pi.product_id = p.id
		WHERE pi.media_id = ?
		ORDER BY pi.id DESC
	`
	err = ext.SelectContext(ctx, &products, query, mediaID)
	if err == nil {
		if products == nil {
			products = []ProductItem{}
		}
		media.Products = products
	}

	return &media, nil
}

func (r *mediaRepositoryImpl) CreateMediaAsset(ctx context.Context, payload map[string]any) (int, error) {
	var tagsStr *string
	if tags, ok := payload["tags"].([]string); ok && len(tags) > 0 {
		encoded, err := json.Marshal(tags)
		if err != nil {
			return 0, err
		}
		s := string(encoded)
		tagsStr = &s
	}

	query := `
		INSERT INTO media_assets (
			title, main_path, thumbnail_path, status, uploader_id, tags, hash, duplicate_of,
			size_bytes, width, height
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`
	ext := database.GetExt(ctx, r.db)
	res, err := ext.ExecContext(ctx, query,
		payload["title"], payload["mainPath"], payload["thumbnailPath"], payload["status"],
		payload["uploaderId"], tagsStr, payload["hash"], payload["duplicateOf"],
		payload["sizeBytes"], payload["width"], payload["height"],
	)
	if err != nil {
		return 0, err
	}
	id, err := res.LastInsertId()
	return int(id), err
}

func (r *mediaRepositoryImpl) GetMediaAssetByHash(ctx context.Context, hash string) (*int, error) {
	ext := database.GetExt(ctx, r.db)
	var id int
	err := ext.GetContext(ctx, &id, "SELECT id FROM media_assets WHERE hash = ? LIMIT 1", hash)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	return &id, nil
}

func (r *mediaRepositoryImpl) GetMediaAssetsByHashes(ctx context.Context, hashes []string) (map[string]int, error) {
	result := make(map[string]int)
	unique := make([]string, 0, len(hashes))
	seen := make(map[string]struct{}, len(hashes))
	for _, raw := range hashes {
		h := strings.ToLower(strings.TrimSpace(raw))
		if h == "" {
			continue
		}
		if _, exists := seen[h]; exists {
			continue
		}
		seen[h] = struct{}{}
		unique = append(unique, h)
	}
	if len(unique) == 0 {
		return result, nil
	}

	query, args, err := sqlx.In("SELECT id, LOWER(hash) AS hash FROM media_assets WHERE hash IN (?)", unique)
	if err != nil {
		return nil, err
	}
	ext := database.GetExt(ctx, r.db)
	query = r.db.Rebind(query)

	var rows []struct {
		ID   int    `db:"id"`
		Hash string `db:"hash"`
	}
	if err := ext.SelectContext(ctx, &rows, query, args...); err != nil {
		return nil, err
	}
	for _, row := range rows {
		result[row.Hash] = row.ID
	}
	return result, nil
}

func (r *mediaRepositoryImpl) InsertTrashQueue(ctx context.Context, r2Key string) error {
	if strings.TrimSpace(r2Key) == "" {
		return nil
	}
	ext := database.GetExt(ctx, r.db)
	_, err := ext.ExecContext(ctx, "INSERT INTO r2_trash_queue (r2_key) VALUES (?)", r2Key)
	return err
}

func (r *mediaRepositoryImpl) InsertTrashQueueBatch(ctx context.Context, r2Keys []string) error {
	cleaned := make([]string, 0, len(r2Keys))
	seen := make(map[string]struct{}, len(r2Keys))
	for _, key := range r2Keys {
		k := strings.TrimSpace(key)
		if k == "" {
			continue
		}
		if _, exists := seen[k]; exists {
			continue
		}
		seen[k] = struct{}{}
		cleaned = append(cleaned, k)
	}
	if len(cleaned) == 0 {
		return nil
	}

	placeholders := make([]string, len(cleaned))
	args := make([]any, len(cleaned))
	for i, key := range cleaned {
		placeholders[i] = "(?)"
		args[i] = key
	}

	query := "INSERT INTO r2_trash_queue (r2_key) VALUES " + strings.Join(placeholders, ", ")
	ext := database.GetExt(ctx, r.db)
	_, err := ext.ExecContext(ctx, query, args...)
	return err
}

func (r *mediaRepositoryImpl) FetchTrashQueueBatch(ctx context.Context, limit int) ([]domain.R2TrashItem, error) {
	if limit <= 0 {
		limit = 50
	}
	if limit > 200 {
		limit = 200
	}

	ext := database.GetExt(ctx, r.db)
	var items []domain.R2TrashItem
	if err := ext.SelectContext(ctx, &items, "SELECT id, r2_key, created_at FROM r2_trash_queue ORDER BY id ASC LIMIT ?", limit); err != nil {
		return nil, err
	}
	if items == nil {
		items = []domain.R2TrashItem{}
	}
	return items, nil
}

func (r *mediaRepositoryImpl) DeleteTrashQueueIDs(ctx context.Context, ids []int) error {
	if len(ids) == 0 {
		return nil
	}
	query, args, err := sqlx.In("DELETE FROM r2_trash_queue WHERE id IN (?)", ids)
	if err != nil {
		return err
	}
	ext := database.GetExt(ctx, r.db)
	query = r.db.Rebind(query)
	_, err = ext.ExecContext(ctx, query, args...)
	return err
}

func (r *mediaRepositoryImpl) DeleteMediaAsset(ctx context.Context, mediaID int) error {
	ext := database.GetExt(ctx, r.db)
	_, err := ext.ExecContext(ctx, "DELETE FROM media_assets WHERE id = ?", mediaID)
	return err
}

func (r *mediaRepositoryImpl) GetMediaAssetByID(ctx context.Context, mediaID int) (*system_dto.MediaAssetResponse, error) {
	ext := database.GetExt(ctx, r.db)
	var media system_dto.MediaAssetResponse
	err := ext.GetContext(ctx, &media, `
		SELECT id, COALESCE(title, '') AS title, COALESCE(main_path, '') AS main_path, thumbnail_path,
			COALESCE(status, 'PENDING') AS status, uploader_id, tags, COALESCE(hash, '') AS hash,
			duplicate_of, size_bytes, width, height, created_at, updated_at
		FROM media_assets
		WHERE id = ?
		LIMIT 1
	`, mediaID)
	if err != nil {
		return nil, err
	}
	return &media, nil
}

func (r *mediaRepositoryImpl) GetMediaAssetsByIDs(ctx context.Context, mediaIDs []int) ([]system_dto.MediaAssetResponse, error) {
	if len(mediaIDs) == 0 {
		return []system_dto.MediaAssetResponse{}, nil
	}
	query, args, err := sqlx.In("SELECT id, COALESCE(status, 'PENDING') AS status, COALESCE(main_path, '') AS main_path, thumbnail_path FROM media_assets WHERE id IN (?)", mediaIDs)
	if err != nil {
		return nil, err
	}
	ext := database.GetExt(ctx, r.db)
	query = r.db.Rebind(query)
	var rows []system_dto.MediaAssetResponse
	err = ext.SelectContext(ctx, &rows, query, args...)
	if err != nil {
		return nil, err
	}
	if rows == nil {
		rows = []system_dto.MediaAssetResponse{}
	}
	return rows, nil
}

func (r *mediaRepositoryImpl) UpdateMediaTags(ctx context.Context, mediaID int, tags []string) error {
	var tagsStr *string
	if len(tags) > 0 {
		normalized := make([]string, len(tags))
		for i, tag := range tags {
			normalized[i] = strings.ToLower(tag)
		}
		encoded, err := json.Marshal(normalized)
		if err != nil {
			return err
		}
		s := string(encoded)
		tagsStr = &s
	}

	ext := database.GetExt(ctx, r.db)
	_, err := ext.ExecContext(ctx, "UPDATE media_assets SET tags = ? WHERE id = ?", tagsStr, mediaID)
	return err
}

func (r *mediaRepositoryImpl) UpdateMediaTitle(ctx context.Context, mediaID int, title string) error {
	ext := database.GetExt(ctx, r.db)
	_, err := ext.ExecContext(ctx, "UPDATE media_assets SET title = ? WHERE id = ?", title, mediaID)
	return err
}

func (r *mediaRepositoryImpl) FindMediaIDByPathLike(ctx context.Context, searchPath string) (*int, error) {
	var mID int
	pattern := "%" + searchPath + "%"
	ext := database.GetExt(ctx, r.db)
	err := ext.GetContext(ctx, &mID, "SELECT id FROM media_assets WHERE main_path LIKE ? OR thumbnail_path LIKE ? LIMIT 1", pattern, pattern)
	if err != nil {
		return nil, err
	}
	return &mID, nil
}
