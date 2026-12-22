import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { resetOverlayStack } from '@/core/presentation/composables/useOverlayStack'
import StockRequests from './StockRequests.vue'

vi.mock('@/modules/wms/infrastructure/stockRequest.api', () => ({
  stockRequestApi: {
    fetchStockRequests: vi.fn().mockResolvedValue({ data: [], meta: { total: 0, totalPages: 1 } })
  }
}))

vi.mock('@/core/presentation/composables/useToast', () => ({
  useToast: () => ({ toast: vi.fn() })
}))

vi.mock('@/core/presentation/composables/useFirebaseSync', () => ({
  useFirebaseSync: vi.fn()
}))

describe('StockRequests Wave 3A Contextual Help', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const localeStore = useLocaleStore()
    localeStore.currentLocale = 'en-US'
    localeStore.dictionary = getBaselineDictionary('en-US')
    document.body.innerHTML = ''
  })

  afterEach(() => {
    resetOverlayStack()
    document.body.innerHTML = ''
  })

  it('renders inline lifecycle strip and opens lifecycle ContextualHelpTip popover', async () => {
    const wrapper = mount(StockRequests, {
      attachTo: document.body,
      global: {
        stubs: {
          'font-awesome-icon': true,
          StockRequestModal: true,
          BasePagination: true,
          Teleport: true
        }
      }
    })

    await flushPromises()

    const hint = wrapper.get('[data-testid="stock-request-lifecycle-hint"]')
    expect(hint.text()).toContain('PENDING → APPROVED → SHIPPED → COMPLETED')

    await hint.get('button[aria-haspopup="dialog"]').trigger('click')
    await nextTick()
    expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain('Request Status Lifecycle')

    wrapper.unmount()
  })
})
