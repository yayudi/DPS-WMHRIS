import type { RouteRecordRaw } from 'vue-router'

export const authRoutes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('./views/LoginView.vue'),
    meta: { guestOnly: true, titleKey: 'auth.login.title' }
  },
  {
    path: '/account',
    name: 'Account',
    component: () => import('./views/ProfileView.vue'),
    meta: { requiresAuth: true, titleKey: 'auth.profile.title' }
  }
]
