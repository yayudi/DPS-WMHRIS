import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick, ref } from 'vue'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { resetContextualHelpState, useContextualHelp } from '@/core/presentation/composables/useContextualHelp'
import StockTimelineSlider from './StockTimelineSlider.vue'
import StockTimelineFull from './StockTimelineFull.vue'

const getProductStockTimelineMock = vi.fn()

vi.mock('@/modules/analytics/infrastructure/analytics.api', () => ({
  analyticsApi: {
    getProductStockTimeline: (...args: unknown[]) => getProductStockTimelineMock(...args)
  }
}))

vi.mock('@/modules/master_data/application/masterData.store', () => ({
  useMasterDataStore: () => ({
    getReportFilters: vi.fn().mockResolvedValue({ allBuildings: [] })
  })
}))

vi.mock('@/modules/wms/application/useProductSearch', () => ({
  useProductSearch: () => ({
    query: ref(''),
    results: ref([]),
    isSearching: ref(false),
    selectedProduct: ref(null),
    selectProduct: vi.fn(),
    clear: vi.fn()
  })
}))

// API returns newest-first; component reverses so index 0 is oldest.
const sampleNewestFirst = [
  {
    id: 4,
    created_at: '2026-12-04T10:00:00Z',
    movement_type: 'SALE',
    net_change: -5,
    balance_after: 55,
    notes: 'Regular order'
  },
  {
    id: 3,
    created_at: '2026-12-03T10:00:00Z',
    movement_type: 'ADJUSTMENT',
    net_change: -40,
    balance_after: 60,
    notes: 'Sharp drop'
  },
  {
    id: 2,
    created_at: '2026-12-02T10:00:00Z',
    movement_type: 'INBOUND',
    net_change: 80,
    balance_after: 100,
    notes: 'Restock spike'
  },
  {
    id: 1,
    created_at: '2026-12-01T10:00:00Z',
    movement_type: 'INBOUND',
    net_change: 20,
    balance_after: 20,
    notes: 'Opening balance'
  }
]

