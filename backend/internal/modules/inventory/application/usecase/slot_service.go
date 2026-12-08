package usecase

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	catalog_domain "github.com/dps-wmhris/backend/internal/modules/catalog/domain"
	catalog_port "github.com/dps-wmhris/backend/internal/modules/catalog/port"
	inventory_dto "github.com/dps-wmhris/backend/internal/modules/inventory/application/dto"
	"github.com/dps-wmhris/backend/internal/modules/inventory/domain"
	inventory_port "github.com/dps-wmhris/backend/internal/modules/inventory/port"
	"github.com/dps-wmhris/backend/internal/shared/apperror"
	"github.com/dps-wmhris/backend/internal/shared/database"
	"github.com/dps-wmhris/backend/internal/shared/utils"
)

type slotServiceImpl struct {
	txManager   database.TransactionManager
	slotRepo    inventory_port.SlotRepository
	trxRepo     inventory_port.StockTransactionRepository
	locRepo     inventory_port.LocationRepository
	productRepo catalog_port.ProductRepository
}

// NewSlotUseCase creates a new instance of SlotUseCase.
func NewSlotUseCase(
	txManager database.TransactionManager,
	slotRepo inventory_port.SlotRepository,
	trxRepo inventory_port.StockTransactionRepository,
	locRepo inventory_port.LocationRepository,
	productRepo catalog_port.ProductRepository,
) inventory_port.SlotUseCase {
	return &slotServiceImpl{
		txManager:   txManager,
		slotRepo:    slotRepo,
		trxRepo:     trxRepo,
		locRepo:     locRepo,
		productRepo: productRepo,
	}
}

func normalizeOptionalTier(raw *string) *string {
	if raw == nil {
		return nil
	}
	trimmed := strings.TrimSpace(*raw)
	if trimmed == "" {
		return nil
	}
	return &trimmed
}

// upsertSlotTx validates and upserts a product location slot with audit logging inside an active transaction.
func upsertSlotTx(
	txCtx context.Context,
	slotRepo inventory_port.SlotRepository,
	userID int,
	productID int,
	locationID int,
	rawRoom string,
	rawRack string,
	rawTier *string,
	requestPrimary bool,
	notes *string,
) (*inventory_dto.SlotResponse, error) {
	room := strings.TrimSpace(rawRoom)
	rack := strings.TrimSpace(rawRack)
	if room == "" {
		return nil, domain.ErrSlotRoomRequired
	}
	if rack == "" {
		return nil, domain.ErrSlotRackRequired
	}
	tier := normalizeOptionalTier(rawTier)

	existingSlots, err := slotRepo.GetSlots(txCtx, productID, locationID)
	if err != nil {
		return nil, err
	}

	newFormatted := domain.FormatCoordinate(room, rack, tier)

	for _, es := range existingSlots {
		if es.FormattedCoordinate == newFormatted {
			isPrimary := es.IsPrimary
			if requestPrimary && !es.IsPrimary {
				if err := slotRepo.SetPrimarySlot(txCtx, productID, locationID, es.ID); err != nil {
					return nil, err
				}
				isPrimary = true
			}
			return &inventory_dto.SlotResponse{
				ID:                  es.ID,
				ProductID:           es.ProductID,
				LocationID:          es.LocationID,
				Room:                es.Room,
				Rack:                es.Rack,
				Tier:                es.Tier,
				FormattedCoordinate: es.FormattedCoordinate,
				IsPrimary:           isPrimary,
				UpdatedAt:           es.UpdatedAt,
			}, nil
		}
	}

	isPrimary := requestPrimary
	action := domain.SlotActionAdded
	if len(existingSlots) == 0 {
		isPrimary = true
		action = domain.SlotActionInitialAssign
	} else if isPrimary {
		if err := slotRepo.SetPrimarySlot(txCtx, productID, locationID, 0); err != nil {
			return nil, err
		}
	}

	slot := &domain.ProductLocationSlot{
		ProductID:           productID,
		LocationID:          locationID,
		Room:                room,
		Rack:                rack,
		Tier:                tier,
		FormattedCoordinate: newFormatted,
		IsPrimary:           isPrimary,
		UpdatedBy:           &userID,
	}

	if err := slotRepo.CreateSlot(txCtx, slot); err != nil {
		return nil, err
	}

	logEntry := &domain.ProductLocationSlotLog{
		ProductID:    productID,
		LocationID:   locationID,
		Action:       action,
		ToCoordinate: &newFormatted,
		Notes:        notes,
		UserID:       &userID,
	}
	if err := slotRepo.CreateSlotLog(txCtx, logEntry); err != nil {
		return nil, err
	}

	return &inventory_dto.SlotResponse{
		ID:                  slot.ID,
		ProductID:           slot.ProductID,
		LocationID:          slot.LocationID,
		Room:                slot.Room,
		Rack:                slot.Rack,
		Tier:                slot.Tier,
		FormattedCoordinate: slot.FormattedCoordinate,
		IsPrimary:           slot.IsPrimary,
		UpdatedAt:           time.Now(),
	}, nil
}

