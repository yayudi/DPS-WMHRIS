package usecase_test

import (
	"context"
	"errors"
	"path/filepath"
	"strings"
	"testing"
	"time"

	catalog_dto "github.com/dps-wmhris/backend/internal/modules/catalog/application/dto"
	catalog_domain "github.com/dps-wmhris/backend/internal/modules/catalog/domain"
	catalog_port "github.com/dps-wmhris/backend/internal/modules/catalog/port"
	system_dto "github.com/dps-wmhris/backend/internal/modules/system/application/dto"
	"github.com/dps-wmhris/backend/internal/modules/system/application/usecase"
	"github.com/dps-wmhris/backend/internal/modules/system/domain"
	"github.com/dps-wmhris/backend/internal/shared/config"
	"github.com/dps-wmhris/backend/internal/shared/i18n"
	"github.com/dps-wmhris/backend/internal/shared/kernel"
	"github.com/dps-wmhris/backend/internal/shared/utils"
	"github.com/go-sql-driver/mysql"
	"github.com/xuri/excelize/v2"
)

type mockMediaRepo struct {
	mediaMap        map[string]int
	hashMap         map[string]int
	nextID          int
	createFunc      func(ctx context.Context, payload map[string]any) (int, error)
	queuedTrash     []string
	trashItems      []domain.R2TrashItem
	deletedTrashIDs []int
}

func (m *mockMediaRepo) GetMediaAssets(ctx context.Context, page, limit int, filter system_dto.MediaFilter) (utils.PaginatedResult[system_dto.MediaAssetResponse], error) { return utils.PaginatedResult[system_dto.MediaAssetResponse]{}, nil }
func (m *mockMediaRepo) GetMediaDetailsWithProducts(ctx context.Context, mediaID int) (*system_dto.MediaAssetResponse, error) { return nil, nil }
func (m *mockMediaRepo) CreateMediaAsset(ctx context.Context, payload map[string]interface{}) (int, error) {
	if m.createFunc != nil {
		return m.createFunc(ctx, payload)
	}
	m.nextID++
	return m.nextID, nil
}
func (m *mockMediaRepo) GetMediaAssetByHash(ctx context.Context, hash string) (*int, error) {
	if m.hashMap != nil {
		if id, ok := m.hashMap[hash]; ok {
			return &id, nil
		}
	}
	return nil, nil
}
func (m *mockMediaRepo) GetMediaAssetsByHashes(ctx context.Context, hashes []string) (map[string]int, error) {
	res := make(map[string]int)
	for _, h := range hashes {
		if m.hashMap != nil {
			if id, ok := m.hashMap[strings.ToLower(strings.TrimSpace(h))]; ok {
				res[strings.ToLower(strings.TrimSpace(h))] = id
			}
		}
	}
	return res, nil
}
func (m *mockMediaRepo) InsertTrashQueue(ctx context.Context, r2Key string) error {
	m.queuedTrash = append(m.queuedTrash, r2Key)
	return nil
}
func (m *mockMediaRepo) InsertTrashQueueBatch(ctx context.Context, r2Keys []string) error {
	m.queuedTrash = append(m.queuedTrash, r2Keys...)
	return nil
}
func (m *mockMediaRepo) FetchTrashQueueBatch(ctx context.Context, limit int) ([]domain.R2TrashItem, error) {
	return m.trashItems, nil
}
func (m *mockMediaRepo) DeleteTrashQueueIDs(ctx context.Context, ids []int) error {
	m.deletedTrashIDs = append(m.deletedTrashIDs, ids...)
	return nil
}
func (m *mockMediaRepo) DeleteMediaAsset(ctx context.Context, mediaID int) error { return nil }
func (m *mockMediaRepo) GetMediaAssetByID(ctx context.Context, mediaID int) (*system_dto.MediaAssetResponse, error) { return nil, nil }
func (m *mockMediaRepo) GetMediaAssetsByIDs(ctx context.Context, mediaIDs []int) ([]system_dto.MediaAssetResponse, error) { return nil, nil }
func (m *mockMediaRepo) UpdateMediaTags(ctx context.Context, mediaID int, tags []string) error { return nil }
func (m *mockMediaRepo) UpdateMediaTitle(ctx context.Context, mediaID int, title string) error { return nil }
func (m *mockMediaRepo) FindMediaIDByPathLike(ctx context.Context, searchPath string) (*int, error) {
	if id, ok := m.mediaMap[searchPath]; ok {
		return &id, nil
	}
	return nil, nil
}

