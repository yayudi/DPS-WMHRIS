import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { defineComponent } from 'vue'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import { stickerApi } from '@/modules/master_data/infrastructure/sticker.api'
import StickerGeneratorModal from './StickerGeneratorModal.vue'

vi.mock('@/modules/master_data/infrastructure/sticker.api', () => ({
  stickerApi: {
    fetchStickerTemplates: vi.fn().mockResolvedValue([]),
    fetchPaperSizes: vi.fn().mockResolvedValue([]),
    deleteStickerTemplate: vi.fn()
  }
}))

vi.mock('./PaperSizeManagerModal.vue', () => ({
  default: { template: '<div />' }
}))
vi.mock('./StickerTemplateBuilder.vue', () => ({
  default: { template: '<div />' }
}))
vi.mock('./DynamicStickerRenderer.vue', () => ({
  default: { template: '<div />' }
}))

const DummyView = defineComponent({ template: '<div />' })

describe('StickerGeneratorModal.vue contextual help', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    const localeStore = useLocaleStore()
    localeStore.currentLocale = 'en-US'
    localeStore.dictionary = getBaselineDictionary('en-US')
  })

  it('shows inline paper-size hint and navigates to /guide?topic=sticker when permitted', async () => {
    const authStore = useAuthStore()
    vi.spyOn(authStore, 'hasPermission').mockImplementation(perm => perm === 'product.manage')
    vi.mocked(stickerApi.fetchStickerTemplates).mockResolvedValue([])
    vi.mocked(stickerApi.fetchPaperSizes).mockResolvedValue([])

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', name: 'Home', component: DummyView },
        { path: '/guide', name: 'Guide', component: DummyView }
      ]
    })
    await router.push('/')
    await router.isReady()

    const wrapper = mount(StickerGeneratorModal, {
      props: { show: true },
      global: {
        plugins: [router],
        stubs: {
          Teleport: true,
          'font-awesome-icon': true,
          DpvStickerTemplate: true,
          DynamicStickerRenderer: true,
          StickerTemplateBuilder: true,
          PaperSizeManagerModal: true,
          ProductSearchSelector: true,
          ScannerToggle: true
        }
      }
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="sticker-paper-hint"]').text()).toContain('Default template')

    const guideBtn = wrapper.find('[data-testid="sticker-guide-link"]')
    expect(guideBtn.exists()).toBe(true)
    await guideBtn.trigger('click')
    await flushPromises()

    expect(wrapper.emitted('close')).toBeTruthy()
    expect(router.currentRoute.value.fullPath).toBe('/guide?topic=sticker')
  })

  it('hides the /guide?topic=sticker shortcut when user lacks product.manage permission', async () => {
    const authStore = useAuthStore()
    vi.spyOn(authStore, 'hasPermission').mockReturnValue(false)

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', name: 'Home', component: DummyView },
        { path: '/guide', name: 'Guide', component: DummyView }
      ]
    })
    await router.push('/')
    await router.isReady()

    const wrapper = mount(StickerGeneratorModal, {
      props: { show: true },
      global: {
        plugins: [router],
        stubs: {
          Teleport: true,
          'font-awesome-icon': true,
          DpvStickerTemplate: true,
          DynamicStickerRenderer: true,
          StickerTemplateBuilder: true,
          PaperSizeManagerModal: true,
          ProductSearchSelector: true,
          ScannerToggle: true
        }
      }
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="sticker-guide-link"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sticker-paper-hint"]').exists()).toBe(true)
  })
})