// AddSlot adds a new slotting coordinate to the product at the location.
func (s *slotServiceImpl) AddSlot(ctx context.Context, userID int, req inventory_dto.UpsertSlotRequest) (*inventory_dto.SlotResponse, error) {
	if strings.TrimSpace(req.Room) == "" {
		return nil, domain.ErrSlotRoomRequired
	}
	if strings.TrimSpace(req.Rack) == "" {
		return nil, domain.ErrSlotRackRequired
	}

	var result *inventory_dto.SlotResponse
	err := s.txManager.WithTransaction(ctx, func(txCtx context.Context) error {
		var upsertErr error
		result, upsertErr = upsertSlotTx(txCtx, s.slotRepo, userID, req.ProductID, req.LocationID, req.Room, req.Rack, req.Tier, req.IsPrimary, req.Notes)
		return upsertErr
	})
	if err != nil {
		return nil, err
	}
	return result, nil
}

// DeleteSlot removes a slot coordinate, records a REMOVED audit log, and promotes a remaining slot if primary was deleted.
func (s *slotServiceImpl) DeleteSlot(ctx context.Context, userID int, slotID int, notes *string) error {
	return s.txManager.WithTransaction(ctx, func(txCtx context.Context) error {
		slot, err := s.slotRepo.GetSlotByID(txCtx, slotID)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return domain.ErrSlotNotFound
			}
			return err
		}
		if slot == nil {
			return domain.ErrSlotNotFound
		}

		if err := s.slotRepo.DeleteSlot(txCtx, slotID); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return domain.ErrSlotNotFound
			}
			return err
		}

		logEntry := &domain.ProductLocationSlotLog{
			ProductID:      slot.ProductID,
			LocationID:     slot.LocationID,
			Action:         domain.SlotActionRemoved,
			FromCoordinate: &slot.FormattedCoordinate,
			Notes:          notes,
			UserID:         &userID,
		}
		if err := s.slotRepo.CreateSlotLog(txCtx, logEntry); err != nil {
			return err
		}

		if slot.IsPrimary {
			remaining, err := s.slotRepo.GetSlots(txCtx, slot.ProductID, slot.LocationID)
			if err != nil {
				return err
			}
			if len(remaining) > 0 {
				if err := s.slotRepo.SetPrimarySlot(txCtx, slot.ProductID, slot.LocationID, remaining[0].ID); err != nil {
					return err
				}
			}
		}

		return nil
	})
}

// SetPrimarySlot sets a specific slot coordinate as the primary picking slot.
func (s *slotServiceImpl) SetPrimarySlot(ctx context.Context, userID int, productID int, locationID int, slotID int) error {
	return s.txManager.WithTransaction(ctx, func(txCtx context.Context) error {
		slot, err := s.slotRepo.GetSlotByID(txCtx, slotID)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return domain.ErrSlotNotFound
			}
			return err
		}
		if slot == nil || slot.ProductID != productID || slot.LocationID != locationID {
			return domain.ErrSlotNotFound
		}

		if err := s.slotRepo.SetPrimarySlot(txCtx, productID, locationID, slotID); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return domain.ErrSlotNotFound
			}
			return err
		}

		note := fmt.Sprintf("Koordinat %s ditetapkan sebagai rak utama", slot.FormattedCoordinate)
		logEntry := &domain.ProductLocationSlotLog{
			ProductID:    productID,
			LocationID:   locationID,
			Action:       domain.SlotActionMoved,
			ToCoordinate: &slot.FormattedCoordinate,
			Notes:        &note,
			UserID:       &userID,
		}
		return s.slotRepo.CreateSlotLog(txCtx, logEntry)
	})
}

