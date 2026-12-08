export type ReplenishmentTab = 'ready' | 'shortage' | 'anomaly' | 'blocked'

export type HomeDisplayConfidence = 'SLOTTED' | 'INFERRED' | 'ZONE_DEFAULT' | 'UNASSIGNED'

export interface ReplenishmentLocationOption {
  location_id: number
  location_code: string
  location_name?: string
  building: string
  floor: number | null
  purpose: string
  available_quantity: number
  primary_coordinate?: string
  is_slotted?: boolean
}

export interface AffectedOrderSummary {
  transaction_id: number
  transaction_no: string
  reference_type: string
  reference_id: string
  qty: number
  status: 'HOLD_REPLENISHMENT' | 'OUT_OF_STOCK' | string
  created_at: string
  deadline: string
  is_releasable?: boolean
  is_blocked_by_other_sku?: boolean
  blocking_skus?: string[]
}

export interface BlockingSKUDetail {
  sku: string
  status: ReplenishmentTab
  deficit_qty: number
  total_storage_qty: number
}

export interface ReplenishmentSKUItem {
  key: string
  product_id: number
  sku: string
  product_name: string
  target_warehouse: string
  home_display_confidence?: HomeDisplayConfidence
  recommended_display_location_id?: number | null
  total_held_qty: number
  display_available_qty: number
  deficit_qty: number
  total_storage_qty: number
  status: ReplenishmentTab
  is_partial: boolean
  is_blocked_only?: boolean
  affected_order_count: number
  releasable_order_count?: number
  blocked_order_count?: number
  blocking_skus?: string[]
  blocking_sku_details?: BlockingSKUDetail[]
  earliest_created_at: string
  earliest_deadline: string
  affected_orders: AffectedOrderSummary[]
  storage_sources: ReplenishmentLocationOption[]
  display_targets: ReplenishmentLocationOption[]
}

export interface ReplenishmentTabCounts {
  ready: number
  shortage: number
  anomaly: number
  blocked?: number
  actionable_skus: number
  actionable_orders: number
}

export interface ReplenishmentSourceFacet {
  key: string
  building: string
  floor: number | null
  label: string
}

export interface ReplenishmentQueueResponse {
  items: ReplenishmentSKUItem[]
  counts: ReplenishmentTabCounts
  target_buildings: string[]
  source_floors: ReplenishmentSourceFacet[]
}

export interface ReplenishmentQueueQuery {
  tab?: ReplenishmentTab | 'all'
  building?: string
  source_floor?: string
  search?: string
}

export interface ReplenishmentTransferPayload {
  product_id: number
  from_location_id: number
  to_location_id: number
  quantity: number
  target_warehouse?: string
  notes?: string
  slot_room?: string
  slot_rack?: string
  slot_tier?: string
}

export interface ReplenishmentTransferResult {
  product_id: number
  sku: string
  moved_qty: number
  target_warehouse: string
  from_location_code: string
  to_location_code: string
  released_order_count: number
  skipped_blocked_order_count?: number
  remaining_held_count: number
  released_orders: string[]
  blocking_skus?: string[]
}

export interface ReplenishmentReconcilePayload {
  product_id?: number
  target_warehouse?: string
}

export interface ReconcileBlockedOrderReason {
  transaction_id: number
  transaction_no: string
  reference_id: string
  blocking_skus: string[]
  reason: string
}

export interface ReplenishmentReconcileResult {
  released_order_count: number
  skipped_blocked_order_count?: number
  remaining_held_count: number
  released_orders: string[]
  blocking_skus?: string[]
  blocked_reasons?: ReconcileBlockedOrderReason[]
}

export interface WarehouseLocationOption {
  id: number
  code: string
  name?: string
  building: string
  floor?: number | string | null
  purpose: string
  is_active?: boolean
  is_fulfillment_source?: boolean
}

export interface PickListSourceGroup {
  groupKey: string
  sourceCode: string
  building: string
  floor: number | null
  items: Array<{
    sku: string
    productName: string
    coordinate: string
    targetWarehouse: string
    targetDisplayCode?: string
    targetDisplayCoordinate?: string
    deficitQty: number
    sourceAvailableQty: number
  }>
}