type mockMediaProductRepo struct {
	linked map[int]bool
}

func (m *mockMediaProductRepo) Create(ctx context.Context, product *catalog_domain.Product) error { return nil }
func (m *mockMediaProductRepo) Update(ctx context.Context, product *catalog_domain.Product) error { return nil }
func (m *mockMediaProductRepo) GetBySKUs(ctx context.Context, skus []string) ([]catalog_domain.Product, error) {
	if len(skus) > 0 && skus[0] == "SKU-TEST" {
		return []catalog_domain.Product{{BaseEntity: kernel.BaseEntity{ID: 100}, SKU: "SKU-TEST"}}, nil
	}
	return nil, nil
}
func (m *mockMediaProductRepo) GetProductIDBySKUTx(ctx context.Context, sku string) (int, error) { return 0, nil }
func (m *mockMediaProductRepo) CreateProductTx(ctx context.Context, product *catalog_domain.Product) (int, error) { return 0, nil }
func (m *mockMediaProductRepo) LinkMediaToProduct(ctx context.Context, productID int, mediaID int, isPrimary int) error {
	m.linked[productID] = true
	return nil
}
func (m *mockMediaProductRepo) IsMediaLinkedToProduct(ctx context.Context, productID int, mediaID int) (bool, error) {
	return m.linked[productID], nil
}
func (m *mockMediaProductRepo) DeleteProductImage(ctx context.Context, imageID int) error { return nil }
func (m *mockMediaProductRepo) SetPrimaryImage(ctx context.Context, productID int, imageID int) error { return nil }
func (m *mockMediaProductRepo) GetProductsWithFilters(ctx context.Context, filters catalog_dto.ProductFilterRequest) ([]catalog_dto.ProductDetailResponse, int, error) { return nil, 0, nil }
func (m *mockMediaProductRepo) SearchProducts(ctx context.Context, keyword string, locationID string, inStockOnly bool, excludeMediaID int, page int, limit int) ([]catalog_dto.ProductDetailResponse, error) { return nil, nil }
func (m *mockMediaProductRepo) GetProductMapWithComponents(ctx context.Context, skus []string) (map[string]catalog_dto.ProductDetailResponse, error) { return nil, nil }
func (m *mockMediaProductRepo) GetAllActiveProducts(ctx context.Context) ([]catalog_dto.ProductDetailResponse, error) { return nil, nil }
func (m *mockMediaProductRepo) GetProductDetailWithStock(ctx context.Context, id int) (*catalog_dto.ProductDetailResponse, error) { return nil, nil }
func (m *mockMediaProductRepo) GetProductStockDetails(ctx context.Context, id int) ([]catalog_dto.ProductStockDetailResponse, error) { return nil, nil }
func (m *mockMediaProductRepo) GetProductHistory(ctx context.Context, id int) ([]catalog_dto.ProductHistoryResponse, error) { return nil, nil }
func (m *mockMediaProductRepo) GetProductLastPriceUpdate(ctx context.Context, id int) (*time.Time, error) { return nil, nil }
func (m *mockMediaProductRepo) GetProductTotalStock(ctx context.Context, productID int, buildings []string) (int, error) { return 0, nil }
func (m *mockMediaProductRepo) GetProductStockMovementsCount(ctx context.Context, productID int, buildings []string) (int, error) { return 0, nil }
func (m *mockMediaProductRepo) GetSumOfNewerStockMovements(ctx context.Context, productID int, offset int, buildings []string) (int, error) { return 0, nil }
func (m *mockMediaProductRepo) GetProductStockMovementsPaginated(ctx context.Context, productID int, limit int, offset int, buildings []string) ([]catalog_port.RawStockMovement, error) { return nil, nil }
func (m *mockMediaProductRepo) FindByID(ctx context.Context, id int) (*catalog_domain.Product, error) { return nil, nil }
func (m *mockMediaProductRepo) FindAll(ctx context.Context) ([]catalog_domain.Product, error) { return nil, nil }
func (m *mockMediaProductRepo) Delete(ctx context.Context, id int) error { return nil }
func (m *mockMediaProductRepo) SoftDelete(ctx context.Context, id int) error { return nil }
func (m *mockMediaProductRepo) Restore(ctx context.Context, id int) error { return nil }
func (m *mockMediaProductRepo) ReplacePackageComponents(ctx context.Context, packageProductID int, components []catalog_domain.PackageComponent) error {
	return nil
}
func (m *mockMediaProductRepo) GetByIDs(ctx context.Context, ids []int) ([]catalog_domain.Product, error) {
	return nil, nil
}
func (m *mockMediaProductRepo) GetPackageComponentsByProductIDs(ctx context.Context, packageProductIDs []int) (map[int][]catalog_domain.PackageComponent, error) {
	return map[int][]catalog_domain.PackageComponent{}, nil
}

