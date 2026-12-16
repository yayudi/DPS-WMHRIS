package usecase

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"strconv"
	"strings"

	catalog_port "github.com/dps-wmhris/backend/internal/modules/catalog/port"
	iam_port "github.com/dps-wmhris/backend/internal/modules/iam/port"
	inventory_dto "github.com/dps-wmhris/backend/internal/modules/inventory/application/dto"
	"github.com/dps-wmhris/backend/internal/modules/inventory/domain"
	inventory_port "github.com/dps-wmhris/backend/internal/modules/inventory/port"
	"github.com/dps-wmhris/backend/internal/parser"
	"github.com/dps-wmhris/backend/internal/shared/apperror"
	"github.com/dps-wmhris/backend/internal/shared/database"
	"github.com/dps-wmhris/backend/internal/shared/eventbus"
	"github.com/dps-wmhris/backend/internal/shared/i18n"
	"github.com/dps-wmhris/backend/internal/shared/utils"
	"github.com/xuri/excelize/v2"
)

type stockServiceImpl struct {
	txManager    database.TransactionManager
	stockRepo    inventory_port.StockRepository
	productRepo  catalog_port.ProductRepository
	locationRepo inventory_port.LocationRepository
	userRepo     iam_port.UserRepository
	eventBus     eventbus.EventBus
}

// NewStockUseCase creates a StockUseCase wired with transactions, repositories, and event bus publishing.
func NewStockUseCase(
	txManager database.TransactionManager,
	stockRepo inventory_port.StockRepository,
	productRepo catalog_port.ProductRepository,
	locationRepo inventory_port.LocationRepository,
	userRepo iam_port.UserRepository,
	eventBus eventbus.EventBus,
) inventory_port.StockUseCase {
	return &stockServiceImpl{
		txManager:    txManager,
		stockRepo:    stockRepo,
		productRepo:  productRepo,
		locationRepo: locationRepo,
		userRepo:     userRepo,
		eventBus:     eventBus,
	}
}

func (s *stockServiceImpl) MoveStock(ctx context.Context, userID int, req inventory_dto.MoveStockRequest) error {
	if req.ProductID <= 0 || req.Quantity <= 0 {
		return apperror.Validation("wms.stock.err_invalid_qty", "mutasi gagal: produk dan jumlah harus bernilai positif")
	}
	if req.FromLocationID == nil && req.ToLocationID == nil {
		return apperror.Validation("wms.stock.err_origin_dest_empty", "mutasi gagal: lokasi asal dan tujuan tidak boleh keduanya kosong")
	}
	if req.FromLocationID != nil && req.ToLocationID != nil && *req.FromLocationID == *req.ToLocationID {
		return apperror.Validation("wms.stock.err_same_location", "mutasi gagal: lokasi asal dan tujuan tidak boleh sama")
	}

	var pendingEvents []eventbus.Event

	err := s.txManager.WithTransaction(ctx, func(txCtx context.Context) error {
		// 1. Validate and deduct stock at origin location (if provided)
		if req.FromLocationID != nil {
			stockFrom, err := s.stockRepo.GetStockByLocation(txCtx, req.ProductID, *req.FromLocationID)
			if err != nil {
				if errors.Is(err, sql.ErrNoRows) {
					return apperror.NotFound("wms.stock.err_not_found_at_origin", "stok barang di lokasi asal tidak ditemukan")
				}
				return err
			}
			if stockFrom == nil {
				return apperror.NotFound("wms.stock.err_not_found_at_origin", "stok barang di lokasi asal tidak ditemukan")
			}

			if stockFrom.Quantity < req.Quantity {
				return apperror.Validation(
					"wms.stock.err_insufficient_origin",
					fmt.Sprintf("stok tidak mencukupi di lokasi asal (tersedia: %d, diminta: %d)", stockFrom.Quantity, req.Quantity),
					map[string]any{"available": stockFrom.Quantity, "requested": req.Quantity},
				)
			}

			stockFrom.Quantity -= req.Quantity
			if err := s.stockRepo.UpsertStockLocation(txCtx, stockFrom); err != nil {
				return err
			}
		}

		// 2. Add stock at destination location (if provided)
		if req.ToLocationID != nil {
			stockTo, err := s.stockRepo.GetStockByLocation(txCtx, req.ProductID, *req.ToLocationID)
			if err != nil && !errors.Is(err, sql.ErrNoRows) {
				return err
			}
			if stockTo == nil {
				stockTo = &domain.StockLocation{
					ProductID:  req.ProductID,
					LocationID: *req.ToLocationID,
					Quantity:   req.Quantity,
				}
			} else {
				stockTo.Quantity += req.Quantity
			}

			if err := s.stockRepo.UpsertStockLocation(txCtx, stockTo); err != nil {
				return err
			}
		}

		// 3. Record append-only stock movement audit entry
		movement := &domain.StockMovement{
			ProductID:      req.ProductID,
			Quantity:       req.Quantity,
			FromLocationID: req.FromLocationID,
			ToLocationID:   req.ToLocationID,
			MovementType:   strings.TrimSpace(req.MovementType),
			UserID:         userID,
			Notes:          req.Notes,
		}

		if err := s.stockRepo.RecordMovement(txCtx, movement); err != nil {
			return err
		}
		if evt := buildStockIncreasedEvent(movement); evt != nil {
			pendingEvents = append(pendingEvents, *evt)
		}

		return nil
	})
	if err != nil {
		return err
	}

	s.publishStockEvents(ctx, pendingEvents)
	return nil
}

