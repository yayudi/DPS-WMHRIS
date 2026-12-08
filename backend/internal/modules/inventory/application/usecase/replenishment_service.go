package usecase

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"math"
	"sort"
	"strconv"
	"strings"
	"time"

	catalog_domain "github.com/dps-wmhris/backend/internal/modules/catalog/domain"
	catalog_port "github.com/dps-wmhris/backend/internal/modules/catalog/port"
	inventory_dto "github.com/dps-wmhris/backend/internal/modules/inventory/application/dto"
	"github.com/dps-wmhris/backend/internal/modules/inventory/domain"
	"github.com/dps-wmhris/backend/internal/modules/inventory/port"
	system_port "github.com/dps-wmhris/backend/internal/modules/system/port"
	"github.com/dps-wmhris/backend/internal/shared/apperror"
	"github.com/dps-wmhris/backend/internal/shared/database"
	"github.com/dps-wmhris/backend/internal/shared/eventbus"
)

const (
	replenishmentDeadlineWindow  = 24 * time.Hour
	replenishmentGlobalWarehouse = "GLOBAL"
	replenishmentFirebaseChannel = "WMS_REPLENISHMENT"
	replenishmentActionRefresh   = "REFRESH_REPLENISHMENT"
	replenishmentActionNewHold   = "NEW_HOLD"
)

type replenishmentService struct {
	txManager      database.TransactionManager
	trxRepo        port.StockTransactionRepository
	locRepo        port.LocationRepository
	stockRepo      port.StockRepository
	slotRepo       port.SlotRepository
	productRepo    catalog_port.ProductRepository
	eventBus       eventbus.EventBus
	firebaseSignal system_port.FirebaseSignalService
}

// NewReplenishmentService creates a ReplenishmentUseCase for SKU-centric replenishment queuing,
// atomic STORAGE-to-DISPLAY transfers with FIFO/SLA auto-release, and anomaly reconciliation.
func NewReplenishmentService(
	txManager database.TransactionManager,
	trxRepo port.StockTransactionRepository,
	locRepo port.LocationRepository,
	stockRepo port.StockRepository,
	slotRepo port.SlotRepository,
	productRepo catalog_port.ProductRepository,
	eventBus eventbus.EventBus,
	firebaseSignal system_port.FirebaseSignalService,
) port.ReplenishmentUseCase {
	return &replenishmentService{
		txManager:      txManager,
		trxRepo:        trxRepo,
		locRepo:        locRepo,
		stockRepo:      stockRepo,
		slotRepo:       slotRepo,
		productRepo:    productRepo,
		eventBus:       eventBus,
		firebaseSignal: firebaseSignal,
	}
}

func normalizeBuildingOrUnassigned(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return domain.ReplenishmentUnassignedWarehouse
	}
	return trimmed
}

func isReplenishmentStorageLocation(loc domain.Location) bool {
	if !loc.IsActive || loc.DeletedAt != nil || loc.IsFulfillmentSource {
		return false
	}
	purpose := strings.ToUpper(strings.TrimSpace(loc.Purpose))
	switch purpose {
	case "BAD_STOCK", "WORKSHOP", "BRANCH":
		return false
	default:
		return true
	}
}

func isFulfillmentDisplayLocation(loc domain.Location) bool {
	return loc.IsActive && loc.DeletedAt == nil && loc.IsFulfillmentSource
}

func formatSourceFloorKey(building string, floor *int) string {
	b := strings.TrimSpace(building)
	if floor != nil {
		return fmt.Sprintf("%s|%d", b, *floor)
	}
	return fmt.Sprintf("%s|", b)
}

func formatSourceFloorLabel(building string, floor *int) string {
	b := strings.TrimSpace(building)
	if b == "" {
		b = replenishmentGlobalWarehouse
	}
	if floor != nil {
		return fmt.Sprintf("%s - Lt. %d", b, *floor)
	}
	return b
}

func matchesSourceFloor(loc domain.ReplenishmentLocationOption, filterVal string) bool {
	target := strings.TrimSpace(filterVal)
	if target == "" || strings.EqualFold(target, "all") {
		return true
	}
	if strings.Contains(target, "|") {
		return strings.EqualFold(formatSourceFloorKey(loc.Building, loc.Floor), target)
	}
	return strings.EqualFold(strings.TrimSpace(loc.Building), target)
}

type aggregatedSKUGroup struct {
	Key                  string
	ProductID            uint
	TotalHeldQty         int
	ReleasableQty        int
	OwnShortageQty       int
	EarliestCreatedAt    time.Time
	ReleasableOrderCount int
	BlockedOrderCount    int
	BlockingSKUSet       map[string]bool
	AffectedOrders       []domain.AffectedOrderSummary
}

type homeDisplayResolution struct {
	targetBuilding        string
	confidence            string
	recommendedLocationID *int
	displayTargets        []domain.ReplenishmentLocationOption
}

type orderQueueEval struct {
	isReleasable bool
	failedPIDs   map[int]bool
}

func resolveProductSKUCode(pid int, productsMap map[int]catalog_domain.Product) string {
	if p, ok := productsMap[pid]; ok && strings.TrimSpace(p.SKU) != "" {
		return strings.TrimSpace(p.SKU)
	}
	return fmt.Sprintf("SKU-%d", pid)
}

func extractDistinctProductIDs(orders []domain.StockTransaction) []int {
	idSet := make(map[int]bool)
	for _, trx := range orders {
		for _, m := range trx.Movements {
			if m != nil && m.ProductID > 0 && m.TargetQuantity > 0 {
				idSet[int(m.ProductID)] = true
			}
		}
	}
	ids := make([]int, 0, len(idSet))
	for pid := range idSet {
		ids = append(ids, pid)
	}
	sort.Ints(ids)
	return ids
}

