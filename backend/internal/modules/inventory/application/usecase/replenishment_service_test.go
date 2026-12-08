package usecase_test

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	catalog_domain "github.com/dps-wmhris/backend/internal/modules/catalog/domain"
	catalog_port "github.com/dps-wmhris/backend/internal/modules/catalog/port"
	inventory_dto "github.com/dps-wmhris/backend/internal/modules/inventory/application/dto"
	"github.com/dps-wmhris/backend/internal/modules/inventory/application/usecase"
	"github.com/dps-wmhris/backend/internal/modules/inventory/domain"
	inventory_port "github.com/dps-wmhris/backend/internal/modules/inventory/port"
	system_port "github.com/dps-wmhris/backend/internal/modules/system/port"
	"github.com/dps-wmhris/backend/internal/shared/kernel"
)

type replMockLocRepo struct {
	inventory_port.LocationRepository
	locations      []domain.Location
	lockCalls      int
	stocks         []domain.ProductLocationStock
	displayHistory []domain.ProductDisplayHistory
	stockByKey     map[[2]int]int
	reserved       []struct {
		productID  int
		locationID int
		qty        int
	}
}

func (m *replMockLocRepo) FindDisplayLocationHistoryByProducts(_ context.Context, productIDs []int) ([]domain.ProductDisplayHistory, error) {
	wanted := make(map[int]bool, len(productIDs))
	for _, id := range productIDs {
		wanted[id] = true
	}
	res := make([]domain.ProductDisplayHistory, 0)
	for _, h := range m.displayHistory {
		if wanted[h.ProductID] {
			res = append(res, h)
		}
	}
	return res, nil
}

func (m *replMockLocRepo) FindFulfillmentSourceStockForUpdate(ctx context.Context, productIDs []int) (map[int][]domain.AvailableLocationStock, error) {
	m.lockCalls++
	out := make(map[int][]domain.AvailableLocationStock, len(productIDs))
	for _, pid := range productIDs {
		locs, err := m.FindFulfillmentSourceStock(ctx, pid)
		if err != nil {
			return nil, err
		}
		out[pid] = locs
	}
	return out, nil
}

func (m *replMockLocRepo) FindAll(_ context.Context) ([]domain.Location, error) {
	return m.locations, nil
}

func (m *replMockLocRepo) FindByID(_ context.Context, id int) (*domain.Location, error) {
	for i := range m.locations {
		if m.locations[i].ID == id {
			cp := m.locations[i]
			return &cp, nil
		}
	}
	return nil, nil
}

func (m *replMockLocRepo) FindAvailableStockByProducts(_ context.Context, productIDs []int) ([]domain.ProductLocationStock, error) {
	wanted := make(map[int]bool, len(productIDs))
	for _, id := range productIDs {
		wanted[id] = true
	}
	res := make([]domain.ProductLocationStock, 0)
	for _, s := range m.stocks {
		if wanted[s.ProductID] && s.AvailableQuantity > 0 {
			res = append(res, s)
		}
	}
	return res, nil
}

func (m *replMockLocRepo) FindFulfillmentSourceStock(_ context.Context, productID int) ([]domain.AvailableLocationStock, error) {
	isDisplay := make(map[int]bool)
	for _, loc := range m.locations {
		if loc.IsActive && loc.DeletedAt == nil && loc.IsFulfillmentSource {
			isDisplay[loc.ID] = true
		}
	}
	res := make([]domain.AvailableLocationStock, 0)
	for _, s := range m.stocks {
		if s.ProductID == productID && isDisplay[s.LocationID] && s.AvailableQuantity > 0 {
			res = append(res, domain.AvailableLocationStock{
				LocationID:        s.LocationID,
				AvailableQuantity: s.AvailableQuantity,
			})
		}
	}
	return res, nil
}

func (m *replMockLocRepo) ReserveStock(_ context.Context, productID int, locationID int, qty int) error {
	m.reserved = append(m.reserved, struct {
		productID  int
		locationID int
		qty        int
	}{productID, locationID, qty})
	for i := range m.stocks {
		if m.stocks[i].ProductID == productID && m.stocks[i].LocationID == locationID {
			m.stocks[i].AvailableQuantity -= qty
		}
	}
	return nil
}

type replMockStockRepo struct {
	inventory_port.StockRepository
	balances   map[[2]int]*domain.StockLocation
	movements  []*domain.StockMovement
	lockEvents *[]string
}

func (m *replMockStockRepo) GetStockByLocation(_ context.Context, productID int, locationID int) (*domain.StockLocation, error) {
	if m.lockEvents != nil {
		*m.lockEvents = append(*m.lockEvents, "stock_locations")
	}
	if m.balances == nil {
		return nil, nil
	}
	sl, ok := m.balances[[2]int{productID, locationID}]
	if !ok {
		return nil, nil
	}
	cp := *sl
	return &cp, nil
}

func (m *replMockStockRepo) UpsertStockLocation(_ context.Context, stock *domain.StockLocation) error {
	if m.balances == nil {
		m.balances = make(map[[2]int]*domain.StockLocation)
	}
	cp := *stock
	m.balances[[2]int{stock.ProductID, stock.LocationID}] = &cp
	return nil
}

func (m *replMockStockRepo) RecordMovement(_ context.Context, movement *domain.StockMovement) error {
	cp := *movement
	m.movements = append(m.movements, &cp)
	return nil
}

type replMockTrxRepo struct {
	inventory_port.StockTransactionRepository
	heldTxs      []domain.StockTransaction
	updated      []*domain.StockTransaction
	heldLockCall int
	lockEvents   *[]string
}

func (m *replMockTrxRepo) GetHeldTransactions(_ context.Context, _ string) ([]domain.StockTransaction, error) {
	out := make([]domain.StockTransaction, len(m.heldTxs))
	copy(out, m.heldTxs)
	return out, nil
}

func (m *replMockTrxRepo) GetHeldTransactionsForUpdate(_ context.Context, _ string) ([]domain.StockTransaction, error) {
	m.heldLockCall++
	if m.lockEvents != nil {
		*m.lockEvents = append(*m.lockEvents, "inv_transactions")
	}
	out := make([]domain.StockTransaction, len(m.heldTxs))
	copy(out, m.heldTxs)
	return out, nil
}

func (m *replMockTrxRepo) ReleaseHeldTransactionTx(ctx context.Context, trx *domain.StockTransaction) error {
	return m.UpdateTransactionTx(ctx, trx)
}

func (m *replMockTrxRepo) UpdateTransactionTx(_ context.Context, trx *domain.StockTransaction) error {
	cp := *trx
	m.updated = append(m.updated, &cp)
	for i := range m.heldTxs {
		if m.heldTxs[i].ID == trx.ID {
			m.heldTxs[i].Status = trx.Status
			m.heldTxs[i].Notes = trx.Notes
		}
	}
	return nil
}

type replMockSlotRepo struct {
	inventory_port.SlotRepository
	slots []domain.ProductLocationSlot
	logs  []domain.ProductLocationSlotLog
}

func (m *replMockSlotRepo) GetSlots(_ context.Context, productID int, locationID int) ([]domain.ProductLocationSlot, error) {
	out := make([]domain.ProductLocationSlot, 0)
	for _, sl := range m.slots {
		if sl.ProductID == productID && sl.LocationID == locationID {
			out = append(out, sl)
		}
	}
	return out, nil
}

func (m *replMockSlotRepo) CreateSlot(_ context.Context, slot *domain.ProductLocationSlot) error {
	slot.ID = len(m.slots) + 1
	m.slots = append(m.slots, *slot)
	return nil
}

func (m *replMockSlotRepo) SetPrimarySlot(_ context.Context, productID int, locationID int, slotID int) error {
	for i := range m.slots {
		if m.slots[i].ProductID == productID && m.slots[i].LocationID == locationID {
			m.slots[i].IsPrimary = m.slots[i].ID == slotID
		}
	}
	return nil
}

func (m *replMockSlotRepo) CreateSlotLog(_ context.Context, logEntry *domain.ProductLocationSlotLog) error {
	logEntry.ID = len(m.logs) + 1
	m.logs = append(m.logs, *logEntry)
	return nil
}

func (m *replMockSlotRepo) GetSlotsByProducts(_ context.Context, productIDs []int) ([]domain.ProductLocationSlot, error) {
	wanted := make(map[int]bool, len(productIDs))
	for _, pid := range productIDs {
		wanted[pid] = true
	}
	out := make([]domain.ProductLocationSlot, 0)
	for _, sl := range m.slots {
		if wanted[sl.ProductID] {
			out = append(out, sl)
		}
	}
	return out, nil
}

type replMockProductRepo struct {
	catalog_port.ProductRepository
	products map[int]catalog_domain.Product
}

func (m *replMockProductRepo) FindByID(_ context.Context, id int) (*catalog_domain.Product, error) {
	if p, ok := m.products[id]; ok {
		cp := p
		return &cp, nil
	}
	return nil, nil
}

func (m *replMockProductRepo) GetByIDs(_ context.Context, ids []int) ([]catalog_domain.Product, error) {
	out := make([]catalog_domain.Product, 0, len(ids))
	for _, id := range ids {
		if p, ok := m.products[id]; ok {
			out = append(out, p)
		}
	}
	return out, nil
}

type replMockFirebase struct {
	system_port.FirebaseSignalService
	calls []struct {
		perm   string
		action string
	}
}

func (m *replMockFirebase) EmitSharedTaskSignal(_ context.Context, permission string, action string) error {
	m.calls = append(m.calls, struct {
		perm   string
		action string
	}{permission, action})
	return nil
}

