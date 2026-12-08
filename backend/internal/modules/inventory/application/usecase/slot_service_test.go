package usecase_test

import (
	"context"
	"sort"
	"testing"
	"time"

	catalog_domain "github.com/dps-wmhris/backend/internal/modules/catalog/domain"
	catalog_port "github.com/dps-wmhris/backend/internal/modules/catalog/port"
	inventory_dto "github.com/dps-wmhris/backend/internal/modules/inventory/application/dto"
	"github.com/dps-wmhris/backend/internal/modules/inventory/application/usecase"
	"github.com/dps-wmhris/backend/internal/modules/inventory/domain"
	inventory_port "github.com/dps-wmhris/backend/internal/modules/inventory/port"
	"github.com/dps-wmhris/backend/internal/shared/kernel"
)

type mockSlotTxManager struct{}

func (m *mockSlotTxManager) WithTransaction(ctx context.Context, fn func(ctx context.Context) error) error {
	return fn(ctx)
}

type mockSlotRepo struct {
	slots map[int]*domain.ProductLocationSlot
	logs  []domain.ProductLocationSlotLog
}

func newMockSlotRepo() *mockSlotRepo {
	return &mockSlotRepo{
		slots: make(map[int]*domain.ProductLocationSlot),
		logs:  make([]domain.ProductLocationSlotLog, 0),
	}
}

func (m *mockSlotRepo) GetSlots(ctx context.Context, productID int, locationID int) ([]domain.ProductLocationSlot, error) {
	var result []domain.ProductLocationSlot
	for _, s := range m.slots {
		if s.ProductID == productID && s.LocationID == locationID {
			result = append(result, *s)
		}
	}
	sort.SliceStable(result, func(i, j int) bool {
		if result[i].IsPrimary != result[j].IsPrimary {
			return result[i].IsPrimary
		}
		return result[i].ID < result[j].ID
	})
	return result, nil
}

func (m *mockSlotRepo) GetSlotByID(ctx context.Context, id int) (*domain.ProductLocationSlot, error) {
	if s, exists := m.slots[id]; exists {
		return s, nil
	}
	return nil, nil
}

func (m *mockSlotRepo) CreateSlot(ctx context.Context, slot *domain.ProductLocationSlot) error {
	slot.ID = len(m.slots) + 1
	m.slots[slot.ID] = slot
	return nil
}

func (m *mockSlotRepo) UpdateSlot(ctx context.Context, slot *domain.ProductLocationSlot) error {
	m.slots[slot.ID] = slot
	return nil
}

func (m *mockSlotRepo) DeleteSlot(ctx context.Context, id int) error {
	delete(m.slots, id)
	return nil
}

func (m *mockSlotRepo) SetPrimarySlot(ctx context.Context, productID int, locationID int, slotID int) error {
	for _, s := range m.slots {
		if s.ProductID == productID && s.LocationID == locationID {
			s.IsPrimary = (s.ID == slotID)
		}
	}
	return nil
}

func (m *mockSlotRepo) CreateSlotLog(ctx context.Context, log *domain.ProductLocationSlotLog) error {
	log.ID = len(m.logs) + 1
	m.logs = append(m.logs, *log)
	return nil
}

func (m *mockSlotRepo) GetSlotLogs(ctx context.Context, productID int, locationID int, limit int, offset int) ([]domain.ProductLocationSlotLog, int, error) {
	var result []domain.ProductLocationSlotLog
	for _, l := range m.logs {
		if l.ProductID == productID && l.LocationID == locationID {
			result = append(result, l)
		}
	}
	return result, len(result), nil
}

func (m *mockSlotRepo) GetSlotsByProductAndLocations(ctx context.Context, productID int, locationIDs []int) (map[int][]domain.ProductLocationSlot, error) {
	res := make(map[int][]domain.ProductLocationSlot)
	for _, s := range m.slots {
		if s.ProductID == productID {
			for _, locID := range locationIDs {
				if s.LocationID == locID {
					res[locID] = append(res[locID], *s)
				}
			}
		}
	}
	return res, nil
}

