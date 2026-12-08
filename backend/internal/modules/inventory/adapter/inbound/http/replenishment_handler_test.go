package http_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	inventory_http "github.com/dps-wmhris/backend/internal/modules/inventory/adapter/inbound/http"
	inventory_dto "github.com/dps-wmhris/backend/internal/modules/inventory/application/dto"
	"github.com/dps-wmhris/backend/internal/modules/inventory/domain"
	inventory_port "github.com/dps-wmhris/backend/internal/modules/inventory/port"
	"github.com/gin-gonic/gin"
)

type stubReplenishmentUC struct {
	inventory_port.ReplenishmentUseCase
	lastFilter    inventory_dto.ReplenishmentQueueFilter
	lastTransfer  inventory_dto.ReplenishmentTransferRequest
	lastUserID    int
	lastReconcile inventory_dto.ReplenishmentReconcileRequest
}

func (s *stubReplenishmentUC) GetQueue(_ context.Context, filter inventory_dto.ReplenishmentQueueFilter) (*domain.ReplenishmentQueueResult, error) {
	s.lastFilter = filter
	return &domain.ReplenishmentQueueResult{
		Items:           []domain.ReplenishmentSKUItem{},
		Counts:          domain.ReplenishmentTabCounts{Ready: 2, Shortage: 1, ActionableSKUs: 3},
		TargetBuildings: []string{"A12"},
		SourceFloors:    []domain.ReplenishmentSourceFacet{},
	}, nil
}

func (s *stubReplenishmentUC) ExecuteTransfer(_ context.Context, userID int, req inventory_dto.ReplenishmentTransferRequest) (*domain.ReplenishmentTransferResult, error) {
	s.lastUserID = userID
	s.lastTransfer = req
	return &domain.ReplenishmentTransferResult{
		ProductID:          req.ProductID,
		SKU:                "SKU-01",
		MovedQty:           req.Quantity,
		TargetWarehouse:    req.TargetWarehouse,
		FromLocationCode:   "DUTA-4",
		ToLocationCode:     "A12-DSP",
		ReleasedOrderCount: 3,
		RemainingHeldCount: 0,
		ReleasedOrders:     []string{"TRX-1", "TRX-2", "TRX-3"},
	}, nil
}

func (s *stubReplenishmentUC) ReconcileAnomalies(_ context.Context, req inventory_dto.ReplenishmentReconcileRequest) (*domain.ReplenishmentReconcileResult, error) {
	s.lastReconcile = req
	return &domain.ReplenishmentReconcileResult{
		ReleasedOrderCount:       1,
		SkippedBlockedOrderCount: 2,
		RemainingHeldCount:       2,
		ReleasedOrders:           []string{"TRX-ANOM"},
		BlockingSKUs:             []string{"LPT0001"},
	}, nil
}