func (s *stockServiceImpl) GetAllStocks(ctx context.Context) ([]map[string]any, error) {
	return s.stockRepo.GetAllStocks(ctx)
}

type resolvedInventoryItem struct {
	ProductID      int
	SKU            string
	Quantity       int
	FromLocationID *int
	ToLocationID   *int
	IsComponent    bool
	ParentSKU      string
	Notes          string
}

func (s *stockServiceImpl) resolveInventoryItems(
	ctx context.Context,
	movements []inventory_dto.BatchMovementRequest,
	globalFrom *int,
	globalTo *int,
	globalNotes *string,
) ([]resolvedInventoryItem, error) {
	var resolvedItems []resolvedInventoryItem
	skus := make([]string, 0, len(movements))
	skuSet := make(map[string]bool, len(movements))

	for _, m := range movements {
		trimmedSKU := strings.TrimSpace(m.SKU)
		upperSKU := strings.ToUpper(trimmedSKU)
		if upperSKU == "" {
			return nil, apperror.Validation("wms.stock.err_sku_required", "SKU wajib diisi")
		}
		if !skuSet[upperSKU] {
			skuSet[upperSKU] = true
			skus = append(skus, trimmedSKU)
		}
	}

	productMap, err := s.productRepo.GetProductMapWithComponents(ctx, skus)
	if err != nil {
		return nil, err
	}

	for _, mov := range movements {
		trimmedSKU := strings.TrimSpace(mov.SKU)
		product, exists := productMap[strings.ToUpper(trimmedSKU)]
		if !exists {
			return nil, apperror.NotFound("wms.stock.err_sku_not_found", fmt.Sprintf("SKU '%s' tidak ditemukan di database", trimmedSKU), map[string]any{"sku": trimmedSKU})
		}

		fromLoc := mov.FromLocationID
		if fromLoc == nil {
			fromLoc = globalFrom
		}
		toLoc := mov.ToLocationID
		if toLoc == nil {
			toLoc = globalTo
		}

		baseNote := ""
		if mov.Notes != nil && *mov.Notes != "" {
			baseNote = *mov.Notes
		} else if globalNotes != nil && *globalNotes != "" {
			baseNote = *globalNotes
		}

		if product.IsPackage {
			if len(product.Components) == 0 {
				return nil, apperror.Validation("wms.stock.err_package_empty_components", fmt.Sprintf("Produk Paket '%s' tidak memiliki komponen terdaftar", product.SKU), map[string]any{"sku": product.SKU})
			}
			for _, comp := range product.Components {
				compNote := baseNote
				if compNote != "" {
					compNote += fmt.Sprintf(" [Via %s]", product.SKU)
				} else {
					compNote = fmt.Sprintf("[Via %s]", product.SKU)
				}

				resolvedItems = append(resolvedItems, resolvedInventoryItem{
					ProductID:      comp.ComponentProductID,
					SKU:            comp.SKU,
					Quantity:       mov.Quantity * comp.Quantity,
					FromLocationID: fromLoc,
					ToLocationID:   toLoc,
					IsComponent:    true,
					ParentSKU:      product.SKU,
					Notes:          compNote,
				})
			}
		} else {
			resolvedItems = append(resolvedItems, resolvedInventoryItem{
				ProductID:      product.ID,
				SKU:            product.SKU,
				Quantity:       mov.Quantity,
				FromLocationID: fromLoc,
				ToLocationID:   toLoc,
				IsComponent:    false,
				Notes:          baseNote,
			})
		}
	}
	return resolvedItems, nil
}

