import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import { defineComponent } from 'vue'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import App from '@/App.vue'
import { useAuthStore } from '@/modules/auth/application/auth.store'

vi.mock('@/core/presentation/composables/useTheme', () => ({
  useTheme: () => ({ initTheme: vi.fn() })
}))

vi.mock('@/core/presentation/composables/useAppHotkeys', () => ({
  useLanguageHotkey: vi.fn()
}))

vi.mock('@/core/presentation/composables/useMobile', async () => {
  const { ref } = await import('vue')
  return { useMobile: () => ({ isMobile: ref(false) }) }
})

const DummyView = defineComponent({ template: '<div />' })
const AppHeaderStub = defineComponent({
  name: 'AppHeader',
  emits: ['logout'],
  template: '<button data-testid="stub-logout" @click="$emit(\'logout\')">Logout</button>'
})

describe('App.vue logout wiring', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    vi.clearAllMocks()
  })

  it('wires AppHeader @logout in primary layout, calls auth.logout(), and redirects to /login', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/wms', name: 'WMS', component: DummyView },
        { path: '/login', name: 'Login', component: DummyView }
      ]
    })

    const auth = useAuthStore()
    auth.setUser({ id: 7, username: 'operator', role_id: 2, permissions: [] })
    const logoutSpy = vi.spyOn(auth, 'logout').mockImplementation(async () => {
      auth.clearToken()
    })

    await router.push('/wms')
    await router.isReady()

    const wrapper = mount(App, {
      global: {
        plugins: [router],
        stubs: {
          AppHeader: AppHeaderStub,
          GlobalSidebar: true,
          JobManager: true,
          PwaUpdatePrompt: true,
          PwaInstallBanner: true,
          ToastContainer: true,
          DialogContainer: true,
          HelpWalkthroughOverlay: true
        }
      }
    })

    await flushPromises()
    await wrapper.get('[data-testid="stub-logout"]').trigger('click')
    await flushPromises()

    expect(logoutSpy).toHaveBeenCalledOnce()
    expect(router.currentRoute.value.path).toBe('/login')
  })
})