func TestReplenishmentHandler_AuthValidationAndContracts(t *testing.T) {
	gin.SetMode(gin.TestMode)
	uc := &stubReplenishmentUC{}
	h := inventory_http.NewReplenishmentHandler(uc)

	// 1. Unauthenticated mutations return 401
	rUnauth := gin.New()
	rUnauth.POST("/wms/replenishment/transfer", h.ExecuteTransfer)
	rUnauth.POST("/wms/replenishment/reconcile", h.ReconcileAnomalies)

	for _, path := range []string{"/wms/replenishment/transfer", "/wms/replenishment/reconcile"} {
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, path, bytes.NewBufferString(`{}`))
		req.Header.Set("Content-Type", "application/json")
		rUnauth.ServeHTTP(w, req)
		if w.Code != http.StatusUnauthorized {
			t.Fatalf("POST %s: expected 401, got %d", path, w.Code)
		}
	}

	// 2. Authenticated queue, transfer, and reconcile
	rAuth := gin.New()
	rAuth.Use(func(c *gin.Context) {
		c.Set("user_id", 19)
		c.Next()
	})
	rAuth.GET("/wms/replenishment/queue", h.GetQueue)
	rAuth.POST("/wms/replenishment/transfer", h.ExecuteTransfer)
	rAuth.POST("/wms/replenishment/reconcile", h.ReconcileAnomalies)

	// Queue query binding
	w := httptest.NewRecorder()
	rAuth.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/wms/replenishment/queue?tab=ready&building=A12&source_floor=DUTA|4&search=INV", nil))
	if w.Code != http.StatusOK || uc.lastFilter.Tab != "ready" || uc.lastFilter.Building != "A12" || uc.lastFilter.SourceFloor != "DUTA|4" || uc.lastFilter.Search != "INV" {
		t.Fatalf("unexpected queue response/filter: code=%d filter=%+v", w.Code, uc.lastFilter)
	}

	// Transfer validation failure (qty=0)
	w = httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/wms/replenishment/transfer", bytes.NewBufferString(`{"product_id":10,"from_location_id":2,"to_location_id":1,"quantity":0}`))
	req.Header.Set("Content-Type", "application/json")
	rAuth.ServeHTTP(w, req)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on quantity=0, got %d", w.Code)
	}

	// Transfer valid payload with optional inline Slot-on-Touch -> 200
	w = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/wms/replenishment/transfer", bytes.NewBufferString(`{"product_id":10,"from_location_id":2,"to_location_id":1,"quantity":20,"target_warehouse":"A20","slot_room":"R.VALVE","slot_rack":"V-01","slot_tier":"T2"}`))
	req.Header.Set("Content-Type", "application/json")
	rAuth.ServeHTTP(w, req)
	if w.Code != http.StatusOK || uc.lastUserID != 19 || uc.lastTransfer.Quantity != 20 || uc.lastTransfer.SlotRoom != "R.VALVE" || uc.lastTransfer.SlotRack != "V-01" || uc.lastTransfer.SlotTier == nil || *uc.lastTransfer.SlotTier != "T2" {
		t.Fatalf("expected 200 on valid transfer with inline slot, got code=%d req=%+v body=%s", w.Code, uc.lastTransfer, w.Body.String())
	}
	var trResp struct {
		Success bool                             `json:"success"`
		Data    domain.ReplenishmentTransferResult `json:"data"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &trResp); err != nil || !trResp.Success || trResp.Data.ReleasedOrderCount != 3 {
		t.Fatalf("unexpected transfer JSON body: %s err=%v", w.Body.String(), err)
	}

	// Reconcile empty body -> 200 with skipped_blocked_order_count & blocking_skus
	w = httptest.NewRecorder()
	rAuth.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/wms/replenishment/reconcile", nil))
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 on reconcile, got %d body=%s", w.Code, w.Body.String())
	}
	var recResp struct {
		Success bool                               `json:"success"`
		Data    domain.ReplenishmentReconcileResult `json:"data"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &recResp); err != nil || recResp.Data.SkippedBlockedOrderCount != 2 || len(recResp.Data.BlockingSKUs) != 1 || recResp.Data.BlockingSKUs[0] != "LPT0001" {
		t.Fatalf("unexpected reconcile response payload: %s err=%v", w.Body.String(), err)
	}

	// Reconcile with chunked transfer encoding (ContentLength == -1) must still bind JSON body (never silently run global reconcile)
	w = httptest.NewRecorder()
	chunkedReq := httptest.NewRequest(http.MethodPost, "/wms/replenishment/reconcile", bytes.NewBufferString(`{"product_id":40,"target_warehouse":"A12"}`))
	chunkedReq.Header.Set("Content-Type", "application/json")
	chunkedReq.ContentLength = -1
	rAuth.ServeHTTP(w, chunkedReq)
	if w.Code != http.StatusOK || uc.lastReconcile.ProductID != 40 || uc.lastReconcile.TargetWarehouse != "A12" {
		t.Fatalf("expected chunked reconcile body parsed (product_id=40, target_warehouse=A12), got code=%d req=%+v", w.Code, uc.lastReconcile)
	}

	// Reconcile with negative product_id must be rejected with 400 (never silently run global reconcile)
	w = httptest.NewRecorder()
	negReq := httptest.NewRequest(http.MethodPost, "/wms/replenishment/reconcile", bytes.NewBufferString(`{"product_id":-1}`))
	negReq.Header.Set("Content-Type", "application/json")
	rAuth.ServeHTTP(w, negReq)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on negative product_id, got %d body=%s", w.Code, w.Body.String())
	}
}