func (s *stockServiceImpl) ProcessBatchMovements(ctx context.Context, req inventory_dto.BatchProcessRequest, userID int, userRoleID int) error {
	reqType := strings.TrimSpace(req.Type)
	if len(req.Movements) == 0 {
		return apperror.Validation("wms.stock.err_no_valid_data", "Tidak ada data pergerakan untuk diproses")
	}

	// 1. Resolve SKUs and expand package components
	resolvedItems, err := s.resolveInventoryItems(ctx, req.Movements, req.FromLocationID, req.ToLocationID, req.Notes)
	if err != nil {
		return err
	}

	var pendingEvents []eventbus.Event

	// 2. Process all movements atomically inside a single transaction
	err = s.txManager.WithTransaction(ctx, func(txCtx context.Context) error {
		checkedLocs := make(map[int]bool)
		requireLocationPerm := func(locID int, sku string) error {
			if userRoleID == 1 || checkedLocs[locID] {
				return nil
			}
			hasPerm, permErr := s.userRepo.CheckUserLocationPermission(txCtx, userID, locID)
			if permErr != nil {
				return permErr
			}
			if !hasPerm {
				if sku != "" {
					return apperror.Forbidden("wms.stock.err_origin_access_denied", fmt.Sprintf("Akses ditolak untuk lokasi SKU '%s'", sku), map[string]any{"sku": sku})
				}
				return apperror.Forbidden("wms.stock.err_access_denied_loc", "Akses ditolak. Anda tidak memiliki izin untuk lokasi ini")
			}
			checkedLocs[locID] = true
			return nil
		}

		totalItems := len(resolvedItems)
		utils.ReportJobProgress(ctx, 0, totalItems)
		for i, item := range resolvedItems {
			switch reqType {
			case "TRANSFER", "TRANSFER_MULTI":
				if item.Quantity <= 0 {
					return apperror.Validation("wms.stock.err_invalid_qty", fmt.Sprintf("Jumlah transfer untuk SKU '%s' harus bernilai positif", item.SKU), map[string]any{"sku": item.SKU})
				}
				if item.FromLocationID == nil || item.ToLocationID == nil {
					return apperror.Validation("wms.stock.err_origin_dest_empty", fmt.Sprintf("Lokasi asal/tujuan tidak valid untuk %s", item.SKU), map[string]any{"sku": item.SKU})
				}
				if *item.FromLocationID == *item.ToLocationID {
					return apperror.Validation("wms.stock.err_same_location", fmt.Sprintf("Lokasi asal dan tujuan tidak boleh sama untuk %s", item.SKU), map[string]any{"sku": item.SKU})
				}
				if err := requireLocationPerm(*item.FromLocationID, item.SKU); err != nil {
					return err
				}

				stockFrom, err := s.stockRepo.GetStockByLocation(txCtx, item.ProductID, *item.FromLocationID)
				if err != nil && !errors.Is(err, sql.ErrNoRows) {
					return err
				}
				if stockFrom == nil || stockFrom.Quantity < item.Quantity {
					currStock := 0
					if stockFrom != nil {
						currStock = stockFrom.Quantity
					}
					return apperror.Validation("wms.stock.err_insufficient_stock", fmt.Sprintf("Stok SKU '%s' kurang. Ada: %d, Butuh: %d.", item.SKU, currStock, item.Quantity), map[string]any{"sku": item.SKU, "available": currStock, "requested": item.Quantity})
				}

				stockFrom.Quantity -= item.Quantity
				if err := s.stockRepo.UpsertStockLocation(txCtx, stockFrom); err != nil {
					return err
				}

				stockTo, err := s.stockRepo.GetStockByLocation(txCtx, item.ProductID, *item.ToLocationID)
				if err != nil && !errors.Is(err, sql.ErrNoRows) {
					return err
				}
				if stockTo == nil {
					stockTo = &domain.StockLocation{
						ProductID:  item.ProductID,
						LocationID: *item.ToLocationID,
						Quantity:   item.Quantity,
					}
				} else {
					stockTo.Quantity += item.Quantity
				}
				if err := s.stockRepo.UpsertStockLocation(txCtx, stockTo); err != nil {
					return err
				}

				mov := &domain.StockMovement{
					ProductID:      item.ProductID,
					Quantity:       item.Quantity,
					FromLocationID: item.FromLocationID,
					ToLocationID:   item.ToLocationID,
					MovementType:   "TRANSFER",
					UserID:         userID,
					Notes:          item.Notes,
				}
				if err := s.stockRepo.RecordMovement(txCtx, mov); err != nil {
					return err
				}
				if evt := buildStockIncreasedEvent(mov); evt != nil {
					pendingEvents = append(pendingEvents, *evt)
				}

			case "INBOUND", "RETURN", "TRANSFER_IN":
				if item.Quantity <= 0 {
					return apperror.Validation("wms.stock.err_invalid_qty", fmt.Sprintf("Jumlah masuk untuk SKU '%s' harus bernilai positif", item.SKU), map[string]any{"sku": item.SKU})
				}
				if item.ToLocationID == nil {
					return apperror.Validation("wms.stock.err_dest_required", fmt.Sprintf("Lokasi tujuan wajib diisi untuk %s", item.SKU), map[string]any{"sku": item.SKU})
				}

				stockTo, err := s.stockRepo.GetStockByLocation(txCtx, item.ProductID, *item.ToLocationID)
				if err != nil && !errors.Is(err, sql.ErrNoRows) {
					return err
				}
				if stockTo == nil {
					stockTo = &domain.StockLocation{
						ProductID:  item.ProductID,
						LocationID: *item.ToLocationID,
						Quantity:   item.Quantity,
					}
				} else {
					stockTo.Quantity += item.Quantity
				}
				if err := s.stockRepo.UpsertStockLocation(txCtx, stockTo); err != nil {
					return err
				}

				mov := &domain.StockMovement{
					ProductID:      item.ProductID,
					Quantity:       item.Quantity,
					FromLocationID: nil,
					ToLocationID:   item.ToLocationID,
					MovementType:   reqType,
					UserID:         userID,
					Notes:          item.Notes,
				}
				if err := s.stockRepo.RecordMovement(txCtx, mov); err != nil {
					return err
				}
				if evt := buildStockIncreasedEvent(mov); evt != nil {
					pendingEvents = append(pendingEvents, *evt)
				}

			case "TRANSFER_OUT":
				if item.Quantity <= 0 {
					return apperror.Validation("wms.stock.err_invalid_qty", fmt.Sprintf("Jumlah keluar untuk SKU '%s' harus bernilai positif", item.SKU), map[string]any{"sku": item.SKU})
				}
				if item.FromLocationID == nil {
					return apperror.Validation("wms.stock.err_origin_required", fmt.Sprintf("Lokasi asal wajib diisi untuk %s", item.SKU), map[string]any{"sku": item.SKU})
				}

				stockFrom, err := s.stockRepo.GetStockByLocation(txCtx, item.ProductID, *item.FromLocationID)
				if err != nil && !errors.Is(err, sql.ErrNoRows) {
					return err
				}
				if stockFrom == nil || stockFrom.Quantity < item.Quantity {
					currStock := 0
					if stockFrom != nil {
						currStock = stockFrom.Quantity
					}
					return apperror.Validation("wms.stock.err_insufficient_stock", fmt.Sprintf("Stok SKU '%s' kurang. Ada: %d, Butuh: %d.", item.SKU, currStock, item.Quantity), map[string]any{"sku": item.SKU, "available": currStock, "requested": item.Quantity})
				}

				stockFrom.Quantity -= item.Quantity
				if err := s.stockRepo.UpsertStockLocation(txCtx, stockFrom); err != nil {
					return err
				}

				mov := &domain.StockMovement{
					ProductID:      item.ProductID,
					Quantity:       item.Quantity,
					FromLocationID: item.FromLocationID,
					ToLocationID:   nil,
					MovementType:   reqType,
					UserID:         userID,
					Notes:          item.Notes,
				}
				if err := s.stockRepo.RecordMovement(txCtx, mov); err != nil {
					return err
				}

			case "ADJUSTMENT":
				if item.Quantity == 0 {
					return apperror.Validation("wms.stock.err_qty_not_zero", fmt.Sprintf("Jumlah penyesuaian untuk SKU '%s' tidak boleh nol", item.SKU), map[string]any{"sku": item.SKU})
				}
				loc := item.ToLocationID
				if loc == nil {
					loc = item.FromLocationID
				}
				if loc == nil {
					return apperror.Validation("wms.stock.err_adjustment_loc_required", fmt.Sprintf("Lokasi wajib diisi untuk penyesuaian %s", item.SKU), map[string]any{"sku": item.SKU})
				}
				if err := requireLocationPerm(*loc, item.SKU); err != nil {
					return err
				}

				stock, err := s.stockRepo.GetStockByLocation(txCtx, item.ProductID, *loc)
				if err != nil && !errors.Is(err, sql.ErrNoRows) {
					return err
				}

				isNegative := item.Quantity < 0
				absQty := item.Quantity
				if isNegative {
					absQty = -item.Quantity
					if stock == nil || stock.Quantity < absQty {
						currStock := 0
						if stock != nil {
							currStock = stock.Quantity
						}
						return apperror.Validation("wms.stock.err_insufficient_decrease", fmt.Sprintf("Stok SKU '%s' kurang untuk dikurangi. Ada: %d, Butuh dikurangi: %d.", item.SKU, currStock, absQty), map[string]any{"sku": item.SKU, "available": currStock, "requested": absQty})
					}
				}

				if stock == nil {
					stock = &domain.StockLocation{
						ProductID:  item.ProductID,
						LocationID: *loc,
						Quantity:   item.Quantity,
					}
				} else {
					stock.Quantity += item.Quantity
				}

				if err := s.stockRepo.UpsertStockLocation(txCtx, stock); err != nil {
					return err
				}

				mType := "ADJUST_PLUS"
				var fromLoc, toLoc *int
				if isNegative {
					mType = "ADJUST_MINUS"
					fromLoc = loc
				} else {
					toLoc = loc
				}

				mov := &domain.StockMovement{
					ProductID:      item.ProductID,
					Quantity:       absQty,
					FromLocationID: fromLoc,
					ToLocationID:   toLoc,
					MovementType:   mType,
					UserID:         userID,
					Notes:          item.Notes,
				}
				if err := s.stockRepo.RecordMovement(txCtx, mov); err != nil {
					return err
				}
				if evt := buildStockIncreasedEvent(mov); evt != nil {
					pendingEvents = append(pendingEvents, *evt)
				}

			default:
				return apperror.Validation("wms.stock.err_movement_type_unknown", fmt.Sprintf("Tipe pergerakan tidak dikenali: %s", reqType), map[string]any{"type": reqType})
			}
			utils.ReportJobProgress(ctx, i+1, totalItems)
		}

		return nil
	})
	if err != nil {
		return err
	}

	s.publishStockEvents(ctx, pendingEvents)
	return nil
}

