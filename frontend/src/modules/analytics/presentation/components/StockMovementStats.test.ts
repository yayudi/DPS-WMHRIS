import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { resetOverlayStack } from '@/core/presentation/composables/useOverlayStack'
import StatsChartCard from './shared/StatsChartCard.vue'
import StockMovementStats from './StockMovementStats.vue'

const getStockMovementStatisticsMock = vi.fn()

vi.mock('@/modules/analytics/infrastructure/analytics.api', () => ({
  analyticsApi: {
    getStockMovementStatistics: (...args: unknown[]) => getStockMovementStatisticsMock(...args),
    getStockBuildingBreakdown: vi.fn().mockResolvedValue({ data: [] }),
    requestStatisticExport: vi.fn()
  }
}))

vi.mock('@/modules/master_data/application/masterData.store', () => ({
  useMasterDataStore: () => ({
    getReportFilters: vi.fn().mockResolvedValue({ allBuildings: [] }),
    getCategories: vi.fn().mockResolvedValue([])
  })
}))

vi.mock('@/modules/auth/application/auth.store', () => ({
  useAuthStore: () => ({
    hasPermission: () => false
  })
}))

vi.mock('@/core/presentation/composables/useToast', () => ({
  useToast: () => ({ toast: vi.fn() })
}))

vi.mock('@/core/presentation/stores/downloadStore', () => ({
  useDownloadStore: () => ({ notifyNewJob: vi.fn() })
}))

const sampleSummary = [
  {
    product_id: 1,
    sku: 'SKU-CRIT',
    name: 'Fast Critical Item',
    total_sold: 60,
    total_inbound: 100,
    current_stock: 10,
    avg_daily_sales: 6,
    days_of_inventory: 1.7,
    status: 'CRITICAL'
  },
  {
    product_id: 2,
    sku: 'SKU-WARN',
    name: 'Warning Item',
    total_sold: 40,
    total_inbound: 50,
    current_stock: 40,
    avg_daily_sales: 4,
    days_of_inventory: 10,
    status: 'WARNING'
  },
  {
    product_id: 3,
    sku: 'SKU-OVER',
    name: 'Overstock Item',
    total_sold: 0,
    total_inbound: 60,
    current_stock: 150,
    avg_daily_sales: 0,
    days_of_inventory: -1,
    status: 'OVERSTOCK'
  }
]

