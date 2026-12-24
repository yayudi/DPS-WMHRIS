import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { clearCues } from '@/core/presentation/composables/useCue'
import NProgress from 'nprogress'
import 'nprogress/nprogress.css'

import { authRoutes } from '@/modules/auth/presentation/auth.routes'
import { hrRoutes } from '@/modules/hr/presentation/hr.routes'
import { masterDataRoutes } from '@/modules/master_data/presentation/master_data.routes'
import { mediaRoutes } from '@/modules/media/presentation/media.routes'
import { wmsRoutes } from '@/modules/wms/presentation/wms.routes'
import { analyticsRoutes } from '@/modules/analytics/presentation/analytics.routes'
import { settingsRoutes } from '@/modules/settings/presentation/settings.routes'

NProgress.configure({ showSpinner: false })

const devRoutes: RouteRecordRaw[] = import.meta.env.DEV
  ? [
      {
        path: '/__dev/ui-kit',
        name: 'DevUiKit',
        component: () => import('@/core/presentation/views/DevUiKitShowcase.vue'),
        meta: { hideLayout: true }
      }
    ]
  : []

const routes: RouteRecordRaw[] = [
  // --- ROOT REDIRECT ---
  { path: '/', redirect: { name: 'WMS' } },

  // --- DOMAIN MODULE ROUTES ---
  ...authRoutes,
  ...hrRoutes,
  ...masterDataRoutes,
  ...mediaRoutes,
  ...wmsRoutes,
  ...analyticsRoutes,
  ...settingsRoutes,
  ...devRoutes,

  // --- FALLBACK ---
  {
    path: '/:pathMatch(.*)*',
    name: 'NotFound',
    component: () => import('@/core/presentation/components/ui/NotFound.vue')
  }
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes
})

// --- NAVIGATION GUARD ---
router.beforeEach(async (to, from, next) => {
  NProgress.start()
  const auth = useAuthStore()

  const isLoggedIn = auth.isAuthenticated

  // Guest Only Logic (Login page)
  if (to.name === 'Login' && isLoggedIn) {
    return next({ name: 'WMS' })
  }

  // Auth Requirement Logic
  if (to.meta.requiresAuth && !isLoggedIn) {
    return next({ name: 'Login', query: { redirect: to.fullPath } })
  }

  // Permission / RBAC Logic
  if (to.meta.requiresPermission) {
    const requiredPermission = to.meta.requiresPermission as string

    // Cek permission menggunakan method store
    if (!auth.hasPermission(requiredPermission)) {
      return next({ name: 'WMS' })
    }
  }

  // Proceed
  next()
})

const APP_DEFAULT_TITLE = 'DPS Office - WMS & HRIS'

/**
 * Resolves a localized document title from route metadata (`meta.titleKey`).
 * Falls back to the default application title when no matching key exists.
 */
export function resolveRouteDocumentTitle(
  meta: Record<string, unknown>,
  dictionary: Record<string, string>
): string {
  const titleKey = typeof meta.titleKey === 'string' ? meta.titleKey : ''
  if (titleKey) {
    const localized = dictionary[titleKey]
    if (localized) {
      return `${localized} — DPS Office`
    }
  }
  return APP_DEFAULT_TITLE
}

router.afterEach((to, from) => {
  NProgress.done()
  if (from.matched.length > 0 && to.path !== from.path) {
    clearCues()
  }
  if (typeof document !== 'undefined') {
    const localeStore = useLocaleStore()
    document.title = resolveRouteDocumentTitle(to.meta, localeStore.dictionary)
  }
})

export default router