func (s *stockServiceImpl) GetMovementTypes(ctx context.Context) ([]string, error) {
	return s.stockRepo.GetMovementTypes(ctx)
}

func (s *stockServiceImpl) GetBatchLogs(ctx context.Context, filter inventory_dto.BatchLogFilter) (utils.PaginatedResult[inventory_dto.BatchLogResponse], error) {
	return s.stockRepo.GetBatchLogs(ctx, filter)
}

func (s *stockServiceImpl) GetStockHistory(ctx context.Context, filter inventory_dto.StockHistoryFilter) (utils.PaginatedResult[inventory_dto.StockHistoryResponse], error) {
	return s.stockRepo.GetStockHistory(ctx, filter)
}

func (s *stockServiceImpl) GenerateAdjustmentTemplate(ctx context.Context) (*excelize.File, error) {
	locations, err := s.locationRepo.FindAll(ctx)
	if err != nil {
		return nil, err
	}

	locCodes := make([]string, len(locations))
	for i, loc := range locations {
		locCodes[i] = loc.Code
	}

	return utils.GenerateTemplateWithDropdown(utils.TemplateConfig{
		SheetName:       i18n.TFallback(ctx, "wms.stock.template_sheet_adjustment", "Input Stok"),
		Headers:         []string{"SKU", i18n.TFallback(ctx, "wms.stock.template_col_location", "LT (Lokasi)"), "ACTUAL", "NOTES"},
		ColWidths:       map[string]float64{"A": 25, "B": 20, "C": 10, "D": 35},
		ValidationCol:   "B",
		ValidationList:  locCodes,
		ValidationTitle: i18n.TFallback(ctx, "wms.stock.template_val_loc_title", "Lokasi Tidak Valid"),
		ValidationMsg:   i18n.TFallback(ctx, "wms.stock.template_val_loc_msg", "Silakan pilih lokasi yang valid dari daftar dropdown."),
	}), nil
}