describe('StatsChartCard & StockMovementStats Phase 3 Contextual Help', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const localeStore = useLocaleStore()
    localeStore.currentLocale = 'en-US'
    localeStore.dictionary = getBaselineDictionary('en-US')
    vi.clearAllMocks()
    document.body.innerHTML = ''
    getStockMovementStatisticsMock.mockResolvedValue({
      data: { summary: sampleSummary }
    })
  })

  afterEach(() => {
    resetOverlayStack()
    document.body.innerHTML = ''
  })

  it('keeps StatsChartCard backwards-compatible without optional help props or insight slot', () => {
    const plainWrapper = mount(StatsChartCard, {
      props: { title: 'Plain Chart', subtitle: 'Subtitle text' },
      slots: { default: '<div class="chart-body">Chart</div>' },
      global: { stubs: { 'font-awesome-icon': true } }
    })

    expect(plainWrapper.text()).toContain('Plain Chart')
    expect(plainWrapper.text()).toContain('Subtitle text')
    expect(plainWrapper.find('[data-testid="chart-insight"]').exists()).toBe(false)
    expect(plainWrapper.find('button[aria-haspopup="dialog"]').exists()).toBe(false)

    const enhancedWrapper = mount(StatsChartCard, {
      props: { title: 'Health Chart', helpMetricId: 'stock_movement_status' },
      slots: {
        insight: '1 critical SKU needs restock.',
        default: '<div class="chart-body">Chart</div>'
      },
      global: { stubs: { 'font-awesome-icon': true } }
    })

    expect(enhancedWrapper.find('[data-testid="chart-insight"]').text()).toContain('1 critical SKU needs restock.')
    expect(enhancedWrapper.find('button[aria-haspopup="dialog"]').exists()).toBe(true)
  })

  it('replaces native th title attributes with 6 ContextualHelpTip triggers that do not sort on click', async () => {
    const wrapper = mount(StockMovementStats, {
      attachTo: document.body,
      global: {
        stubs: {
          'font-awesome-icon': true,
          VueApexCharts: true,
          StockTimelineModal: true,
          BasePagination: true,
          ExportDropdown: true,
          FilterToggle: true,
          BaseSelect: true
        }
      }
    })

    await flushPromises()

    const headers = wrapper.findAll('thead th')
    expect(headers.length).toBe(8)
    for (const th of headers) {
      expect(th.attributes('title')).toBeUndefined()
    }

    const helpButtons = wrapper.findAll('thead th button[aria-haspopup="dialog"]')
    expect(helpButtons.length).toBe(6)

    // Verify first row stays SKU-CRIT (sorted desc by total_sold) after clicking Days help trigger
    expect(wrapper.find('tbody tr td').text()).toContain('SKU-CRIT')
    await helpButtons[4].trigger('click')
    await nextTick()

    expect(wrapper.find('tbody tr td').text()).toContain('SKU-CRIT')
    const dialog = document.body.querySelector('[role="dialog"]')
    expect(dialog?.textContent).toContain('Days of Inventory')
    expect(dialog?.textContent).toContain('Current Stock ÷ Avg. Daily Outbound')

    wrapper.unmount()
  })

  it('renders backend-derived chart takeaways and actionable empty state filter reset', async () => {
    const wrapper = mount(StockMovementStats, {
      attachTo: document.body,
      global: {
        stubs: {
          'font-awesome-icon': true,
          VueApexCharts: true,
          StockTimelineModal: true,
          BasePagination: true,
          ExportDropdown: true,
          FilterToggle: true,
          BaseSelect: true
        }
      }
    })

    await flushPromises()

    // Switch to Chart tab
    const chartTab = wrapper.findAll('button').find(btn => btn.text().includes('Chart'))
    expect(chartTab).toBeDefined()
    await chartTab!.trigger('click')
    await flushPromises()

    const insightsText = wrapper.findAll('[data-testid="chart-insight"]').map(el => el.text()).join(' | ')
    expect(insightsText).toContain('1 critical · 1 warning · 0 negative · 1 overstock (of 3 SKUs).')
    expect(insightsText).toContain('Top 3 SKUs account for 100.0% of total outbound (100 pcs).')
    expect(insightsText).toContain('1 SKUs are flagged Overstock')
    expect(insightsText).toContain('Net surplus: Inbound exceeds Outbound by +110 pcs')
    expect(insightsText).toContain('Top-left = fast-moving & low stock')

    // Switch back to Table tab and simulate empty filtered result
    const tableTab = wrapper.findAll('button').find(btn => btn.text().includes('Table'))
    await tableTab!.trigger('click')
    await flushPromises()

    getStockMovementStatisticsMock.mockResolvedValueOnce({ data: { summary: [] } })
    const filterBar = wrapper.findComponent({ name: 'FilterBar' })
    const currentModel = filterBar.props('modelValue') as Record<string, unknown>
    filterBar.vm.$emit('update:modelValue', { ...currentModel, searchQuery: 'NONEXISTENT-SKU' })
    filterBar.vm.$emit('change')
    await flushPromises()

    const resetBtn = wrapper.find('[data-testid="movement-reset-filters"]')
    expect(resetBtn.exists()).toBe(true)

    getStockMovementStatisticsMock.mockResolvedValueOnce({ data: { summary: sampleSummary } })
    await resetBtn.trigger('click')
    await flushPromises()

    expect(wrapper.find('tbody tr td').text()).toContain('SKU-CRIT')
    wrapper.unmount()
  })
})