describe('StockTimeline Phase 2 Contextual Help', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const localeStore = useLocaleStore()
    localeStore.currentLocale = 'en-US'
    localeStore.dictionary = getBaselineDictionary('en-US')
    resetContextualHelpState()
    vi.clearAllMocks()
    getProductStockTimelineMock.mockResolvedValue({
      data: {
        data: sampleNewestFirst,
        totalPages: 1
      }
    })
  })

  afterEach(() => {
    resetContextualHelpState()
  })

  it('mounts tour targets, starts/dismisses tour prompt, and renders sparkline legend', async () => {
    const wrapper = mount(StockTimelineSlider, {
      attachTo: document.body,
      props: { productId: '101' },
      global: { stubs: { 'font-awesome-icon': true } }
    })

    await flushPromises()

    expect(wrapper.find('[data-help-tour="timeline-scrubber"]').exists()).toBe(true)
    expect(wrapper.find('[data-help-tour="timeline-sparkline"]').exists()).toBe(true)
    expect(wrapper.find('[data-help-tour="timeline-compare"]').exists()).toBe(true)

    expect(wrapper.text()).toContain('Inflow surge')
    expect(wrapper.text()).toContain('Sharp drop')
    expect(wrapper.text()).toContain('Selected point')

    const prompt = wrapper.get('[data-testid="timeline-tour-prompt"]')
    expect(prompt.text()).toContain('New here? Take a 3-step tour')

    // Start tour from prompt
    await prompt.findAll('button')[0].trigger('click')
    await nextTick()
    const { activeTourId, endTour, shouldShowTourPrompt } = useContextualHelp()
    expect(activeTourId.value).toBe('stock_timeline')
    expect(wrapper.find('[data-testid="timeline-tour-prompt"]').exists()).toBe(false)

    // Cancel without completion -> prompt reappears, then dismiss persists
    endTour(false)
    await nextTick()
    const reopenedPrompt = wrapper.get('[data-testid="timeline-tour-prompt"]')
    await reopenedPrompt.findAll('button')[1].trigger('click')
    await nextTick()
    expect(wrapper.find('[data-testid="timeline-tour-prompt"]').exists()).toBe(false)
    expect(shouldShowTourPrompt('stock_timeline')).toBe(false)

    wrapper.unmount()
  })

  it('shows compare anchor hint until moved and jumps directly to clicked anomaly dots', async () => {
    const wrapper = mount(StockTimelineSlider, {
      attachTo: document.body,
      props: { productId: '101' },
      global: { stubs: { 'font-awesome-icon': true } }
    })

    await flushPromises()

    // Starts at newest (balance 55)
    expect(wrapper.text()).toContain('55')

    // Toggle Compare Mode -> anchor pinned at current point shows hint
    const compareBtn = wrapper.find('[data-help-tour="timeline-compare"] button')
    await compareBtn.trigger('click')
    await nextTick()

    expect(wrapper.find('[data-testid="compare-anchor-hint"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Compare anchor')

    // Click first anomaly dot (index 1: +80 spike, balance 100)
    const anomalyDots = wrapper.findAll('[data-testid="timeline-anomaly-dot"]')
    expect(anomalyDots.length).toBeGreaterThanOrEqual(2)
    await anomalyDots[0].trigger('click')
    await nextTick()

    expect(wrapper.text()).toContain('100')
    expect(wrapper.find('[data-testid="compare-anchor-hint"]').exists()).toBe(false)

    wrapper.unmount()
  })

  it('ignores arrow key stepping while contextual drawer or walkthrough tour is active', async () => {
    const wrapper = mount(StockTimelineSlider, {
      attachTo: document.body,
      props: { productId: '101' },
      global: { stubs: { 'font-awesome-icon': true } }
    })

    await flushPromises()
    const slider = wrapper.get('input[type="range"]')
    expect((slider.element as HTMLInputElement).value).toBe('3')

    const { openDrawer, closeDrawer, startTour, endTour } = useContextualHelp()
    openDrawer()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    await nextTick()
    expect((slider.element as HTMLInputElement).value).toBe('3')

    closeDrawer()
    startTour('stock_timeline')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    await nextTick()
    expect((slider.element as HTMLInputElement).value).toBe('3')

    endTour(false)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    await nextTick()
    expect((slider.element as HTMLInputElement).value).toBe('2')

    wrapper.unmount()
  })

  it('renders capability hint chips in StockTimelineFull empty state', async () => {
    const wrapper = mount(StockTimelineFull, {
      global: {
        stubs: {
          'font-awesome-icon': true,
          BaseFilterPanel: { template: '<div><slot name="filters" /></div>' },
          BaseSelect: true,
          StockTimelineSlider: true
        }
      }
    })

    await flushPromises()
    expect(wrapper.text()).toContain('Exact historical balance')
    expect(wrapper.text()).toContain('Surge & drop anomaly markers')
    expect(wrapper.text()).toContain('Two-point delta comparison')
  })

  it('renders parsed document reference as a static badge without hover-only upcoming-feature title', async () => {
    getProductStockTimelineMock.mockResolvedValueOnce({
      data: {
        data: [
          {
            id: 10,
            created_at: '2026-12-05T10:00:00Z',
            movement_type: 'INBOUND',
            net_change: 10,
            balance_after: 65,
            notes: 'Restock [Ref: PO-12345]'
          }
        ],
        totalPages: 1
      }
    })

    const wrapper = mount(StockTimelineSlider, {
      props: { productId: '101' },
      global: { stubs: { 'font-awesome-icon': true } }
    })
    await flushPromises()

    const refBadge = wrapper.get('[data-testid="timeline-doc-ref"]')
    expect(refBadge.text()).toContain('PO-12345')
    expect(refBadge.attributes('title')).toBeUndefined()
    expect(refBadge.classes()).not.toContain('cursor-pointer')
  })
})
