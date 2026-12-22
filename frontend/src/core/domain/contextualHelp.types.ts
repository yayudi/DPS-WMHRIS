/**
 * Supported legacy article IDs rendered by `GuideArticlesId.vue` / `GuideArticlesEn.vue`.
 */
export type LegacyGuideTopicId =
  | 'pwa'
  | 'hotkeys'
  | 'search'
  | 'theme'
  | 'movement'
  | 'opname'
  | 'return'
  | 'sticker'
  | 'package'
  | 'media'
  | 'attendance'
  | 'shift'

/**
 * Registry-backed article IDs rendered via `GuideRegistryArticle.vue`.
 */
export type RegistryGuideTopicId =
  | 'analytics_stock_timeline'
  | 'analytics_stock_movement'
  | 'analytics_dashboard'
  | 'analytics_inventory_value'
  | 'analytics_channel_performance'
  | 'analytics_location_capacity'
  | 'analytics_package_analysis'
  | 'analytics_stock_distribution'
  | 'analytics_time_performance'
  | 'wms_dashboard'
  | 'wms_replenishment'
  | 'wms_investigation'
  | 'wms_spreadsheet'
  | 'wms_stock_requests'
  | 'wms_batch_log'
  | 'catalog_locations'
  | 'analytics_export_stock'
  | 'analytics_reports'
  | 'settings_localization'

/**
 * Union of all valid `/guide` topic identifiers.
 */
export type GuideTopicId = LegacyGuideTopicId | RegistryGuideTopicId

/**
 * Sidebar module grouping for `/guide` and registry organization.
 */
export type HelpModuleGroup = 'analytics' | 'wms' | 'catalog' | 'hris' | 'settings'

/**
 * Canonical identifiers for contextual metric tooltips and drawer glossary entries.
 */
export type HelpMetricId =
  | 'stock_movement_out'
  | 'stock_movement_inbound'
  | 'stock_movement_current_stock'
  | 'stock_movement_avg_daily_out'
  | 'stock_movement_days_of_inventory'
  | 'stock_movement_status'
  | 'overview_stock_health'
  | 'overview_duplicate_locations'
  | 'inventory_value_hpp'
  | 'inventory_value_total_stock'
  | 'inventory_value_gross_value'
  | 'inventory_value_share'
  | 'channel_aov'
  | 'channel_orders'
  | 'channel_pct_orders'
  | 'channel_qty_sold'
  | 'channel_revenue'
  | 'channel_pct_revenue'
  | 'capacity_purpose'
  | 'capacity_weight'
  | 'capacity_cbm'
  | 'package_total_needed'
  | 'package_deficit'
  | 'package_status'
  | 'package_subtotal_needed'
  | 'distribution_avg_products'
  | 'distribution_scattered'
  | 'time_perf_inbound'
  | 'time_perf_outbound'
  | 'time_perf_net'
  | 'replenishment_tabs'
  | 'replenishment_display_confidence'
  | 'investigation_notes_regex'
  | 'stock_request_lifecycle'
  | 'location_fulfillment_source'
  | 'slotting_coordinate_rule'
  | 'wms_slotting_status'
  | 'wms_virtual_stock'
  | 'replenishment_allocation'
  | 'batch_inbound_validation'
  | 'generic_import_recovery'
  | 'export_async_jobs'
  | 'batch_log_export_limit'
  | 'batch_log_route_flow'
  | 'localization_dirty_sync'
  | 'attendance_rate'
  | 'attendance_lateness_penalty'
  | 'sales_simulation_pricing'
  | 'catalog_product_dimensions'
  | 'sticker_template_variables'
  | 'sticker_paper_layout_math'

/**
 * Canonical identifiers for interactive page walkthroughs.
 */
export type HelpTourId =
  | 'stock_timeline'
  | 'location_capacity'
  | 'replenishment_queue'
  | 'wms_spreadsheet'

/**
 * Preferred floating placement for popovers and walkthrough cards.
 */
export type HelpPlacement = 'top' | 'bottom' | 'left' | 'right'

/**
 * Atomic definition for a metric explanation shared by `ContextualHelpTip`,
 * `ContextualHelpDrawer`, and `GuideRegistryArticle`.
 */
export interface HelpMetricDefinition {
  readonly id: HelpMetricId
  readonly titleKey: string
  readonly summaryKey: string
  readonly formulaKey?: string
  readonly readingGuideKey?: string
}

/**
 * Single anchored step inside an opt-in contextual walkthrough.
 */
export interface HelpWalkthroughStep {
  readonly id: string
  readonly targetSelector: string
  readonly titleKey: string
  readonly bodyKey: string
  readonly placement?: HelpPlacement
}

/**
 * Walkthrough definition bound to a page topic (capped at 4 steps).
 */
export interface HelpWalkthroughDefinition {
  readonly id: HelpTourId
  readonly titleKey: string
  readonly steps: readonly HelpWalkthroughStep[]
}

/**
 * Single-source-of-truth contextual help definition for one or more routes.
 */
export interface PageHelpTopic {
  readonly id: GuideTopicId
  readonly moduleGroup: HelpModuleGroup
  readonly routeNames: readonly string[]
  readonly icon: string
  readonly titleKey: string
  readonly summaryKey?: string
  readonly howToKeys?: readonly string[]
  readonly metricIds?: readonly HelpMetricId[]
  readonly tourId?: HelpTourId
  readonly guideTopicId?: GuideTopicId
  readonly renderInGuideFromRegistry: boolean
  readonly requiredPermission?: string
  readonly primaryRoutePath?: string
}