func intPtr(v int) *int {
	return &v
}

func TestReplenishmentService_GetQueueClassificationFilteringAndZeroDeficitExclusion(t *testing.T) {
	ctx := context.Background()
	txManager := &mockTxManager{}
	now := time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)

	locRepo := &replMockLocRepo{
		locations: []domain.Location{
			{ImmutableEntity: kernel.ImmutableEntity{ID: 1}, Code: "A12-DSP", Building: "A12", Floor: intPtr(1), Purpose: "DISPLAY", IsActive: true, IsFulfillmentSource: true},
			{ImmutableEntity: kernel.ImmutableEntity{ID: 2}, Code: "DUTA-4", Building: "DUTA", Floor: intPtr(4), Purpose: "WAREHOUSE", IsActive: true, IsFulfillmentSource: false},
			{ImmutableEntity: kernel.ImmutableEntity{ID: 3}, Code: "A12-STR", Building: "A12", Floor: intPtr(2), Purpose: "WAREHOUSE", IsActive: true, IsFulfillmentSource: false},
		},
		stocks: []domain.ProductLocationStock{
			// Product 10 (READY): needs 15 in A12, Display has 2 (deficit 13), Storage has 1000 in DUTA-4
			{ProductID: 10, LocationID: 1, AvailableQuantity: 2},
			{ProductID: 10, LocationID: 2, AvailableQuantity: 1000},
			// Product 20 (SHORTAGE PARTIAL): needs 10 in A12, Display has 1 (deficit 9), Storage has 4 in A12-STR
			{ProductID: 20, LocationID: 1, AvailableQuantity: 1},
			{ProductID: 20, LocationID: 3, AvailableQuantity: 4},
			// Product 30 (SHORTAGE ZERO): needs 6 in A12, Display has 0 (deficit 6), Storage has 0
			// Product 40 (ANOMALY): needs 5 in A12, Display has 8 (deficit 0), fully releasable
			{ProductID: 40, LocationID: 1, AvailableQuantity: 8},
			// Product 50 (ZERO DEFICIT SIBLING ON BLOCKED MULTI-SKU ORDER): needs 3, Display has 10, sibling Product 30 short
			{ProductID: 50, LocationID: 1, AvailableQuantity: 10},
		},
	}

	trxRepo := &replMockTrxRepo{
		heldTxs: []domain.StockTransaction{
			{
				ID: 1, TransactionNo: "TRX-1", ReferenceType: "KELJA_FULFILLMENT", ReferenceID: "INV/2026/001",
				AssignedBuilding: "A12", Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-10 * time.Hour),
				Movements: []*domain.TransactionMovement{{ID: 101, TransactionID: 1, ProductID: 10, TargetQuantity: 10}},
			},
			{
				ID: 2, TransactionNo: "TRX-2", ReferenceType: "KELJA_FULFILLMENT", ReferenceID: "INV/2026/002",
				AssignedBuilding: "A12", Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-2 * time.Hour),
				Movements: []*domain.TransactionMovement{{ID: 102, TransactionID: 2, ProductID: 10, TargetQuantity: 5}},
			},
			{
				ID: 3, TransactionNo: "TRX-3", ReferenceType: "KELJA_FULFILLMENT", ReferenceID: "INV/2026/003",
				AssignedBuilding: "A12", Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-5 * time.Hour),
				Movements: []*domain.TransactionMovement{{ID: 103, TransactionID: 3, ProductID: 20, TargetQuantity: 10}},
			},
			{
				ID: 4, TransactionNo: "TRX-4", ReferenceType: "KELJA_FULFILLMENT", ReferenceID: "INV/2026/004",
				AssignedBuilding: "A12", Status: domain.TransactionStatusOutOfStock, CreatedAt: now.Add(-3 * time.Hour),
				Movements: []*domain.TransactionMovement{
					{ID: 104, TransactionID: 4, ProductID: 30, TargetQuantity: 6},
					{ID: 105, TransactionID: 4, ProductID: 50, TargetQuantity: 3},
				},
			},
			{
				ID: 5, TransactionNo: "TRX-5", ReferenceType: "KELJA_FULFILLMENT", ReferenceID: "INV/2026/005",
				AssignedBuilding: "A12", Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-1 * time.Hour),
				Movements: []*domain.TransactionMovement{{ID: 106, TransactionID: 5, ProductID: 40, TargetQuantity: 5}},
			},
		},
	}

	slotRepo := &replMockSlotRepo{
		slots: []domain.ProductLocationSlot{
			{ProductID: 10, LocationID: 2, FormattedCoordinate: "R.UTAMA - B02 - T1", IsPrimary: true},
		},
	}

	productRepo := &replMockProductRepo{
		products: map[int]catalog_domain.Product{
			10: {BaseEntity: kernel.BaseEntity{ID: 10}, SKU: "SKU-READY", Name: "Ready Item"},
			20: {BaseEntity: kernel.BaseEntity{ID: 20}, SKU: "SKU-PARTIAL", Name: "Partial Item"},
			30: {BaseEntity: kernel.BaseEntity{ID: 30}, SKU: "SKU-ZERO", Name: "Zero Storage Item"},
			40: {BaseEntity: kernel.BaseEntity{ID: 40}, SKU: "SKU-ANOMALY", Name: "Anomaly Item"},
			50: {BaseEntity: kernel.BaseEntity{ID: 50}, SKU: "SKU-SIBLING", Name: "Sibling Covered Item"},
		},
	}

	svc := usecase.NewReplenishmentService(txManager, trxRepo, locRepo, &replMockStockRepo{}, slotRepo, productRepo, nil, nil)

	// 1. Check Ready tab
	readyRes, err := svc.GetQueue(ctx, inventory_dto.ReplenishmentQueueFilter{Tab: domain.ReplenishmentTabReady})
	if err != nil {
		t.Fatalf("GetQueue ready failed: %v", err)
	}
	if readyRes.Counts.Ready != 1 || readyRes.Counts.Shortage != 2 || readyRes.Counts.Anomaly != 1 {
		t.Fatalf("unexpected counts: %+v", readyRes.Counts)
	}
	if readyRes.Counts.ActionableSKUs != 3 || readyRes.Counts.ActionableOrders != 4 {
		t.Fatalf("unexpected actionable summary: %+v", readyRes.Counts)
	}
	if len(readyRes.Items) != 1 || readyRes.Items[0].SKU != "SKU-READY" || readyRes.Items[0].DeficitQty != 13 || readyRes.Items[0].AffectedOrderCount != 2 {
		t.Fatalf("unexpected ready items: %+v", readyRes.Items)
	}
	if readyRes.Items[0].StorageSources[0].PrimaryCoordinate != "R.UTAMA - B02 - T1" {
		t.Fatalf("expected primary slotting coordinate attached, got %+v", readyRes.Items[0].StorageSources[0])
	}

	// 2. Check Shortage tab (excludes zero-deficit Product 50!)
	shortRes, err := svc.GetQueue(ctx, inventory_dto.ReplenishmentQueueFilter{Tab: domain.ReplenishmentTabShortage})
	if err != nil {
		t.Fatalf("GetQueue shortage failed: %v", err)
	}
	if len(shortRes.Items) != 2 {
		t.Fatalf("expected 2 shortage items (no zero-deficit item), got %d", len(shortRes.Items))
	}
	for _, itm := range shortRes.Items {
		if itm.DeficitQty <= 0 || itm.SKU == "SKU-SIBLING" {
			t.Fatalf("zero-deficit item leaked into shortage queue: %+v", itm)
		}
		if itm.SKU == "SKU-PARTIAL" && !itm.IsPartial {
			t.Fatalf("expected SKU-PARTIAL to have IsPartial=true")
		}
		if itm.SKU == "SKU-ZERO" && itm.IsPartial {
			t.Fatalf("expected SKU-ZERO to have IsPartial=false")
		}
	}

	// 3. Check SourceFloor filtering & invoice search
	floorRes, err := svc.GetQueue(ctx, inventory_dto.ReplenishmentQueueFilter{SourceFloor: "DUTA|4"})
	if err != nil {
		t.Fatalf("GetQueue floor filter failed: %v", err)
	}
	if len(floorRes.Items) != 1 || floorRes.Items[0].SKU != "SKU-READY" {
		t.Fatalf("expected only SKU-READY on DUTA|4, got %+v", floorRes.Items)
	}

	invSearchRes, err := svc.GetQueue(ctx, inventory_dto.ReplenishmentQueueFilter{Search: "INV/2026/002"})
	if err != nil {
		t.Fatalf("GetQueue invoice search failed: %v", err)
	}
	if len(invSearchRes.Items) != 1 || invSearchRes.Items[0].SKU != "SKU-READY" {
		t.Fatalf("expected invoice search to find SKU-READY, got %+v", invSearchRes.Items)
	}

	// 4. Check Anomaly tab contains only reconcilable zero-deficit SKU (Product 40),
	// while Blocked tab isolates zero-deficit SKU blocked solely by another missing SKU (Product 50)
	anomalyRes, err := svc.GetQueue(ctx, inventory_dto.ReplenishmentQueueFilter{Tab: domain.ReplenishmentTabAnomaly})
	if err != nil {
		t.Fatalf("GetQueue anomaly failed: %v", err)
	}
	if len(anomalyRes.Items) != 1 || anomalyRes.Items[0].SKU != "SKU-ANOMALY" || anomalyRes.Items[0].DeficitQty != 0 {
		t.Fatalf("unexpected anomaly items: %+v", anomalyRes.Items)
	}
	if anomalyRes.Counts.Blocked != 1 {
		t.Fatalf("expected Counts.Blocked=1, got %+v", anomalyRes.Counts)
	}

	blockedRes, err := svc.GetQueue(ctx, inventory_dto.ReplenishmentQueueFilter{Tab: domain.ReplenishmentTabBlocked})
	if err != nil {
		t.Fatalf("GetQueue blocked failed: %v", err)
	}
	if len(blockedRes.Items) != 1 || blockedRes.Items[0].SKU != "SKU-SIBLING" || !blockedRes.Items[0].IsBlockedOnly {
		t.Fatalf("unexpected blocked items: %+v", blockedRes.Items)
	}
	if len(blockedRes.Items[0].BlockingSKUs) != 1 || blockedRes.Items[0].BlockingSKUs[0] != "SKU-ZERO" {
		t.Fatalf("expected SKU-ZERO listed as blocking SKU on SKU-SIBLING, got %+v", blockedRes.Items[0].BlockingSKUs)
	}
}