type mockStorageService struct {
	deleteFn func(ctx context.Context, key string) (bool, error)
}
func (m *mockStorageService) GeneratePresignedUploadUrl(ctx context.Context, filename string, mimeType string, folder string, contentLength int64) (string, string, string, error) { return "", "", "", nil }
func (m *mockStorageService) DeleteFromR2(ctx context.Context, key string) (bool, error) {
	if m.deleteFn != nil {
		return m.deleteFn(ctx, key)
	}
	return true, nil
}
func (m *mockStorageService) UploadFile(ctx context.Context, fileContent []byte, originalName, mimeType, folder string) (string, error) { return "", nil }
func (m *mockStorageService) GeneratePresignedDownloadUrl(ctx context.Context, r2Key string) (string, error) { return "", nil }

func TestProcessMediaLinkImport_NoPanic(t *testing.T) {
	mediaRepo := &mockMediaRepo{
		mediaMap: map[string]int{"sample_image.jpg": 50},
	}
	productRepo := &mockMediaProductRepo{
		linked: make(map[int]bool),
	}

	svc := usecase.NewMediaService(&mockTxManager{}, mediaRepo, productRepo, &mockStorageService{})

	tempDir := t.TempDir()
	xlsxPath := filepath.Join(tempDir, "bulk_media.xlsx")
	f := excelize.NewFile()
	f.SetCellValue("Sheet1", "A1", "SKU")
	f.SetCellValue("Sheet1", "B1", "Image_URL")
	f.SetCellValue("Sheet1", "A2", "SKU-TEST")
	f.SetCellValue("Sheet1", "B2", "sample_image.jpg")
	if err := f.SaveAs(xlsxPath); err != nil {
		t.Fatalf("failed to create test excel: %v", err)
	}

	summary, err := svc.ProcessMediaLinkImport(context.Background(), xlsxPath, 1)
	if err != nil {
		t.Fatalf("expected success without panic, got error: %v", err)
	}

	if !productRepo.linked[100] {
		t.Errorf("expected product 100 to be linked to media, got summary: %s", summary)
	}
}

func TestValidateExternalImageURL_BlocksSSRF(t *testing.T) {
	ctx := context.Background()
	blocked := []string{
		"http://127.0.0.1/secret.png",
		"http://localhost:8080/admin",
		"http://169.254.169.254/latest/meta-data/",
		"http://10.0.0.5/internal.jpg",
		"http://192.168.1.1/router.png",
		"file:///etc/passwd",
		"ftp://example.com/image.png",
	}
	for _, raw := range blocked {
		if _, err := usecase.ValidateExternalImageURL(ctx, raw); err == nil {
			t.Errorf("expected SSRF URL %q to be blocked, but it was allowed", raw)
		}
	}
}

