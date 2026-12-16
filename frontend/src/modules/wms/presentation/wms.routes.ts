import type { RouteRecordRaw } from 'vue-router'

export const wmsRoutes: RouteRecordRaw[] = [
  {
    path: '/wms/scanner-test',
    name: 'WMSScannerTest',
    component: () => import('./views/ScannerTestView.vue'),
    meta: { requiresAuth: true, titleKey: 'wms.scanner.test_title' }
  },
  {
    path: '/wms',
    component: () => import('@/app/layouts/RouterViewWrapper.vue'),
    meta: { requiresAuth: true },
    children: [
      {
        path: '',
        name: 'WMS',
        component: () => import('./views/WmsDashboard.vue'),
        meta: { titleKey: 'nav.wms' }
      },
      {
        path: 'return',
        name: 'WMSReturnView',
        component: () => import('./views/WmsReturn.vue'),
        meta: { requiresPermission: 'stock_adjustment.manage', titleKey: 'nav.return' }
      },
      {
        path: 'batch-movement',
        name: 'WMSBatchMovement',
        component: () => import('./views/BatchMovement.vue'),
        meta: { requiresPermission: 'stock_batch.move', titleKey: 'nav.batch_movement' }
      },
      {
        path: 'spreadsheet',
        name: 'WMSSpreadsheet',
        component: () => import('./views/SpreadsheetTransaction.vue'),
        meta: { requiresPermission: 'stock_batch.move', titleKey: 'nav.spreadsheet' }
      },
      {
        path: 'batch-log',
        name: 'WMSBatchLog',
        component: () => import('./views/BatchLogs.vue'),
        meta: { requiresPermission: 'stock_batch_log.view', titleKey: 'nav.batch_log' }
      },
      {
        path: 'batch-adjustment',
        name: 'WMSBatchAdjustment',
        component: () => import('./views/BatchAdjustment.vue'),
        meta: { requiresPermission: 'stock_adjustment.manage', titleKey: 'nav.batch_adjustment' }
      },
      {
        path: 'stock-requests',
        name: 'StockRequests',
        component: () => import('./views/StockRequests.vue'),
        meta: { titleKey: 'nav.stock_requests' }
      },
      {
        path: 'investigation-stock',
        name: 'InvestigationStock',
        component: () => import('./views/InvestigationStock.vue'),
        meta: { requiresPermission: 'system_log.view', titleKey: 'nav.investigation' }
      },
      {
        path: 'replenishment',
        name: 'WMSReplenishmentQueue',
        component: () => import('./views/ReplenishmentQueue.vue'),
        meta: { titleKey: 'wms.replenishment.title' }
      }
    ]
  },
  {
    path: '/return/manual',
    name: 'ManualReturn',
    component: () => import('./views/ManualReturnView.vue'),
    meta: {
      requiresAuth: true,
      titleKey: 'wms.manual_return.title',
      permission: 'stock_adjustment.manage'
    }
  }
]