func TestReplenishmentService_ExecuteTransferAtomicAndFIFOAutoRelease(t *testing.T) {
	ctx := context.Background()
	txManager := &mockTxManager{}
	now := time.Date(2026, 12, 1, 8, 0, 0, 0, time.UTC)

	locRepo := &replMockLocRepo{
		locations: []domain.Location{
			{ImmutableEntity: kernel.ImmutableEntity{ID: 101}, Code: "A12-DSP", Building: "A12", Purpose: "DISPLAY", IsActive: true, IsFulfillmentSource: true},
			{ImmutableEntity: kernel.ImmutableEntity{ID: 201}, Code: "DUTA-4", Building: "DUTA", Purpose: "WAREHOUSE", IsActive: true, IsFulfillmentSource: false},
		},
		stocks: []domain.ProductLocationStock{
			{ProductID: 10, LocationID: 101, AvailableQuantity: 10}, // Updated below on transfer
		},
	}
	stockRepo := &replMockStockRepo{
		balances: map[[2]int]*domain.StockLocation{
			{10, 201}: {ProductID: 10, LocationID: 201, Quantity: 50, ReservedQuantity: 10}, // Avail = 40
			{10, 101}: {ProductID: 10, LocationID: 101, Quantity: 2, ReservedQuantity: 0},
		},
	}
	// Make locRepo display availability read from stockRepo dynamically? Keep explicit sync:
	// Needs Order 1 (oldest): 5 pcs, Order 2: 5 pcs, Order 3: 5 pcs.
	// Before transfer display=2; transferring 10 pcs makes display=12 -> releases Order 1 (5) + Order 2 (5) = 2 orders, leaves Order 3 held (needs 5, only 2 left)!
	locRepo.stocks[0].AvailableQuantity = 12 // Simulate post-UpsertStockLocation availability seen inside TX query

	trxRepo := &replMockTrxRepo{
		heldTxs: []domain.StockTransaction{
			{
				ID: 2, TransactionNo: "TRX-SECOND", AssignedBuilding: "A12", Status: domain.TransactionStatusHoldReplenishment,
				CreatedAt: now.Add(2 * time.Hour),
				Movements: []*domain.TransactionMovement{{ID: 20, TransactionID: 2, ProductID: 10, TargetQuantity: 5}},
			},
			{
				ID: 1, TransactionNo: "TRX-FIRST", AssignedBuilding: "A12", Status: domain.TransactionStatusHoldReplenishment,
				CreatedAt: now.Add(1 * time.Hour),
				Movements: []*domain.TransactionMovement{{ID: 10, TransactionID: 1, ProductID: 10, TargetQuantity: 5}},
			},
			{
				ID: 3, TransactionNo: "TRX-THIRD", AssignedBuilding: "A12", Status: domain.TransactionStatusHoldReplenishment,
				CreatedAt: now.Add(3 * time.Hour),
				Movements: []*domain.TransactionMovement{{ID: 30, TransactionID: 3, ProductID: 10, TargetQuantity: 5}},
			},
		},
	}

	productRepo := &replMockProductRepo{
		products: map[int]catalog_domain.Product{
			10: {BaseEntity: kernel.BaseEntity{ID: 10}, SKU: "SKU-TOP"},
		},
	}
	eb := &mockEventBus{}
	fb := &replMockFirebase{}

	var lockOrder []string
	trxRepo.lockEvents = &lockOrder
	stockRepo.lockEvents = &lockOrder

	svc := usecase.NewReplenishmentService(txManager, trxRepo, locRepo, stockRepo, nil, productRepo, eb, fb)

	// Guard: moving 45 (> 40 unreserved at DUTA-4) fails before mutating anything
	_, err := svc.ExecuteTransfer(ctx, 7, inventory_dto.ReplenishmentTransferRequest{
		ProductID:       10,
		FromLocationID:  201,
		ToLocationID:    101,
		Quantity:        45,
		TargetWarehouse: "A12",
	})
	if err == nil || !strings.Contains(err.Error(), "Stok tersedia") {
		t.Fatalf("expected insufficient unreserved stock guard, got %v", err)
	}

	// Execute buffer transfer: deficit is 13, but operator moves 10 (partial cover releasing oldest 2 orders in FIFO order)
	lockOrder = nil
	res, err := svc.ExecuteTransfer(ctx, 7, inventory_dto.ReplenishmentTransferRequest{
		ProductID:       10,
		FromLocationID:  201,
		ToLocationID:    101,
		Quantity:        10,
		TargetWarehouse: "A12",
	})
	if err != nil {
		t.Fatalf("ExecuteTransfer failed: %v", err)
	}
	if len(lockOrder) < 2 || lockOrder[0] != "inv_transactions" || lockOrder[1] != "stock_locations" {
		t.Fatalf("expected global lock order inv_transactions -> stock_locations, got %v", lockOrder)
	}
	if res.MovedQty != 10 || res.SKU != "SKU-TOP" || res.ReleasedOrderCount != 2 || res.RemainingHeldCount != 1 {
		t.Fatalf("unexpected transfer outcome: %+v", res)
	}
	if res.ReleasedOrders[0] != "TRX-FIRST" || res.ReleasedOrders[1] != "TRX-SECOND" {
		t.Fatalf("expected strict FIFO release TRX-FIRST then TRX-SECOND, got %+v", res.ReleasedOrders)
	}
	if stockRepo.balances[[2]int{10, 201}].Quantity != 40 || stockRepo.balances[[2]int{10, 101}].Quantity != 12 {
		t.Fatalf("expected source qty=40 dest qty=12, got src=%d dst=%d", stockRepo.balances[[2]int{10, 201}].Quantity, stockRepo.balances[[2]int{10, 101}].Quantity)
	}
	if len(stockRepo.movements) != 1 || stockRepo.movements[0].MovementType != "TRANSFER" {
		t.Fatalf("expected 1 TRANSFER movement logged, got %+v", stockRepo.movements)
	}
	if len(eb.publishedEvents) != 1 || eb.publishedEvents[0].Type != "inventory.stock.increased" {
		t.Fatalf("expected inventory.stock.increased event published, got %+v", eb.publishedEvents)
	}
	if len(fb.calls) != 1 || fb.calls[0].perm != "WMS_REPLENISHMENT" {
		t.Fatalf("expected Firebase signal emitted, got %+v", fb.calls)
	}
}

func TestReplenishmentService_ReconcileAnomalies(t *testing.T) {
	ctx := context.Background()
	txManager := &mockTxManager{}
	now := time.Now()

	locRepo := &replMockLocRepo{
		locations: []domain.Location{
			{ImmutableEntity: kernel.ImmutableEntity{ID: 101}, Code: "A12-DSP", Building: "A12", Purpose: "DISPLAY", IsActive: true, IsFulfillmentSource: true},
		},
		stocks: []domain.ProductLocationStock{
			{ProductID: 40, LocationID: 101, AvailableQuantity: 5},
			{ProductID: 50, LocationID: 101, AvailableQuantity: 10},
		},
	}
	trxRepo := &replMockTrxRepo{
		heldTxs: []domain.StockTransaction{
			{
				ID: 1, TransactionNo: "TRX-REL", AssignedBuilding: "A12", Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now,
				Movements: []*domain.TransactionMovement{{ID: 1, TransactionID: 1, ProductID: 40, TargetQuantity: 5}},
			},
			{
				ID: 2, TransactionNo: "TRX-BLK", ReferenceID: "INV-BLK-01", AssignedBuilding: "A12", Status: domain.TransactionStatusOutOfStock, CreatedAt: now.Add(time.Minute),
				Movements: []*domain.TransactionMovement{
					{ID: 2, TransactionID: 2, ProductID: 50, TargetQuantity: 5},
					{ID: 3, TransactionID: 2, ProductID: 99, TargetQuantity: 5}, // Still 0 display stock
				},
			},
		},
	}
	productRepo := &replMockProductRepo{
		products: map[int]catalog_domain.Product{
			40: {BaseEntity: kernel.BaseEntity{ID: 40}, SKU: "SKU-40"},
			50: {BaseEntity: kernel.BaseEntity{ID: 50}, SKU: "SKU-50"},
			99: {BaseEntity: kernel.BaseEntity{ID: 99}, SKU: "LPT0001"},
		},
	}
	fb := &replMockFirebase{}
	svc := usecase.NewReplenishmentService(txManager, trxRepo, locRepo, &replMockStockRepo{}, nil, productRepo, nil, fb)

	res, err := svc.ReconcileAnomalies(ctx, inventory_dto.ReplenishmentReconcileRequest{})
	if err != nil {
		t.Fatalf("ReconcileAnomalies failed: %v", err)
	}
	if res.ReleasedOrderCount != 1 || res.SkippedBlockedOrderCount != 1 || res.RemainingHeldCount != 1 || res.ReleasedOrders[0] != "TRX-REL" {
		t.Fatalf("unexpected reconcile result: %+v", res)
	}
	if len(res.BlockingSKUs) != 1 || res.BlockingSKUs[0] != "LPT0001" {
		t.Fatalf("expected BlockingSKUs=[LPT0001], got %+v", res.BlockingSKUs)
	}
	if trxRepo.heldLockCall != 1 || locRepo.lockCalls != 1 {
		t.Fatalf("expected row locks acquired during reconcile, got trxLock=%d locLock=%d", trxRepo.heldLockCall, locRepo.lockCalls)
	}
	if len(fb.calls) != 1 || fb.calls[0].perm != "WMS_REPLENISHMENT" {
		t.Fatalf("expected Firebase refresh after reconcile, got %+v", fb.calls)
	}
}

