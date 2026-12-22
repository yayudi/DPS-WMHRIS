import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { resetOverlayStack } from '@/core/presentation/composables/useOverlayStack'
import ShopPerformanceStats from './ShopPerformanceStats.vue'

const fetchShopPerformanceMock = vi.fn()

vi.mock('@/modules/analytics/infrastructure/analytics.api', () => ({
  analyticsApi: {
    fetchShopPerformance: (...args: unknown[]) => fetchShopPerformanceMock(...args)
  }
}))

vi.mock('@/modules/master_data/infrastructure/sales_channel.api', () => ({
  salesChannelApi: {
    fetchAllSalesChannels: vi.fn().mockResolvedValue([])
  }
}))

const sampleResponse = {
  summary: [
    {
      shop_name: 'DPS Official',
      source: 'Shopee',
      total_orders: 10,
      total_items_sold: 30,
      total_revenue: 1500000
    },
    {
      shop_name: 'DPS Store',
      source: 'Tokopedia',
      total_orders: 5,
      total_items_sold: 10,
      total_revenue: 500000
    }
  ],
  dailyTrend: [{ date: '2026-12-01', totalRevenue: 2000000, totalQty: 40, totalOrders: 15 }],
  topProducts: [
    {
      sku: 'SKU-TOP',
      productName: 'Best Seller',
      shopName: 'DPS Official',
      source: 'Shopee',
      totalSold: 25,
      revenue: 1200000
    }
  ],
  comparison: {
    current: { totalRevenue: 2000000, totalOrders: 15, totalItemsSold: 40 },
    previous: { totalRevenue: 1000000, totalOrders: 10, totalItemsSold: 25 },
    delta: { revenue: 100, orders: 50, items: 60 }
  }
}

describe('ShopPerformanceStats Wave 2A Contextual Help', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const localeStore = useLocaleStore()
    localeStore.currentLocale = 'en-US'
    localeStore.dictionary = getBaselineDictionary('en-US')
    vi.clearAllMocks()
    document.body.innerHTML = ''
    fetchShopPerformanceMock.mockResolvedValue(sampleResponse)
  })

  afterEach(() => {
    resetOverlayStack()
    document.body.innerHTML = ''
  })

  it('removes th[title] across Summary and Top Products, adds tips & takeaways, and exposes empty reset', async () => {
    const wrapper = mount(ShopPerformanceStats, {
      attachTo: document.body,
      global: {
        stubs: {
          'font-awesome-icon': true,
          VueApexCharts: true,
          FilterToggle: true
        }
      }
    })

    await flushPromises()

    // Summary tab headers: 0 native title attributes, 5 metric tips (+ 1 on AOV KPI card)
    const summaryHeaders = wrapper.findAll('thead th')
    expect(summaryHeaders).toHaveLength(7)
    for (const th of summaryHeaders) {
      expect(th.attributes('title')).toBeUndefined()
    }
    expect(wrapper.findAll('thead th button[aria-haspopup="dialog"]')).toHaveLength(5)
    expect(wrapper.find('[data-testid="shop-revenue-insight"]').text()).toContain('DPS Official leads with 75.0%')

    // Click AOV tip
    const allTips = wrapper.findAll('button[aria-haspopup="dialog"]')
    await allTips[0].trigger('click')
    await nextTick()
    expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain('Total Revenue ÷ Total Orders')

    // Top products tab: 0 native title attributes, 2 metric tips
    const topProductsTab = wrapper.findAll('button').find(btn => btn.text().includes('Top Selling Products'))
    expect(topProductsTab).toBeDefined()
    await topProductsTab!.trigger('click')
    await flushPromises()
    const topHeaders = wrapper.findAll('thead th')
    expect(topHeaders).toHaveLength(7)
    for (const th of topHeaders) {
      expect(th.attributes('title')).toBeUndefined()
    }
    expect(wrapper.findAll('thead th button[aria-haspopup="dialog"]')).toHaveLength(2)

    // Comparison tab takeaway
    const compTab = wrapper.findAll('button').find(btn => btn.text().includes('Period Comparison'))
    expect(compTab).toBeDefined()
    await compTab!.trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="shop-comparison-insight"]').text()).toContain('Revenue changed +100%')

    // Empty state reset button after changing filter
    fetchShopPerformanceMock.mockResolvedValueOnce({ summary: [], dailyTrend: [], topProducts: [], comparison: {} })
    const filterBar = wrapper.findComponent({ name: 'FilterBar' })
    const currentModel = filterBar.props('modelValue') as Record<string, unknown>
    filterBar.vm.$emit('update:modelValue', { ...currentModel, reportType: 'annual' })
    filterBar.vm.$emit('change')
    await flushPromises()

    expect(wrapper.find('[data-testid="shop-reset-filters"]').exists()).toBe(true)

    wrapper.unmount()
  })
})
