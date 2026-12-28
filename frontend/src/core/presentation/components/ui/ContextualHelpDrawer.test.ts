import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { defineComponent, nextTick } from 'vue'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import { resetContextualHelpState, useContextualHelp } from '@/core/presentation/composables/useContextualHelp'
import { resetOverlayStack } from '@/core/presentation/composables/useOverlayStack'
import ContextualHelpDrawer from './ContextualHelpDrawer.vue'

const DummyView = defineComponent({ template: '<div />' })

function createTestRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/wms', name: 'WMS', component: DummyView },
      { path: '/wms/batch-movement', name: 'WMSBatchMovement', component: DummyView },
      { path: '/analytics/stock-movement', name: 'StockMovement', component: DummyView },
      { path: '/analytics/stock-timeline', name: 'StockTimeline', component: DummyView },
      { path: '/wms/batch-adjustment', name: 'WMSBatchAdjustment', component: DummyView },
      { path: '/settings/users', name: 'UserManagement', component: DummyView },
      { path: '/guide', name: 'Guide', component: DummyView }
    ]
  })
}

describe('ContextualHelpDrawer.vue', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const localeStore = useLocaleStore()
    localeStore.currentLocale = 'en-US'
    localeStore.dictionary = getBaselineDictionary('en-US')
    resetContextualHelpState()
    resetOverlayStack()
    document.body.innerHTML = ''
  })

  afterEach(() => {
    resetContextualHelpState()
    resetOverlayStack()
    document.body.innerHTML = ''
  })

  it('renders registry metrics and deep-link for StockMovement and closes on Escape', async () => {
    const authStore = useAuthStore()
    vi.spyOn(authStore, 'hasPermission').mockImplementation(perm => perm === 'report.view')

    const router = createTestRouter()
    await router.push('/analytics/stock-movement')
    await router.isReady()

    const wrapper = mount(ContextualHelpDrawer, {
      attachTo: document.body,
      global: {
        plugins: [router],
        stubs: { 'font-awesome-icon': true }
      }
    })

    const { openDrawer, isDrawerOpen } = useContextualHelp()
    openDrawer()
    await flushPromises()

    const text = document.body.textContent ?? ''
    expect(text).toContain('Stock Movement')
    expect(text).toContain('Days of Inventory')
    expect(text).toContain('Open Full Guide')

    const link = document.body.querySelector('a[href="/guide?topic=analytics_stock_movement"]')
    expect(link).not.toBeNull()

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await nextTick()
    expect(isDrawerOpen.value).toBe(false)
    wrapper.unmount()
  })

  it('shows tour CTA only when targets are mounted on StockTimeline', async () => {
    const router = createTestRouter()
    await router.push('/analytics/stock-timeline')
    await router.isReady()

    const wrapper = mount(ContextualHelpDrawer, {
      attachTo: document.body,
      global: {
        plugins: [router],
        stubs: { 'font-awesome-icon': true }
      }
    })

    const { openDrawer, closeDrawer, activeTourId, isDrawerOpen } = useContextualHelp()
    openDrawer()
    await flushPromises()
    await nextTick()

    expect(document.body.textContent).toContain('Select a product first')
    expect(document.body.textContent).not.toContain('Start interactive walkthrough')

    // Mount a tour target element and reopen drawer
    closeDrawer()
    await nextTick()
    const target = document.createElement('div')
    target.setAttribute('data-help-tour', 'timeline-scrubber')
    document.body.appendChild(target)

    openDrawer()
    await flushPromises()
    await nextTick()

    const tourBtn = Array.from(document.body.querySelectorAll('button')).find(btn =>
      btn.textContent?.includes('Start interactive walkthrough')
    )
    expect(tourBtn).toBeDefined()
    tourBtn!.click()
    await nextTick()

    expect(activeTourId.value).toBe('stock_timeline')
    expect(isDrawerOpen.value).toBe(false)
    wrapper.unmount()
  })

  it('renders legacy bridge hint and generic fallback cleanly', async () => {
    const authStore = useAuthStore()
    vi.spyOn(authStore, 'hasPermission').mockImplementation(perm => perm === 'stock_adjustment.manage')

    const router = createTestRouter()
    await router.push('/wms/batch-adjustment')
    await router.isReady()

    const wrapper = mount(ContextualHelpDrawer, {
      attachTo: document.body,
      global: {
        plugins: [router],
        stubs: { 'font-awesome-icon': true }
      }
    })

    const { openDrawer } = useContextualHelp()
    openDrawer()
    await flushPromises()

    expect(document.body.querySelector('a[href="/guide?topic=opname"]')).not.toBeNull()
    expect(document.body.textContent).toContain('step-by-step article')

    await router.push('/settings/users')
    await flushPromises()

    expect(document.body.textContent).toContain('Need a hand?')
    expect(document.body.querySelector('a[href="/guide"]')).not.toBeNull()
    wrapper.unmount()
  })

  it('shows auth-open wms_dashboard topic on /wms and falls back on unauthorized legacy bridge routes', async () => {
    const authStore = useAuthStore()
    vi.spyOn(authStore, 'hasPermission').mockReturnValue(false)

    const router = createTestRouter()
    await router.push('/wms')
    await router.isReady()

    const wrapper = mount(ContextualHelpDrawer, {
      attachTo: document.body,
      global: {
        plugins: [router],
        stubs: { 'font-awesome-icon': true }
      }
    })

    const { openDrawer } = useContextualHelp()
    openDrawer()
    await flushPromises()

    expect(document.body.textContent).toContain('WMS Product & Stock Dashboard')
    expect(document.body.textContent).toContain('Virtual Package Stock')
    expect(document.body.querySelector('a[href="/guide?topic=wms_dashboard"]')).not.toBeNull()

    await router.push('/wms/batch-movement')
    await flushPromises()

    expect(document.body.textContent).toContain('Need a hand?')
    expect(document.body.textContent).not.toContain('step-by-step article')
    expect(document.body.querySelector('a[href="/guide?topic=movement"]')).toBeNull()
    expect(document.body.querySelector('a[href="/guide"]')).not.toBeNull()
    wrapper.unmount()
  })

  it('shows restore hidden tips button when hints or prompts are dismissed and restores them', async () => {
    const router = createTestRouter()
    await router.push('/wms')
    await router.isReady()

    const { openDrawer, dismissHint, dismissPrompt, shouldShowHint, shouldShowTourPrompt } = useContextualHelp()
    dismissHint('analytics.overview.health_insight')
    dismissPrompt('stock_timeline')

    const wrapper = mount(ContextualHelpDrawer, {
      attachTo: document.body,
      global: {
        plugins: [router],
        stubs: { 'font-awesome-icon': true }
      }
    })

    openDrawer()
    await flushPromises()

    const restoreBtn = document.body.querySelector<HTMLButtonElement>('[data-testid="restore-dismissed-hints-btn"]')
    expect(restoreBtn).not.toBeNull()
    expect(restoreBtn?.textContent).toContain('2')

    restoreBtn!.click()
    await nextTick()

    expect(shouldShowHint('analytics.overview.health_insight')).toBe(true)
    expect(shouldShowTourPrompt('stock_timeline')).toBe(true)
    expect(document.body.querySelector('[data-testid="restore-dismissed-hints-btn"]')).toBeNull()
    wrapper.unmount()
  })
})
