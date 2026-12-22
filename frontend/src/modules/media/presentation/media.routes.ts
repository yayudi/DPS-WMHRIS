import type { RouteRecordRaw } from 'vue-router'

export const mediaRoutes: RouteRecordRaw[] = [
  {
    path: '/media',
    name: 'MediaManagement',
    component: () => import('./views/MediaManagement.vue'),
    meta: {
      requiresAuth: true,
      requiresPermission: 'product_image.view',
      titleKey: 'nav.media'
    }
  }
]
