import type { RouteRecordRaw } from 'vue-router'

export const settingsRoutes: RouteRecordRaw[] = [
  // --- GENERAL APP / SETTINGS ROUTES ---
  {
    path: '/guide',
    name: 'Guide',
    component: () => import('./views/GuideView.vue'),
    meta: { requiresAuth: true, titleKey: 'settings.guide.title' }
  },

  // --- NOTIFICATION ROUTES ---
  {
    path: '/notifications',
    name: 'NotificationCenter',
    component: () => import('./views/notifications/NotificationCenter.vue'),
    meta: { requiresAuth: true, titleKey: 'settings.notifications.center_title' }
  },
  {
    path: '/notifications/preferences',
    name: 'NotificationPreferences',
    component: () => import('./views/notifications/NotificationPreferences.vue'),
    meta: { requiresAuth: true, titleKey: 'settings.notifications.pref_title' }
  },

  // --- SETTINGS / ADMIN DOMAIN ---
  {
    path: '/settings',
    component: () => import('@/app/layouts/RouterViewWrapper.vue'),
    meta: { requiresAuth: true },
    children: [
      { path: '', redirect: '/settings/users' },
      {
        path: 'users',
        name: 'UserManagement',
        component: () => import('./views/UserManagement.vue'),
        meta: { requiresPermission: 'user.manage', titleKey: 'nav.users' }
      },
      {
        path: 'roles',
        name: 'RoleManagement',
        component: () => import('./views/RoleManagement.vue'),
        meta: { requiresPermission: 'role.manage', titleKey: 'nav.roles' }
      },
      {
        path: 'logs',
        name: 'Logs',
        component: () => import('./views/LogsView.vue'),
        meta: { requiresPermission: 'system_log.view', titleKey: 'nav.logs' }
      },
      {
        path: 'localization',
        name: 'LocalizationManagement',
        component: () => import('./views/LocalizationManagement.vue'),
        meta: { requiresPermission: 'system.localization.manage', titleKey: 'nav.localization' }
      }
    ]
  }
]