// GetSlots retrieves all active slotting coordinates for a product at a specific location.
func (s *slotServiceImpl) GetSlots(ctx context.Context, productID int, locationID int) ([]inventory_dto.SlotResponse, error) {
	slots, err := s.slotRepo.GetSlots(ctx, productID, locationID)
	if err != nil {
		return nil, err
	}

	res := make([]inventory_dto.SlotResponse, len(slots))
	for i, sl := range slots {
		res[i] = inventory_dto.SlotResponse{
			ID:                  sl.ID,
			ProductID:           sl.ProductID,
			LocationID:          sl.LocationID,
			Room:                sl.Room,
			Rack:                sl.Rack,
			Tier:                sl.Tier,
			FormattedCoordinate: sl.FormattedCoordinate,
			IsPrimary:           sl.IsPrimary,
			UpdatedAt:           sl.UpdatedAt,
		}
	}
	return res, nil
}

// GetSlotLogs retrieves paginated audit trail logs for slotting movements.
func (s *slotServiceImpl) GetSlotLogs(ctx context.Context, productID int, locationID int, page int, limit int) (utils.PaginatedResult[domain.ProductLocationSlotLog], error) {
	if page <= 0 {
		page = 1
	}
	if limit <= 0 {
		limit = 20
	}
	offset := (page - 1) * limit

	logs, total, err := s.slotRepo.GetSlotLogs(ctx, productID, locationID, limit, offset)
	if err != nil {
		return utils.PaginatedResult[domain.ProductLocationSlotLog]{}, err
	}
	if logs == nil {
		logs = []domain.ProductLocationSlotLog{}
	}

	totalPages := 0
	if limit > 0 && total > 0 {
		totalPages = (total + limit - 1) / limit
	}

	return utils.PaginatedResult[domain.ProductLocationSlotLog]{
		Data:       logs,
		Total:      total,
		Page:       page,
		Limit:      limit,
		TotalPages: totalPages,
	}, nil
}