func (m *mockSlotRepo) GetSlotsByProducts(ctx context.Context, productIDs []int) ([]domain.ProductLocationSlot, error) {
	wanted := make(map[int]bool, len(productIDs))
	for _, pid := range productIDs {
		wanted[pid] = true
	}
	res := make([]domain.ProductLocationSlot, 0)
	for _, s := range m.slots {
		if wanted[s.ProductID] {
			res = append(res, *s)
		}
	}
	return res, nil
}

type mockSlotTrxRepo struct {
	inventory_port.StockTransactionRepository
	trxs map[string]*domain.StockTransaction
}

func (m *mockSlotTrxRepo) GetByID(ctx context.Context, id uint) (*domain.StockTransaction, error) {
	for _, t := range m.trxs {
		if t.ID == id {
			return t, nil
		}
	}
	return nil, nil
}

func (m *mockSlotTrxRepo) GetByReference(ctx context.Context, refType string, refID string) (*domain.StockTransaction, error) {
	if t, exists := m.trxs[refID]; exists {
		return t, nil
	}
	return nil, nil
}

type mockSlotLocRepo struct {
	inventory_port.LocationRepository
	locations          map[int]*domain.Location
	physicalStockByPID map[int][]domain.AvailableLocationStock
}

func (m *mockSlotLocRepo) FindAll(ctx context.Context) ([]domain.Location, error) {
	out := make([]domain.Location, 0, len(m.locations))
	for _, loc := range m.locations {
		if loc != nil {
			out = append(out, *loc)
		}
	}
	return out, nil
}

func (m *mockSlotLocRepo) FindByID(ctx context.Context, id int) (*domain.Location, error) {
	if loc, ok := m.locations[id]; ok {
		return loc, nil
	}
	return nil, nil
}

func (m *mockSlotLocRepo) FindAvailableStockLocations(ctx context.Context, productID int, purpose string, building string) ([]domain.AvailableLocationStock, error) {
	return []domain.AvailableLocationStock{
		{LocationID: 10, AvailableQuantity: 50},
	}, nil
}

func (m *mockSlotLocRepo) FindFulfillmentSourceStock(ctx context.Context, productID int) ([]domain.AvailableLocationStock, error) {
	return []domain.AvailableLocationStock{
		{LocationID: 10, AvailableQuantity: 50},
	}, nil
}

func (m *mockSlotLocRepo) FindFulfillmentSourcePhysicalStock(ctx context.Context, productID int) ([]domain.AvailableLocationStock, error) {
	if m.physicalStockByPID != nil {
		return m.physicalStockByPID[productID], nil
	}
	return []domain.AvailableLocationStock{
		{LocationID: 10, AvailableQuantity: 50},
	}, nil
}

type mockSlotProductRepo struct {
	catalog_port.ProductRepository
	products map[int]*catalog_domain.Product
}

func (m *mockSlotProductRepo) FindByID(ctx context.Context, id int) (*catalog_domain.Product, error) {
	if p, ok := m.products[id]; ok {
		return p, nil
	}
	return nil, nil
}

func (m *mockSlotProductRepo) GetByIDs(ctx context.Context, ids []int) ([]catalog_domain.Product, error) {
	out := make([]catalog_domain.Product, 0, len(ids))
	for _, id := range ids {
		if p, ok := m.products[id]; ok && p != nil {
			out = append(out, *p)
		}
	}
	return out, nil
}