func TestReplenishmentService_MultiSKUPartialShortageWholeOrderAndSequentialDeduction(t *testing.T) {
	ctx := context.Background()
	txManager := &mockTxManager{}
	now := time.Date(2026, 12, 2, 8, 0, 0, 0, time.UTC)

	locRepo := &replMockLocRepo{
		locations: []domain.Location{
			{ImmutableEntity: kernel.ImmutableEntity{ID: 101}, Code: "A12-DSP", Building: "A12", Purpose: "DISPLAY", IsActive: true, IsFulfillmentSource: true},
		},
		stocks: []domain.ProductLocationStock{
			// LNT0001 has abundant Display (500 pcs); SKU-TIGHT only has 6 pcs; LPT0001 has 0 pcs
			{ProductID: 101, LocationID: 101, AvailableQuantity: 500},
			{ProductID: 102, LocationID: 101, AvailableQuantity: 6},
			{ProductID: 103, LocationID: 101, AvailableQuantity: 0},
		},
	}

	trxRepo := &replMockTrxRepo{
		heldTxs: []domain.StockTransaction{
			// Order 1 (oldest): LNT0001 (5) + LPT0001 (1, Display=0) -> MUST stay held & never reserve LNT0001!
			{
				ID: 1, TransactionNo: "TRX-MULTI-BLK", ReferenceID: "INV-001", AssignedBuilding: "A12",
				Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now,
				Movements: []*domain.TransactionMovement{
					{ID: 11, TransactionID: 1, ProductID: 101, TargetQuantity: 5},
					{ID: 12, TransactionID: 1, ProductID: 103, TargetQuantity: 1},
				},
			},
			// Order 2: LNT0001 (4) + SKU-TIGHT (4) -> wholly fulfillable; consumes 4 of SKU-TIGHT (leaving 2)
			{
				ID: 2, TransactionNo: "TRX-MULTI-OK", ReferenceID: "INV-002", AssignedBuilding: "A12",
				Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(5 * time.Minute),
				Movements: []*domain.TransactionMovement{
					{ID: 21, TransactionID: 2, ProductID: 101, TargetQuantity: 4},
					{ID: 22, TransactionID: 2, ProductID: 102, TargetQuantity: 4},
				},
			},
			// Order 3: LNT0001 (3) + SKU-TIGHT (4) -> fails on sequential check (only 2 left of SKU-TIGHT after Order 2!)
			{
				ID: 3, TransactionNo: "TRX-MULTI-SEQ-SHORT", ReferenceID: "INV-003", AssignedBuilding: "A12",
				Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(10 * time.Minute),
				Movements: []*domain.TransactionMovement{
					{ID: 31, TransactionID: 3, ProductID: 101, TargetQuantity: 3},
					{ID: 32, TransactionID: 3, ProductID: 102, TargetQuantity: 4},
				},
			},
			// Order 4 (only on LNT0002): blocked solely by LPT0001
			{
				ID: 4, TransactionNo: "TRX-LNT2-BLK", ReferenceID: "INV-004", AssignedBuilding: "A12",
				Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(15 * time.Minute),
				Movements: []*domain.TransactionMovement{
					{ID: 41, TransactionID: 4, ProductID: 104, TargetQuantity: 2},
					{ID: 42, TransactionID: 4, ProductID: 103, TargetQuantity: 1},
				},
			},
		},
	}
	locRepo.stocks = append(locRepo.stocks, domain.ProductLocationStock{ProductID: 104, LocationID: 101, AvailableQuantity: 400})

	productRepo := &replMockProductRepo{
		products: map[int]catalog_domain.Product{
			101: {BaseEntity: kernel.BaseEntity{ID: 101}, SKU: "LNT0001", Name: "Sleeve"},
			102: {BaseEntity: kernel.BaseEntity{ID: 102}, SKU: "SKU-TIGHT", Name: "Adapter"},
			103: {BaseEntity: kernel.BaseEntity{ID: 103}, SKU: "LPT0001", Name: "Laptop Paket"},
			104: {BaseEntity: kernel.BaseEntity{ID: 104}, SKU: "LNT0002", Name: "Mousepad"},
		},
	}

	svc := usecase.NewReplenishmentService(txManager, trxRepo, locRepo, &replMockStockRepo{}, nil, productRepo, nil, nil)

	// 1. Check GetQueue separates Anomaly (LNT0001 has Order 2 releasable + 2 blocked siblings) from Blocked-only (LNT0002)
	anomRes, err := svc.GetQueue(ctx, inventory_dto.ReplenishmentQueueFilter{Tab: domain.ReplenishmentTabAnomaly})
	if err != nil {
		t.Fatalf("GetQueue anomaly failed: %v", err)
	}
	if anomRes.Counts.Anomaly != 1 || anomRes.Counts.Blocked != 1 {
		t.Fatalf("expected Counts.Anomaly=1 Counts.Blocked=1, got %+v", anomRes.Counts)
	}
	if len(anomRes.Items) != 1 || anomRes.Items[0].SKU != "LNT0001" || anomRes.Items[0].ReleasableOrderCount != 1 || anomRes.Items[0].BlockedOrderCount != 2 {
		t.Fatalf("unexpected mixed anomaly row: %+v", anomRes.Items)
	}

	blkRes, err := svc.GetQueue(ctx, inventory_dto.ReplenishmentQueueFilter{Tab: domain.ReplenishmentTabBlocked})
	if err != nil {
		t.Fatalf("GetQueue blocked failed: %v", err)
	}
	if len(blkRes.Items) != 1 || blkRes.Items[0].SKU != "LNT0002" || !blkRes.Items[0].IsBlockedOnly {
		t.Fatalf("expected only LNT0002 in blocked tab, got %+v", blkRes.Items)
	}

	// 2. Execute Reconcile targeting LNT0002 -> 0 released, 1 skipped, reports blocker LPT0001
	blkReconcile, err := svc.ReconcileAnomalies(ctx, inventory_dto.ReplenishmentReconcileRequest{ProductID: 104, TargetWarehouse: "A12"})
	if err != nil {
		t.Fatalf("ReconcileAnomalies on blocked SKU failed: %v", err)
	}
	if blkReconcile.ReleasedOrderCount != 0 || blkReconcile.SkippedBlockedOrderCount != 1 || blkReconcile.BlockingSKUs[0] != "LPT0001" {
		t.Fatalf("expected 0 released & 1 blocked by LPT0001, got %+v", blkReconcile)
	}

	// 3. Execute Reconcile targeting LNT0001 -> releases ONLY TRX-MULTI-OK (wholly fulfillable), skips Order 1 (LPT0001) & Order 3 (SKU-TIGHT after sequential deduction)
	res, err := svc.ReconcileAnomalies(ctx, inventory_dto.ReplenishmentReconcileRequest{ProductID: 101, TargetWarehouse: "A12"})
	if err != nil {
		t.Fatalf("ReconcileAnomalies on LNT0001 failed: %v", err)
	}
	if res.ReleasedOrderCount != 1 || res.ReleasedOrders[0] != "TRX-MULTI-OK" || res.SkippedBlockedOrderCount != 2 {
		t.Fatalf("expected only TRX-MULTI-OK released and 2 skipped, got %+v", res)
	}
	if len(res.BlockingSKUs) != 2 || res.BlockingSKUs[0] != "LPT0001" || res.BlockingSKUs[1] != "SKU-TIGHT" {
		t.Fatalf("expected sequential & cross-SKU blockers [LPT0001, SKU-TIGHT], got %+v", res.BlockingSKUs)
	}
	// Verify zero partial reservation on Order 1 & Order 3: only LNT0001(4) + SKU-TIGHT(4) reserved
	if len(locRepo.reserved) != 2 {
		t.Fatalf("expected strictly 2 reservations from TRX-MULTI-OK only, got %+v", locRepo.reserved)
	}
	if trxRepo.heldTxs[0].Status != domain.TransactionStatusHoldReplenishment || trxRepo.heldTxs[2].Status != domain.TransactionStatusHoldReplenishment {
		t.Fatalf("blocked orders must remain HOLD_REPLENISHMENT")
	}
}