func (s *stockServiceImpl) GenerateInboundTemplate(ctx context.Context) (*excelize.File, error) {
	locations, err := s.locationRepo.FindAll(ctx)
	if err != nil {
		return nil, err
	}

	locCodes := make([]string, len(locations))
	for i, loc := range locations {
		locCodes[i] = loc.Code
	}

	return utils.GenerateTemplateWithDropdown(utils.TemplateConfig{
		SheetName:       i18n.TFallback(ctx, "wms.stock.template_sheet_inbound", "Inbound Stok"),
		Headers:         []string{"SKU", i18n.TFallback(ctx, "wms.stock.template_col_location", "LT (Lokasi)"), "QTY", "NOTES"},
		ColWidths:       map[string]float64{"A": 25, "B": 20, "C": 10, "D": 35},
		ValidationCol:   "B",
		ValidationList:  locCodes,
		ValidationTitle: i18n.TFallback(ctx, "wms.stock.template_val_loc_title", "Lokasi Tidak Valid"),
		ValidationMsg:   i18n.TFallback(ctx, "wms.stock.template_val_loc_msg", "Silakan pilih lokasi yang valid dari daftar dropdown."),
	}), nil
}

func (s *stockServiceImpl) ValidateReturn(_ context.Context, _ inventory_dto.ValidateReturnRequest, _ int) error {
	return apperror.Validation("wms.return.err_feature_disabled", "Fitur ValidateReturn sudah dinonaktifkan (Fulfilment Teardown)")
}

