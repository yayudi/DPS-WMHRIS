import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import PaperSizeManagerModal from './PaperSizeManagerModal.vue'

vi.mock('@/modules/master_data/infrastructure/sticker.api', () => ({
  stickerApi: {
    fetchPaperSizes: vi.fn().mockResolvedValue([]),
    createPaperSize: vi.fn(),
    updatePaperSize: vi.fn(),
    deletePaperSize: vi.fn()
  }
}))

describe('PaperSizeManagerModal.vue contextual help', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const localeStore = useLocaleStore()
    localeStore.currentLocale = 'en-US'
    localeStore.dictionary = getBaselineDictionary('en-US')
  })

  it('shows inline thermal-vs-grid hint and ContextualHelpTip without hover-only input titles', async () => {
    const wrapper = mount(PaperSizeManagerModal, {
      props: { show: true },
      global: {
        stubs: {
          Teleport: true,
          'font-awesome-icon': true
        }
      }
    })
    await flushPromises()

    const addBtn = wrapper.findAll('button').find(btn => btn.text().includes('Add') || btn.text().includes('Create'))
    expect(addBtn).toBeDefined()
    await addBtn!.trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="paper-layout-hint"]').text()).toContain('1×1')
    expect(wrapper.find('button[aria-haspopup="dialog"]').exists()).toBe(true)
    expect(wrapper.findAll('input[title]').length).toBe(0)
  })
})