func TestMediaService_SaveMediaBatch_AndTemplateNoHardcode(t *testing.T) {
	mediaRepo := &mockMediaRepo{mediaMap: map[string]int{}}
	productRepo := &mockMediaProductRepo{linked: make(map[int]bool)}
	txMgr := &mockTxManager{}
	svc := usecase.NewMediaService(txMgr, mediaRepo, productRepo, &mockStorageService{})

	uploaded, err := svc.SaveMediaBatch(context.Background(), []system_dto.ConfirmUploadAsset{
		{Title: "Photo 1", MainPath: "main/p1.webp", Hash: "abc123"},
	}, []any{float64(101), float64(101), float64(102), float64(-5)}, 7)
	if err != nil {
		t.Fatalf("SaveMediaBatch failed: %v", err)
	}
	if !txMgr.wasCalled || len(uploaded) != 1 {
		t.Fatalf("expected tx called and 1 uploaded item, got tx=%v len=%d", txMgr.wasCalled, len(uploaded))
	}
	if !productRepo.linked[101] || !productRepo.linked[102] || productRepo.linked[-5] {
		t.Fatalf("expected products 101 & 102 linked and -5 ignored, got %+v", productRepo.linked)
	}

	prevR2 := config.AppConfig.R2PublicURL
	config.AppConfig.R2PublicURL = "https://cdn.example.test"
	t.Cleanup(func() { config.AppConfig.R2PublicURL = prevR2 })

	f := svc.GenerateBulkLinkTemplate(context.Background())
	val, _ := f.GetCellValue("Template Tautkan Media", "B2")
	if strings.Contains(val, "dpvindonesia.com") {
		t.Fatalf("hardcoded domain leaked into bulk link template: %s", val)
	}
	if !strings.HasPrefix(val, "https://cdn.example.test/") {
		t.Fatalf("expected template sample URL to use R2PublicURL, got %s", val)
	}

	// Verify en-US localization for bulk link template sheet name and SSRF errors
	i18n.RegisterLookupHook(func(_ context.Context, locale, key string) (string, bool) {
		if locale != "en-US" {
			return "", false
		}
		switch key {
		case "settings.media.template_sheet_name":
			return "Bulk Link Media Template", true
		case "settings.media.err_url_internal_host_blocked":
			return "Access to internal host is not allowed", true
		}
		return "", false
	})
	t.Cleanup(func() { i18n.RegisterLookupHook(nil) })

	ctxEN := context.WithValue(context.Background(), i18n.LocaleContextKey, "en-US")
	fEN := svc.GenerateBulkLinkTemplate(ctxEN)
	if idx, err := fEN.GetSheetIndex("Bulk Link Media Template"); err != nil || idx < 0 {
		t.Fatalf("expected English sheet 'Bulk Link Media Template', got idx=%d err=%v", idx, err)
	}
	if _, err := usecase.ValidateExternalImageURL(ctxEN, "http://localhost:8080/admin"); err == nil || err.Error() != "Access to internal host is not allowed" {
		t.Fatalf("expected localized en-US SSRF error, got %v", err)
	}
}

func TestMediaService_SaveMediaBatch_DedupRaceAndOrphanTrash(t *testing.T) {
	t.Run("intra-batch duplicate keeps unique asset and enqueues orphan keys", func(t *testing.T) {
		mediaRepo := &mockMediaRepo{hashMap: map[string]int{}}
		productRepo := &mockMediaProductRepo{linked: make(map[int]bool)}
		svc := usecase.NewMediaService(&mockTxManager{}, mediaRepo, productRepo, &mockStorageService{})

		h1 := strings.Repeat("1", 64)
		uploaded, err := svc.SaveMediaBatch(context.Background(), []system_dto.ConfirmUploadAsset{
			{Title: "First", MainPath: "main/first.webp", ThumbnailPath: "thumb/first.webp", Hash: h1},
			{Title: "Second Copy", MainPath: "main/dup.webp", ThumbnailPath: "thumb/dup.webp", Hash: strings.ToUpper(h1)},
		}, []int{50}, 7)
		if err != nil {
			t.Fatalf("expected partial success without error, got %v", err)
		}
		if len(uploaded) != 1 {
			t.Fatalf("expected 1 committed asset, got %d", len(uploaded))
		}
		if len(mediaRepo.queuedTrash) != 2 || mediaRepo.queuedTrash[0] != "main/dup.webp" || mediaRepo.queuedTrash[1] != "thumb/dup.webp" {
			t.Fatalf("expected duplicate R2 keys queued for trash, got %+v", mediaRepo.queuedTrash)
		}
	})

	t.Run("MySQL 1062 race maps to DuplicateMediaError and enqueues orphan keys", func(t *testing.T) {
		hRace := strings.Repeat("2", 64)
		hUnique := strings.Repeat("3", 64)
		mediaRepo := &mockMediaRepo{hashMap: map[string]int{}}
		mediaRepo.createFunc = func(ctx context.Context, payload map[string]any) (int, error) {
			if payload["hash"] == hRace {
				mediaRepo.hashMap[hRace] = 999 // simulate concurrent commit winning right before insert
				return 0, &mysql.MySQLError{Number: 1062, Message: "Duplicate entry"}
			}
			return 2, nil
		}
		svc := usecase.NewMediaService(&mockTxManager{}, mediaRepo, &mockMediaProductRepo{linked: map[int]bool{}}, &mockStorageService{})

		uploaded, err := svc.SaveMediaBatch(context.Background(), []system_dto.ConfirmUploadAsset{
			{Title: "Raced", MainPath: "main/raced.webp", ThumbnailPath: "thumb/raced.webp", Hash: hRace},
			{Title: "Unique", MainPath: "main/unique.webp", ThumbnailPath: "thumb/unique.webp", Hash: hUnique},
		}, nil, 7)
		if err != nil {
			t.Fatalf("expected unique asset to succeed after 1062 race, got %v", err)
		}
		if len(uploaded) != 1 || uploaded[0]["id"] != 2 {
			t.Fatalf("expected only unique asset id=2 committed, got %+v", uploaded)
		}
		if len(mediaRepo.queuedTrash) != 2 || mediaRepo.queuedTrash[0] != "main/raced.webp" {
			t.Fatalf("expected raced asset keys queued to trash, got %+v", mediaRepo.queuedTrash)
		}
	})

	t.Run("all-duplicate batch returns DuplicateMediaError with title and enqueues all keys", func(t *testing.T) {
		hDup := strings.Repeat("4", 64)
		mediaRepo := &mockMediaRepo{hashMap: map[string]int{hDup: 88}}
		svc := usecase.NewMediaService(&mockTxManager{}, mediaRepo, &mockMediaProductRepo{linked: map[int]bool{}}, &mockStorageService{})

		_, err := svc.SaveMediaBatch(context.Background(), []system_dto.ConfirmUploadAsset{
			{Title: "Already Exists", MainPath: "main/exist.webp", ThumbnailPath: "thumb/exist.webp", Hash: hDup},
		}, nil, 7)
		var dupErr domain.DuplicateMediaError
		if !errors.As(err, &dupErr) || dupErr.DuplicateOf != 88 || dupErr.Title != "Already Exists" {
			t.Fatalf("expected DuplicateMediaError{DuplicateOf:88, Title:'Already Exists'}, got %v", err)
		}
		if len(mediaRepo.queuedTrash) != 2 {
			t.Fatalf("expected 2 orphan keys queued, got %+v", mediaRepo.queuedTrash)
		}
	})
}