func (s *stockServiceImpl) ProcessStockImport(ctx context.Context, jobID int, filePath string, userID int, isDryRun bool) (string, error) {
	filePath = utils.ResolveStoragePath(filePath)
	log.Printf("[ProcessStockImport] Starting Job %d. File: %s, DryRun: %v", jobID, filePath, isDryRun)
	records, err := parser.ReadExcelFileWithContext(ctx, filePath)
	if err != nil {
		return "", err
	}

	if len(records) == 0 {
		return "", apperror.Validation("wms.stock.err_excel_empty", "file excel kosong atau tidak ada data (hanya header)")
	}

	locMap := make(map[string]int)
	locations, err := s.locationRepo.FindAll(ctx)
	if err != nil {
		return "", err
	}
	for _, l := range locations {
		locMap[strings.ToUpper(l.Code)] = l.ID
	}

	var movements []inventory_dto.StockOpnameItem
	var uniqueSKUs []string
	skuSet := make(map[string]bool)
	var validationErrors []string

	for i, row := range records {
		lineNum := i + 2 // row 1 is header

		sku := parser.GetField(row, "SKU", "sku")
		locCode := parser.GetField(row, "LT (Lokasi)", "LT", "Lokasi", "Location", "location")
		actualStr := parser.GetField(row, "ACTUAL", "Actual", "actual", "Qty", "QTY", "qty")
		notes := parser.GetField(row, "NOTES", "Notes", "notes", "Keterangan", "keterangan")

		if sku == "" && locCode == "" && actualStr == "" {
			continue
		}

		if sku == "" {
			validationErrors = append(validationErrors, i18n.TFallback(ctx, "wms.stock.err_row_sku_empty", "Baris {line}: SKU kosong", map[string]any{
				"line": lineNum,
			}))
			continue
		}

		locID, ok := locMap[strings.ToUpper(locCode)]
		if !ok {
			validationErrors = append(validationErrors, i18n.TFallback(ctx, "wms.stock.err_row_loc_invalid", "Baris {line}: Lokasi '{loc}' tidak valid", map[string]any{
				"line": lineNum,
				"loc":  locCode,
			}))
			continue
		}

		actual, err := strconv.Atoi(actualStr)
		if err != nil || actual < 0 {
			validationErrors = append(validationErrors, i18n.TFallback(ctx, "wms.stock.err_row_actual_invalid", "Baris {line}: Stok Aktual '{actual}' tidak valid (harus angka >= 0)", map[string]any{
				"line":   lineNum,
				"actual": actualStr,
			}))
			continue
		}

		upperSKU := strings.ToUpper(sku)
		if !skuSet[upperSKU] {
			skuSet[upperSKU] = true
			uniqueSKUs = append(uniqueSKUs, sku)
		}

		movements = append(movements, inventory_dto.StockOpnameItem{
			SKU:          sku,
			Quantity:     actual,
			ToLocationID: locID,
			Notes:        notes,
		})
	}

	if len(validationErrors) > 0 {
		return "", apperror.Validation("wms.stock.err_validation_failed", fmt.Sprintf("terdapat %d error validasi:\n%s", len(validationErrors), strings.Join(validationErrors, "\n")), map[string]any{"count": len(validationErrors), "errors": strings.Join(validationErrors, "\n")})
	}

	if len(movements) == 0 {
		return "", apperror.Validation("wms.stock.err_no_stock_data", "tidak ada data stok untuk diproses")
	}

	productMap, err := s.productRepo.GetProductMapWithComponents(ctx, uniqueSKUs)
	if err != nil {
		return "", err
	}

	for i, m := range movements {
		product, ok := productMap[strings.ToUpper(m.SKU)]
		if !ok {
			return "", apperror.NotFound("wms.stock.err_sku_not_found", fmt.Sprintf("SKU '%s' tidak ditemukan di database", m.SKU), map[string]any{"sku": m.SKU})
		}
		movements[i].ProductID = product.ID
	}

	if isDryRun {
		utils.ReportJobProgress(ctx, len(movements), len(movements))
		summary := i18n.TFallback(ctx, "wms.stock.summary_movement_success", "{mode}Selesai: {success} mutasi sukses.", map[string]any{
			"mode":    i18n.TFallback(ctx, "common.label.dry_run_prefix", "[SIMULASI] "),
			"success": len(movements),
		})
		log.Printf("[ProcessStockImport] %s", summary)
		return summary, nil
	}

	var processedTotal int
	var pendingEvents []eventbus.Event
	err = s.txManager.WithTransaction(ctx, func(txCtx context.Context) error {
		count, evts, err := s.processBatchOpnameTx(txCtx, movements, userID)
		if err != nil {
			return err
		}
		processedTotal = count
		pendingEvents = evts
		log.Printf("[ProcessStockImport] Completed. Processed %d movements.", count)
		return nil
	})
	if err != nil {
		return "", err
	}

	s.publishStockEvents(ctx, pendingEvents)
	return i18n.TFallback(ctx, "wms.stock.summary_movement_success", "{mode}Selesai: {success} mutasi sukses.", map[string]any{
		"mode":    "",
		"success": processedTotal,
	}), nil
}