func sortedKeysFromSet(set map[string]bool) []string {
	if len(set) == 0 {
		return nil
	}
	out := make([]string, 0, len(set))
	for k := range set {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

func (s *replenishmentService) loadProductsBatch(ctx context.Context, productIDs []int) map[int]catalog_domain.Product {
	result := make(map[int]catalog_domain.Product, len(productIDs))
	if s.productRepo == nil || len(productIDs) == 0 {
		return result
	}

	products, err := s.productRepo.GetByIDs(ctx, productIDs)
	if err != nil {
		log.Printf("[Replenishment] Failed to batch-load product metadata for %d products: %v", len(productIDs), err)
		return result
	}
	for _, p := range products {
		result[p.ID] = p
	}
	return result
}

func (s *replenishmentService) loadPrimaryCoordinatesBatch(ctx context.Context, productIDs []int) map[productLocKey]string {
	result := make(map[productLocKey]string)
	if s.slotRepo == nil || len(productIDs) == 0 {
		return result
	}

	slots, err := s.slotRepo.GetSlotsByProducts(ctx, productIDs)
	if err != nil {
		log.Printf("[Replenishment] Failed to batch-load slotting coordinates for %d products: %v", len(productIDs), err)
		return result
	}
	for _, sl := range slots {
		k := productLocKey{productID: sl.ProductID, locationID: sl.LocationID}
		if _, exists := result[k]; !exists {
			result[k] = sl.FormattedCoordinate
		}
	}
	return result
}

func (s *replenishmentService) loadStockSnapshots(ctx context.Context, productIDs []int) ([]domain.ProductLocationStock, error) {
	if len(productIDs) == 0 {
		return []domain.ProductLocationStock{}, nil
	}
	return s.locRepo.FindAvailableStockByProducts(ctx, productIDs)
}

func (s *replenishmentService) loadDisplayHistoryBatch(ctx context.Context, productIDs []int) map[productLocKey]domain.ProductDisplayHistory {
	result := make(map[productLocKey]domain.ProductDisplayHistory)
	if s.locRepo == nil || len(productIDs) == 0 {
		return result
	}
	rows, err := s.locRepo.FindDisplayLocationHistoryByProducts(ctx, productIDs)
	if err != nil {
		log.Printf("[Replenishment] Failed to batch-load display history for %d products: %v", len(productIDs), err)
		return result
	}
	for _, row := range rows {
		k := productLocKey{productID: row.ProductID, locationID: row.LocationID}
		if existing, ok := result[k]; !ok || row.Quantity > existing.Quantity ||
			(row.Quantity == existing.Quantity && row.UpdatedAt.After(existing.UpdatedAt)) {
			result[k] = row
		}
	}
	return result
}

func resolveDisplayTargetsAndHome(
	pid int,
	fulfillmentLocs []domain.Location,
	availByProdLoc map[productLocKey]int,
	primaryCoordMap map[productLocKey]string,
	displayHistMap map[productLocKey]domain.ProductDisplayHistory,
) homeDisplayResolution {
	displayTargets := make([]domain.ReplenishmentLocationOption, 0, len(fulfillmentLocs))
	physQtyByLoc := make(map[int]int, len(fulfillmentLocs))

	for _, dLoc := range fulfillmentLocs {
		k := productLocKey{productID: pid, locationID: dLoc.ID}
		coord := primaryCoordMap[k]
		avail := availByProdLoc[k]
		hist, hasHist := displayHistMap[k]

		var lastUpdated *time.Time
		physQty := avail
		if hasHist {
			t := hist.UpdatedAt
			lastUpdated = &t
			if hist.Quantity > physQty {
				physQty = hist.Quantity
			}
		}
		physQtyByLoc[dLoc.ID] = physQty

		displayTargets = append(displayTargets, domain.ReplenishmentLocationOption{
			LocationID:        dLoc.ID,
			LocationCode:      dLoc.Code,
			LocationName:      dLoc.Name,
			Building:          strings.TrimSpace(dLoc.Building),
			Floor:             dLoc.Floor,
			Purpose:           dLoc.Purpose,
			AvailableQuantity: avail,
			PrimaryCoordinate: coord,
			IsSlotted:         coord != "",
			LastUpdatedAt:     lastUpdated,
		})
	}

	sort.SliceStable(displayTargets, func(i, j int) bool {
		a, b := displayTargets[i], displayTargets[j]

		// Tier 1: Explicit primary Display slotting coordinate wins
		if a.IsSlotted != b.IsSlotted {
			return a.IsSlotted
		}

		// Tier 2: Live Display balance (available or physical quantity > 0)
		aLive := physQtyByLoc[a.LocationID]
		bLive := physQtyByLoc[b.LocationID]
		aHasLive := aLive > 0
		bHasLive := bLive > 0
		if aHasLive != bHasLive {
			return aHasLive
		}
		if aHasLive && bHasLive {
			if a.AvailableQuantity != b.AvailableQuantity {
				return a.AvailableQuantity > b.AvailableQuantity
			}
			if aLive != bLive {
				return aLive > bLive
			}
		}

		// Tier 3: Zero-balance Display history (most recently updated floor wins)
		aHasHist := a.LastUpdatedAt != nil
		bHasHist := b.LastUpdatedAt != nil
		if aHasHist != bHasHist {
			return aHasHist
		}
		if aHasHist && bHasHist && !a.LastUpdatedAt.Equal(*b.LastUpdatedAt) {
			return a.LastUpdatedAt.After(*b.LastUpdatedAt)
		}

		// Deterministic fallback: Building ASC, LocationCode ASC, LocationID ASC
		if a.Building != b.Building {
			return a.Building < b.Building
		}
		if a.LocationCode != b.LocationCode {
			return a.LocationCode < b.LocationCode
		}
		return a.LocationID < b.LocationID
	})

	if len(displayTargets) == 0 {
		return homeDisplayResolution{
			targetBuilding: domain.ReplenishmentUnassignedWarehouse,
			confidence:     domain.HomeDisplayConfidenceUnassigned,
			displayTargets: displayTargets,
		}
	}

	top := displayTargets[0]
	topID := top.LocationID
	switch {
	case top.IsSlotted:
		return homeDisplayResolution{
			targetBuilding:        normalizeBuildingOrUnassigned(top.Building),
			confidence:            domain.HomeDisplayConfidenceSlotted,
			recommendedLocationID: &topID,
			displayTargets:        displayTargets,
		}
	case physQtyByLoc[top.LocationID] > 0 || top.LastUpdatedAt != nil:
		return homeDisplayResolution{
			targetBuilding:        normalizeBuildingOrUnassigned(top.Building),
			confidence:            domain.HomeDisplayConfidenceInferred,
			recommendedLocationID: &topID,
			displayTargets:        displayTargets,
		}
	default:
		return homeDisplayResolution{
			targetBuilding: domain.ReplenishmentUnassignedWarehouse,
			confidence:     domain.HomeDisplayConfidenceUnassigned,
			displayTargets: displayTargets,
		}
	}
}

func (s *replenishmentService) GetQueue(ctx context.Context, filter inventory_dto.ReplenishmentQueueFilter) (*domain.ReplenishmentQueueResult, error) {
	emptyResult := &domain.ReplenishmentQueueResult{
		Items:           []domain.ReplenishmentSKUItem{},
		TargetBuildings: []string{},
		SourceFloors:    []domain.ReplenishmentSourceFacet{},
	}

	heldTxs, err := s.trxRepo.GetHeldTransactions(ctx, "")
	if err != nil {
		return nil, err
	}
	if len(heldTxs) == 0 {
		return emptyResult, nil
	}

	allLocations, err := s.locRepo.FindAll(ctx)
	if err != nil {
		return nil, err
	}

	locByID := make(map[int]domain.Location, len(allLocations))
	fulfillmentLocs := make([]domain.Location, 0)
	for _, loc := range allLocations {
		locByID[loc.ID] = loc
		if isFulfillmentDisplayLocation(loc) {
			fulfillmentLocs = append(fulfillmentLocs, loc)
		}
	}
	sort.SliceStable(fulfillmentLocs, func(i, j int) bool {
		if fulfillmentLocs[i].Building != fulfillmentLocs[j].Building {
			return fulfillmentLocs[i].Building < fulfillmentLocs[j].Building
		}
		if fulfillmentLocs[i].Code != fulfillmentLocs[j].Code {
			return fulfillmentLocs[i].Code < fulfillmentLocs[j].Code
		}
		return fulfillmentLocs[i].ID < fulfillmentLocs[j].ID
	})

	// Sort held orders FIFO/SLA (CreatedAt ASC, ID ASC) defensively
	sort.SliceStable(heldTxs, func(i, j int) bool {
		if !heldTxs[i].CreatedAt.Equal(heldTxs[j].CreatedAt) {
			return heldTxs[i].CreatedAt.Before(heldTxs[j].CreatedAt)
		}
		return heldTxs[i].ID < heldTxs[j].ID
	})

	productIDSet := make(map[int]bool)
	for _, trx := range heldTxs {
		for _, m := range trx.Movements {
			if m != nil && m.ProductID > 0 && m.TargetQuantity > 0 {
				productIDSet[int(m.ProductID)] = true
			}
		}
	}
	if len(productIDSet) == 0 {
		return emptyResult, nil
	}

	productIDs := make([]int, 0, len(productIDSet))
	for pid := range productIDSet {
		productIDs = append(productIDs, pid)
	}
	sort.Ints(productIDs)

	productsMap := s.loadProductsBatch(ctx, productIDs)
	primaryCoordMap := s.loadPrimaryCoordinatesBatch(ctx, productIDs)
	displayHistMap := s.loadDisplayHistoryBatch(ctx, productIDs)
	stockRows, err := s.loadStockSnapshots(ctx, productIDs)
	if err != nil {
		return nil, err
	}

	availByProdLoc := make(map[productLocKey]int, len(stockRows))
	globalDisplayAvail := make(map[int]int, len(productIDs))
	storageRowsByProd := make(map[int][]domain.ReplenishmentLocationOption)

	for _, row := range stockRows {
		if row.AvailableQuantity <= 0 {
			continue
		}
		availByProdLoc[productLocKey{productID: row.ProductID, locationID: row.LocationID}] += row.AvailableQuantity
		loc, ok := locByID[row.LocationID]
		if !ok {
			continue
		}
		if isFulfillmentDisplayLocation(loc) {
			globalDisplayAvail[row.ProductID] += row.AvailableQuantity
			continue
		}
		if isReplenishmentStorageLocation(loc) {
			coord := primaryCoordMap[productLocKey{productID: row.ProductID, locationID: row.LocationID}]
			storageRowsByProd[row.ProductID] = append(storageRowsByProd[row.ProductID], domain.ReplenishmentLocationOption{
				LocationID:        loc.ID,
				LocationCode:      loc.Code,
				LocationName:      loc.Name,
				Building:          strings.TrimSpace(loc.Building),
				Floor:             loc.Floor,
				Purpose:           loc.Purpose,
				AvailableQuantity: row.AvailableQuantity,
				PrimaryCoordinate: coord,
				IsSlotted:         coord != "",
			})
		}
	}

	// Evaluate sequential FIFO whole-order fulfillment eligibility against live display stock
	simDisplayAvail := make(map[int]int, len(globalDisplayAvail))
	for pid, avail := range globalDisplayAvail {
		simDisplayAvail[pid] = avail
	}
	simBlockedProd := make(map[int]bool)
	evalByTrxID := make(map[uint]orderQueueEval, len(heldTxs))

	for _, trx := range heldTxs {
		perProdDemand := make(map[int]int)
		for _, m := range trx.Movements {
			if m != nil && m.ProductID > 0 && m.TargetQuantity > 0 {
				perProdDemand[int(m.ProductID)] += m.TargetQuantity
			}
		}
		if len(perProdDemand) == 0 {
			evalByTrxID[trx.ID] = orderQueueEval{isReleasable: false}
			continue
		}

		pidsInTrx := make([]int, 0, len(perProdDemand))
		for pid := range perProdDemand {
			pidsInTrx = append(pidsInTrx, pid)
		}
		sort.Ints(pidsInTrx)

		failedPIDs := make(map[int]bool)
		shortPIDs := make([]int, 0)
		for _, pid := range pidsInTrx {
			need := perProdDemand[pid]
			if simBlockedProd[pid] {
				failedPIDs[pid] = true
				continue
			}
			if simDisplayAvail[pid] < need {
				failedPIDs[pid] = true
				shortPIDs = append(shortPIDs, pid)
			}
		}

		if len(failedPIDs) == 0 {
			for pid, need := range perProdDemand {
				simDisplayAvail[pid] -= need
			}
			evalByTrxID[trx.ID] = orderQueueEval{isReleasable: true}
			continue
		}

		for _, shortPID := range shortPIDs {
			simBlockedProd[shortPID] = true
		}
		evalByTrxID[trx.ID] = orderQueueEval{
			isReleasable: false,
			failedPIDs:   failedPIDs,
		}
	}

	// Group held-order demand strictly by product_id (Unified Multi-Building Display Zone)
	groupsByPID := make(map[uint]*aggregatedSKUGroup, len(productIDs))
	for _, trx := range heldTxs {
		qtyByProdInTrx := make(map[uint]int)
		for _, m := range trx.Movements {
			if m != nil && m.ProductID > 0 && m.TargetQuantity > 0 {
				qtyByProdInTrx[m.ProductID] += m.TargetQuantity
			}
		}
		if len(qtyByProdInTrx) == 0 {
			continue
		}

		deadline := trx.CreatedAt.Add(replenishmentDeadlineWindow)
		createdStr := trx.CreatedAt.Format(time.RFC3339)
		deadlineStr := deadline.Format(time.RFC3339)
		eval := evalByTrxID[trx.ID]

		for pid, qty := range qtyByProdInTrx {
			grp, exists := groupsByPID[pid]
			if !exists {
				grp = &aggregatedSKUGroup{
					Key:               strconv.FormatUint(uint64(pid), 10),
					ProductID:         pid,
					EarliestCreatedAt: trx.CreatedAt,
					BlockingSKUSet:    make(map[string]bool),
					AffectedOrders:    make([]domain.AffectedOrderSummary, 0),
				}
				groupsByPID[pid] = grp
			}
			grp.TotalHeldQty += qty
			if trx.CreatedAt.Before(grp.EarliestCreatedAt) {
				grp.EarliestCreatedAt = trx.CreatedAt
			}

			pidInt := int(pid)
			otherBlockersSet := make(map[string]bool)
			for failedPID := range eval.failedPIDs {
				if failedPID != pidInt {
					skuCode := resolveProductSKUCode(failedPID, productsMap)
					otherBlockersSet[skuCode] = true
					grp.BlockingSKUSet[skuCode] = true
				}
			}
			otherBlockers := sortedKeysFromSet(otherBlockersSet)
			isBlockedByOtherSKU := !eval.isReleasable && !eval.failedPIDs[pidInt] && len(otherBlockers) > 0

			if eval.isReleasable {
				grp.ReleasableOrderCount++
				grp.ReleasableQty += qty
			} else if eval.failedPIDs[pidInt] {
				grp.OwnShortageQty += qty
			}
			if isBlockedByOtherSKU {
				grp.BlockedOrderCount++
			}

			grp.AffectedOrders = append(grp.AffectedOrders, domain.AffectedOrderSummary{
				TransactionID:       trx.ID,
				TransactionNo:       trx.TransactionNo,
				ReferenceType:       trx.ReferenceType,
				ReferenceID:         trx.ReferenceID,
				Qty:                 qty,
				Status:              trx.Status,
				CreatedAt:           createdStr,
				Deadline:            deadlineStr,
				IsReleasable:        eval.isReleasable,
				IsBlockedByOtherSKU: isBlockedByOtherSKU,
				BlockingSKUs:        otherBlockers,
			})
		}
	}

	groups := make([]*aggregatedSKUGroup, 0, len(groupsByPID))
	for _, g := range groupsByPID {
		groups = append(groups, g)
	}
	sort.SliceStable(groups, func(i, j int) bool {
		if !groups[i].EarliestCreatedAt.Equal(groups[j].EarliestCreatedAt) {
			return groups[i].EarliestCreatedAt.Before(groups[j].EarliestCreatedAt)
		}
		return groups[i].ProductID < groups[j].ProductID
	})

	sourceFloorFilter := strings.TrimSpace(filter.SourceFloor)
	allItems := make([]domain.ReplenishmentSKUItem, 0, len(groups))
	buildingSet := make(map[string]bool)
	sourceFloorMap := make(map[string]domain.ReplenishmentSourceFacet)

	for _, g := range groups {
		pid := int(g.ProductID)
		displayAvail := globalDisplayAvail[pid]
		deficit := 0
		if g.OwnShortageQty > 0 {
			availForShortage := simDisplayAvail[pid]
			if g.OwnShortageQty > availForShortage {
				deficit = g.OwnShortageQty - availForShortage
			}
			displayAvail = g.ReleasableQty + availForShortage
		}

		// Classify every held SKU group deterministically:
		// deficit > 0 -> ready/shortage; zero-deficit with releasable orders -> anomaly; otherwise -> blocked
		status := ""
		isPartial := false
		isBlockedOnly := false
		if deficit > 0 {
			status = domain.ReplenishmentTabShortage
		} else if g.ReleasableOrderCount > 0 {
			status = domain.ReplenishmentTabAnomaly
		} else {
			status = domain.ReplenishmentTabBlocked
			isBlockedOnly = true
			if g.BlockedOrderCount == 0 {
				g.BlockedOrderCount = len(g.AffectedOrders)
			}
		}

		homeRes := resolveDisplayTargetsAndHome(pid, fulfillmentLocs, availByProdLoc, primaryCoordMap, displayHistMap)
		targetWH := homeRes.targetBuilding

		// Build sorted storage sources (matching floor filter first, same building as Home Display first, highest avail DESC)
		rawSources := storageRowsByProd[pid]
		sources := make([]domain.ReplenishmentLocationOption, len(rawSources))
		copy(sources, rawSources)
		totalStorage := 0
		for _, src := range sources {
			totalStorage += src.AvailableQuantity
		}
		sort.SliceStable(sources, func(i, j int) bool {
			if sourceFloorFilter != "" && !strings.EqualFold(sourceFloorFilter, "all") {
				iMatch := matchesSourceFloor(sources[i], sourceFloorFilter)
				jMatch := matchesSourceFloor(sources[j], sourceFloorFilter)
				if iMatch != jMatch {
					return iMatch
				}
			}
			if targetWH != "" && targetWH != domain.ReplenishmentUnassignedWarehouse {
				iSameBld := strings.EqualFold(sources[i].Building, targetWH)
				jSameBld := strings.EqualFold(sources[j].Building, targetWH)
				if iSameBld != jSameBld {
					return iSameBld
				}
			}
			if sources[i].AvailableQuantity != sources[j].AvailableQuantity {
				return sources[i].AvailableQuantity > sources[j].AvailableQuantity
			}
			return sources[i].LocationID < sources[j].LocationID
		})

		if deficit > 0 {
			if totalStorage >= deficit {
				status = domain.ReplenishmentTabReady
			} else {
				status = domain.ReplenishmentTabShortage
				isPartial = totalStorage > 0
			}
		}

		prodMeta, hasProd := productsMap[pid]
		sku := fmt.Sprintf("SKU-%d", pid)
		prodName := ""
		if hasProd {
			if strings.TrimSpace(prodMeta.SKU) != "" {
				sku = strings.TrimSpace(prodMeta.SKU)
			}
			prodName = strings.TrimSpace(prodMeta.Name)
		}

		earliestDeadline := g.EarliestCreatedAt.Add(replenishmentDeadlineWindow)
		item := domain.ReplenishmentSKUItem{
			Key:                          g.Key,
			ProductID:                    g.ProductID,
			SKU:                          sku,
			ProductName:                  prodName,
			TargetWarehouse:              targetWH,
			HomeDisplayConfidence:        homeRes.confidence,
			RecommendedDisplayLocationID: homeRes.recommendedLocationID,
			TotalHeldQty:                 g.TotalHeldQty,
			DisplayAvailableQty:          displayAvail,
			DeficitQty:                   deficit,
			TotalStorageQty:              totalStorage,
			Status:                       status,
			IsPartial:                    isPartial,
			IsBlockedOnly:                isBlockedOnly,
			AffectedOrderCount:           len(g.AffectedOrders),
			ReleasableOrderCount:         g.ReleasableOrderCount,
			BlockedOrderCount:            g.BlockedOrderCount,
			BlockingSKUs:                 sortedKeysFromSet(g.BlockingSKUSet),
			EarliestCreatedAt:            g.EarliestCreatedAt.Format(time.RFC3339),
			EarliestDeadline:             earliestDeadline.Format(time.RFC3339),
			AffectedOrders:               g.AffectedOrders,
			StorageSources:               sources,
			DisplayTargets:               homeRes.displayTargets,
		}
		allItems = append(allItems, item)

		buildingSet[targetWH] = true
		for _, src := range sources {
			fKey := formatSourceFloorKey(src.Building, src.Floor)
			if _, exists := sourceFloorMap[fKey]; !exists {
				sourceFloorMap[fKey] = domain.ReplenishmentSourceFacet{
					Key:      fKey,
					Building: src.Building,
					Floor:    src.Floor,
					Label:    formatSourceFloorLabel(src.Building, src.Floor),
				}
			}
		}
	}

	enrichBlockingSKUDetails(allItems)
	sortReplenishmentItems(allItems, time.Now())

	// Build sorted global destination Display building facets (named buildings ASC, UNASSIGNED last)
	targetBuildings := make([]string, 0, len(buildingSet))
	hasUnassigned := false
	for b := range buildingSet {
		if b == domain.ReplenishmentUnassignedWarehouse {
			hasUnassigned = true
			continue
		}
		targetBuildings = append(targetBuildings, b)
	}
	sort.Strings(targetBuildings)
	if hasUnassigned {
		targetBuildings = append(targetBuildings, domain.ReplenishmentUnassignedWarehouse)
	}

	sourceFloors := make([]domain.ReplenishmentSourceFacet, 0, len(sourceFloorMap))
	for _, f := range sourceFloorMap {
		sourceFloors = append(sourceFloors, f)
	}
	sort.SliceStable(sourceFloors, func(i, j int) bool {
		if sourceFloors[i].Building != sourceFloors[j].Building {
			return sourceFloors[i].Building < sourceFloors[j].Building
		}
		fi, fj := -999, -999
		if sourceFloors[i].Floor != nil {
			fi = *sourceFloors[i].Floor
		}
		if sourceFloors[j].Floor != nil {
			fj = *sourceFloors[j].Floor
		}
		if fi != fj {
			return fi < fj
		}
		return sourceFloors[i].Key < sourceFloors[j].Key
	})

	// Apply non-tab filters
	searchLower := strings.ToLower(strings.TrimSpace(filter.Search))
	buildingFilter := strings.TrimSpace(filter.Building)

	filteredNonTab := make([]domain.ReplenishmentSKUItem, 0, len(allItems))
	for _, item := range allItems {
		if buildingFilter != "" && !strings.EqualFold(buildingFilter, "all") {
			if !strings.EqualFold(item.TargetWarehouse, buildingFilter) {
				continue
			}
		}
		if sourceFloorFilter != "" && !strings.EqualFold(sourceFloorFilter, "all") {
			matchedFloor := false
			for _, src := range item.StorageSources {
				if matchesSourceFloor(src, sourceFloorFilter) {
					matchedFloor = true
					break
				}
			}
			if !matchedFloor {
				continue
			}
		}
		if searchLower != "" {
			matchedSearch := strings.Contains(strings.ToLower(item.SKU), searchLower) ||
				strings.Contains(strings.ToLower(item.ProductName), searchLower) ||
				strings.Contains(strings.ToLower(item.TargetWarehouse), searchLower)
			if !matchedSearch {
				for _, ord := range item.AffectedOrders {
					if strings.Contains(strings.ToLower(ord.ReferenceID), searchLower) ||
						strings.Contains(strings.ToLower(ord.TransactionNo), searchLower) {
						matchedSearch = true
						break
					}
				}
			}
			if !matchedSearch {
				for _, src := range item.StorageSources {
					if strings.Contains(strings.ToLower(src.LocationCode), searchLower) ||
						strings.Contains(strings.ToLower(src.PrimaryCoordinate), searchLower) {
						matchedSearch = true
						break
					}
				}
			}
			if !matchedSearch && item.RecommendedDisplayLocationID != nil && len(item.DisplayTargets) > 0 {
				rec := item.DisplayTargets[0]
				if strings.Contains(strings.ToLower(rec.LocationCode), searchLower) ||
					strings.Contains(strings.ToLower(rec.PrimaryCoordinate), searchLower) {
					matchedSearch = true
				}
			}
			if !matchedSearch {
				continue
			}
		}
		filteredNonTab = append(filteredNonTab, item)
	}

	var counts domain.ReplenishmentTabCounts
	actionableOrderIDs := make(map[uint]bool)
	for _, item := range filteredNonTab {
		switch item.Status {
		case domain.ReplenishmentTabReady:
			counts.Ready++
			for _, ord := range item.AffectedOrders {
				actionableOrderIDs[ord.TransactionID] = true
			}
		case domain.ReplenishmentTabShortage:
			counts.Shortage++
			for _, ord := range item.AffectedOrders {
				actionableOrderIDs[ord.TransactionID] = true
			}
		case domain.ReplenishmentTabAnomaly:
			counts.Anomaly++
		case domain.ReplenishmentTabBlocked:
			counts.Blocked++
		}
	}
	counts.ActionableSKUs = counts.Ready + counts.Shortage
	counts.ActionableOrders = len(actionableOrderIDs)

	tabFilter := strings.ToLower(strings.TrimSpace(filter.Tab))
	finalItems := make([]domain.ReplenishmentSKUItem, 0, len(filteredNonTab))
	if tabFilter == "" || tabFilter == "all" {
		finalItems = append(finalItems, filteredNonTab...)
	} else {
		for _, item := range filteredNonTab {
			if item.Status == tabFilter {
				finalItems = append(finalItems, item)
			}
		}
	}

	return &domain.ReplenishmentQueueResult{
		Items:           finalItems,
		Counts:          counts,
		TargetBuildings: targetBuildings,
		SourceFloors:    sourceFloors,
	}, nil
}

func (s *replenishmentService) ExecuteTransfer(ctx context.Context, userID int, req inventory_dto.ReplenishmentTransferRequest) (*domain.ReplenishmentTransferResult, error) {
	if req.ProductID <= 0 || req.Quantity <= 0 {
		return nil, apperror.Validation("wms.replenishment.error_min_qty", "Jumlah dan produk transfer harus bernilai positif")
	}
	if req.FromLocationID <= 0 || req.ToLocationID <= 0 {
		return nil, apperror.Validation("wms.stock.err_origin_dest_empty", "Lokasi asal dan tujuan wajib dipilih")
	}
	if req.FromLocationID == req.ToLocationID {
		return nil, apperror.Validation("wms.replenishment.error_same_location", "Lokasi asal dan tujuan tidak boleh sama")
	}

	hasInlineSlot := strings.TrimSpace(req.SlotRoom) != "" ||
		strings.TrimSpace(req.SlotRack) != "" ||
		(req.SlotTier != nil && strings.TrimSpace(*req.SlotTier) != "")
	if hasInlineSlot {
		if strings.TrimSpace(req.SlotRoom) == "" {
			return nil, domain.ErrSlotRoomRequired
		}
		if strings.TrimSpace(req.SlotRack) == "" {
			return nil, domain.ErrSlotRackRequired
		}
	}

	var result *domain.ReplenishmentTransferResult
	var pendingEvents []eventbus.Event

	err := s.txManager.WithTransaction(ctx, func(txCtx context.Context) error {
		fromLoc, err := s.locRepo.FindByID(txCtx, req.FromLocationID)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return domain.ErrLocationNotFound
			}
			return err
		}
		if fromLoc == nil {
			return domain.ErrLocationNotFound
		}
		if !isReplenishmentStorageLocation(*fromLoc) {
			return apperror.Validation("wms.replenishment.err_invalid_source_location", "Lokasi asal harus berupa lokasi storage aktif non-fulfillment")
		}

		toLoc, err := s.locRepo.FindByID(txCtx, req.ToLocationID)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return domain.ErrLocationNotFound
			}
			return err
		}
		if toLoc == nil {
			return domain.ErrLocationNotFound
		}
		if !isFulfillmentDisplayLocation(*toLoc) {
			return apperror.Validation("wms.replenishment.err_invalid_target_location", "Lokasi tujuan harus berupa lokasi display / fulfillment aktif")
		}

		// Acquire locks in global order (inv_transactions -> stock_locations) to prevent AB-BA deadlocks
		// against concurrent ReconcileAnomalies, ReleaseHeldFulfillment, or sibling ExecuteTransfer calls.
		heldOrders, err := s.trxRepo.GetHeldTransactionsForUpdate(txCtx, "")
		if err != nil {
			return err
		}

		// Lock source and destination stock rows in deterministic location_id order
		var stockFrom, stockTo *domain.StockLocation
		if req.FromLocationID < req.ToLocationID {
			stockFrom, err = s.stockRepo.GetStockByLocation(txCtx, req.ProductID, req.FromLocationID)
			if err != nil && !errors.Is(err, sql.ErrNoRows) {
				return err
			}
			stockTo, err = s.stockRepo.GetStockByLocation(txCtx, req.ProductID, req.ToLocationID)
			if err != nil && !errors.Is(err, sql.ErrNoRows) {
				return err
			}
		} else {
			stockTo, err = s.stockRepo.GetStockByLocation(txCtx, req.ProductID, req.ToLocationID)
			if err != nil && !errors.Is(err, sql.ErrNoRows) {
				return err
			}
			stockFrom, err = s.stockRepo.GetStockByLocation(txCtx, req.ProductID, req.FromLocationID)
			if err != nil && !errors.Is(err, sql.ErrNoRows) {
				return err
			}
		}

		if stockFrom == nil || stockFrom.AvailableQuantity() < req.Quantity {
			avail := 0
			if stockFrom != nil {
				avail = stockFrom.AvailableQuantity()
			}
			return apperror.Validation(
				"wms.stock.err_insufficient_origin",
				fmt.Sprintf("Stok tersedia di lokasi %s tidak mencukupi (tersedia: %d, diminta: %d)", fromLoc.Code, avail, req.Quantity),
				map[string]any{"available": avail, "requested": req.Quantity},
			)
		}

		// 1. Atomic STORAGE -> DISPLAY balance transfer
		stockFrom.Quantity -= req.Quantity
		if err := s.stockRepo.UpsertStockLocation(txCtx, stockFrom); err != nil {
			return err
		}

		if stockTo == nil {
			stockTo = &domain.StockLocation{
				ProductID:  req.ProductID,
				LocationID: req.ToLocationID,
				Quantity:   req.Quantity,
			}
		} else {
			stockTo.Quantity += req.Quantity
		}
		if err := s.stockRepo.UpsertStockLocation(txCtx, stockTo); err != nil {
			return err
		}

		// 2. Append immutable stock_movements entry
		notes := strings.TrimSpace(req.Notes)
		if notes == "" {
			notes = fmt.Sprintf("Replenishment transfer %s -> %s", fromLoc.Code, toLoc.Code)
		}
		fromID := req.FromLocationID
		toID := req.ToLocationID
		movement := &domain.StockMovement{
			ProductID:      req.ProductID,
			Quantity:       req.Quantity,
			FromLocationID: &fromID,
			ToLocationID:   &toID,
			MovementType:   "TRANSFER",
			UserID:         userID,
			Notes:          notes,
		}
		if err := s.stockRepo.RecordMovement(txCtx, movement); err != nil {
			return err
		}
		if evt := buildStockIncreasedEvent(movement); evt != nil {
			pendingEvents = append(pendingEvents, *evt)
		}

		// 2b. Optional inline Slot-on-Touch on destination Display floor inside the same transaction
		if hasInlineSlot && s.slotRepo != nil {
			slotNote := fmt.Sprintf("Assigned during replenishment transfer %s -> %s", fromLoc.Code, toLoc.Code)
			if _, err := upsertSlotTx(txCtx, s.slotRepo, userID, req.ProductID, req.ToLocationID, req.SlotRoom, req.SlotRack, req.SlotTier, true, &slotNote); err != nil {
				return err
			}
		}

		// 3. Immediately evaluate and release all eligible held orders containing ProductID globally FIFO
		// while preserving Display FIFO headroom for older non-matching orders.
		releaseNote := fmt.Sprintf("Auto-released after replenishment transfer %s -> %s", fromLoc.Code, toLoc.Code)
		matcher := func(trx domain.StockTransaction) bool {
			return transactionContainsProduct(trx, req.ProductID)
		}
		outcome, err := s.releaseWholeOrdersTx(txCtx, heldOrders, matcher, releaseNote)
		if err != nil {
			return err
		}

		sku := fmt.Sprintf("SKU-%d", req.ProductID)
		if s.productRepo != nil {
			if p, pErr := s.productRepo.FindByID(txCtx, req.ProductID); pErr == nil && p != nil && strings.TrimSpace(p.SKU) != "" {
				sku = strings.TrimSpace(p.SKU)
			}
		}

		resolvedTargetWH := normalizeBuildingOrUnassigned(toLoc.Building)

		remainingHeld := outcome.matchedOrderCount - len(outcome.releasedOrders)
		if remainingHeld < 0 {
			remainingHeld = 0
		}

		result = &domain.ReplenishmentTransferResult{
			ProductID:                req.ProductID,
			SKU:                      sku,
			MovedQty:                 req.Quantity,
			TargetWarehouse:          resolvedTargetWH,
			FromLocationCode:         fromLoc.Code,
			ToLocationCode:           toLoc.Code,
			ReleasedOrderCount:       len(outcome.releasedOrders),
			SkippedBlockedOrderCount: outcome.skippedBlockedCount,
			RemainingHeldCount:       remainingHeld,
			ReleasedOrders:           outcome.releasedOrders,
			BlockingSKUs:             outcome.blockingSKUs,
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	s.publishEvents(ctx, pendingEvents)
	s.emitSignalDetached(ctx, replenishmentActionRefresh)

	return result, nil
}

type releaseBatchOutcome struct {
	matchedOrderCount   int
	releasedOrders      []string
	skippedBlockedCount int
	blockingSKUs        []string
	blockedReasons      []domain.ReconcileBlockedOrderReason
}

func sortHeldOrdersFIFO(heldOrders []domain.StockTransaction) []domain.StockTransaction {
	ordered := make([]domain.StockTransaction, len(heldOrders))
	copy(ordered, heldOrders)
	sort.SliceStable(ordered, func(i, j int) bool {
		if !ordered[i].CreatedAt.Equal(ordered[j].CreatedAt) {
			return ordered[i].CreatedAt.Before(ordered[j].CreatedAt)
		}
		return ordered[i].ID < ordered[j].ID
	})
	return ordered
}

func transactionContainsProduct(trx domain.StockTransaction, productID int) bool {
	if productID <= 0 {
		return true
	}
	for _, m := range trx.Movements {
		if m != nil && int(m.ProductID) == productID {
			return true
		}
	}
	return false
}

func transactionMatchesAnyProduct(trx domain.StockTransaction, allowedPIDs map[int]bool) bool {
	if len(allowedPIDs) == 0 {
		return false
	}
	for _, m := range trx.Movements {
		if m != nil && allowedPIDs[int(m.ProductID)] {
			return true
		}
	}
	return false
}

func (s *replenishmentService) resolveHomeDisplayBuildingsTx(txCtx context.Context, productIDs []int) (map[int]string, error) {
	result := make(map[int]string, len(productIDs))
	if len(productIDs) == 0 {
		return result, nil
	}

	allLocations, err := s.locRepo.FindAll(txCtx)
	if err != nil {
		return nil, err
	}
	fulfillmentLocs := make([]domain.Location, 0)
	for _, loc := range allLocations {
		if isFulfillmentDisplayLocation(loc) {
			fulfillmentLocs = append(fulfillmentLocs, loc)
		}
	}
	sort.SliceStable(fulfillmentLocs, func(i, j int) bool {
		if fulfillmentLocs[i].Building != fulfillmentLocs[j].Building {
			return fulfillmentLocs[i].Building < fulfillmentLocs[j].Building
		}
		if fulfillmentLocs[i].Code != fulfillmentLocs[j].Code {
			return fulfillmentLocs[i].Code < fulfillmentLocs[j].Code
		}
		return fulfillmentLocs[i].ID < fulfillmentLocs[j].ID
	})

	primaryCoordMap := s.loadPrimaryCoordinatesBatch(txCtx, productIDs)
	displayHistMap := s.loadDisplayHistoryBatch(txCtx, productIDs)
	stockRows, err := s.loadStockSnapshots(txCtx, productIDs)
	if err != nil {
		return nil, err
	}

	availByProdLoc := make(map[productLocKey]int, len(stockRows))
	for _, row := range stockRows {
		if row.AvailableQuantity > 0 {
			availByProdLoc[productLocKey{productID: row.ProductID, locationID: row.LocationID}] += row.AvailableQuantity
		}
	}

	for _, pid := range productIDs {
		homeRes := resolveDisplayTargetsAndHome(pid, fulfillmentLocs, availByProdLoc, primaryCoordMap, displayHistMap)
		result[pid] = homeRes.targetBuilding
	}
	return result, nil
}

// releaseWholeOrdersTx evaluates all locked held orders in global FIFO/SLA order so older
// non-matching orders keep their virtual Display headroom, and atomically reserves and releases
// every eligible order matched by isTargetOrder.
func (s *replenishmentService) releaseWholeOrdersTx(
	txCtx context.Context,
	heldOrders []domain.StockTransaction,
	isTargetOrder func(domain.StockTransaction) bool,
	releaseNote string,
) (*releaseBatchOutcome, error) {
	outcome := &releaseBatchOutcome{
		releasedOrders: []string{},
		blockedReasons: []domain.ReconcileBlockedOrderReason{},
	}
	if len(heldOrders) == 0 {
		return outcome, nil
	}

	orderedHeld := sortHeldOrdersFIFO(heldOrders)
	hasAnyMatch := false
	for _, trx := range orderedHeld {
		if isTargetOrder(trx) {
			hasAnyMatch = true
			break
		}
	}
	if !hasAnyMatch {
		return outcome, nil
	}

	allPIDs := extractDistinctProductIDs(orderedHeld)
	displayLocsByProd, err := s.locRepo.FindFulfillmentSourceStockForUpdate(txCtx, allPIDs)
	if err != nil {
		return nil, err
	}
	productsMap := s.loadProductsBatch(txCtx, allPIDs)

	reservedInBatch := make(map[productLocKey]int)
	blockedProducts := make(map[int]bool)
	globalBlockingSet := make(map[string]bool)

	for i := range orderedHeld {
		trx := orderedHeld[i]
		isTarget := isTargetOrder(trx)
		if isTarget {
			outcome.matchedOrderCount++
		}
		if !trx.CanBeReleased() || len(trx.Movements) == 0 {
			continue
		}

		perProdDemand := make(map[int]int)
		for _, m := range trx.Movements {
			if m != nil && m.ProductID > 0 && m.TargetQuantity > 0 {
				perProdDemand[int(m.ProductID)] += m.TargetQuantity
			}
		}
		if len(perProdDemand) == 0 {
			continue
		}

		pidsInTrx := make([]int, 0, len(perProdDemand))
		for pid := range perProdDemand {
			pidsInTrx = append(pidsInTrx, pid)
		}
		sort.Ints(pidsInTrx)

		// Stage allocations on a scratch copy so any missing line leaves reservedInBatch intact
		stagedBatch := make(map[productLocKey]int, len(reservedInBatch))
		for k, v := range reservedInBatch {
			stagedBatch[k] = v
		}

		readyAllocs := make([]itemAllocation, 0, len(pidsInTrx))
		orderBlockerSet := make(map[string]bool)
		reasonParts := make([]string, 0)
		newlyBlockedPIDs := make([]int, 0)
		hasBlocker := false

		for _, pid := range pidsInTrx {
			need := perProdDemand[pid]
			skuCode := resolveProductSKUCode(pid, productsMap)

			if blockedProducts[pid] {
				hasBlocker = true
				if isTarget {
					orderBlockerSet[skuCode] = true
					globalBlockingSet[skuCode] = true
					reasonParts = append(reasonParts, fmt.Sprintf("%s (menunggu antrean FIFO)", skuCode))
				}
				continue
			}

			alloc, avail, ok := planGreedyAllocations(pid, need, displayLocsByProd[pid], stagedBatch)
			if !ok {
				hasBlocker = true
				newlyBlockedPIDs = append(newlyBlockedPIDs, pid)
				if isTarget {
					orderBlockerSet[skuCode] = true
					globalBlockingSet[skuCode] = true
					reasonParts = append(reasonParts, fmt.Sprintf("%s (Butuh %d, Display %d)", skuCode, need, avail))
				}
				continue
			}
			readyAllocs = append(readyAllocs, alloc)
		}

		if hasBlocker {
			for _, failedPID := range newlyBlockedPIDs {
				blockedProducts[failedPID] = true
			}
			if isTarget {
				outcome.skippedBlockedCount++
				blockerList := sortedKeysFromSet(orderBlockerSet)
				outcome.blockedReasons = append(outcome.blockedReasons, domain.ReconcileBlockedOrderReason{
					TransactionID: trx.ID,
					TransactionNo: trx.TransactionNo,
					ReferenceID:   trx.ReferenceID,
					BlockingSKUs:  blockerList,
					Reason:        strings.Join(reasonParts, "; "),
				})
			}
			continue
		}

		if !isTarget {
			// Preserve virtual FIFO Display headroom for older non-matching orders without releasing them
			reservedInBatch = stagedBatch
			continue
		}

		for _, alloc := range readyAllocs {
			for _, al := range alloc.allocs {
				if err := s.locRepo.ReserveStock(txCtx, alloc.productID, al.locID, al.qty); err != nil {
					return nil, err
				}
			}
		}
		reservedInBatch = stagedBatch

		trx.Status = domain.TransactionStatusReadyToPick
		note := releaseNote
		trx.Notes = &note
		if err := s.trxRepo.ReleaseHeldTransactionTx(txCtx, &trx); err != nil {
			return nil, err
		}
		outcome.releasedOrders = append(outcome.releasedOrders, trx.TransactionNo)
	}

	outcome.blockingSKUs = sortedKeysFromSet(globalBlockingSet)
	return outcome, nil
}

func (s *replenishmentService) ReconcileAnomalies(ctx context.Context, req inventory_dto.ReplenishmentReconcileRequest) (*domain.ReplenishmentReconcileResult, error) {
	var result *domain.ReplenishmentReconcileResult

	err := s.txManager.WithTransaction(ctx, func(txCtx context.Context) error {
		heldOrders, err := s.trxRepo.GetHeldTransactionsForUpdate(txCtx, "")
		if err != nil {
			return err
		}

		targetWH := strings.TrimSpace(req.TargetWarehouse)
		var matcher func(domain.StockTransaction) bool
		switch {
		case req.ProductID > 0:
			matcher = func(trx domain.StockTransaction) bool {
				return transactionContainsProduct(trx, req.ProductID)
			}
		case targetWH != "" && !strings.EqualFold(targetWH, "all"):
			allPIDs := extractDistinctProductIDs(heldOrders)
			homeByPID, err := s.resolveHomeDisplayBuildingsTx(txCtx, allPIDs)
			if err != nil {
				return err
			}
			matchingPIDs := make(map[int]bool)
			for pid, homeBuilding := range homeByPID {
				if strings.EqualFold(homeBuilding, targetWH) {
					matchingPIDs[pid] = true
				}
			}
			matcher = func(trx domain.StockTransaction) bool {
				return transactionMatchesAnyProduct(trx, matchingPIDs)
			}
		default:
			matcher = func(_ domain.StockTransaction) bool { return true }
		}

		outcome, err := s.releaseWholeOrdersTx(txCtx, heldOrders, matcher, "Auto-reconciled from replenishment anomaly queue")
		if err != nil {
			return err
		}

		remainingHeld := outcome.matchedOrderCount - len(outcome.releasedOrders)
		if remainingHeld < 0 {
			remainingHeld = 0
		}

		result = &domain.ReplenishmentReconcileResult{
			ReleasedOrderCount:       len(outcome.releasedOrders),
			SkippedBlockedOrderCount: outcome.skippedBlockedCount,
			RemainingHeldCount:       remainingHeld,
			ReleasedOrders:           outcome.releasedOrders,
			BlockingSKUs:             outcome.blockingSKUs,
			BlockedReasons:           outcome.blockedReasons,
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	if result.ReleasedOrderCount > 0 {
		s.emitSignalDetached(ctx, replenishmentActionRefresh)
	}
	return result, nil
}

func (s *replenishmentService) publishEvents(ctx context.Context, events []eventbus.Event) {
	if s.eventBus == nil || len(events) == 0 {
		return
	}
	for _, evt := range events {
		if err := s.eventBus.Publish(ctx, evt); err != nil {
			log.Printf("[EventBus] Failed to publish %s: %v", evt.Type, err)
		}
	}
}

func (s *replenishmentService) emitSignalDetached(ctx context.Context, action string) {
	if s.firebaseSignal == nil {
		return
	}
	signalCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	if err := s.firebaseSignal.EmitSharedTaskSignal(signalCtx, replenishmentFirebaseChannel, action); err != nil {
		log.Printf("[FirebaseSignal] Failed to emit %s (%s): %v", replenishmentFirebaseChannel, action, err)
	}
}

// sortReplenishmentItems orders replenishment SKUs deterministically by displayed SLA urgency ASC,
// primary demand metric DESC (total_held_qty on zero-deficit anomaly/blocked tabs, deficit_qty otherwise),
// then SKU ASC as final tie-breaker.
func sortReplenishmentItems(items []domain.ReplenishmentSKUItem, now time.Time) {
	sort.SliceStable(items, func(i, j int) bool {
		a, b := items[i], items[j]

		rankA, timeA := replenishmentSLARank(a.EarliestDeadline, a.EarliestCreatedAt, now)
		rankB, timeB := replenishmentSLARank(b.EarliestDeadline, b.EarliestCreatedAt, now)
		if rankA != rankB {
			return rankA < rankB
		}

		demandA := replenishmentSortDemandScore(a)
		demandB := replenishmentSortDemandScore(b)
		if demandA != demandB {
			return demandA > demandB
		}

		if a.SKU != b.SKU {
			return a.SKU < b.SKU
		}
		if a.TargetWarehouse != b.TargetWarehouse {
			return a.TargetWarehouse < b.TargetWarehouse
		}
		return timeA.Before(timeB)
	})
}

func replenishmentSortDemandScore(item domain.ReplenishmentSKUItem) int {
	if item.Status == domain.ReplenishmentTabAnomaly || item.Status == domain.ReplenishmentTabBlocked {
		return item.TotalHeldQty
	}
	return item.DeficitQty
}

func replenishmentSLARank(deadlineStr, createdAtStr string, now time.Time) (int, time.Time) {
	targetTime, ok := parseReplenishmentTimestamp(deadlineStr)
	if !ok {
		if createdTime, okCreated := parseReplenishmentTimestamp(createdAtStr); okCreated {
			targetTime = createdTime.Add(replenishmentDeadlineWindow)
			ok = true
		}
	}
	if !ok {
		return 1<<30 - 1, now.Add(replenishmentDeadlineWindow)
	}

	remainingMins := int(math.Floor(targetTime.Sub(now).Seconds() / 60.0))
	if remainingMins < 0 {
		overdueMins := -remainingMins
		overdueHours := overdueMins / 60
		if overdueHours >= 24 {
			return -(overdueHours / 24) * 1440, targetTime
		}
		if overdueHours >= 1 {
			return -overdueHours * 60, targetTime
		}
		if overdueMins < 1 {
			overdueMins = 1
		}
		return -overdueMins, targetTime
	}

	if remainingMins < 120 {
		return remainingMins, targetTime
	}
	hours := remainingMins / 60
	if hours < 24 {
		return hours * 60, targetTime
	}
	return (hours / 24) * 1440, targetTime
}

func parseReplenishmentTimestamp(raw string) (time.Time, bool) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return time.Time{}, false
	}
	parsed, err := time.Parse(time.RFC3339Nano, trimmed)
	if err != nil {
		return time.Time{}, false
	}
	return parsed, true
}

// parseOptionalPositiveInt is kept available for potential integer coordinate parsing helpers.
func parseOptionalPositiveInt(raw string) (int, bool) {
	v, err := strconv.Atoi(strings.TrimSpace(raw))
	return v, err == nil && v > 0
}

func blockingDetailPriority(d domain.BlockingSKUDetail) int {
	switch d.Status {
	case domain.ReplenishmentTabReady:
		return 0
	case domain.ReplenishmentTabShortage:
		if d.TotalStorageQty > 0 {
			return 1
		}
		return 3
	case domain.ReplenishmentTabAnomaly:
		return 2
	default:
		return 4
	}
}

func enrichBlockingSKUDetails(allItems []domain.ReplenishmentSKUItem) {
	if len(allItems) == 0 {
		return
	}

	bySKU := make(map[string]domain.BlockingSKUDetail, len(allItems))
	for _, item := range allItems {
		bySKU[item.SKU] = domain.BlockingSKUDetail{
			SKU:             item.SKU,
			Status:          item.Status,
			DeficitQty:      item.DeficitQty,
			TotalStorageQty: item.TotalStorageQty,
		}
	}

	for i := range allItems {
		if len(allItems[i].BlockingSKUs) == 0 {
			continue
		}
		details := make([]domain.BlockingSKUDetail, 0, len(allItems[i].BlockingSKUs))
		for _, blockerSKU := range allItems[i].BlockingSKUs {
			if matched, ok := bySKU[blockerSKU]; ok {
				details = append(details, matched)
			} else {
				details = append(details, domain.BlockingSKUDetail{
					SKU:    blockerSKU,
					Status: domain.ReplenishmentTabShortage,
				})
			}
		}
		sort.SliceStable(details, func(a, b int) bool {
			pa, pb := blockingDetailPriority(details[a]), blockingDetailPriority(details[b])
			if pa != pb {
				return pa < pb
			}
			return details[a].SKU < details[b].SKU
		})
		allItems[i].BlockingSKUDetails = details
	}
}
