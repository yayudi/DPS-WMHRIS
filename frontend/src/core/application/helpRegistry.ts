import type {
  HelpMetricDefinition,
  HelpMetricId,
  HelpTourId,
  HelpWalkthroughDefinition,
  PageHelpTopic
} from '@/core/domain/contextualHelp.types'

/**
 * Canonical catalog of metric definitions shared across `ContextualHelpTip`,
 * `ContextualHelpDrawer`, and registry-rendered `/guide` articles.
 */
export const HELP_METRICS: Readonly<Record<HelpMetricId, HelpMetricDefinition>> = {
  stock_movement_out: {
    id: 'stock_movement_out',
    titleKey: 'help.analytics.stock_movement.metric.out.title',
    summaryKey: 'help.analytics.stock_movement.metric.out.summary',
    readingGuideKey: 'help.analytics.stock_movement.metric.out.reading_guide'
  },
  stock_movement_inbound: {
    id: 'stock_movement_inbound',
    titleKey: 'help.analytics.stock_movement.metric.inbound.title',
    summaryKey: 'help.analytics.stock_movement.metric.inbound.summary',
    readingGuideKey: 'help.analytics.stock_movement.metric.inbound.reading_guide'
  },
  stock_movement_current_stock: {
    id: 'stock_movement_current_stock',
    titleKey: 'help.analytics.stock_movement.metric.current_stock.title',
    summaryKey: 'help.analytics.stock_movement.metric.current_stock.summary',
    readingGuideKey: 'help.analytics.stock_movement.metric.current_stock.reading_guide'
  },
  stock_movement_avg_daily_out: {
    id: 'stock_movement_avg_daily_out',
    titleKey: 'help.analytics.stock_movement.metric.avg_daily_out.title',
    summaryKey: 'help.analytics.stock_movement.metric.avg_daily_out.summary',
    formulaKey: 'help.analytics.stock_movement.metric.avg_daily_out.formula',
    readingGuideKey: 'help.analytics.stock_movement.metric.avg_daily_out.reading_guide'
  },
  stock_movement_days_of_inventory: {
    id: 'stock_movement_days_of_inventory',
    titleKey: 'help.analytics.stock_movement.metric.days_of_inventory.title',
    summaryKey: 'help.analytics.stock_movement.metric.days_of_inventory.summary',
    formulaKey: 'help.analytics.stock_movement.metric.days_of_inventory.formula',
    readingGuideKey: 'help.analytics.stock_movement.metric.days_of_inventory.reading_guide'
  },
  stock_movement_status: {
    id: 'stock_movement_status',
    titleKey: 'help.analytics.stock_movement.metric.status.title',
    summaryKey: 'help.analytics.stock_movement.metric.status.summary',
    readingGuideKey: 'help.analytics.stock_movement.metric.status.reading_guide'
  },
  overview_stock_health: {
    id: 'overview_stock_health',
    titleKey: 'help.analytics.dashboard.metric.stock_health.title',
    summaryKey: 'help.analytics.dashboard.metric.stock_health.summary',
    readingGuideKey: 'help.analytics.dashboard.metric.stock_health.reading_guide'
  },
  overview_duplicate_locations: {
    id: 'overview_duplicate_locations',
    titleKey: 'help.analytics.dashboard.metric.duplicate_locations.title',
    summaryKey: 'help.analytics.dashboard.metric.duplicate_locations.summary',
    readingGuideKey: 'help.analytics.dashboard.metric.duplicate_locations.reading_guide'
  },
  inventory_value_hpp: {
    id: 'inventory_value_hpp',
    titleKey: 'help.analytics.inventory_value.metric.hpp.title',
    summaryKey: 'help.analytics.inventory_value.metric.hpp.summary',
    readingGuideKey: 'help.analytics.inventory_value.metric.hpp.reading_guide'
  },
  inventory_value_total_stock: {
    id: 'inventory_value_total_stock',
    titleKey: 'help.analytics.inventory_value.metric.total_stock.title',
    summaryKey: 'help.analytics.inventory_value.metric.total_stock.summary',
    readingGuideKey: 'help.analytics.inventory_value.metric.total_stock.reading_guide'
  },
  inventory_value_gross_value: {
    id: 'inventory_value_gross_value',
    titleKey: 'help.analytics.inventory_value.metric.gross_value.title',
    summaryKey: 'help.analytics.inventory_value.metric.gross_value.summary',
    formulaKey: 'help.analytics.inventory_value.metric.gross_value.formula',
    readingGuideKey: 'help.analytics.inventory_value.metric.gross_value.reading_guide'
  },
  inventory_value_share: {
    id: 'inventory_value_share',
    titleKey: 'help.analytics.inventory_value.metric.share.title',
    summaryKey: 'help.analytics.inventory_value.metric.share.summary',
    formulaKey: 'help.analytics.inventory_value.metric.share.formula',
    readingGuideKey: 'help.analytics.inventory_value.metric.share.reading_guide'
  },
  channel_aov: {
    id: 'channel_aov',
    titleKey: 'help.analytics.channel_performance.metric.aov.title',
    summaryKey: 'help.analytics.channel_performance.metric.aov.summary',
    formulaKey: 'help.analytics.channel_performance.metric.aov.formula',
    readingGuideKey: 'help.analytics.channel_performance.metric.aov.reading_guide'
  },
  channel_orders: {
    id: 'channel_orders',
    titleKey: 'help.analytics.channel_performance.metric.orders.title',
    summaryKey: 'help.analytics.channel_performance.metric.orders.summary',
    readingGuideKey: 'help.analytics.channel_performance.metric.orders.reading_guide'
  },
  channel_pct_orders: {
    id: 'channel_pct_orders',
    titleKey: 'help.analytics.channel_performance.metric.pct_orders.title',
    summaryKey: 'help.analytics.channel_performance.metric.pct_orders.summary',
    formulaKey: 'help.analytics.channel_performance.metric.pct_orders.formula',
    readingGuideKey: 'help.analytics.channel_performance.metric.pct_orders.reading_guide'
  },
  channel_qty_sold: {
    id: 'channel_qty_sold',
    titleKey: 'help.analytics.channel_performance.metric.qty_sold.title',
    summaryKey: 'help.analytics.channel_performance.metric.qty_sold.summary',
    readingGuideKey: 'help.analytics.channel_performance.metric.qty_sold.reading_guide'
  },
  channel_revenue: {
    id: 'channel_revenue',
    titleKey: 'help.analytics.channel_performance.metric.revenue.title',
    summaryKey: 'help.analytics.channel_performance.metric.revenue.summary',
    readingGuideKey: 'help.analytics.channel_performance.metric.revenue.reading_guide'
  },
  channel_pct_revenue: {
    id: 'channel_pct_revenue',
    titleKey: 'help.analytics.channel_performance.metric.pct_revenue.title',
    summaryKey: 'help.analytics.channel_performance.metric.pct_revenue.summary',
    formulaKey: 'help.analytics.channel_performance.metric.pct_revenue.formula',
    readingGuideKey: 'help.analytics.channel_performance.metric.pct_revenue.reading_guide'
  },
  capacity_purpose: {
    id: 'capacity_purpose',
    titleKey: 'help.analytics.location_capacity.metric.purpose.title',
    summaryKey: 'help.analytics.location_capacity.metric.purpose.summary',
    readingGuideKey: 'help.analytics.location_capacity.metric.purpose.reading_guide'
  },
  capacity_weight: {
    id: 'capacity_weight',
    titleKey: 'help.analytics.location_capacity.metric.weight.title',
    summaryKey: 'help.analytics.location_capacity.metric.weight.summary',
    formulaKey: 'help.analytics.location_capacity.metric.weight.formula',
    readingGuideKey: 'help.analytics.location_capacity.metric.weight.reading_guide'
  },
  capacity_cbm: {
    id: 'capacity_cbm',
    titleKey: 'help.analytics.location_capacity.metric.cbm.title',
    summaryKey: 'help.analytics.location_capacity.metric.cbm.summary',
    formulaKey: 'help.analytics.location_capacity.metric.cbm.formula',
    readingGuideKey: 'help.analytics.location_capacity.metric.cbm.reading_guide'
  },
  package_total_needed: {
    id: 'package_total_needed',
    titleKey: 'help.analytics.package_analysis.metric.total_needed.title',
    summaryKey: 'help.analytics.package_analysis.metric.total_needed.summary',
    formulaKey: 'help.analytics.package_analysis.metric.total_needed.formula'
  },
  package_deficit: {
    id: 'package_deficit',
    titleKey: 'help.analytics.package_analysis.metric.deficit.title',
    summaryKey: 'help.analytics.package_analysis.metric.deficit.summary',
    formulaKey: 'help.analytics.package_analysis.metric.deficit.formula',
    readingGuideKey: 'help.analytics.package_analysis.metric.deficit.reading_guide'
  },
  package_status: {
    id: 'package_status',
    titleKey: 'help.analytics.package_analysis.metric.status.title',
    summaryKey: 'help.analytics.package_analysis.metric.status.summary',
    readingGuideKey: 'help.analytics.package_analysis.metric.status.reading_guide'
  },
  package_subtotal_needed: {
    id: 'package_subtotal_needed',
    titleKey: 'help.analytics.package_analysis.metric.subtotal_needed.title',
    summaryKey: 'help.analytics.package_analysis.metric.subtotal_needed.summary',
    formulaKey: 'help.analytics.package_analysis.metric.subtotal_needed.formula'
  },
  distribution_avg_products: {
    id: 'distribution_avg_products',
    titleKey: 'help.analytics.stock_distribution.metric.avg_products.title',
    summaryKey: 'help.analytics.stock_distribution.metric.avg_products.summary',
    formulaKey: 'help.analytics.stock_distribution.metric.avg_products.formula'
  },
  distribution_scattered: {
    id: 'distribution_scattered',
    titleKey: 'help.analytics.stock_distribution.metric.scattered.title',
    summaryKey: 'help.analytics.stock_distribution.metric.scattered.summary',
    readingGuideKey: 'help.analytics.stock_distribution.metric.scattered.reading_guide'
  },
  time_perf_inbound: {
    id: 'time_perf_inbound',
    titleKey: 'help.analytics.time_performance.metric.inbound.title',
    summaryKey: 'help.analytics.time_performance.metric.inbound.summary'
  },
  time_perf_outbound: {
    id: 'time_perf_outbound',
    titleKey: 'help.analytics.time_performance.metric.outbound.title',
    summaryKey: 'help.analytics.time_performance.metric.outbound.summary'
  },
  time_perf_net: {
    id: 'time_perf_net',
    titleKey: 'help.analytics.time_performance.metric.net.title',
    summaryKey: 'help.analytics.time_performance.metric.net.summary',
    formulaKey: 'help.analytics.time_performance.metric.net.formula',
    readingGuideKey: 'help.analytics.time_performance.metric.net.reading_guide'
  },
  replenishment_tabs: {
    id: 'replenishment_tabs',
    titleKey: 'help.wms.replenishment.metric.tabs.title',
    summaryKey: 'help.wms.replenishment.metric.tabs.summary',
    readingGuideKey: 'help.wms.replenishment.metric.tabs.reading_guide'
  },
  replenishment_display_confidence: {
    id: 'replenishment_display_confidence',
    titleKey: 'help.wms.replenishment.metric.display_confidence.title',
    summaryKey: 'help.wms.replenishment.metric.display_confidence.summary',
    readingGuideKey: 'help.wms.replenishment.metric.display_confidence.reading_guide'
  },
  investigation_notes_regex: {
    id: 'investigation_notes_regex',
    titleKey: 'help.wms.investigation.metric.regex.title',
    summaryKey: 'help.wms.investigation.metric.regex.summary',
    readingGuideKey: 'help.wms.investigation.metric.regex.reading_guide'
  },
  stock_request_lifecycle: {
    id: 'stock_request_lifecycle',
    titleKey: 'help.wms.stock_requests.metric.lifecycle.title',
    summaryKey: 'help.wms.stock_requests.metric.lifecycle.summary',
    readingGuideKey: 'help.wms.stock_requests.metric.lifecycle.reading_guide'
  },
  location_fulfillment_source: {
    id: 'location_fulfillment_source',
    titleKey: 'help.catalog.locations.metric.fulfillment_source.title',
    summaryKey: 'help.catalog.locations.metric.fulfillment_source.summary',
    readingGuideKey: 'help.catalog.locations.metric.fulfillment_source.reading_guide'
  },
  slotting_coordinate_rule: {
    id: 'slotting_coordinate_rule',
    titleKey: 'help.wms.slotting.metric.coordinate.title',
    summaryKey: 'help.wms.slotting.metric.coordinate.summary',
    readingGuideKey: 'help.wms.slotting.metric.coordinate.reading_guide'
  },
  wms_slotting_status: {
    id: 'wms_slotting_status',
    titleKey: 'help.wms.slotting.metric.status.title',
    summaryKey: 'help.wms.slotting.metric.status.summary',
    readingGuideKey: 'help.wms.slotting.metric.status.reading_guide'
  },
  wms_virtual_stock: {
    id: 'wms_virtual_stock',
    titleKey: 'help.wms.dashboard.metric.virtual_stock.title',
    summaryKey: 'help.wms.dashboard.metric.virtual_stock.summary',
    formulaKey: 'help.wms.dashboard.metric.virtual_stock.formula',
    readingGuideKey: 'help.wms.dashboard.metric.virtual_stock.reading_guide'
  },
  replenishment_allocation: {
    id: 'replenishment_allocation',
    titleKey: 'help.wms.replenishment.metric.allocation.title',
    summaryKey: 'help.wms.replenishment.metric.allocation.summary',
    formulaKey: 'help.wms.replenishment.metric.allocation.formula',
    readingGuideKey: 'help.wms.replenishment.metric.allocation.reading_guide'
  },
  batch_inbound_validation: {
    id: 'batch_inbound_validation',
    titleKey: 'help.wms.batch_inbound.metric.validation.title',
    summaryKey: 'help.wms.batch_inbound.metric.validation.summary',
    readingGuideKey: 'help.wms.batch_inbound.metric.validation.reading_guide'
  },
  generic_import_recovery: {
    id: 'generic_import_recovery',
    titleKey: 'help.core.import.metric.recovery.title',
    summaryKey: 'help.core.import.metric.recovery.summary',
    readingGuideKey: 'help.core.import.metric.recovery.reading_guide'
  },
  export_async_jobs: {
    id: 'export_async_jobs',
    titleKey: 'help.analytics.export_stock.metric.async_jobs.title',
    summaryKey: 'help.analytics.export_stock.metric.async_jobs.summary',
    readingGuideKey: 'help.analytics.export_stock.metric.async_jobs.reading_guide'
  },
  batch_log_export_limit: {
    id: 'batch_log_export_limit',
    titleKey: 'help.wms.batch_log.metric.export_limit.title',
    summaryKey: 'help.wms.batch_log.metric.export_limit.summary',
    readingGuideKey: 'help.wms.batch_log.metric.export_limit.reading_guide'
  },
  batch_log_route_flow: {
    id: 'batch_log_route_flow',
    titleKey: 'help.wms.batch_log.metric.route_flow.title',
    summaryKey: 'help.wms.batch_log.metric.route_flow.summary',
    readingGuideKey: 'help.wms.batch_log.metric.route_flow.reading_guide'
  },
  localization_dirty_sync: {
    id: 'localization_dirty_sync',
    titleKey: 'help.settings.localization.metric.dirty_sync.title',
    summaryKey: 'help.settings.localization.metric.dirty_sync.summary',
    readingGuideKey: 'help.settings.localization.metric.dirty_sync.reading_guide'
  },
  attendance_rate: {
    id: 'attendance_rate',
    titleKey: 'help.hris.attendance_stats.metric.rate.title',
    summaryKey: 'help.hris.attendance_stats.metric.rate.summary',
    formulaKey: 'help.hris.attendance_stats.metric.rate.formula',
    readingGuideKey: 'help.hris.attendance_stats.metric.rate.reading_guide'
  },
  attendance_lateness_penalty: {
    id: 'attendance_lateness_penalty',
    titleKey: 'help.hris.attendance_stats.metric.lateness_penalty.title',
    summaryKey: 'help.hris.attendance_stats.metric.lateness_penalty.summary',
    formulaKey: 'help.hris.attendance_stats.metric.lateness_penalty.formula',
    readingGuideKey: 'help.hris.attendance_stats.metric.lateness_penalty.reading_guide'
  },
  sales_simulation_pricing: {
    id: 'sales_simulation_pricing',
    titleKey: 'help.wms.sales_simulation.metric.pricing.title',
    summaryKey: 'help.wms.sales_simulation.metric.pricing.summary',
    formulaKey: 'help.wms.sales_simulation.metric.pricing.formula',
    readingGuideKey: 'help.wms.sales_simulation.metric.pricing.reading_guide'
  },
  catalog_product_dimensions: {
    id: 'catalog_product_dimensions',
    titleKey: 'help.catalog.products.metric.dimensions.title',
    summaryKey: 'help.catalog.products.metric.dimensions.summary',
    formulaKey: 'help.catalog.products.metric.dimensions.formula',
    readingGuideKey: 'help.catalog.products.metric.dimensions.reading_guide'
  },
  sticker_template_variables: {
    id: 'sticker_template_variables',
    titleKey: 'help.catalog.sticker.metric.variables.title',
    summaryKey: 'help.catalog.sticker.metric.variables.summary',
    formulaKey: 'help.catalog.sticker.metric.variables.formula',
    readingGuideKey: 'help.catalog.sticker.metric.variables.reading_guide'
  },
  sticker_paper_layout_math: {
    id: 'sticker_paper_layout_math',
    titleKey: 'help.catalog.sticker.metric.paper_math.title',
    summaryKey: 'help.catalog.sticker.metric.paper_math.summary',
    formulaKey: 'help.catalog.sticker.metric.paper_math.formula',
    readingGuideKey: 'help.catalog.sticker.metric.paper_math.reading_guide'
  }
}

