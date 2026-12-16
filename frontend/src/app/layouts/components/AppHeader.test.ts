import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import { defineComponent } from 'vue'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import AppHeader from '@/app/layouts/components/AppHeader.vue'

vi.mock('@/core/presentation/composables/useAppHotkeys', async () => {
  const { ref } = await import('vue')
  return {
    useAppHotkeys: vi.fn(),
    isCheatSheetOpen: ref(false)
  }
})

vi.mock('@/core/presentation/composables/usePwaInstall', async () => {
  const { ref } = await import('vue')
  return {
    usePwaInstall: () => ({
      isInstallable: ref(false),
      installPwa: vi.fn()
    })
  }
})

vi.mock('@/modules/master_data/presentation/components/stickers/StickerGeneratorModal.vue', async () => {
  const { defineComponent } = await import('vue')
  return {
    __esModule: true,
    default: defineComponent({ name: 'StickerGeneratorModalStub', render: () => null })
  }
})

vi.mock('@/modules/wms/presentation/components/shared/SalesSimulationModal.vue', async () => {
  const { defineComponent } = await import('vue')
  return {
    __esModule: true,
    default: defineComponent({ name: 'SalesSimulationModalStub', render: () => null })
  }
})

const DummyView = defineComponent({ template: '<div />' })

describe('AppHeader.vue', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('renders WMS breadcrumb in uppercase instead of Wms for /wms/replenishment', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: DummyView },
        { path: '/wms', component: DummyView },
        { path: '/wms/replenishment', component: DummyView }
      ]
    })
    await router.push('/wms/replenishment')
    await router.isReady()

    const wrapper = mount(AppHeader, {
      global: {
        plugins: [router],
        stubs: {
          FontAwesomeIcon: true,
          ThemeSwitcher: true,
          LanguageSwitcher: true,
          NotificationQuickView: true,
          HotkeyCheatSheet: true
        }
      }
    })

    await flushPromises()

    const breadcrumbNav = wrapper.get('nav[aria-label]')
    expect(breadcrumbNav.attributes('aria-label')).toBe('Navigasi halaman')
    expect(breadcrumbNav.text()).toContain('WMS')
    expect(breadcrumbNav.text()).toContain('Replenishment')
    expect(breadcrumbNav.text()).not.toContain('Wms')
  })
})
