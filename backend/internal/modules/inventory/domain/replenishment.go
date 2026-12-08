package domain

import "time"

// Replenishment tab classifications returned by the SKU-centric replenishment queue.
const (
	ReplenishmentTabReady    = "ready"
	ReplenishmentTabShortage = "shortage"
	ReplenishmentTabAnomaly  = "anomaly"
	ReplenishmentTabBlocked  = "blocked"
)

// Home display resolution confidence levels for unified multi-building display routing.
const (
	HomeDisplayConfidenceSlotted     = "SLOTTED"
	HomeDisplayConfidenceInferred    = "INFERRED"
	HomeDisplayConfidenceZoneDefault = "ZONE_DEFAULT"
	HomeDisplayConfidenceUnassigned  = "UNASSIGNED"
)

// ReplenishmentUnassignedWarehouse identifies a SKU with no resolved home Display building.
const ReplenishmentUnassignedWarehouse = "UNASSIGNED"

// SuggestedReplenishmentSource represents a storage rack with available stock for manual replenishment.
type SuggestedReplenishmentSource struct {
	LocationID        int    `json:"location_id"`
	LocationCode      string `json:"location_code"`
	Building          string `json:"building"`
	Purpose           string `json:"purpose"`
	AvailableQuantity int    `json:"available_quantity"`
}

// ReplenishmentDeficit details a single product deficit requiring manual movement from STORAGE to DISPLAY.
type ReplenishmentDeficit struct {
	ProductID                uint                           `json:"product_id"`
	SKU                      string                         `json:"sku,omitempty"`
	ProductName              string                         `json:"product_name,omitempty"`
	TargetQuantity           int                            `json:"target_quantity"`
	DisplayAvailableQuantity int                            `json:"display_available_quantity"`
	DeficitQuantity          int                            `json:"deficit_quantity"`
	SuggestedSources         []SuggestedReplenishmentSource `json:"suggested_sources"`
}

// OnHoldFulfillmentSummary summarizes a held transaction with its deficit details for legacy consumers.
type OnHoldFulfillmentSummary struct {
	TransactionID    uint                   `json:"transaction_id"`
	TransactionNo    string                 `json:"transaction_no"`
	ReferenceType    string                 `json:"reference_type"`
	ReferenceID      string                 `json:"reference_id"`
	AssignedBuilding string                 `json:"assigned_building"`
	Status           string                 `json:"status"`
	Notes            *string                `json:"notes,omitempty"`
	CreatedAt        string                 `json:"created_at"`
	Deficits         []ReplenishmentDeficit `json:"deficits"`
}

// ReplenishmentLocationOption describes a live storage source or display target location with optional slotting coordinate.
type ReplenishmentLocationOption struct {
	LocationID        int    `json:"location_id"`
	LocationCode      string `json:"location_code"`
	LocationName      string `json:"location_name,omitempty"`
	Building          string `json:"building"`
	Floor             *int   `json:"floor"`
	Purpose           string `json:"purpose"`
	AvailableQuantity int        `json:"available_quantity"`
	PrimaryCoordinate string     `json:"primary_coordinate,omitempty"`
	IsSlotted         bool       `json:"is_slotted"`
	LastUpdatedAt     *time.Time `json:"-"`
}

// AffectedOrderSummary describes one held order contributing demand to an aggregated replenishment SKU row.
type AffectedOrderSummary struct {
	TransactionID       uint     `json:"transaction_id"`
	TransactionNo       string   `json:"transaction_no"`
	ReferenceType       string   `json:"reference_type"`
	ReferenceID         string   `json:"reference_id"`
	Qty                 int      `json:"qty"`
	Status              string   `json:"status"`
	CreatedAt           string   `json:"created_at"`
	Deadline            string   `json:"deadline"`
	IsReleasable        bool     `json:"is_releasable"`
	IsBlockedByOtherSKU bool     `json:"is_blocked_by_other_sku"`
	BlockingSKUs        []string `json:"blocking_skus,omitempty"`
}

// BlockingSKUDetail summarizes the live replenishment state of a sibling SKU blocking held orders.
type BlockingSKUDetail struct {
	SKU             string `json:"sku"`
	Status          string `json:"status"` // ready, shortage, anomaly, blocked
	DeficitQty      int    `json:"deficit_qty"`
	TotalStorageQty int    `json:"total_storage_qty"`
}

