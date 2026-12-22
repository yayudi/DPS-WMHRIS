import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { resetOverlayStack } from '@/core/presentation/composables/useOverlayStack'
import InventoryValueStats from './InventoryValueStats.vue'

const getInventoryValueStatisticsMock = vi.fn()

vi.mock('@/modules/analytics/infrastructure/analytics.api', () => ({
  analyticsApi: {
    getInventoryValueStatistics: (...args: unknown[]) => getInventoryValueStatisticsMock(...args),
    getStockBuildingBreakdown: vi.fn().mockResolvedValue({ data: [] })
  }
}))

vi.mock('@/modules/master_data/application/masterData.store', () => ({
  useMasterDataStore: () => ({
    getReportFilters: vi.fn().mockResolvedValue({ allBuildings: [], purposes: [] }),
    getCategories: vi.fn().mockResolvedValue([])
  })
}))

const sampleRows = [
  {
    product_id: 1,
    sku: 'SKU-A',
    name: 'High Value SKU',
    price: 100000,
    total_quantity: 5,
    total_value: 500000,
    percentage: 50
  },
  {
    product_id: 2,
    sku: 'SKU-B',
    name: 'Mid Value SKU',
    price: 50000,
    total_quantity: 10,
    total_value: 500000,
    percentage: 50
  }
]

describe('InventoryValueStats Wave 2A Contextual Help', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const localeStore = useLocaleStore()
    localeStore.currentLocale = 'en-US'
    localeStore.dictionary = getBaselineDictionary('en-US')
    vi.clearAllMocks()
    document.body.innerHTML = ''
    getInventoryValueStatisticsMock.mockResolvedValue({ data: sampleRows })
  })

  afterEach(() => {
    resetOverlayStack()
    document.body.innerHTML = ''
  })

  it('replaces th[title] attributes with 4 non-sorting ContextualHelpTip triggers, chart insights, and empty reset', async () => {
    const wrapper = mount(InventoryValueStats, {
      attachTo: document.body,
      global: {
        stubs: {
          'font-awesome-icon': true,
          VueApexCharts: true,
          StockTimelineModal: true,
          BasePagination: true,
          FilterToggle: true,
          BaseSelect: true
        }
      }
    })

    await flushPromises()

    const headers = wrapper.findAll('thead th')
    expect(headers).toHaveLength(6)
    for (const th of headers) {
      expect(th.attributes('title')).toBeUndefined()
    }

    const tipButtons = wrapper.findAll('thead th button[aria-haspopup="dialog"]')
    expect(tipButtons).toHaveLength(4)

    await tipButtons[2].trigger('click')
    await nextTick()
    expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain('HPP × Total Stock')

    const chartTab = wrapper.findAll('button').find(btn => btn.text().includes('Chart'))
    await chartTab!.trigger('click')
    await flushPromises()

    const insights = wrapper.findAll('[data-testid="chart-insight"]').map(el => el.text()).join(' | ')
    expect(insights).toContain('Top 2 SKUs hold 100.0% of total asset value')
    expect(insights).toContain('Showing top 2 SKUs ranked by gross value')

    const tableTab = wrapper.findAll('button').find(btn => btn.text().includes('Table'))
    await tableTab!.trigger('click')
    await flushPromises()

    getInventoryValueStatisticsMock.mockResolvedValueOnce({ data: [] })
    const filterBar = wrapper.findComponent({ name: 'FilterBar' })
    const currentModel = filterBar.props('modelValue') as Record<string, unknown>
    filterBar.vm.$emit('update:modelValue', { ...currentModel, searchQuery: 'MISSING' })
    filterBar.vm.$emit('change')
    await flushPromises()

    const resetBtn = wrapper.find('[data-testid="inventory-reset-filters"]')
    expect(resetBtn.exists()).toBe(true)

    getInventoryValueStatisticsMock.mockResolvedValueOnce({ data: sampleRows })
    await resetBtn.trigger('click')
    await flushPromises()
    expect(wrapper.find('tbody tr td').text()).toContain('SKU-A')

    wrapper.unmount()
  })
})