/**
 * Opt-in interactive walkthrough definitions (max 4 steps per tour).
 */
export const HELP_TOURS: Readonly<Record<HelpTourId, HelpWalkthroughDefinition>> = {
  stock_timeline: {
    id: 'stock_timeline',
    titleKey: 'help.analytics.stock_timeline.tour.title',
    steps: [
      {
        id: 'scrubber',
        targetSelector: '[data-help-tour="timeline-scrubber"]',
        titleKey: 'help.analytics.stock_timeline.tour.scrubber.title',
        bodyKey: 'help.analytics.stock_timeline.tour.scrubber.body',
        placement: 'top'
      },
      {
        id: 'sparkline',
        targetSelector: '[data-help-tour="timeline-sparkline"]',
        titleKey: 'help.analytics.stock_timeline.tour.sparkline.title',
        bodyKey: 'help.analytics.stock_timeline.tour.sparkline.body',
        placement: 'top'
      },
      {
        id: 'compare',
        targetSelector: '[data-help-tour="timeline-compare"]',
        titleKey: 'help.analytics.stock_timeline.tour.compare.title',
        bodyKey: 'help.analytics.stock_timeline.tour.compare.body',
        placement: 'bottom'
      }
    ]
  },
  location_capacity: {
    id: 'location_capacity',
    titleKey: 'help.analytics.location_capacity.tour.title',
    steps: [
      {
        id: 'filters',
        targetSelector: '[data-help-tour="capacity-filters"]',
        titleKey: 'help.analytics.location_capacity.tour.filters.title',
        bodyKey: 'help.analytics.location_capacity.tour.filters.body',
        placement: 'bottom'
      },
      {
        id: 'heatmap',
        targetSelector: '[data-help-tour="capacity-heatmap"]',
        titleKey: 'help.analytics.location_capacity.tour.heatmap.title',
        bodyKey: 'help.analytics.location_capacity.tour.heatmap.body',
        placement: 'top'
      },
      {
        id: 'table',
        targetSelector: '[data-help-tour="capacity-table"]',
        titleKey: 'help.analytics.location_capacity.tour.table.title',
        bodyKey: 'help.analytics.location_capacity.tour.table.body',
        placement: 'top'
      }
    ]
  },
  replenishment_queue: {
    id: 'replenishment_queue',
    titleKey: 'help.wms.replenishment.tour.title',
    steps: [
      {
        id: 'tabs',
        targetSelector: '[data-help-tour="replenishment-tabs"]',
        titleKey: 'help.wms.replenishment.tour.tabs.title',
        bodyKey: 'help.wms.replenishment.tour.tabs.body',
        placement: 'bottom'
      },
      {
        id: 'filters',
        targetSelector: '[data-help-tour="replenishment-filters"]',
        titleKey: 'help.wms.replenishment.tour.filters.title',
        bodyKey: 'help.wms.replenishment.tour.filters.body',
        placement: 'bottom'
      },
      {
        id: 'header',
        targetSelector: '[data-help-tour="replenishment-header"]',
        titleKey: 'help.wms.replenishment.tour.header.title',
        bodyKey: 'help.wms.replenishment.tour.header.body',
        placement: 'bottom'
      },
      {
        id: 'list',
        targetSelector: '[data-help-tour="replenishment-list"]',
        titleKey: 'help.wms.replenishment.tour.list.title',
        bodyKey: 'help.wms.replenishment.tour.list.body',
        placement: 'top'
      }
    ]
  },
  wms_spreadsheet: {
    id: 'wms_spreadsheet',
    titleKey: 'help.wms.spreadsheet.tour.title',
    steps: [
      {
        id: 'mode',
        targetSelector: '[data-help-tour="spreadsheet-mode"]',
        titleKey: 'help.wms.spreadsheet.tour.mode.title',
        bodyKey: 'help.wms.spreadsheet.tour.mode.body',
        placement: 'bottom'
      },
      {
        id: 'grid',
        targetSelector: '[data-help-tour="spreadsheet-grid"]',
        titleKey: 'help.wms.spreadsheet.tour.grid.title',
        bodyKey: 'help.wms.spreadsheet.tour.grid.body',
        placement: 'top'
      },
      {
        id: 'actions',
        targetSelector: '[data-help-tour="spreadsheet-actions"]',
        titleKey: 'help.wms.spreadsheet.tour.actions.title',
        bodyKey: 'help.wms.spreadsheet.tour.actions.body',
        placement: 'top'
      }
    ]
  }
}