func TestMediaService_ProcessTrashQueue(t *testing.T) {
	t.Run("deletes succeeded keys and keeps failed keys for retry", func(t *testing.T) {
		mediaRepo := &mockMediaRepo{
			trashItems: []domain.R2TrashItem{
				{ID: 1, R2Key: "main/ok.webp"},
				{ID: 2, R2Key: "main/fail.webp"},
				{ID: 3, R2Key: "   "},
			},
		}
		storageSvc := &mockStorageService{
			deleteFn: func(ctx context.Context, key string) (bool, error) {
				if key == "main/fail.webp" {
					return false, errors.New("r2 transient timeout")
				}
				return true, nil
			},
		}
		svc := usecase.NewMediaService(&mockTxManager{}, mediaRepo, &mockMediaProductRepo{linked: map[int]bool{}}, storageSvc)

		deleted, err := svc.ProcessTrashQueue(context.Background(), 50)
		if err != nil {
			t.Fatalf("ProcessTrashQueue returned error: %v", err)
		}
		if deleted != 2 || len(mediaRepo.deletedTrashIDs) != 2 || mediaRepo.deletedTrashIDs[0] != 1 || mediaRepo.deletedTrashIDs[1] != 3 {
			t.Fatalf("expected queue IDs [1 3] removed and ID 2 retained for retry, got deleted=%d ids=%v", deleted, mediaRepo.deletedTrashIDs)
		}
	})

	t.Run("preserves queue rows when R2 client is uninitialized", func(t *testing.T) {
		mediaRepo := &mockMediaRepo{
			trashItems: []domain.R2TrashItem{
				{ID: 10, R2Key: "main/keep.webp"},
			},
		}
		storageSvc := &mockStorageService{
			deleteFn: func(ctx context.Context, key string) (bool, error) {
				return false, nil
			},
		}
		svc := usecase.NewMediaService(&mockTxManager{}, mediaRepo, &mockMediaProductRepo{linked: map[int]bool{}}, storageSvc)

		deleted, err := svc.ProcessTrashQueue(context.Background(), 50)
		if err != nil || deleted != 0 || len(mediaRepo.deletedTrashIDs) != 0 {
			t.Fatalf("expected 0 deletions when R2 client uninitialized, got deleted=%d ids=%v err=%v", deleted, mediaRepo.deletedTrashIDs, err)
		}
	})
}
