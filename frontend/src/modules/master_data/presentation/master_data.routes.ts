import type { RouteRecordRaw } from 'vue-router'

export const masterDataRoutes: RouteRecordRaw[] = [
  {
    path: '/master-data',
    component: () => import('@/app/layouts/RouterViewWrapper.vue'),
    meta: { requiresAuth: true },
    children: [
      { path: '', redirect: '/master-data/products' },
      {
        path: 'products',
        name: 'ProductManagement',
        component: () => import('./views/ProductManagement.vue'),
        meta: { requiresPermission: 'product.manage', titleKey: 'nav.products' }
      },
      {
        path: 'packages',
        name: 'PackageManagement',
        component: () => import('./views/PackageManagement.vue'),
        meta: { requiresPermission: 'product.manage', titleKey: 'nav.packages' }
      },
      {
        path: 'categories',
        name: 'CategoryManagement',
        component: () => import('./views/CategoryManagement.vue'),
        meta: { requiresPermission: 'manage-categories', titleKey: 'nav.categories' }
      },
      {
        path: 'locations',
        name: 'LocationManagement',
        component: () => import('./views/LocationManagement.vue'),
        meta: { requiresPermission: 'location.manage', titleKey: 'nav.locations' }
      },
      {
        path: 'sales-channels',
        name: 'SalesChannelManagement',
        component: () => import('./views/SalesChannelManagement.vue'),
        meta: { requiresPermission: 'sales_channel.manage', titleKey: 'nav.sales_channels' }
      },
      {
        path: 'media',
        name: 'MediaManagement',
        component: () => import('./views/MediaManagement.vue'),
        meta: { requiresPermission: 'product_image.view', titleKey: 'nav.media' }
      }
    ]
  }
]