/**
 * Single source of truth linking frontend routes to contextual help entries,
 * walkthroughs, and `/guide` articles (both registry-backed and legacy bridges).
 */
export const PAGE_HELP_TOPICS: readonly PageHelpTopic[] = [
  // --- WAVE 1 REGISTRY-BACKED ANALYTICS TOPICS ---
  {
    id: 'analytics_stock_timeline',
    moduleGroup: 'analytics',
    routeNames: ['StockTimeline'],
    icon: 'fa-solid fa-clock-rotate-left',
    titleKey: 'help.analytics.stock_timeline.title',
    summaryKey: 'help.analytics.stock_timeline.summary',
    howToKeys: [
      'help.analytics.stock_timeline.how_to.1',
      'help.analytics.stock_timeline.how_to.2',
      'help.analytics.stock_timeline.how_to.3'
    ],
    metricIds: [],
    tourId: 'stock_timeline',
    guideTopicId: 'analytics_stock_timeline',
    renderInGuideFromRegistry: true,
    requiredPermission: 'report.view',
    primaryRoutePath: '/analytics/stock-timeline'
  },
  {
    id: 'analytics_stock_movement',
    moduleGroup: 'analytics',
    routeNames: ['StockMovement'],
    icon: 'fa-solid fa-chart-line',
    titleKey: 'help.analytics.stock_movement.title',
    summaryKey: 'help.analytics.stock_movement.summary',
    howToKeys: [
      'help.analytics.stock_movement.how_to.1',
      'help.analytics.stock_movement.how_to.2',
      'help.analytics.stock_movement.how_to.3'
    ],
    metricIds: [
      'stock_movement_out',
      'stock_movement_inbound',
      'stock_movement_current_stock',
      'stock_movement_avg_daily_out',
      'stock_movement_days_of_inventory',
      'stock_movement_status'
    ],
    guideTopicId: 'analytics_stock_movement',
    renderInGuideFromRegistry: true,
    requiredPermission: 'report.view',
    primaryRoutePath: '/analytics/stock-movement'
  },

  // --- WAVE 2A REGISTRY-BACKED ANALYTICS TOPICS ---
  {
    id: 'analytics_dashboard',
    moduleGroup: 'analytics',
    routeNames: ['CombinedAnalyticsDashboard'],
    icon: 'fa-solid fa-chart-pie',
    titleKey: 'help.analytics.dashboard.title',
    summaryKey: 'help.analytics.dashboard.summary',
    howToKeys: [
      'help.analytics.dashboard.how_to.1',
      'help.analytics.dashboard.how_to.2',
      'help.analytics.dashboard.how_to.3'
    ],
    metricIds: ['overview_stock_health', 'overview_duplicate_locations'],
    guideTopicId: 'analytics_dashboard',
    renderInGuideFromRegistry: true,
    requiredPermission: 'report.view',
    primaryRoutePath: '/analytics/dashboard'
  },
  {
    id: 'analytics_inventory_value',
    moduleGroup: 'analytics',
    routeNames: ['InventoryValue'],
    icon: 'fa-solid fa-coins',
    titleKey: 'help.analytics.inventory_value.title',
    summaryKey: 'help.analytics.inventory_value.summary',
    howToKeys: [
      'help.analytics.inventory_value.how_to.1',
      'help.analytics.inventory_value.how_to.2',
      'help.analytics.inventory_value.how_to.3'
    ],
    metricIds: [
      'inventory_value_hpp',
      'inventory_value_total_stock',
      'inventory_value_gross_value',
      'inventory_value_share'
    ],
    guideTopicId: 'analytics_inventory_value',
    renderInGuideFromRegistry: true,
    requiredPermission: 'statistic.finance.view',
    primaryRoutePath: '/analytics/inventory-value'
  },
  {
    id: 'analytics_channel_performance',
    moduleGroup: 'analytics',
    routeNames: ['ChannelPerformance'],
    icon: 'fa-solid fa-chart-simple',
    titleKey: 'help.analytics.channel_performance.title',
    summaryKey: 'help.analytics.channel_performance.summary',
    howToKeys: [
      'help.analytics.channel_performance.how_to.1',
      'help.analytics.channel_performance.how_to.2',
      'help.analytics.channel_performance.how_to.3'
    ],
    metricIds: [
      'channel_aov',
      'channel_orders',
      'channel_pct_orders',
      'channel_qty_sold',
      'channel_revenue',
      'channel_pct_revenue'
    ],
    guideTopicId: 'analytics_channel_performance',
    renderInGuideFromRegistry: true,
    requiredPermission: 'statistic.finance.view',
    primaryRoutePath: '/analytics/channel-performance'
  },

  // --- WAVE 2B REGISTRY-BACKED ANALYTICS TOPICS ---
  {
    id: 'analytics_location_capacity',
    moduleGroup: 'analytics',
    routeNames: ['LocationCapacity'],
    icon: 'fa-solid fa-boxes-stacked',
    titleKey: 'help.analytics.location_capacity.title',
    summaryKey: 'help.analytics.location_capacity.summary',
    howToKeys: [
      'help.analytics.location_capacity.how_to.1',
      'help.analytics.location_capacity.how_to.2',
      'help.analytics.location_capacity.how_to.3'
    ],
    metricIds: ['capacity_purpose', 'capacity_weight', 'capacity_cbm'],
    tourId: 'location_capacity',
    guideTopicId: 'analytics_location_capacity',
    renderInGuideFromRegistry: true,
    requiredPermission: 'report.view',
    primaryRoutePath: '/analytics/location-capacity'
  },
  {
    id: 'analytics_package_analysis',
    moduleGroup: 'analytics',
    routeNames: ['PackageAnalysis'],
    icon: 'fa-solid fa-cubes-stacked',
    titleKey: 'help.analytics.package_analysis.title',
    summaryKey: 'help.analytics.package_analysis.summary',
    howToKeys: [
      'help.analytics.package_analysis.how_to.1',
      'help.analytics.package_analysis.how_to.2',
      'help.analytics.package_analysis.how_to.3'
    ],
    metricIds: ['package_total_needed', 'package_deficit', 'package_status', 'package_subtotal_needed'],
    guideTopicId: 'analytics_package_analysis',
    renderInGuideFromRegistry: true,
    requiredPermission: 'report.view',
    primaryRoutePath: '/analytics/package-analysis'
  },
  {
    id: 'analytics_stock_distribution',
    moduleGroup: 'analytics',
    routeNames: ['StockDistributionAnalytics'],
    icon: 'fa-solid fa-building',
    titleKey: 'help.analytics.stock_distribution.title',
    summaryKey: 'help.analytics.stock_distribution.summary',
    howToKeys: [
      'help.analytics.stock_distribution.how_to.1',
      'help.analytics.stock_distribution.how_to.2',
      'help.analytics.stock_distribution.how_to.3'
    ],
    metricIds: ['capacity_purpose', 'distribution_avg_products', 'distribution_scattered'],
    guideTopicId: 'analytics_stock_distribution',
    renderInGuideFromRegistry: true,
    requiredPermission: 'report.view',
    primaryRoutePath: '/analytics/stock-distribution'
  },
  {
    id: 'analytics_time_performance',
    moduleGroup: 'analytics',
    routeNames: ['TimePerformance'],
    icon: 'fa-solid fa-calendar-days',
    titleKey: 'help.analytics.time_performance.title',
    summaryKey: 'help.analytics.time_performance.summary',
    howToKeys: [
      'help.analytics.time_performance.how_to.1',
      'help.analytics.time_performance.how_to.2',
      'help.analytics.time_performance.how_to.3'
    ],
    metricIds: ['time_perf_inbound', 'time_perf_outbound', 'time_perf_net'],
    guideTopicId: 'analytics_time_performance',
    renderInGuideFromRegistry: true,
    requiredPermission: 'report.view',
    primaryRoutePath: '/analytics/time-performance'
  },

  // --- WAVE 5B REGISTRY-BACKED WMS LANDING TOPIC ---
  {
    id: 'wms_dashboard',
    moduleGroup: 'wms',
    routeNames: ['WMS'],
    icon: 'fa-solid fa-warehouse',
    titleKey: 'help.wms.dashboard.title',
    summaryKey: 'help.wms.dashboard.summary',
    howToKeys: [
      'help.wms.dashboard.how_to.1',
      'help.wms.dashboard.how_to.2',
      'help.wms.dashboard.how_to.3'
    ],
    metricIds: [
      'wms_slotting_status',
      'slotting_coordinate_rule',
      'wms_virtual_stock',
      'batch_inbound_validation',
      'catalog_product_dimensions'
    ],
    guideTopicId: 'wms_dashboard',
    renderInGuideFromRegistry: true,
    primaryRoutePath: '/wms'
  },
  // --- WAVE 3A REGISTRY-BACKED WMS & CATALOG TOPICS ---
  {
    id: 'wms_replenishment',
    moduleGroup: 'wms',
    routeNames: ['WMSReplenishmentQueue'],
    icon: 'fa-solid fa-boxes-packing',
    titleKey: 'help.wms.replenishment.title',
    summaryKey: 'help.wms.replenishment.summary',
    howToKeys: [
      'help.wms.replenishment.how_to.1',
      'help.wms.replenishment.how_to.2',
      'help.wms.replenishment.how_to.3'
    ],
    metricIds: ['replenishment_tabs', 'replenishment_display_confidence', 'replenishment_allocation'],
    tourId: 'replenishment_queue',
    guideTopicId: 'wms_replenishment',
    renderInGuideFromRegistry: true,
    primaryRoutePath: '/wms/replenishment'
  },
  {
    id: 'wms_investigation',
    moduleGroup: 'wms',
    routeNames: ['InvestigationStock'],
    icon: 'fa-solid fa-search',
    titleKey: 'help.wms.investigation.title',
    summaryKey: 'help.wms.investigation.summary',
    howToKeys: [
      'help.wms.investigation.how_to.1',
      'help.wms.investigation.how_to.2',
      'help.wms.investigation.how_to.3'
    ],
    metricIds: ['investigation_notes_regex'],
    guideTopicId: 'wms_investigation',
    renderInGuideFromRegistry: true,
    requiredPermission: 'system_log.view',
    primaryRoutePath: '/wms/investigation-stock'
  },
  {
    id: 'wms_spreadsheet',
    moduleGroup: 'wms',
    routeNames: ['WMSSpreadsheet'],
    icon: 'fa-solid fa-table',
    titleKey: 'help.wms.spreadsheet.title',
    summaryKey: 'help.wms.spreadsheet.summary',
    howToKeys: [
      'help.wms.spreadsheet.how_to.1',
      'help.wms.spreadsheet.how_to.2',
      'help.wms.spreadsheet.how_to.3'
    ],
    metricIds: [],
    tourId: 'wms_spreadsheet',
    guideTopicId: 'wms_spreadsheet',
    renderInGuideFromRegistry: true,
    requiredPermission: 'stock_batch.move',
    primaryRoutePath: '/wms/spreadsheet'
  },
  {
    id: 'wms_stock_requests',
    moduleGroup: 'wms',
    routeNames: ['StockRequests'],
    icon: 'fa-solid fa-clipboard-list',
    titleKey: 'help.wms.stock_requests.title',
    summaryKey: 'help.wms.stock_requests.summary',
    howToKeys: [
      'help.wms.stock_requests.how_to.1',
      'help.wms.stock_requests.how_to.2',
      'help.wms.stock_requests.how_to.3'
    ],
    metricIds: ['stock_request_lifecycle'],
    guideTopicId: 'wms_stock_requests',
    renderInGuideFromRegistry: true,
    primaryRoutePath: '/wms/stock-requests'
  },
  {
    id: 'catalog_locations',
    moduleGroup: 'catalog',
    routeNames: ['LocationManagement'],
    icon: 'fa-solid fa-location-dot',
    titleKey: 'help.catalog.locations.title',
    summaryKey: 'help.catalog.locations.summary',
    howToKeys: [
      'help.catalog.locations.how_to.1',
      'help.catalog.locations.how_to.2',
      'help.catalog.locations.how_to.3'
    ],
    metricIds: ['capacity_purpose', 'location_fulfillment_source', 'slotting_coordinate_rule'],
    guideTopicId: 'catalog_locations',
    renderInGuideFromRegistry: true,
    requiredPermission: 'location.manage',
    primaryRoutePath: '/master-data/locations'
  },
  // --- WAVE 4 REGISTRY-BACKED P1 TOPICS ---
  {
    id: 'analytics_export_stock',
    moduleGroup: 'analytics',
    routeNames: ['ExportStock'],
    icon: 'fa-solid fa-file-export',
    titleKey: 'help.analytics.export_stock.title',
    summaryKey: 'help.analytics.export_stock.summary',
    howToKeys: [
      'help.analytics.export_stock.how_to.1',
      'help.analytics.export_stock.how_to.2',
      'help.analytics.export_stock.how_to.3'
    ],
    metricIds: ['export_async_jobs', 'capacity_purpose'],
    guideTopicId: 'analytics_export_stock',
    renderInGuideFromRegistry: true,
    requiredPermission: 'report.view',
    primaryRoutePath: '/analytics/export-stock'
  },
  {
    id: 'analytics_reports',
    moduleGroup: 'analytics',
    routeNames: ['Reports'],
    icon: 'fa-solid fa-folder-open',
    titleKey: 'help.analytics.reports.title',
    summaryKey: 'help.analytics.reports.summary',
    howToKeys: [
      'help.analytics.reports.how_to.1',
      'help.analytics.reports.how_to.2',
      'help.analytics.reports.how_to.3'
    ],
    metricIds: ['export_async_jobs'],
    guideTopicId: 'analytics_reports',
    renderInGuideFromRegistry: true,
    requiredPermission: 'report.view',
    primaryRoutePath: '/analytics/reports'
  },
  {
    id: 'wms_batch_log',
    moduleGroup: 'wms',
    routeNames: ['WMSBatchLog'],
    icon: 'fa-solid fa-history',
    titleKey: 'help.wms.batch_log.title',
    summaryKey: 'help.wms.batch_log.summary',
    howToKeys: [
      'help.wms.batch_log.how_to.1',
      'help.wms.batch_log.how_to.2',
      'help.wms.batch_log.how_to.3'
    ],
    metricIds: ['batch_log_route_flow', 'batch_log_export_limit'],
    guideTopicId: 'wms_batch_log',
    renderInGuideFromRegistry: true,
    requiredPermission: 'stock_batch_log.view',
    primaryRoutePath: '/wms/batch-log'
  },
  {
    id: 'settings_localization',
    moduleGroup: 'settings',
    routeNames: ['LocalizationManagement'],
    icon: 'fa-solid fa-language',
    titleKey: 'help.settings.localization.title',
    summaryKey: 'help.settings.localization.summary',
    howToKeys: [
      'help.settings.localization.how_to.1',
      'help.settings.localization.how_to.2',
      'help.settings.localization.how_to.3'
    ],
    metricIds: ['localization_dirty_sync'],
    guideTopicId: 'settings_localization',
    renderInGuideFromRegistry: true,
    requiredPermission: 'system.localization.manage',
    primaryRoutePath: '/settings/localization'
  },

  // --- LEGACY /guide ROUTE BRIDGES ---
  {
    id: 'movement',
    moduleGroup: 'wms',
    routeNames: ['WMSBatchMovement'],
    icon: 'fa-solid fa-truck-fast',
    titleKey: 'settings.guide.topic_movement',
    guideTopicId: 'movement',
    renderInGuideFromRegistry: false,
    requiredPermission: 'stock_batch.move'
  },
  {
    id: 'opname',
    moduleGroup: 'wms',
    routeNames: ['WMSBatchAdjustment'],
    icon: 'fa-solid fa-boxes-stacked',
    titleKey: 'settings.guide.topic_opname',
    guideTopicId: 'opname',
    renderInGuideFromRegistry: false,
    requiredPermission: 'stock_adjustment.manage'
  },
  {
    id: 'return',
    moduleGroup: 'wms',
    routeNames: ['ManualReturn', 'WMSReturnView'],
    icon: 'fa-solid fa-rotate-left',
    titleKey: 'wms.return.manual_return',
    guideTopicId: 'return',
    renderInGuideFromRegistry: false,
    requiredPermission: 'stock_adjustment.manage'
  },
  {
    id: 'sticker',
    moduleGroup: 'catalog',
    routeNames: ['ProductManagement'],
    icon: 'fa-solid fa-barcode',
    titleKey: 'settings.guide.topic_sticker',
    guideTopicId: 'sticker',
    renderInGuideFromRegistry: false,
    requiredPermission: 'product.manage'
  },
  {
    id: 'package',
    moduleGroup: 'catalog',
    routeNames: ['PackageManagement'],
    icon: 'fa-solid fa-cubes-stacked',
    titleKey: 'settings.guide.topic_package',
    guideTopicId: 'package',
    renderInGuideFromRegistry: false,
    requiredPermission: 'product.manage'
  },
  {
    id: 'media',
    moduleGroup: 'catalog',
    routeNames: ['MediaManagement'],
    icon: 'fa-solid fa-image',
    titleKey: 'settings.guide.topic_media',
    guideTopicId: 'media',
    renderInGuideFromRegistry: false,
    requiredPermission: 'product_image.view'
  },
  {
    id: 'attendance',
    moduleGroup: 'hris',
    routeNames: ['Attendance'],
    icon: 'fa-solid fa-clock',
    titleKey: 'settings.guide.topic_attendance',
    guideTopicId: 'attendance',
    renderInGuideFromRegistry: false
  },
  {
    id: 'shift',
    moduleGroup: 'hris',
    routeNames: ['ShiftSchedule', 'ShiftManagement'],
    icon: 'fa-solid fa-calendar-alt',
    titleKey: 'settings.guide.topic_shift',
    guideTopicId: 'shift',
    renderInGuideFromRegistry: false,
    requiredPermission: 'user.manage'
  }
]