func TestReplenishmentService_GetQueue_DeterministicTieBreakerSorting(t *testing.T) {
	ctx := context.Background()
	txManager := &mockTxManager{}
	now := time.Now()
	locRepo := &replMockLocRepo{
		locations: []domain.Location{
			{ImmutableEntity: kernel.ImmutableEntity{ID: 101}, Code: "A12-DSP", Building: "A12", Purpose: "DISPLAY", IsActive: true, IsFulfillmentSource: true},
		},
		stocks: []domain.ProductLocationStock{
			// Anomaly items (display suffices)
			{ProductID: 201, LocationID: 101, AvailableQuantity: 500},
			{ProductID: 202, LocationID: 101, AvailableQuantity: 500},
			{ProductID: 203, LocationID: 101, AvailableQuantity: 500},
		},
	}

	// All LPT* created 41d ago (deadline overdue ~40d, differing by hours within day 40)
	trxRepo := &replMockTrxRepo{
		heldTxs: []domain.StockTransaction{
			{
				ID: 1, TransactionNo: "TRX-LPT4", ReferenceID: "INV-LPT4", AssignedBuilding: "A12",
				Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-41*24*time.Hour - 5*time.Hour),
				Movements: []*domain.TransactionMovement{{ID: 1, TransactionID: 1, ProductID: 104, TargetQuantity: 2}},
			},
			{
				ID: 2, TransactionNo: "TRX-LPT3", ReferenceID: "INV-LPT3", AssignedBuilding: "A12",
				Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-41*24*time.Hour - 2*time.Hour),
				Movements: []*domain.TransactionMovement{{ID: 2, TransactionID: 2, ProductID: 103, TargetQuantity: 5}},
			},
			{
				ID: 3, TransactionNo: "TRX-LPT5", ReferenceID: "INV-LPT5", AssignedBuilding: "A12",
				Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-41*24*time.Hour - 1*time.Hour),
				Movements: []*domain.TransactionMovement{{ID: 3, TransactionID: 3, ProductID: 105, TargetQuantity: 2}},
			},
			{
				ID: 4, TransactionNo: "TRX-LPT9", ReferenceID: "INV-LPT9", AssignedBuilding: "A12",
				Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-42*24*time.Hour - 1*time.Hour), // Overdue 41d (strictly older SLA)
				Movements: []*domain.TransactionMovement{{ID: 4, TransactionID: 4, ProductID: 109, TargetQuantity: 1}},
			},
			// Anomaly items on day 40 overdue: should sort by TotalHeldQty DESC, then SKU ASC
			{
				ID: 5, TransactionNo: "TRX-ANM2", ReferenceID: "INV-ANM2", AssignedBuilding: "A12",
				Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-41*24*time.Hour - 6*time.Hour),
				Movements: []*domain.TransactionMovement{{ID: 5, TransactionID: 5, ProductID: 202, TargetQuantity: 4}},
			},
			{
				ID: 6, TransactionNo: "TRX-ANM1", ReferenceID: "INV-ANM1", AssignedBuilding: "A12",
				Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-41*24*time.Hour - 2*time.Hour),
				Movements: []*domain.TransactionMovement{{ID: 6, TransactionID: 6, ProductID: 201, TargetQuantity: 10}},
			},
			{
				ID: 7, TransactionNo: "TRX-ANM3", ReferenceID: "INV-ANM3", AssignedBuilding: "A12",
				Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-41*24*time.Hour - 1*time.Hour),
				Movements: []*domain.TransactionMovement{{ID: 7, TransactionID: 7, ProductID: 203, TargetQuantity: 4}},
			},
		},
	}

	productRepo := &replMockProductRepo{
		products: map[int]catalog_domain.Product{
			103: {BaseEntity: kernel.BaseEntity{ID: 103}, SKU: "LPT0003", Name: "Laptop Paket 3"},
			104: {BaseEntity: kernel.BaseEntity{ID: 104}, SKU: "LPT0004", Name: "Laptop Paket 4"},
			105: {BaseEntity: kernel.BaseEntity{ID: 105}, SKU: "LPT0005", Name: "Laptop Paket 5"},
			109: {BaseEntity: kernel.BaseEntity{ID: 109}, SKU: "LPT0009", Name: "Laptop Paket 9"},
			201: {BaseEntity: kernel.BaseEntity{ID: 201}, SKU: "LNT0001", Name: "Sleeve 1"},
			202: {BaseEntity: kernel.BaseEntity{ID: 202}, SKU: "LNT0002", Name: "Sleeve 2"},
			203: {BaseEntity: kernel.BaseEntity{ID: 203}, SKU: "LNT0003", Name: "Sleeve 3"},
		},
	}

	svc := usecase.NewReplenishmentService(txManager, trxRepo, locRepo, &replMockStockRepo{}, nil, productRepo, nil, nil)

	shortageRes, err := svc.GetQueue(ctx, inventory_dto.ReplenishmentQueueFilter{Tab: domain.ReplenishmentTabShortage})
	if err != nil {
		t.Fatalf("GetQueue shortage failed: %v", err)
	}
	if len(shortageRes.Items) != 4 {
		t.Fatalf("expected 4 shortage items, got %d", len(shortageRes.Items))
	}
	gotShortOrder := []string{
		shortageRes.Items[0].SKU,
		shortageRes.Items[1].SKU,
		shortageRes.Items[2].SKU,
		shortageRes.Items[3].SKU,
	}
	// Expect: LPT0009 (Overdue 41d) -> LPT0003 (Overdue 40d, deficit 5) -> LPT0004 (Overdue 40d, deficit 2) -> LPT0005 (Overdue 40d, deficit 2)
	wantShortOrder := []string{"LPT0009", "LPT0003", "LPT0004", "LPT0005"}
	for i := range wantShortOrder {
		if gotShortOrder[i] != wantShortOrder[i] {
			t.Fatalf("shortage sort mismatch: got %v, want %v", gotShortOrder, wantShortOrder)
		}
	}

	anomalyRes, err := svc.GetQueue(ctx, inventory_dto.ReplenishmentQueueFilter{Tab: domain.ReplenishmentTabAnomaly})
	if err != nil {
		t.Fatalf("GetQueue anomaly failed: %v", err)
	}
	if len(anomalyRes.Items) != 3 {
		t.Fatalf("expected 3 anomaly items, got %d", len(anomalyRes.Items))
	}
	gotAnomOrder := []string{
		anomalyRes.Items[0].SKU,
		anomalyRes.Items[1].SKU,
		anomalyRes.Items[2].SKU,
	}
	// Expect: LNT0001 (held 10) -> LNT0002 (held 4, SKU asc) -> LNT0003 (held 4, SKU asc)
	wantAnomOrder := []string{"LNT0001", "LNT0002", "LNT0003"}
	for i := range wantAnomOrder {
		if gotAnomOrder[i] != wantAnomOrder[i] {
			t.Fatalf("anomaly sort mismatch: got %v, want %v", gotAnomOrder, wantAnomOrder)
		}
	}
}

func TestReplenishmentService_GetQueue_UnifiedSKUWithBlockedAndReleasableOrders(t *testing.T) {
	ctx := context.Background()
	now := time.Now()
	locRepo := &replMockLocRepo{
		locations: []domain.Location{
			{ImmutableEntity: kernel.ImmutableEntity{ID: 101}, Code: "A19-DSP", Building: "A19", Purpose: "DISPLAY", IsActive: true, IsFulfillmentSource: true},
		},
		stocks: []domain.ProductLocationStock{
			{ProductID: 101, LocationID: 101, AvailableQuantity: 10}, // SKU-X has 10 pcs on display
		},
	}

	trxRepo := &replMockTrxRepo{
		heldTxs: []domain.StockTransaction{
			// Older A12 order holds 10 pcs of SKU-X, but is blocked by LPT0001 (Display=0)
			{
				ID: 1, TransactionNo: "TRX-A12-BLK", ReferenceID: "INV-A12", AssignedBuilding: "A12",
				Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-5 * time.Hour),
				Movements: []*domain.TransactionMovement{
					{ID: 11, TransactionID: 1, ProductID: 101, TargetQuantity: 10},
					{ID: 12, TransactionID: 1, ProductID: 103, TargetQuantity: 1},
				},
			},
			// Newer B05 order holds 3 pcs of SKU-X alone (100% releasable)
			{
				ID: 2, TransactionNo: "TRX-B05-OK", ReferenceID: "INV-B05", AssignedBuilding: "B05",
				Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-1 * time.Hour),
				Movements: []*domain.TransactionMovement{
					{ID: 21, TransactionID: 2, ProductID: 101, TargetQuantity: 3},
				},
			},
		},
	}

	productRepo := &replMockProductRepo{
		products: map[int]catalog_domain.Product{
			101: {BaseEntity: kernel.BaseEntity{ID: 101}, SKU: "SKU-X", Name: "Shared Item"},
			103: {BaseEntity: kernel.BaseEntity{ID: 103}, SKU: "LPT0001", Name: "Laptop Paket"},
		},
	}

	svc := usecase.NewReplenishmentService(&mockTxManager{}, trxRepo, locRepo, &replMockStockRepo{}, nil, productRepo, nil, nil)

	// SKU-X is unified into a single row (Key="101") in anomaly with 1 releasable + 1 blocked order
	anomRes, err := svc.GetQueue(ctx, inventory_dto.ReplenishmentQueueFilter{Tab: domain.ReplenishmentTabAnomaly})
	if err != nil {
		t.Fatalf("GetQueue anomaly failed: %v", err)
	}
	if len(anomRes.Items) != 1 || anomRes.Items[0].Key != "101" || anomRes.Items[0].TargetWarehouse != "A19" ||
		anomRes.Items[0].AffectedOrderCount != 2 || anomRes.Items[0].ReleasableOrderCount != 1 ||
		anomRes.Items[0].BlockedOrderCount != 1 || anomRes.Items[0].DeficitQty != 0 ||
		anomRes.Items[0].DisplayAvailableQty != 10 {
		t.Fatalf("expected unified 101 in anomaly (2 orders: 1 releasable, 1 blocked), got %+v", anomRes.Items)
	}
	if len(anomRes.Items[0].BlockingSKUs) != 1 || anomRes.Items[0].BlockingSKUs[0] != "LPT0001" {
		t.Fatalf("expected BlockingSKUs=[LPT0001], got %+v", anomRes.Items[0].BlockingSKUs)
	}

	blkRes, err := svc.GetQueue(ctx, inventory_dto.ReplenishmentQueueFilter{Tab: domain.ReplenishmentTabBlocked})
	if err != nil {
		t.Fatalf("GetQueue blocked failed: %v", err)
	}
	if len(blkRes.Items) != 0 {
		t.Fatalf("expected 0 blocked-only items when unified SKU-X has a releasable order, got %+v", blkRes.Items)
	}

	shortRes, err := svc.GetQueue(ctx, inventory_dto.ReplenishmentQueueFilter{Tab: domain.ReplenishmentTabShortage})
	if err != nil {
		t.Fatalf("GetQueue shortage failed: %v", err)
	}
	if len(shortRes.Items) != 1 || shortRes.Items[0].SKU != "LPT0001" {
		t.Fatalf("expected only LPT0001 in shortage tab, got %+v", shortRes.Items)
	}
}

