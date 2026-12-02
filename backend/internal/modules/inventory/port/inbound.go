// Package port defines hexagonal inbound and outbound port interfaces for the inventory module.
package port

import (
	"context"

	inventory_dto "github.com/dps-wmhris/backend/internal/modules/inventory/application/dto"
	"github.com/dps-wmhris/backend/internal/modules/inventory/domain"
	"github.com/dps-wmhris/backend/internal/shared/utils"
	"github.com/xuri/excelize/v2"
)

// InvestigationUseCase defines inbound operations for detecting and reverting duplicate inventory transactions.
type InvestigationUseCase interface {
	GetDuplicateTransactions(ctx context.Context, req inventory_dto.GetDuplicateTransactionsRequest) (*domain.DuplicateTransactionsResponse, error)
	RevertTransaction(ctx context.Context, transactionID int, userID int) error
}

// LocationUseCase defines inbound operations for managing warehouse locations and fulfillment source flags.
type LocationUseCase interface {
	CreateLocation(ctx context.Context, userID int, req inventory_dto.CreateLocationRequest) (*domain.Location, error)
	GetAllLocations(ctx context.Context) ([]domain.Location, error)
	UpdateLocation(ctx context.Context, userID int, locationID int, req inventory_dto.UpdateLocationRequest) error
	DeleteLocation(ctx context.Context, userID int, locationID int) error
	GetStockSample(ctx context.Context, locationID int) ([]inventory_dto.StockSampleResponse, error)
	ToggleFulfillmentSource(ctx context.Context, userID int, locationID int, isFulfillmentSource bool) error
}

// ReturnUseCase defines inbound operations for marketplace and manual return workflows.
type ReturnUseCase interface {
	GetPendingReturns(ctx context.Context, params map[string]any) ([]map[string]any, int, error)
	GetMarketplaceReturnHistory(ctx context.Context, page, limit int, search string) (utils.PaginatedResult[domain.MarketplaceReturnItem], error)
	GetManualReturnHistory(ctx context.Context, page, limit int, search string) (utils.PaginatedResult[domain.ManualReturnItem], error)
	ApproveReturn(ctx context.Context, userID int, req inventory_dto.ApproveReturnRequest) error
	CreateManualReturn(ctx context.Context, userID int, req inventory_dto.CreateManualReturnRequest) error
}

// SalesChannelUseCase defines inbound operations for managing sales channels.
type SalesChannelUseCase interface {
	GetAllChannels(ctx context.Context, activeOnly bool) ([]inventory_dto.SalesChannelResponse, error)
	GetChannelByID(ctx context.Context, id int) (*inventory_dto.SalesChannelResponse, error)
	CreateChannel(ctx context.Context, req inventory_dto.CreateSalesChannelRequest, userID int, ip, userAgent string) (int, error)
	UpdateChannel(ctx context.Context, id int, req inventory_dto.UpdateSalesChannelRequest, userID int, ip, userAgent string) error
	DeleteChannel(ctx context.Context, id int, userID int, ip, userAgent string) error
}

// StockRequestUseCase defines inbound operations for transfer and stock opname requests.
type StockRequestUseCase interface {
	CreateStockRequest(ctx context.Context, userID int, req inventory_dto.CreateStockRequest) (*domain.StockRequest, error)
	GetAllStockRequests(ctx context.Context) ([]domain.StockRequest, error)
	ApproveStockRequest(ctx context.Context, id int, userID int, roleID int) error
	RejectStockRequest(ctx context.Context, id int, userID int, roleID int) error
	DispatchStockRequest(ctx context.Context, id int, userID int, roleID int) error
	CompleteStockRequest(ctx context.Context, id int, req inventory_dto.CompleteStockRequest, userID int, roleID int) error
	BulkActionStockRequest(ctx context.Context, req inventory_dto.BulkActionStockRequest, userID int, roleID int) (map[string]any, error)
}

