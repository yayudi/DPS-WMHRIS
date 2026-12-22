import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { resetContextualHelpState, useContextualHelp } from '@/core/presentation/composables/useContextualHelp'
import { resetOverlayStack } from '@/core/presentation/composables/useOverlayStack'
import LocationCapacityStats from './LocationCapacityStats.vue'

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
            purpose: 'WAREHOUSE',
            total_products: 3,
            total_quantity: 120,
            total_weight: 24000,
            total_cbm: 0.45
          }
        ]
      }
    }),
    fetchLocationCapacityDetails: vi.fn().mockResolvedValue({ success: true, data: [] }),
    exportLocationAnalysis: vi.fn()
  }
}))

vi.mock('@/modules/master_data/application/masterData.store', () => ({
  useMasterDataStore: () => ({
    categories: [],
    getCategories: vi.fn().mockResolvedValue([])
  })
}))

vi.mock('@/core/presentation/composables/useToast', () => ({
  useToast: () => ({ toast: vi.fn() })
}))

vi.mock('@/core/presentation/stores/downloadStore', () => ({
  useDownloadStore: () => ({ notifyNewJob: vi.fn() })
}))

describe('LocationCapacityStats Wave 2B Contextual Help', () => {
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
    resetOverlayStack()
    document.body.innerHTML = ''
  })

  it('mounts 3-step tour anchors, removes th[title], renders heatmap legend and 3 tips', async () => {
    const wrapper = mount(LocationCapacityStats, {
      attachTo: document.body,
      global: {
        stubs: {
          'font-awesome-icon': true,
          TriStateSelect: true,
          ProductSearchSelector: true,
          ExportDropdown: true
        }
      }
    })

    await flushPromises()

    expect(wrapper.find('[data-help-tour="capacity-filters"]').exists()).toBe(true)
    expect(wrapper.find('[data-help-tour="capacity-heatmap"]').exists()).toBe(true)
    expect(wrapper.find('[data-help-tour="capacity-table"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('≥ 80% (High)')

    for (const th of wrapper.findAll('thead th')) {
      expect(th.attributes('title')).toBeUndefined()
    }
    const tips = wrapper.findAll('thead th button[aria-haspopup="dialog"]')
    expect(tips).toHaveLength(3)

    // Clicking CBM tip opens formula without sorting
    await tips[2].trigger('click')
    await nextTick()
    expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain('1,000,000')

    // Dismissible tour prompt starts tour
    const prompt = wrapper.get('[data-testid="capacity-tour-prompt"]')
    await prompt.findAll('button')[0].trigger('click')
    expect(useContextualHelp().activeTourId.value).toBe('location_capacity')

    wrapper.unmount()
  })
})
