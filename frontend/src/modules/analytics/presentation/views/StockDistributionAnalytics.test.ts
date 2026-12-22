import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { resetOverlayStack } from '@/core/presentation/composables/useOverlayStack'
import StockDistributionAnalytics from './StockDistributionAnalytics.vue'

vi.mock('../../infrastructure/analytics.api', () => ({
  analyticsApi: {
    fetchLocationAnalysis: vi.fn().mockResolvedValue({
      success: true,
      data: {
        locationLoads: [
          {
            location_id: 1,
            code: 'A19-R1-T1',
            building: 'A19',
            floor: '1',
            purpose: 'DISPLAY',
            total_products: 4,
            total_quantity: 80
          }
        ],
        duplicateProducts: [
          {
            product_id: 10,
            sku: 'SKU-DUP',
            name: 'Scattered Item',
            purpose: 'DISPLAY',
            location_count: 2,
            locations: 'A19-R1-T1, A19-R2-T1'
          }
        ]
      }
    })
  }
}))

vi.mock('@/core/presentation/composables/useToast', () => ({
  useToast: () => ({ toast: vi.fn() })
}))

describe('StockDistributionAnalytics Wave 2B Contextual Help', () => {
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

  it('removes all th[title] attributes and mounts KPI + purpose ContextualHelpTip triggers', async () => {
    const wrapper = mount(StockDistributionAnalytics, {
      attachTo: document.body,
      global: {
        stubs: {
          'font-awesome-icon': true,
          TriStateSelect: true
        }
      }
    })

    await flushPromises()

    for (const th of wrapper.findAll('thead th')) {
      expect(th.attributes('title')).toBeUndefined()
    }
    expect(wrapper.findAll('button[aria-haspopup="dialog"]')).toHaveLength(3)
    wrapper.unmount()
  })
})