func TestReplenishmentService_Reconcile_PreservesGlobalFIFOHeadroomAcrossDisplayBuildings(t *testing.T) {
	ctx := context.Background()
	now := time.Now()
	locRepo := &replMockLocRepo{
		locations: []domain.Location{
			{ImmutableEntity: kernel.ImmutableEntity{ID: 101}, Code: "A19-DSP", Building: "A19", Purpose: "DISPLAY", IsActive: true, IsFulfillmentSource: true},
			{ImmutableEntity: kernel.ImmutableEntity{ID: 102}, Code: "A20-DSP", Building: "A20", Purpose: "DISPLAY", IsActive: true, IsFulfillmentSource: true},
		},
		stocks: []domain.ProductLocationStock{
			{ProductID: 101, LocationID: 101, AvailableQuantity: 500}, // LNT0001 in A19
			{ProductID: 102, LocationID: 101, AvailableQuantity: 6},   // SKU-TIGHT in A19
			{ProductID: 105, LocationID: 102, AvailableQuantity: 100}, // SKU-OTHER in A20
		},
	}

	trxRepo := &replMockTrxRepo{
		heldTxs: []domain.StockTransaction{
			// Older A20 order (does NOT contain LNT0001): needs 5 of 6 SKU-TIGHT
			{
				ID: 1, TransactionNo: "TRX-A20-OLD", ReferenceID: "INV-A20-OLD", AssignedBuilding: "",
				Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-10 * time.Hour),
				Movements: []*domain.TransactionMovement{
					{ID: 11, TransactionID: 1, ProductID: 102, TargetQuantity: 5},
					{ID: 12, TransactionID: 1, ProductID: 105, TargetQuantity: 1},
				},
			},
			// Newer A19 order: needs LNT0001(2) + SKU-TIGHT(4) -> cannot steal SKU-TIGHT from older TRX-A20-OLD
			{
				ID: 2, TransactionNo: "TRX-A19-NEW", ReferenceID: "INV-A19-NEW", AssignedBuilding: "",
				Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-1 * time.Hour),
				Movements: []*domain.TransactionMovement{
					{ID: 21, TransactionID: 2, ProductID: 101, TargetQuantity: 2},
					{ID: 22, TransactionID: 2, ProductID: 102, TargetQuantity: 4},
				},
			},
		},
	}

	productRepo := &replMockProductRepo{
		products: map[int]catalog_domain.Product{
			101: {BaseEntity: kernel.BaseEntity{ID: 101}, SKU: "LNT0001"},
			102: {BaseEntity: kernel.BaseEntity{ID: 102}, SKU: "SKU-TIGHT"},
			105: {BaseEntity: kernel.BaseEntity{ID: 105}, SKU: "SKU-OTHER"},
		},
	}

	svc := usecase.NewReplenishmentService(&mockTxManager{}, trxRepo, locRepo, &replMockStockRepo{}, nil, productRepo, nil, nil)

	// Targeted reconcile for LNT0001 (ProductID=101) must respect TRX-A20-OLD's FIFO claim on SKU-TIGHT (leaves only 1 < 4)
	targeted, err := svc.ReconcileAnomalies(ctx, inventory_dto.ReplenishmentReconcileRequest{
		ProductID: 101,
	})
	if err != nil {
		t.Fatalf("targeted ReconcileAnomalies failed: %v", err)
	}
	if targeted.ReleasedOrderCount != 0 || targeted.SkippedBlockedOrderCount != 1 || targeted.RemainingHeldCount != 1 {
		t.Fatalf("expected 0 released & 1 skipped due to FIFO headroom, got %+v", targeted)
	}
	if len(targeted.BlockingSKUs) != 1 || targeted.BlockingSKUs[0] != "SKU-TIGHT" {
		t.Fatalf("expected BlockingSKUs=[SKU-TIGHT], got %+v", targeted.BlockingSKUs)
	}
	if len(locRepo.reserved) != 0 {
		t.Fatalf("expected zero stock reservations when blocked by older FIFO order, got %+v", locRepo.reserved)
	}
	if trxRepo.heldTxs[0].Status != domain.TransactionStatusHoldReplenishment {
		t.Fatalf("expected non-matching older TRX-A20-OLD untouched during targeted reconcile")
	}

	// Global reconcile releases TRX-A20-OLD first and keeps TRX-A19-NEW held due to SKU-TIGHT
	globalRes, err := svc.ReconcileAnomalies(ctx, inventory_dto.ReplenishmentReconcileRequest{})
	if err != nil {
		t.Fatalf("global ReconcileAnomalies failed: %v", err)
	}
	if globalRes.ReleasedOrderCount != 1 || globalRes.ReleasedOrders[0] != "TRX-A20-OLD" || globalRes.SkippedBlockedOrderCount != 1 {
		t.Fatalf("expected only TRX-A20-OLD released globally, got %+v", globalRes)
	}
}

func TestReplenishmentService_GetQueue_EnrichesBlockingSKUDetailsSortedByActionability(t *testing.T) {
	ctx := context.Background()
	now := time.Now()
	locRepo := &replMockLocRepo{
		locations: []domain.Location{
			{ImmutableEntity: kernel.ImmutableEntity{ID: 101}, Code: "A12-DSP", Building: "A12", Purpose: "DISPLAY", IsActive: true, IsFulfillmentSource: true},
			{ImmutableEntity: kernel.ImmutableEntity{ID: 201}, Code: "A12-STG", Building: "A12", Purpose: "WAREHOUSE", IsActive: true, IsFulfillmentSource: false},
		},
		stocks: []domain.ProductLocationStock{
			{ProductID: 101, LocationID: 101, AvailableQuantity: 10}, // SKU-MAIN (sufficient)
			{ProductID: 102, LocationID: 201, AvailableQuantity: 0},  // SKU-BLK-ZERO (deficit 5, storage 0)
			{ProductID: 103, LocationID: 201, AvailableQuantity: 2},  // SKU-BLK-PARTIAL (deficit 5, storage 2)
			{ProductID: 104, LocationID: 201, AvailableQuantity: 20}, // SKU-BLK-READY (deficit 5, storage 20)
		},
	}

	trxRepo := &replMockTrxRepo{
		heldTxs: []domain.StockTransaction{
			{
				ID: 1, TransactionNo: "TRX-MULTI-1", ReferenceID: "INV-MULTI-1", AssignedBuilding: "A12",
				Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-3 * time.Hour),
				Movements: []*domain.TransactionMovement{
					{ID: 11, TransactionID: 1, ProductID: 101, TargetQuantity: 4},
					{ID: 12, TransactionID: 1, ProductID: 102, TargetQuantity: 5},
					{ID: 13, TransactionID: 1, ProductID: 103, TargetQuantity: 5},
					{ID: 14, TransactionID: 1, ProductID: 104, TargetQuantity: 5},
				},
			},
		},
	}

	productRepo := &replMockProductRepo{
		products: map[int]catalog_domain.Product{
			101: {BaseEntity: kernel.BaseEntity{ID: 101}, SKU: "SKU-MAIN", Name: "Main Item"},
			102: {BaseEntity: kernel.BaseEntity{ID: 102}, SKU: "SKU-BLK-ZERO", Name: "Zero Storage Blocker"},
			103: {BaseEntity: kernel.BaseEntity{ID: 103}, SKU: "SKU-BLK-PARTIAL", Name: "Partial Storage Blocker"},
			104: {BaseEntity: kernel.BaseEntity{ID: 104}, SKU: "SKU-BLK-READY", Name: "Ready Blocker"},
		},
	}

	svc := usecase.NewReplenishmentService(&mockTxManager{}, trxRepo, locRepo, &replMockStockRepo{}, nil, productRepo, nil, nil)

	blkRes, err := svc.GetQueue(ctx, inventory_dto.ReplenishmentQueueFilter{Tab: domain.ReplenishmentTabBlocked})
	if err != nil {
		t.Fatalf("GetQueue blocked failed: %v", err)
	}
	if len(blkRes.Items) != 1 || blkRes.Items[0].SKU != "SKU-MAIN" {
		t.Fatalf("expected 1 blocked item SKU-MAIN, got %+v", blkRes.Items)
	}

	item := blkRes.Items[0]
	wantBlockingSKUs := []string{"SKU-BLK-PARTIAL", "SKU-BLK-READY", "SKU-BLK-ZERO"}
	if len(item.BlockingSKUs) != len(wantBlockingSKUs) {
		t.Fatalf("expected BlockingSKUs %v, got %v", wantBlockingSKUs, item.BlockingSKUs)
	}
	for i := range wantBlockingSKUs {
		if item.BlockingSKUs[i] != wantBlockingSKUs[i] {
			t.Fatalf("BlockingSKUs[%d] mismatch: got %q, want %q", i, item.BlockingSKUs[i], wantBlockingSKUs[i])
		}
	}

	wantDetails := []domain.BlockingSKUDetail{
		{SKU: "SKU-BLK-READY", Status: domain.ReplenishmentTabReady, DeficitQty: 5, TotalStorageQty: 20},
		{SKU: "SKU-BLK-PARTIAL", Status: domain.ReplenishmentTabShortage, DeficitQty: 5, TotalStorageQty: 2},
		{SKU: "SKU-BLK-ZERO", Status: domain.ReplenishmentTabShortage, DeficitQty: 5, TotalStorageQty: 0},
	}
	if len(item.BlockingSKUDetails) != len(wantDetails) {
		t.Fatalf("expected %d BlockingSKUDetails, got %+v", len(wantDetails), item.BlockingSKUDetails)
	}
	for i, want := range wantDetails {
		got := item.BlockingSKUDetails[i]
		if got != want {
			t.Fatalf("BlockingSKUDetails[%d] mismatch: got %+v, want %+v", i, got, want)
		}
	}
}

