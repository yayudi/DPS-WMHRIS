import type { RouteRecordRaw } from 'vue-router'

export const analyticsRoutes: RouteRecordRaw[] = [
  {
    path: '/analytics',
    component: () => import('@/app/layouts/RouterViewWrapper.vue'),
    meta: { requiresAuth: true, requiresPermission: 'report.view' },
    children: [
      { path: '', redirect: '/analytics/dashboard' },
      {
        path: 'dashboard',
        name: 'CombinedAnalyticsDashboard',
        component: () => import('./views/DashboardView.vue'),
        meta: { titleKey: 'nav.analytics' }
      },
      {
        path: 'stock-movement',
        name: 'StockMovement',
        component: () => import('./components/StockMovementStats.vue'),
        meta: { titleKey: 'nav.stock_movement' }
      },
      {
        path: 'stock-timeline',
        name: 'StockTimeline',
        component: () => import('./components/StockTimelineFull.vue'),
        meta: { titleKey: 'nav.stock_timeline' }
      },
      {
        path: 'inventory-value',
        name: 'InventoryValue',
        component: () => import('./components/InventoryValueStats.vue'),
        meta: { requiresPermission: 'statistic.finance.view', titleKey: 'nav.inventory_value' }
      },
      {
        path: 'time-performance',
        name: 'TimePerformance',
        component: () => import('./components/TimePerformanceStats.vue'),
        meta: { titleKey: 'nav.time_performance' }
      },
      {
        path: 'channel-performance',
        name: 'ChannelPerformance',
        component: () => import('./components/ShopPerformanceStats.vue'),
        meta: { requiresPermission: 'statistic.finance.view', titleKey: 'nav.channel_performance' }
      },
      {
        path: 'package-analysis',
        name: 'PackageAnalysis',
        component: () => import('./components/PackageAnalysisTable.vue'),
        meta: { titleKey: 'nav.package_analysis' }
      },
      {
        path: 'export-stock',
        name: 'ExportStock',
        component: () => import('./views/ExportStockView.vue'),
        meta: { titleKey: 'nav.export_stock' }
      },
      {
        path: 'location-capacity',
        name: 'LocationCapacity',
        component: () => import('./views/LocationCapacityStats.vue'),
        meta: { titleKey: 'nav.location_capacity' }
      },
      {
        path: 'stock-distribution',
        name: 'StockDistributionAnalytics',
        component: () => import('./views/StockDistributionAnalytics.vue'),
        meta: { titleKey: 'nav.stock_distribution' }
      },
      {
        path: 'reports',
        name: 'Reports',
        component: () => import('./views/ReportsView.vue'),
        meta: { titleKey: 'nav.reports' }
      }
    ]
  }
]