// ReplenishmentSKUItem represents an aggregated held-order demand row grouped by (product_id, target_warehouse).
type ReplenishmentSKUItem struct {
	Key                  string                        `json:"key"`
	ProductID            uint                          `json:"product_id"`
	SKU                  string                        `json:"sku"`
	ProductName          string                        `json:"product_name"`
	TargetWarehouse              string                        `json:"target_warehouse"`
	HomeDisplayConfidence        string                        `json:"home_display_confidence,omitempty"`
	RecommendedDisplayLocationID *int                          `json:"recommended_display_location_id,omitempty"`
	TotalHeldQty                 int                           `json:"total_held_qty"`
	DisplayAvailableQty  int                           `json:"display_available_qty"`
	DeficitQty           int                           `json:"deficit_qty"`
	TotalStorageQty      int                           `json:"total_storage_qty"`
	Status               string                        `json:"status"` // ready, shortage, anomaly, blocked
	IsPartial            bool                          `json:"is_partial"`
	IsBlockedOnly        bool                          `json:"is_blocked_only"`
	AffectedOrderCount   int                           `json:"affected_order_count"`
	ReleasableOrderCount int                           `json:"releasable_order_count"`
	BlockedOrderCount    int                           `json:"blocked_order_count"`
	BlockingSKUs         []string                      `json:"blocking_skus,omitempty"`
	BlockingSKUDetails   []BlockingSKUDetail           `json:"blocking_sku_details,omitempty"`
	EarliestCreatedAt    string                        `json:"earliest_created_at"`
	EarliestDeadline     string                        `json:"earliest_deadline"`
	AffectedOrders       []AffectedOrderSummary        `json:"affected_orders"`
	StorageSources       []ReplenishmentLocationOption `json:"storage_sources"`
	DisplayTargets       []ReplenishmentLocationOption `json:"display_targets"`
}

// ReplenishmentTabCounts summarizes item counts across operational tabs after non-tab filters.
type ReplenishmentTabCounts struct {
	Ready            int `json:"ready"`
	Shortage         int `json:"shortage"`
	Anomaly          int `json:"anomaly"`
	Blocked          int `json:"blocked"`
	ActionableSKUs   int `json:"actionable_skus"`
	ActionableOrders int `json:"actionable_orders"`
}

// ReplenishmentSourceFacet identifies a distinct storage building/floor option for operator cart batching.
type ReplenishmentSourceFacet struct {
	Key      string `json:"key"`
	Building string `json:"building"`
	Floor    *int   `json:"floor"`
	Label    string `json:"label"`
}

// ReplenishmentQueueResult holds the classified SKU-centric replenishment rows, tab counts, and filter facets.
type ReplenishmentQueueResult struct {
	Items           []ReplenishmentSKUItem     `json:"items"`
	Counts          ReplenishmentTabCounts     `json:"counts"`
	TargetBuildings []string                   `json:"target_buildings"`
	SourceFloors    []ReplenishmentSourceFacet `json:"source_floors"`
}

// ReconcileBlockedOrderReason explains why a held order remained on hold due to missing SKUs.
type ReconcileBlockedOrderReason struct {
	TransactionID uint     `json:"transaction_id"`
	TransactionNo string   `json:"transaction_no"`
	ReferenceID   string   `json:"reference_id"`
	BlockingSKUs  []string `json:"blocking_skus"`
	Reason        string   `json:"reason"`
}

// ReplenishmentTransferResult reports the outcome of a single-step direct transfer and FIFO/SLA auto-release.
type ReplenishmentTransferResult struct {
	ProductID                int      `json:"product_id"`
	SKU                      string   `json:"sku"`
	MovedQty                 int      `json:"moved_qty"`
	TargetWarehouse          string   `json:"target_warehouse"`
	FromLocationCode         string   `json:"from_location_code"`
	ToLocationCode           string   `json:"to_location_code"`
	ReleasedOrderCount       int      `json:"released_order_count"`
	SkippedBlockedOrderCount int      `json:"skipped_blocked_order_count,omitempty"`
	RemainingHeldCount       int      `json:"remaining_held_count"`
	ReleasedOrders           []string `json:"released_orders"`
	BlockingSKUs             []string `json:"blocking_skus,omitempty"`
}

// ReplenishmentReconcileResult reports the outcome of reconciling zero-deficit held orders with whole-order validation.
type ReplenishmentReconcileResult struct {
	ReleasedOrderCount       int                           `json:"released_order_count"`
	SkippedBlockedOrderCount int                           `json:"skipped_blocked_order_count"`
	RemainingHeldCount       int                           `json:"remaining_held_count"`
	ReleasedOrders           []string                      `json:"released_orders"`
	BlockingSKUs             []string                      `json:"blocking_skus,omitempty"`
	BlockedReasons           []ReconcileBlockedOrderReason `json:"blocked_reasons,omitempty"`
}