func TestSlotService_MultiRack_AddDeletePrimary(t *testing.T) {
	txManager := &mockSlotTxManager{}
	slotRepo := newMockSlotRepo()
	trxRepo := &mockSlotTrxRepo{trxs: make(map[string]*domain.StockTransaction)}
	locRepo := &mockSlotLocRepo{locations: make(map[int]*domain.Location)}
	productRepo := &mockSlotProductRepo{products: make(map[int]*catalog_domain.Product)}

	svc := usecase.NewSlotUseCase(txManager, slotRepo, trxRepo, locRepo, productRepo)
	ctx := context.Background()
	tier1 := "T3"

	// 1. Initial Assignment: 1st Rack
	req1 := inventory_dto.UpsertSlotRequest{
		ProductID:  101,
		LocationID: 10,
		Room:       "R.UTAMA",
		Rack:       "B-02",
		Tier:       &tier1,
	}

	res1, err := svc.AddSlot(ctx, 1, req1)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if res1.FormattedCoordinate != "R.UTAMA - B-02 - T3" {
		t.Errorf("expected 'R.UTAMA - B-02 - T3', got '%s'", res1.FormattedCoordinate)
	}
	if !res1.IsPrimary {
		t.Errorf("first slot should be primary")
	}
	if len(slotRepo.logs) != 1 || slotRepo.logs[0].Action != domain.SlotActionInitialAssign {
		t.Errorf("expected INITIAL_ASSIGN log")
	}

	// 2. Add 2nd Rack (Buffer/Secondary)
	tier2 := "T1"
	req2 := inventory_dto.UpsertSlotRequest{
		ProductID:  101,
		LocationID: 10,
		Room:       "R.BUFFER",
		Rack:       "C-05",
		Tier:       &tier2,
		IsPrimary:  false,
	}

	res2, err := svc.AddSlot(ctx, 1, req2)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if res2.FormattedCoordinate != "R.BUFFER - C-05 - T1" {
		t.Errorf("expected 'R.BUFFER - C-05 - T1', got '%s'", res2.FormattedCoordinate)
	}
	if res2.IsPrimary {
		t.Errorf("second slot should be secondary")
	}
	if len(slotRepo.logs) != 2 || slotRepo.logs[1].Action != domain.SlotActionAdded {
		t.Errorf("expected ADDED log")
	}

	// 3. GetSlots returns 2 slots
	allSlots, err := svc.GetSlots(ctx, 101, 10)
	if err != nil || len(allSlots) != 2 {
		t.Fatalf("expected 2 slots, got %d", len(allSlots))
	}

	// 4. Set 2nd Rack as Primary
	err = svc.SetPrimarySlot(ctx, 1, 101, 10, res2.ID)
	if err != nil {
		t.Fatalf("unexpected error setting primary: %v", err)
	}

	// 5. Delete 1st Rack
	err = svc.DeleteSlot(ctx, 1, res1.ID, nil)
	if err != nil {
		t.Fatalf("unexpected error deleting slot: %v", err)
	}
	remainingSlots, err := svc.GetSlots(ctx, 101, 10)
	if err != nil || len(remainingSlots) != 1 {
		t.Fatalf("expected 1 remaining slot, got %d", len(remainingSlots))
	}
	if remainingSlots[0].ID != res2.ID {
		t.Errorf("expected slot 2 to remain")
	}
}

func TestSlotService_GetPickingLocationsForKelja(t *testing.T) {
	txManager := &mockSlotTxManager{}
	slotRepo := newMockSlotRepo()
	trxRepo := &mockSlotTrxRepo{trxs: make(map[string]*domain.StockTransaction)}
	floor := 1
	locRepo := &mockSlotLocRepo{
		locations: map[int]*domain.Location{
			10: {ImmutableEntity: kernel.ImmutableEntity{ID: 10}, Code: "A12-1", Building: "A12", Floor: &floor},
		},
	}
	p101 := &catalog_domain.Product{
		SKU:  "SKU-SEPATU-42",
		Name: "Sepatu Running 42",
	}
	p101.ID = 101
	productRepo := &mockSlotProductRepo{
		products: map[int]*catalog_domain.Product{
			101: p101,
		},
	}

	orderCode := "ORD-202610-001"
	trxRepo.trxs[orderCode] = &domain.StockTransaction{
		ID:               1,
		TransactionNo:    "TRX-001",
		ReferenceID:      orderCode,
		ReferenceType:    "KELJA_FULFILLMENT",
		AssignedBuilding: "A12",
		Status:           domain.TransactionStatusReadyToPick,
		Movements: []*domain.TransactionMovement{
			{ID: 1, ProductID: 101, TargetQuantity: 2, Status: "PENDING", CreatedAt: time.Now()},
		},
	}

	svc := usecase.NewSlotUseCase(txManager, slotRepo, trxRepo, locRepo, productRepo)
	ctx := context.Background()

	// Assign primary and secondary slots
	tier := "T2"
	_, _ = svc.AddSlot(ctx, 1, inventory_dto.UpsertSlotRequest{
		ProductID:  101,
		LocationID: 10,
		Room:       "R.UTAMA",
		Rack:       "B-02",
		Tier:       &tier,
		IsPrimary:  true,
	})
	tierBuffer := "T1"
	_, _ = svc.AddSlot(ctx, 1, inventory_dto.UpsertSlotRequest{
		ProductID:  101,
		LocationID: 10,
		Room:       "R.CADANGAN",
		Rack:       "C-01",
		Tier:       &tierBuffer,
		IsPrimary:  false,
	})

	// Resolve picking locations
	resp, err := svc.GetPickingLocationsForKelja(ctx, orderCode)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(resp.Items) != 1 {
		t.Fatalf("expected 1 item, got %d", len(resp.Items))
	}
	item := resp.Items[0]
	if !item.Slotting.IsSlotted {
		t.Fatalf("expected item to be slotted")
	}
	if *item.Slotting.FormattedCoordinate != "R.UTAMA - B-02 - T2" {
		t.Errorf("expected 'R.UTAMA - B-02 - T2', got '%s'", *item.Slotting.FormattedCoordinate)
	}
	if len(item.Slotting.AllCoordinates) != 2 {
		t.Errorf("expected 2 coordinates in AllCoordinates, got %d", len(item.Slotting.AllCoordinates))
	}
	if item.Location.Code != "A12-1" {
		t.Errorf("expected location code 'A12-1', got '%s'", item.Location.Code)
	}
}