func TestReplenishmentService_UnifiedGroupingAndFiveTierHomeDisplayResolution(t *testing.T) {
	ctx := context.Background()
	now := time.Date(2026, 12, 8, 10, 0, 0, 0, time.UTC)

	locRepo := &replMockLocRepo{
		locations: []domain.Location{
			{ImmutableEntity: kernel.ImmutableEntity{ID: 191}, Code: "A19 - 1", Building: "A19", Floor: intPtr(1), Purpose: "DISPLAY", IsActive: true, IsFulfillmentSource: true},
			{ImmutableEntity: kernel.ImmutableEntity{ID: 201}, Code: "A20 - 1", Building: "A20", Floor: intPtr(1), Purpose: "DISPLAY", IsActive: true, IsFulfillmentSource: true},
			{ImmutableEntity: kernel.ImmutableEntity{ID: 202}, Code: "A20 - 2", Building: "A20", Floor: intPtr(2), Purpose: "DISPLAY", IsActive: true, IsFulfillmentSource: true},
			{ImmutableEntity: kernel.ImmutableEntity{ID: 212}, Code: "A21 - 2", Building: "A21", Floor: intPtr(2), Purpose: "DISPLAY", IsActive: true, IsFulfillmentSource: true},
			{ImmutableEntity: kernel.ImmutableEntity{ID: 121}, Code: "A12 - 1", Building: "A12", Floor: intPtr(1), Purpose: "WAREHOUSE", IsActive: true, IsFulfillmentSource: false},
		},
		stocks: []domain.ProductLocationStock{
			// SKU-1 (Tier 1 SLOTTED in A21-2, 0 Display, 50 in A12 storage)
			{ProductID: 1, LocationID: 121, AvailableQuantity: 50},
			// SKU-2 (Tier 2 INFERRED live Display in A20-1 = 4 pcs, 50 in A12 storage)
			{ProductID: 2, LocationID: 201, AvailableQuantity: 4},
			{ProductID: 2, LocationID: 121, AvailableQuantity: 50},
			// SKU-3 (Tier 3 INFERRED zero-balance history in A20-2 newer than A19-1, 50 in A12 storage)
			{ProductID: 3, LocationID: 121, AvailableQuantity: 50},
			// SKU-4 (Tier 5 UNASSIGNED: no Display slot, no Display stock, no Display history)
			{ProductID: 4, LocationID: 121, AvailableQuantity: 50},
		},
		displayHistory: []domain.ProductDisplayHistory{
			{ProductID: 3, LocationID: 191, Quantity: 0, ReservedQuantity: 0, UpdatedAt: now.Add(-5 * time.Hour)},
			{ProductID: 3, LocationID: 202, Quantity: 0, ReservedQuantity: 0, UpdatedAt: now.Add(-1 * time.Hour)},
		},
	}

	slotRepo := &replMockSlotRepo{
		slots: []domain.ProductLocationSlot{
			{ProductID: 1, LocationID: 212, Room: "R.VALVE", Rack: "V-02", FormattedCoordinate: "R.VALVE - V-02", IsPrimary: true},
		},
	}

	trxRepo := &replMockTrxRepo{
		heldTxs: []domain.StockTransaction{
			// SKU-1 split across legacy AssignedBuilding="A12" and "" -> MUST unify into 1 row!
			{
				ID: 1, TransactionNo: "TRX-1A", AssignedBuilding: "A12", Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-6 * time.Hour),
				Movements: []*domain.TransactionMovement{{ID: 11, TransactionID: 1, ProductID: 1, TargetQuantity: 10}},
			},
			{
				ID: 2, TransactionNo: "TRX-1B", AssignedBuilding: "", Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-5 * time.Hour),
				Movements: []*domain.TransactionMovement{{ID: 12, TransactionID: 2, ProductID: 1, TargetQuantity: 5}},
			},
			{
				ID: 3, TransactionNo: "TRX-2", AssignedBuilding: "A12", Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-4 * time.Hour),
				Movements: []*domain.TransactionMovement{{ID: 13, TransactionID: 3, ProductID: 2, TargetQuantity: 10}},
			},
			{
				ID: 4, TransactionNo: "TRX-3", AssignedBuilding: "", Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-3 * time.Hour),
				Movements: []*domain.TransactionMovement{{ID: 14, TransactionID: 4, ProductID: 3, TargetQuantity: 8}},
			},
			{
				ID: 5, TransactionNo: "TRX-4", AssignedBuilding: "A12", Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-2 * time.Hour),
				Movements: []*domain.TransactionMovement{{ID: 15, TransactionID: 5, ProductID: 4, TargetQuantity: 6}},
			},
		},
	}

	productRepo := &replMockProductRepo{
		products: map[int]catalog_domain.Product{
			1: {BaseEntity: kernel.BaseEntity{ID: 1}, SKU: "SKU-SLOTTED", Name: "Slotted Valve"},
			2: {BaseEntity: kernel.BaseEntity{ID: 2}, SKU: "SKU-LIVE", Name: "Live Display Fitting"},
			3: {BaseEntity: kernel.BaseEntity{ID: 3}, SKU: "SKU-HIST", Name: "Sold-Out Historical SKU"},
			4: {BaseEntity: kernel.BaseEntity{ID: 4}, SKU: "SKU-NEW", Name: "Unslotted New SKU"},
		},
	}

	svc := usecase.NewReplenishmentService(&mockTxManager{}, trxRepo, locRepo, &replMockStockRepo{}, slotRepo, productRepo, nil, nil)

	res, err := svc.GetQueue(ctx, inventory_dto.ReplenishmentQueueFilter{Tab: domain.ReplenishmentTabReady})
	if err != nil {
		t.Fatalf("GetQueue failed: %v", err)
	}
	if len(res.Items) != 4 {
		t.Fatalf("expected 4 unified ready SKUs, got %d", len(res.Items))
	}

	// TargetBuildings must list named Display buildings ASC and UNASSIGNED last
	wantBuildings := []string{"A20", "A21", "UNASSIGNED"}
	if len(res.TargetBuildings) != len(wantBuildings) {
		t.Fatalf("TargetBuildings mismatch: got %v, want %v", res.TargetBuildings, wantBuildings)
	}
	for i := range wantBuildings {
		if res.TargetBuildings[i] != wantBuildings[i] {
			t.Fatalf("TargetBuildings[%d] mismatch: got %q, want %q", i, res.TargetBuildings[i], wantBuildings[i])
		}
	}

	bySKU := make(map[string]domain.ReplenishmentSKUItem, len(res.Items))
	for _, it := range res.Items {
		bySKU[it.SKU] = it
	}

	// Tier 1: SLOTTED in A21-2, unified 2 orders (10+5=15)
	s1 := bySKU["SKU-SLOTTED"]
	if s1.Key != "1" || s1.TotalHeldQty != 15 || s1.DeficitQty != 15 || s1.AffectedOrderCount != 2 ||
		s1.TargetWarehouse != "A21" || s1.HomeDisplayConfidence != domain.HomeDisplayConfidenceSlotted ||
		s1.RecommendedDisplayLocationID == nil || *s1.RecommendedDisplayLocationID != 212 || !s1.DisplayTargets[0].IsSlotted {
		t.Fatalf("unexpected Tier 1 SLOTTED item: %+v", s1)
	}

	// Tier 2: INFERRED from live Display stock in A20-1
	s2 := bySKU["SKU-LIVE"]
	if s2.TargetWarehouse != "A20" || s2.HomeDisplayConfidence != domain.HomeDisplayConfidenceInferred ||
		s2.RecommendedDisplayLocationID == nil || *s2.RecommendedDisplayLocationID != 201 {
		t.Fatalf("unexpected Tier 2 INFERRED live item: %+v", s2)
	}

	// Tier 3: INFERRED from most recent zero-balance history row (A20-2 over A19-1)
	s3 := bySKU["SKU-HIST"]
	if s3.TargetWarehouse != "A20" || s3.HomeDisplayConfidence != domain.HomeDisplayConfidenceInferred ||
		s3.RecommendedDisplayLocationID == nil || *s3.RecommendedDisplayLocationID != 202 {
		t.Fatalf("unexpected Tier 3 INFERRED history item: %+v", s3)
	}

	// Tier 5: UNASSIGNED -> RecommendedDisplayLocationID MUST be nil
	s4 := bySKU["SKU-NEW"]
	if s4.TargetWarehouse != domain.ReplenishmentUnassignedWarehouse ||
		s4.HomeDisplayConfidence != domain.HomeDisplayConfidenceUnassigned ||
		s4.RecommendedDisplayLocationID != nil {
		t.Fatalf("unexpected Tier 5 UNASSIGNED item: %+v", s4)
	}

	// Destination building filter (Building="A20") returns SKU-LIVE and SKU-HIST
	a20Res, err := svc.GetQueue(ctx, inventory_dto.ReplenishmentQueueFilter{Tab: domain.ReplenishmentTabReady, Building: "A20"})
	if err != nil {
		t.Fatalf("GetQueue Building=A20 failed: %v", err)
	}
	if len(a20Res.Items) != 2 {
		t.Fatalf("expected 2 items for Building=A20, got %+v", a20Res.Items)
	}
}