// GetPickingLocationsForKelja resolves detailed physical locations and rack coordinates for an order reference.
func (s *slotServiceImpl) GetPickingLocationsForKelja(ctx context.Context, referenceID string) (*inventory_dto.KeljaPickingLocationsResponse, error) {
	ref := strings.TrimSpace(referenceID)
	if ref == "" {
		return nil, apperror.Validation("wms.slotting.err_ref_required", "Parameter reference_id wajib diisi")
	}

	trx, err := s.trxRepo.GetByReference(ctx, "KELJA_FULFILLMENT", ref)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, apperror.NotFound("wms.slotting.err_fulfillment_not_found", fmt.Sprintf("fulfillment with reference %s not found", ref), map[string]any{"reference": ref})
		}
		return nil, err
	}
	if trx == nil {
		return nil, apperror.NotFound("wms.slotting.err_fulfillment_not_found", fmt.Sprintf("fulfillment with reference %s not found", ref), map[string]any{"reference": ref})
	}

	fullTrx, err := s.trxRepo.GetByID(ctx, trx.ID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, apperror.NotFound("wms.slotting.err_fulfillment_trx_not_found", fmt.Sprintf("fulfillment transaction %d not found", trx.ID), map[string]any{"id": trx.ID})
		}
		return nil, err
	}
	if fullTrx == nil {
		return nil, apperror.NotFound("wms.slotting.err_fulfillment_trx_not_found", fmt.Sprintf("fulfillment transaction %d not found", trx.ID), map[string]any{"id": trx.ID})
	}

	resp := &inventory_dto.KeljaPickingLocationsResponse{
		ReferenceID:   fullTrx.ReferenceID,
		TransactionNo: fullTrx.TransactionNo,
		Status:        fullTrx.Status,
		Items:         make([]inventory_dto.KeljaItemPickingLocation, 0, len(fullTrx.Movements)),
	}

	if len(fullTrx.Movements) == 0 {
		return resp, nil
	}

	// Batch-load products, locations, and slots up front to eliminate per-item N+1 queries.
	productIDSet := make(map[int]bool, len(fullTrx.Movements))
	productIDs := make([]int, 0, len(fullTrx.Movements))
	for _, mov := range fullTrx.Movements {
		if mov == nil || mov.ProductID == 0 {
			continue
		}
		pid := int(mov.ProductID)
		if !productIDSet[pid] {
			productIDSet[pid] = true
			productIDs = append(productIDs, pid)
		}
	}
	sort.Ints(productIDs)

	productsByID := make(map[int]catalog_domain.Product, len(productIDs))
	if s.productRepo != nil && len(productIDs) > 0 {
		if prods, err := s.productRepo.GetByIDs(ctx, productIDs); err == nil {
			for _, p := range prods {
				productsByID[p.ID] = p
			}
		}
	}

	locByID := make(map[int]domain.Location)
	if allLocs, err := s.locRepo.FindAll(ctx); err == nil {
		for _, loc := range allLocs {
			locByID[loc.ID] = loc
		}
	}

	slotsByProdLoc := make(map[productLocKey][]domain.ProductLocationSlot)
	if s.slotRepo != nil && len(productIDs) > 0 {
		if allSlots, err := s.slotRepo.GetSlotsByProducts(ctx, productIDs); err == nil {
			for _, sl := range allSlots {
				k := productLocKey{productID: sl.ProductID, locationID: sl.LocationID}
				slotsByProdLoc[k] = append(slotsByProdLoc[k], sl)
			}
		}
	}

	resolveLocation := func(locationID int) (*domain.Location, bool) {
		if loc, ok := locByID[locationID]; ok {
			return &loc, true
		}
		loc, err := s.locRepo.FindByID(ctx, locationID)
		if err != nil || loc == nil {
			return nil, false
		}
		locByID[loc.ID] = *loc
		return loc, true
	}

	physCache := make(map[int][]domain.AvailableLocationStock, len(productIDs))

	for _, mov := range fullTrx.Movements {
		if mov == nil {
			continue
		}
		pid := int(mov.ProductID)
		sku := ""
		productName := ""
		if prod, ok := productsByID[pid]; ok {
			sku = prod.SKU
			productName = prod.Name
		} else if s.productRepo != nil {
			if prod, err := s.productRepo.FindByID(ctx, pid); err == nil && prod != nil {
				sku = prod.SKU
				productName = prod.Name
				productsByID[pid] = *prod
			}
		}

		physLocs, cached := physCache[pid]
		if !cached {
			var err error
			physLocs, err = s.locRepo.FindFulfillmentSourcePhysicalStock(ctx, pid)
			if err != nil {
				physLocs = nil
			}
			physCache[pid] = physLocs
		}

		type candidateDisplay struct {
			loc        domain.Location
			physQty    int
			hasPrimary bool
			hasAnySlot bool
			slots      []domain.ProductLocationSlot
		}

		candidates := make([]candidateDisplay, 0, len(physLocs))
		for _, pl := range physLocs {
			loc, ok := resolveLocation(pl.LocationID)
			if !ok {
				continue
			}
			slots := slotsByProdLoc[productLocKey{productID: pid, locationID: loc.ID}]
			hasPrimary := false
			for _, sl := range slots {
				if sl.IsPrimary {
					hasPrimary = true
					break
				}
			}
			candidates = append(candidates, candidateDisplay{
				loc:        *loc,
				physQty:    pl.AvailableQuantity,
				hasPrimary: hasPrimary,
				hasAnySlot: len(slots) > 0,
				slots:      slots,
			})
		}

		// Fallback for held/zero-stock items: check slotted active fulfillment locations
		if len(candidates) == 0 {
			for k, slots := range slotsByProdLoc {
				if k.productID != pid || len(slots) == 0 {
					continue
				}
				loc, ok := resolveLocation(k.locationID)
				if !ok || !loc.IsActive || loc.DeletedAt != nil || !loc.IsFulfillmentSource {
					continue
				}
				hasPrimary := false
				for _, sl := range slots {
					if sl.IsPrimary {
						hasPrimary = true
						break
					}
				}
				candidates = append(candidates, candidateDisplay{
					loc:        *loc,
					physQty:    0,
					hasPrimary: hasPrimary,
					hasAnySlot: true,
					slots:      slots,
				})
			}
		}

		if len(candidates) > 0 {
			sort.SliceStable(candidates, func(i, j int) bool {
				a, b := candidates[i], candidates[j]
				if a.hasPrimary != b.hasPrimary {
					return a.hasPrimary
				}
				if a.hasAnySlot != b.hasAnySlot {
					return a.hasAnySlot
				}
				if a.physQty != b.physQty {
					return a.physQty > b.physQty
				}
				if a.loc.Building != b.loc.Building {
					return a.loc.Building < b.loc.Building
				}
				if a.loc.Code != b.loc.Code {
					return a.loc.Code < b.loc.Code
				}
				return a.loc.ID < b.loc.ID
			})

			chosen := candidates[0]
			itemLoc := inventory_dto.KeljaItemPickingLocation{
				ProductID:         pid,
				SKU:               sku,
				ProductName:       productName,
				QuantityAllocated: mov.TargetQuantity,
				Location: inventory_dto.KeljaLocationSummary{
					ID:       chosen.loc.ID,
					Code:     chosen.loc.Code,
					Building: chosen.loc.Building,
					Floor:    chosen.loc.Floor,
				},
				Slotting: inventory_dto.KeljaSlottingSummary{
					IsSlotted: false,
				},
			}

			if len(chosen.slots) > 0 {
				sortedSlots := make([]domain.ProductLocationSlot, len(chosen.slots))
				copy(sortedSlots, chosen.slots)
				sort.SliceStable(sortedSlots, func(i, j int) bool {
					if sortedSlots[i].IsPrimary != sortedSlots[j].IsPrimary {
						return sortedSlots[i].IsPrimary
					}
					if sortedSlots[i].ID != sortedSlots[j].ID {
						return sortedSlots[i].ID < sortedSlots[j].ID
					}
					return sortedSlots[i].FormattedCoordinate < sortedSlots[j].FormattedCoordinate
				})

				primarySlot := sortedSlots[0]
				room := primarySlot.Room
				rack := primarySlot.Rack
				coord := primarySlot.FormattedCoordinate
				itemLoc.Slotting.IsSlotted = true
				itemLoc.Slotting.Room = &room
				itemLoc.Slotting.Rack = &rack
				itemLoc.Slotting.Tier = primarySlot.Tier
				itemLoc.Slotting.FormattedCoordinate = &coord

				allCoords := make([]string, len(sortedSlots))
				for idx, sl := range sortedSlots {
					allCoords[idx] = sl.FormattedCoordinate
				}
				itemLoc.Slotting.AllCoordinates = allCoords
			}

			resp.Items = append(resp.Items, itemLoc)
			continue
		}

		resp.Items = append(resp.Items, inventory_dto.KeljaItemPickingLocation{
			ProductID:         pid,
			SKU:               sku,
			ProductName:       productName,
			QuantityAllocated: mov.TargetQuantity,
			Location: inventory_dto.KeljaLocationSummary{
				Code: fullTrx.AssignedBuilding,
			},
			Slotting: inventory_dto.KeljaSlottingSummary{
				IsSlotted: false,
			},
		})
	}

	// Deterministic sweep order across multi-building Display zones: Building -> Floor -> Code -> Coordinate -> SKU
	sort.SliceStable(resp.Items, func(i, j int) bool {
		a, b := resp.Items[i], resp.Items[j]

		aHasBld := strings.TrimSpace(a.Location.Building) != ""
		bHasBld := strings.TrimSpace(b.Location.Building) != ""
		if aHasBld != bHasBld {
			return aHasBld
		}
		if a.Location.Building != b.Location.Building {
			return a.Location.Building < b.Location.Building
		}

		aHasFloor := a.Location.Floor != nil
		bHasFloor := b.Location.Floor != nil
		if aHasFloor != bHasFloor {
			return aHasFloor
		}
		if aHasFloor && bHasFloor && *a.Location.Floor != *b.Location.Floor {
			return *a.Location.Floor < *b.Location.Floor
		}

		if a.Location.Code != b.Location.Code {
			return a.Location.Code < b.Location.Code
		}

		aCoord := ""
		if a.Slotting.FormattedCoordinate != nil {
			aCoord = *a.Slotting.FormattedCoordinate
		}
		bCoord := ""
		if b.Slotting.FormattedCoordinate != nil {
			bCoord = *b.Slotting.FormattedCoordinate
		}
		if (aCoord != "") != (bCoord != "") {
			return aCoord != ""
		}
		if aCoord != bCoord {
			return aCoord < bCoord
		}

		if a.SKU != b.SKU {
			return a.SKU < b.SKU
		}
		return a.ProductID < b.ProductID
	})

	return resp, nil
}