func TestSlotService_GetPickingLocationsForKelja_MultiBuildingPhysicalAndFullyReserved(t *testing.T) {
	txManager := &mockSlotTxManager{}
	slotRepo := newMockSlotRepo()
	trxRepo := &mockSlotTrxRepo{trxs: make(map[string]*domain.StockTransaction)}

	f1, f2 := 1, 2
	locRepo := &mockSlotLocRepo{
		locations: map[int]*domain.Location{
			191: {ImmutableEntity: kernel.ImmutableEntity{ID: 191}, Code: "A19 - 1", Building: "A19", Floor: &f1, Purpose: "DISPLAY", IsActive: true, IsFulfillmentSource: true},
			201: {ImmutableEntity: kernel.ImmutableEntity{ID: 201}, Code: "A20 - 1", Building: "A20", Floor: &f1, Purpose: "DISPLAY", IsActive: true, IsFulfillmentSource: true},
			202: {ImmutableEntity: kernel.ImmutableEntity{ID: 202}, Code: "A20 - 2", Building: "A20", Floor: &f2, Purpose: "DISPLAY", IsActive: true, IsFulfillmentSource: true},
			212: {ImmutableEntity: kernel.ImmutableEntity{ID: 212}, Code: "A21 - 2", Building: "A21", Floor: &f2, Purpose: "DISPLAY", IsActive: true, IsFulfillmentSource: true},
		},
		physicalStockByPID: map[int][]domain.AvailableLocationStock{
			// PID 201: only exists on A19-1 (simulates 100% reserved: available=0, physical=5)
			201: {{LocationID: 191, AvailableQuantity: 5}},
			// PID 202: unslotted A20-1 has 12 pcs, slotted A20-2 has 3 pcs -> slotted A20-2 must win
			202: {{LocationID: 201, AvailableQuantity: 12}, {LocationID: 202, AvailableQuantity: 3}},
			// PID 203: physical stock on A21-2
			203: {{LocationID: 212, AvailableQuantity: 8}},
			// PID 204: 0 physical stock anywhere, but slotted on A21-2 -> falls back to active slotted Display floor
			204: {},
		},
	}

	p201 := &catalog_domain.Product{SKU: "SKU-A19", Name: "Item A19"}
	p201.ID = 201
	p202 := &catalog_domain.Product{SKU: "SKU-A20", Name: "Item A20"}
	p202.ID = 202
	p203 := &catalog_domain.Product{SKU: "SKU-A21-Z", Name: "Item A21 Z"}
	p203.ID = 203
	p204 := &catalog_domain.Product{SKU: "SKU-A21-A", Name: "Item A21 Held"}
	p204.ID = 204
	productRepo := &mockSlotProductRepo{
		products: map[int]*catalog_domain.Product{
			201: p201,
			202: p202,
			203: p203,
			204: p204,
		},
	}

	// Movements intentionally added out-of-order (A21, A20, A19) with stale legacy AssignedBuilding="A12"
	orderCode := "ORD-MULTI-2026-01"
	trxRepo.trxs[orderCode] = &domain.StockTransaction{
		ID:               9,
		TransactionNo:    "TRX-MULTI-09",
		ReferenceID:      orderCode,
		ReferenceType:    "KELJA_FULFILLMENT",
		AssignedBuilding: "A12",
		Status:           domain.TransactionStatusReadyToPick,
		Movements: []*domain.TransactionMovement{
			{ID: 1, ProductID: 203, TargetQuantity: 2, Status: "PENDING", CreatedAt: time.Now()},
			{ID: 2, ProductID: 202, TargetQuantity: 1, Status: "PENDING", CreatedAt: time.Now()},
			{ID: 3, ProductID: 204, TargetQuantity: 1, Status: "PENDING", CreatedAt: time.Now()},
			{ID: 4, ProductID: 201, TargetQuantity: 5, Status: "PENDING", CreatedAt: time.Now()},
		},
	}

	svc := usecase.NewSlotUseCase(txManager, slotRepo, trxRepo, locRepo, productRepo)
	ctx := context.Background()

	t1, t2 := "T1", "T2"
	_, _ = svc.AddSlot(ctx, 1, inventory_dto.UpsertSlotRequest{ProductID: 201, LocationID: 191, Room: "R.A19", Rack: "A-01", Tier: &t1, IsPrimary: true})
	_, _ = svc.AddSlot(ctx, 1, inventory_dto.UpsertSlotRequest{ProductID: 202, LocationID: 202, Room: "R.A20", Rack: "B-02", Tier: &t2, IsPrimary: true})
	_, _ = svc.AddSlot(ctx, 1, inventory_dto.UpsertSlotRequest{ProductID: 203, LocationID: 212, Room: "R.A21", Rack: "Z-05", Tier: &t1, IsPrimary: true})
	_, _ = svc.AddSlot(ctx, 1, inventory_dto.UpsertSlotRequest{ProductID: 204, LocationID: 212, Room: "R.A21", Rack: "A-02", Tier: &t1, IsPrimary: true})

	resp, err := svc.GetPickingLocationsForKelja(ctx, orderCode)
	if err != nil {
		t.Fatalf("GetPickingLocationsForKelja failed: %v", err)
	}
	if len(resp.Items) != 4 {
		t.Fatalf("expected 4 items, got %d", len(resp.Items))
	}

	// Expect deterministic Building -> Floor -> Coordinate sweep:
	// 0: A19 - 1 (SKU-A19, fully reserved physical stock)
	// 1: A20 - 2 (SKU-A20, slotted A20-2 beats unslotted A20-1)
	// 2: A21 - 2 (SKU-A21-A, R.A21 - A-02 - T1, zero-stock slotted fallback)
	// 3: A21 - 2 (SKU-A21-Z, R.A21 - Z-05 - T1)
	wantOrder := []struct {
		sku   string
		code  string
		coord string
	}{
		{"SKU-A19", "A19 - 1", "R.A19 - A-01 - T1"},
		{"SKU-A20", "A20 - 2", "R.A20 - B-02 - T2"},
		{"SKU-A21-A", "A21 - 2", "R.A21 - A-02 - T1"},
		{"SKU-A21-Z", "A21 - 2", "R.A21 - Z-05 - T1"},
	}
	for i, w := range wantOrder {
		got := resp.Items[i]
		gotCoord := ""
		if got.Slotting.FormattedCoordinate != nil {
			gotCoord = *got.Slotting.FormattedCoordinate
		}
		if got.SKU != w.sku || got.Location.Code != w.code || gotCoord != w.coord {
			t.Fatalf("item[%d] mismatch: got (sku=%s code=%s coord=%s), want %+v", i, got.SKU, got.Location.Code, gotCoord, w)
		}
	}
}