func TestReplenishmentService_ExecuteTransfer_GlobalFIFOCrossLegacyBuildingAndInlineSlotOnTouch(t *testing.T) {
	ctx := context.Background()
	now := time.Date(2026, 12, 8, 9, 0, 0, 0, time.UTC)

	locRepo := &replMockLocRepo{
		locations: []domain.Location{
			{ImmutableEntity: kernel.ImmutableEntity{ID: 121}, Code: "A12 - 2", Building: "A12", Floor: intPtr(2), Purpose: "WAREHOUSE", IsActive: true, IsFulfillmentSource: false},
			{ImmutableEntity: kernel.ImmutableEntity{ID: 201}, Code: "A20 - 1", Building: "A20", Floor: intPtr(1), Purpose: "DISPLAY", IsActive: true, IsFulfillmentSource: true},
		},
		stocks: []domain.ProductLocationStock{
			// Post-transfer available Display stock = 15 pcs
			{ProductID: 10, LocationID: 201, AvailableQuantity: 15},
		},
	}
	stockRepo := &replMockStockRepo{
		balances: map[[2]int]*domain.StockLocation{
			{10, 121}: {ProductID: 10, LocationID: 121, Quantity: 50, ReservedQuantity: 0},
		},
	}
	slotRepo := &replMockSlotRepo{}
	trxRepo := &replMockTrxRepo{
		heldTxs: []domain.StockTransaction{
			{
				ID: 1, TransactionNo: "TRX-LEGACY-A12", AssignedBuilding: "A12", Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-4 * time.Hour),
				Movements: []*domain.TransactionMovement{{ID: 101, TransactionID: 1, ProductID: 10, TargetQuantity: 10}},
			},
			{
				ID: 2, TransactionNo: "TRX-GLOBAL-EMPTY", AssignedBuilding: "", Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-1 * time.Hour),
				Movements: []*domain.TransactionMovement{{ID: 102, TransactionID: 2, ProductID: 10, TargetQuantity: 5}},
			},
		},
	}
	productRepo := &replMockProductRepo{
		products: map[int]catalog_domain.Product{
			10: {BaseEntity: kernel.BaseEntity{ID: 10}, SKU: "PP0003549"},
		},
	}

	svc := usecase.NewReplenishmentService(&mockTxManager{}, trxRepo, locRepo, stockRepo, slotRepo, productRepo, nil, nil)

	// Guard: partial inline slot payload (Room without Rack) is rejected before mutating stock
	if _, err := svc.ExecuteTransfer(ctx, 7, inventory_dto.ReplenishmentTransferRequest{
		ProductID:      10,
		FromLocationID: 121,
		ToLocationID:   201,
		Quantity:       15,
		SlotRoom:       "R.VALVE",
	}); !errors.Is(err, domain.ErrSlotRackRequired) {
		t.Fatalf("expected ErrSlotRackRequired for partial inline slot, got %v", err)
	}

	tier := "T2"
	res, err := svc.ExecuteTransfer(ctx, 7, inventory_dto.ReplenishmentTransferRequest{
		ProductID:      10,
		FromLocationID: 121,
		ToLocationID:   201,
		Quantity:       15,
		SlotRoom:       "R.VALVE",
		SlotRack:       "V-01",
		SlotTier:       &tier,
	})
	if err != nil {
		t.Fatalf("ExecuteTransfer failed: %v", err)
	}

	// Both legacy A12 and empty/GLOBAL orders release in global FIFO order
	if res.TargetWarehouse != "A20" || res.ReleasedOrderCount != 2 || res.RemainingHeldCount != 0 {
		t.Fatalf("expected TargetWarehouse=A20 and 2 orders released globally, got %+v", res)
	}
	if res.ReleasedOrders[0] != "TRX-LEGACY-A12" || res.ReleasedOrders[1] != "TRX-GLOBAL-EMPTY" {
		t.Fatalf("expected strict FIFO release order across legacy buildings, got %+v", res.ReleasedOrders)
	}

	// Inline Slot-on-Touch persisted primary slot and INITIAL_ASSIGN audit log
	if len(slotRepo.slots) != 1 || slotRepo.slots[0].LocationID != 201 || !slotRepo.slots[0].IsPrimary || slotRepo.slots[0].FormattedCoordinate != "R.VALVE - V-01 - T2" {
		t.Fatalf("expected 1 primary slot R.VALVE - V-01 - T2 on loc 201, got %+v", slotRepo.slots)
	}
	if len(slotRepo.logs) != 1 || slotRepo.logs[0].Action != domain.SlotActionInitialAssign {
		t.Fatalf("expected 1 INITIAL_ASSIGN slot log, got %+v", slotRepo.logs)
	}
}

func TestReplenishmentService_ReconcileAnomalies_AnySKUMatchByHomeDisplayBuilding(t *testing.T) {
	ctx := context.Background()
	now := time.Now()

	locRepo := &replMockLocRepo{
		locations: []domain.Location{
			{ImmutableEntity: kernel.ImmutableEntity{ID: 191}, Code: "A19 - 1", Building: "A19", Purpose: "DISPLAY", IsActive: true, IsFulfillmentSource: true},
			{ImmutableEntity: kernel.ImmutableEntity{ID: 201}, Code: "A20 - 1", Building: "A20", Purpose: "DISPLAY", IsActive: true, IsFulfillmentSource: true},
		},
		stocks: []domain.ProductLocationStock{
			{ProductID: 1, LocationID: 191, AvailableQuantity: 20}, // SKU-A in A19
			{ProductID: 2, LocationID: 201, AvailableQuantity: 20}, // SKU-B in A20
			{ProductID: 3, LocationID: 201, AvailableQuantity: 20}, // SKU-C in A20
		},
	}

	trxRepo := &replMockTrxRepo{
		heldTxs: []domain.StockTransaction{
			// Cross-building order (SKU-A in A19 + SKU-B in A20) -> matches TargetWarehouse="A19" (any-SKU match)
			{
				ID: 1, TransactionNo: "TRX-CROSS", AssignedBuilding: "", Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-2 * time.Hour),
				Movements: []*domain.TransactionMovement{
					{ID: 11, TransactionID: 1, ProductID: 1, TargetQuantity: 3},
					{ID: 12, TransactionID: 1, ProductID: 2, TargetQuantity: 2},
				},
			},
			// A20-only order -> untouched when reconciling TargetWarehouse="A19"
			{
				ID: 2, TransactionNo: "TRX-A20-ONLY", AssignedBuilding: "", Status: domain.TransactionStatusHoldReplenishment, CreatedAt: now.Add(-1 * time.Hour),
				Movements: []*domain.TransactionMovement{
					{ID: 21, TransactionID: 2, ProductID: 3, TargetQuantity: 4},
				},
			},
		},
	}

	productRepo := &replMockProductRepo{
		products: map[int]catalog_domain.Product{
			1: {BaseEntity: kernel.BaseEntity{ID: 1}, SKU: "SKU-A"},
			2: {BaseEntity: kernel.BaseEntity{ID: 2}, SKU: "SKU-B"},
			3: {BaseEntity: kernel.BaseEntity{ID: 3}, SKU: "SKU-C"},
		},
	}

	svc := usecase.NewReplenishmentService(&mockTxManager{}, trxRepo, locRepo, &replMockStockRepo{}, nil, productRepo, nil, nil)

	res, err := svc.ReconcileAnomalies(ctx, inventory_dto.ReplenishmentReconcileRequest{TargetWarehouse: "A19"})
	if err != nil {
		t.Fatalf("ReconcileAnomalies TargetWarehouse=A19 failed: %v", err)
	}
	if res.ReleasedOrderCount != 1 || res.ReleasedOrders[0] != "TRX-CROSS" || res.RemainingHeldCount != 0 {
		t.Fatalf("expected only TRX-CROSS released for A19 filter, got %+v", res)
	}
	if trxRepo.heldTxs[1].Status != domain.TransactionStatusHoldReplenishment {
		t.Fatalf("expected TRX-A20-ONLY to remain held, got status=%s", trxRepo.heldTxs[1].Status)
	}
}