// StockUseCase defines inbound operations for direct stock movements, batch processing, templates, and imports.
type StockUseCase interface {
	MoveStock(ctx context.Context, userID int, req inventory_dto.MoveStockRequest) error
	GetAllStocks(ctx context.Context) ([]map[string]any, error)
	ProcessBatchMovements(ctx context.Context, req inventory_dto.BatchProcessRequest, userID int, userRoleID int) error
	GetMovementTypes(ctx context.Context) ([]string, error)
	GetBatchLogs(ctx context.Context, filter inventory_dto.BatchLogFilter) (utils.PaginatedResult[inventory_dto.BatchLogResponse], error)
	GetStockHistory(ctx context.Context, filter inventory_dto.StockHistoryFilter) (utils.PaginatedResult[inventory_dto.StockHistoryResponse], error)
	GenerateInboundTemplate(ctx context.Context) (*excelize.File, error)
	GenerateAdjustmentTemplate(ctx context.Context) (*excelize.File, error)
	ValidateReturn(ctx context.Context, req inventory_dto.ValidateReturnRequest, userID int) error
	ProcessStockImport(ctx context.Context, jobID int, filePath string, userID int, isDryRun bool) (string, error)
	ProcessImportBatchInbound(ctx context.Context, jobID int, filePath string, userID int, isDryRun bool) (string, error)
}

// StockTransactionUseCase defines inbound operations for transactional fulfillment, reservations, holds, and outbox dispatch.
type StockTransactionUseCase interface {
	CreateTransaction(ctx context.Context, req inventory_dto.CreateTransactionRequest) (*domain.StockTransaction, error)
	ExecuteTransaction(ctx context.Context, req inventory_dto.ExecuteTransactionRequest, userID uint) error
	BatchExecuteTransactions(ctx context.Context, req inventory_dto.BatchExecuteTransactionRequest, userID uint) (*inventory_dto.BatchExecuteResult, error)
	DispatchPendingOutboxEvents(ctx context.Context) (int, error)
	ReconcileMissingFulfillments(ctx context.Context) (int, error)
	GetOnHoldFulfillments(ctx context.Context, building string) ([]domain.OnHoldFulfillmentSummary, error)
	ReleaseHeldFulfillment(ctx context.Context, transactionID uint) (*domain.StockTransaction, error)
}

// ReplenishmentUseCase defines inbound operations for SKU-centric manual replenishment queueing, atomic transfer, and anomaly reconciliation.
type ReplenishmentUseCase interface {
	GetQueue(ctx context.Context, filter inventory_dto.ReplenishmentQueueFilter) (*domain.ReplenishmentQueueResult, error)
	ExecuteTransfer(ctx context.Context, userID int, req inventory_dto.ReplenishmentTransferRequest) (*domain.ReplenishmentTransferResult, error)
	ReconcileAnomalies(ctx context.Context, req inventory_dto.ReplenishmentReconcileRequest) (*domain.ReplenishmentReconcileResult, error)
}

// StockQueryUseCase defines inbound read operations for stock balances.
type StockQueryUseCase interface {
	GetStockBalances(ctx context.Context, locationID *int, productID *int) ([]inventory_dto.StockBalanceResponse, error)
}

// SlotUseCase defines application use case operations for locational metadata slots and Kelja picking resolution.
type SlotUseCase interface {
	AddSlot(ctx context.Context, userID int, req inventory_dto.UpsertSlotRequest) (*inventory_dto.SlotResponse, error)
	DeleteSlot(ctx context.Context, userID int, slotID int, notes *string) error
	SetPrimarySlot(ctx context.Context, userID int, productID int, locationID int, slotID int) error
	GetSlots(ctx context.Context, productID int, locationID int) ([]inventory_dto.SlotResponse, error)
	GetSlotLogs(ctx context.Context, productID int, locationID int, page int, limit int) (utils.PaginatedResult[domain.ProductLocationSlotLog], error)
	GetPickingLocationsForKelja(ctx context.Context, referenceID string) (*inventory_dto.KeljaPickingLocationsResponse, error)
}