const topicsByRouteName = new Map<string, PageHelpTopic>()
for (const topic of PAGE_HELP_TOPICS) {
  for (const routeName of topic.routeNames) {
    topicsByRouteName.set(routeName, topic)
  }
}

/**
 * Returns the contextual help topic mapped to a Vue Router route name, or `null` if unmapped.
 */
export function getPageHelpByRoute(routeName: string | symbol | null | undefined): PageHelpTopic | null {
  if (typeof routeName !== 'string' || !routeName) return null
  return topicsByRouteName.get(routeName) ?? null
}

/**
 * Looks up a metric definition by its canonical ID.
 */
export function getHelpMetric(metricId: HelpMetricId): HelpMetricDefinition {
  return HELP_METRICS[metricId]
}

/**
 * Looks up a walkthrough definition by its canonical ID.
 */
export function getHelpTour(tourId: HelpTourId): HelpWalkthroughDefinition {
  return HELP_TOURS[tourId]
}

/**
 * Returns all page topics that are rendered inside `/guide` directly from this registry.
 */
export function getRegistryGuideTopics(): readonly PageHelpTopic[] {
  return PAGE_HELP_TOPICS.filter(topic => topic.renderInGuideFromRegistry)
}

/**
 * Looks up a registry-backed `/guide` topic by its topic ID, or `null` if not found.
 */
export function getRegistryGuideTopicById(topicId: string | null | undefined): PageHelpTopic | null {
  if (!topicId) return null
  return PAGE_HELP_TOPICS.find(topic => topic.renderInGuideFromRegistry && topic.id === topicId) ?? null
}
