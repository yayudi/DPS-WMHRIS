import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { resetContextualHelpState, useContextualHelp } from '@/core/presentation/composables/useContextualHelp'
import SpreadsheetTransaction from './SpreadsheetTransaction.vue'

vi.mock('@/modules/master_data/application/masterData.store', () => ({
  useMasterDataStore: () => ({
    getLocations: vi.fn().mockResolvedValue([])
  })
}))

vi.mock('@/core/presentation/composables/useToast', () => ({
  useToast: () => ({ toast: vi.fn() })
}))

vi.mock('@/modules/wms/infrastructure/stock.api', () => ({
  stockApi: { processBatchMovement: vi.fn() }
}))

describe('SpreadsheetTransaction Wave 3A Contextual Help', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const localeStore = useLocaleStore()
    localeStore.currentLocale = 'en-US'
    localeStore.dictionary = getBaselineDictionary('en-US')
    resetContextualHelpState()
    document.body.innerHTML = ''
  })

  afterEach(() => {
    resetContextualHelpState()
    document.body.innerHTML = ''
  })

  it('mounts 3-step tour anchors, updates inline hint per mode, and launches tour from prompt', async () => {
    const wrapper = mount(SpreadsheetTransaction, {
      attachTo: document.body,
      global: {
        stubs: {
          'font-awesome-icon': true,
          SmartSpreadsheet: true,
          HotkeyBanner: true
        }
      }
    })

    await flushPromises()

    expect(wrapper.find('[data-help-tour="spreadsheet-mode"]').exists()).toBe(true)
    expect(wrapper.find('[data-help-tour="spreadsheet-grid"]').exists()).toBe(true)
    expect(wrapper.find('[data-help-tour="spreadsheet-actions"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="spreadsheet-mode-hint"]').text()).toContain('Transfer mode')

    const inboundBtn = wrapper.findAll('button').find(btn => btn.text().includes('Inbound'))
    await inboundBtn!.trigger('click')
    expect(wrapper.get('[data-testid="spreadsheet-mode-hint"]').text()).toContain('Inbound mode')

    const prompt = wrapper.get('[data-testid="spreadsheet-tour-prompt"]')
    await prompt.findAll('button')[0].trigger('click')
    expect(useContextualHelp().activeTourId.value).toBe('wms_spreadsheet')

    wrapper.unmount()
  })
})