func (s *stockServiceImpl) processBatchOpnameTx(ctx context.Context, movements []inventory_dto.StockOpnameItem, userID int) (int, []eventbus.Event, error) {
	processedCount := 0
	var pendingEvents []eventbus.Event
	totalMovements := len(movements)
	utils.ReportJobProgress(ctx, 0, totalMovements)

	for i, m := range movements {
		stockTo, err := s.stockRepo.GetStockByLocation(ctx, m.ProductID, m.ToLocationID)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return 0, nil, err
		}

		currentQty := 0
		if stockTo != nil {
			currentQty = stockTo.Quantity
		}

		if currentQty == m.Quantity {
			utils.ReportJobProgress(ctx, i+1, totalMovements)
			continue
		}

		diff := m.Quantity - currentQty

		if stockTo == nil {
			stockTo = &domain.StockLocation{
				ProductID:  m.ProductID,
				LocationID: m.ToLocationID,
				Quantity:   m.Quantity,
			}
		} else {
			stockTo.Quantity = m.Quantity
		}

		if err := s.stockRepo.UpsertStockLocation(ctx, stockTo); err != nil {
			return 0, nil, err
		}

		historyNote := m.Notes
		if historyNote == "" {
			historyNote = "Stock Opname (Excel)"
		}

		locID := m.ToLocationID
		absDiff := diff
		mType := "ADJUST_PLUS"
		var fromLoc, toLoc *int
		if diff < 0 {
			absDiff = -diff
			mType = "ADJUST_MINUS"
			fromLoc = &locID
		} else {
			toLoc = &locID
		}

		history := &domain.StockMovement{
			ProductID:      m.ProductID,
			FromLocationID: fromLoc,
			ToLocationID:   toLoc,
			Quantity:       absDiff,
			MovementType:   mType,
			Notes:          historyNote,
			UserID:         userID,
		}

		if err := s.stockRepo.RecordMovement(ctx, history); err != nil {
			return 0, nil, err
		}
		if evt := buildStockIncreasedEvent(history); evt != nil {
			pendingEvents = append(pendingEvents, *evt)
		}
		processedCount++
		utils.ReportJobProgress(ctx, i+1, totalMovements)
	}

	return processedCount, pendingEvents, nil
}

