import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { resetOverlayStack } from '@/core/presentation/composables/useOverlayStack'
import TimePerformanceStats from './TimePerformanceStats.vue'

vi.mock('@/modules/analytics/infrastructure/analytics.api', () => ({
  analyticsApi: {
    getStockMovementStatistics: vi.fn().mockResolvedValue({
      data: {
        timeline: [
          { date: '2026-12-01', total_in: 120, total_out: 80 },
          { date: '2026-12-02', total_in: 40, total_out: 60 }
        ]
      }
    })
  }
}))

vi.mock('@/modules/master_data/application/masterData.store', () => ({
  useMasterDataStore: () => ({
    getReportFilters: vi.fn().mockResolvedValue({ allBuildings: [] })
  })
}))

describe('TimePerformanceStats Wave 2B Contextual Help', () => {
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

  it('removes th[title], renders 3 ContextualHelpTip triggers, and displays period totals insight', async () => {
    const wrapper = mount(TimePerformanceStats, {
      attachTo: document.body,
      global: {
        stubs: {
          'font-awesome-icon': true,
          VueApexCharts: true,
          DateRangeFilter: true,
          SearchInput: true,
          BaseSelect: true
        }
      }
    })

    await flushPromises()

    const headers = wrapper.findAll('thead th')
    expect(headers).toHaveLength(4)
    for (const th of headers) {
      expect(th.attributes('title')).toBeUndefined()
    }

    const tips = wrapper.findAll('thead th button[aria-haspopup="dialog"]')
    expect(tips).toHaveLength(3)

    expect(wrapper.find('[data-testid="time-perf-insight"]').text()).toContain('+160 inbound · 140 outbound · +20 net')

    await tips[2].trigger('click')
    await nextTick()
    expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain('Inbound − Outbound')

    wrapper.unmount()
  })
})
