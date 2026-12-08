package domain

import (
	"time"

	"github.com/dps-wmhris/backend/internal/shared/kernel"
)

// Location represents a physical warehouse, display, or branch storage location row in the locations table.
type Location struct {
	kernel.ImmutableEntity
	kernel.SoftDeletable
	Code                string `db:"code" json:"code"`
	Building            string `db:"building" json:"building"`
	Floor               *int   `db:"floor" json:"floor"` // Pointer distinguishes ground floor (0) from NULL
	Name                string `db:"name" json:"name"`
	Purpose             string `db:"purpose" json:"purpose"`
	IsActive            bool   `db:"is_active" json:"is_active"`
	IsFulfillmentSource bool   `db:"is_fulfillment_source" json:"is_fulfillment_source"`
}

// AvailableLocationStock represents net available (unreserved) stock quantity at a single location.
type AvailableLocationStock struct {
	LocationID        int `db:"location_id" json:"location_id"`
	AvailableQuantity int `db:"available_quantity" json:"available_quantity"`
}

// ProductLocationStock represents net available stock for a (product_id, location_id) pair returned by batched queries.
type ProductLocationStock struct {
	ProductID         int `db:"product_id" json:"product_id"`
	LocationID        int `db:"location_id" json:"location_id"`
	AvailableQuantity int `db:"available_quantity" json:"available_quantity"`
}

// ProductDisplayHistory represents a live or zero-balance display stock_locations row used for Home Display inference.
type ProductDisplayHistory struct {
	ProductID        int       `db:"product_id" json:"product_id"`
	LocationID       int       `db:"location_id" json:"location_id"`
	Quantity         int       `db:"quantity" json:"quantity"`
	ReservedQuantity int       `db:"reserved_quantity" json:"reserved_quantity"`
	UpdatedAt        time.Time `db:"updated_at" json:"updated_at"`
}