func (s *stockServiceImpl) ProcessImportBatchInbound(ctx context.Context, jobID int, filePath string, userID int, isDryRun bool) (string, error) {
	filePath = utils.ResolveStoragePath(filePath)
	log.Printf("[ProcessImportBatchInbound] Starting Job %d. File: %s, DryRun: %v", jobID, filePath, isDryRun)
	records, err := parser.ReadExcelFileWithContext(ctx, filePath)
	if err != nil {
		return "", err
	}

	if len(records) == 0 {
		return "", apperror.Validation("wms.stock.err_excel_empty", "file excel kosong atau tidak ada data (hanya header)")
	}

	locMap := make(map[string]int)
	locations, err := s.locationRepo.FindAll(ctx)
	if err != nil {
		return "", err
	}
	for _, l := range locations {
		locMap[strings.ToUpper(l.Code)] = l.ID
	}

	var batchReq inventory_dto.BatchProcessRequest
	batchReq.Type = "INBOUND"
	defaultNotes := "Batch Inbound"
	batchReq.Notes = &defaultNotes

	skuSet := make(map[string]bool)
	var uniqueSKUs []string

	for i, row := range records {
		lineNum := i + 2 // row 1 is header

		sku := parser.GetField(row, "SKU", "sku")
		locCode := parser.GetField(row, "LT (Lokasi)", "LT", "Lokasi", "Location", "location")
		qtyRaw := parser.GetField(row, "QTY", "Qty", "qty", "Jumlah", "jumlah")
		notes := parser.GetField(row, "NOTES", "Notes", "notes", "Keterangan", "keterangan")

		if sku == "" && locCode == "" && qtyRaw == "" {
			continue
		}

		if sku == "" {
			return "", apperror.Validation("wms.stock.err_row_sku_required", fmt.Sprintf("Baris %d: SKU wajib diisi", lineNum), map[string]any{"line": lineNum})
		}

		upperSKU := strings.ToUpper(sku)
		if !skuSet[upperSKU] {
			skuSet[upperSKU] = true
			uniqueSKUs = append(uniqueSKUs, sku)
		}

		locID, ok := locMap[strings.ToUpper(locCode)]
		if !ok {
			return "", apperror.NotFound("wms.stock.err_row_loc_not_found", fmt.Sprintf("Baris %d: Lokasi '%s' tidak ditemukan", lineNum, locCode), map[string]any{"line": lineNum, "loc": locCode})
		}

		qty, err := strconv.Atoi(qtyRaw)
		if err != nil || qty <= 0 {
			return "", apperror.Validation("wms.stock.err_row_qty_positive", fmt.Sprintf("Baris %d: Quantity harus angka positif", lineNum), map[string]any{"line": lineNum})
		}

		movNotes := notes
		if movNotes == "" {
			movNotes = "Batch Inbound"
		}

		batchReq.Movements = append(batchReq.Movements, inventory_dto.BatchMovementRequest{
			SKU:          sku,
			Quantity:     qty,
			ToLocationID: &locID,
			Notes:        &movNotes,
		})
	}

	if len(batchReq.Movements) == 0 {
		return "", apperror.Validation("wms.stock.err_no_valid_data", "Tidak ada data valid untuk diproses")
	}

	dbProducts, err := s.productRepo.GetBySKUs(ctx, uniqueSKUs)
	if err != nil {
		return "", apperror.Internal("wms.stock.err_validate_sku_failed", "gagal memvalidasi SKU", err)
	}

	productMap := make(map[string]bool, len(dbProducts))
	for _, p := range dbProducts {
		productMap[strings.ToUpper(p.SKU)] = true
	}

	for _, m := range batchReq.Movements {
		if !productMap[strings.ToUpper(m.SKU)] {
			return "", apperror.NotFound("wms.stock.err_sku_not_found", fmt.Sprintf("SKU '%s' tidak ditemukan di database", m.SKU), map[string]any{"sku": m.SKU})
		}
	}

	if isDryRun {
		utils.ReportJobProgress(ctx, len(batchReq.Movements), len(batchReq.Movements))
		return i18n.TFallback(ctx, "wms.stock.summary_inbound_success", "{mode}Selesai: {success} inbound sukses.", map[string]any{
			"mode":    i18n.TFallback(ctx, "common.label.dry_run_prefix", "[SIMULASI] "),
			"success": len(batchReq.Movements),
		}), nil
	}

	if err := s.ProcessBatchMovements(ctx, batchReq, userID, 1); err != nil {
		var appErr *apperror.AppError
		if errors.As(err, &appErr) {
			return "", err
		}
		return "", apperror.Internal("wms.stock.err_batch_inbound_failed", "gagal memproses inbound batch", err)
	}

	summary := i18n.TFallback(ctx, "wms.stock.summary_inbound_success", "{mode}Selesai: {success} inbound sukses.", map[string]any{
		"mode":    "",
		"success": len(batchReq.Movements),
	})
	log.Printf("[ProcessImportBatchInbound] Completed. %s", summary)
	return summary, nil
}

func buildStockIncreasedEvent(mov *domain.StockMovement) *eventbus.Event {
	if mov == nil || mov.ToLocationID == nil || mov.Quantity <= 0 {
		return nil
	}
	evt := eventbus.NewEvent("inventory.stock.increased", map[string]any{
		"product_id": mov.ProductID,
	}, mov.UserID)
	return &evt
}

func (s *stockServiceImpl) publishStockEvents(ctx context.Context, events []eventbus.Event) {
	if s.eventBus == nil || len(events) == 0 {
		return
	}
	for _, evt := range events {
		if err := s.eventBus.Publish(ctx, evt); err != nil {
			log.Printf("[EventBus] Failed to publish %s: %v", evt.Type, err)
		}
	}
}
