package port

import (
	"context"
	"time"

	catalog_dto "github.com/dps-wmhris/backend/internal/modules/catalog/application/dto"
	"github.com/dps-wmhris/backend/internal/modules/catalog/domain"
	"github.com/dps-wmhris/backend/internal/shared/database"
)

// CategoryRepository defines outbound persistence operations for product categories.
type CategoryRepository interface {
	database.BaseRepository[domain.Category]
	FindAllActive(ctx context.Context) ([]domain.Category, error)
	FindByStatus(ctx context.Context, status string) ([]domain.Category, error)
	Create(ctx context.Context, category *domain.Category) error
	Update(ctx context.Context, id int, name string) error
	Delete(ctx context.Context, id int) error
}

// ProductRepository defines outbound persistence operations for products, package components, images, and stock reads.
type ProductRepository interface {
	database.BaseRepository[domain.Product]
	Create(ctx context.Context, product *domain.Product) error
	Update(ctx context.Context, product *domain.Product) error
	ReplacePackageComponents(ctx context.Context, packageProductID int, components []domain.PackageComponent) error
	GetBySKUs(ctx context.Context, skus []string) ([]domain.Product, error)
	GetByIDs(ctx context.Context, ids []int) ([]domain.Product, error)
	GetPackageComponentsByProductIDs(ctx context.Context, packageProductIDs []int) (map[int][]domain.PackageComponent, error)
	GetProductIDBySKUTx(ctx context.Context, sku string) (int, error)
	CreateProductTx(ctx context.Context, product *domain.Product) (int, error)

	// Read queries
	GetProductsWithFilters(ctx context.Context, filters catalog_dto.ProductFilterRequest) ([]catalog_dto.ProductDetailResponse, int, error)
	SearchProducts(ctx context.Context, keyword string, locationID string, inStockOnly bool, excludeMediaID int, page int, limit int) ([]catalog_dto.ProductDetailResponse, error)
	GetProductMapWithComponents(ctx context.Context, skus []string) (map[string]catalog_dto.ProductDetailResponse, error)
	GetAllActiveProducts(ctx context.Context) ([]catalog_dto.ProductDetailResponse, error)
	GetProductDetailWithStock(ctx context.Context, id int) (*catalog_dto.ProductDetailResponse, error)
	GetProductStockDetails(ctx context.Context, id int) ([]catalog_dto.ProductStockDetailResponse, error)
	GetProductHistory(ctx context.Context, id int) ([]catalog_dto.ProductHistoryResponse, error)
	GetProductLastPriceUpdate(ctx context.Context, id int) (*time.Time, error)

	// Images
	LinkMediaToProduct(ctx context.Context, productID int, mediaID int, isPrimary int) error
	IsMediaLinkedToProduct(ctx context.Context, productID int, mediaID int) (bool, error)
	DeleteProductImage(ctx context.Context, imageID int) error
	SetPrimaryImage(ctx context.Context, productID int, imageID int) error

	// Stock timeline queries
	GetProductTotalStock(ctx context.Context, productID int, buildings []string) (int, error)
	GetProductStockMovementsCount(ctx context.Context, productID int, buildings []string) (int, error)
	GetSumOfNewerStockMovements(ctx context.Context, productID int, offset int, buildings []string) (int, error)
	GetProductStockMovementsPaginated(ctx context.Context, productID int, limit int, offset int, buildings []string) ([]RawStockMovement, error)
}

// RawStockMovement represents a single stock_movements row joined with user and location metadata for timeline computation.
type RawStockMovement struct {
	ID             int     `db:"id"`
	Quantity       int     `db:"quantity"`
	FromLocationID *int    `db:"from_location_id"`
	ToLocationID   *int    `db:"to_location_id"`
	MovementType   string  `db:"movement_type"`
	Notes          *string `db:"notes"`
	CreatedAt      string  `db:"created_at"`
	UserName       *string `db:"user_name"`
	FromBuilding   *string `db:"from_building"`
	ToBuilding     *string `db:"to_building"`
}

// ProductAuditRepository defines outbound persistence operations for product audit trail entries.
type ProductAuditRepository interface {
	Create(ctx context.Context, log *domain.ProductAuditLog) error
}
