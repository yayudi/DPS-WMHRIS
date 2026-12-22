import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { defineComponent, nextTick } from 'vue'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { resetContextualHelpState, useContextualHelp } from '@/core/presentation/composables/useContextualHelp'
import { resetOverlayStack } from '@/core/presentation/composables/useOverlayStack'
import HelpWalkthroughOverlay from './HelpWalkthroughOverlay.vue'

const DummyView = defineComponent({ template: '<div />' })

function createTestRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/analytics/stock-timeline', name: 'StockTimeline', component: DummyView },
      { path: '/analytics/location-capacity', name: 'LocationCapacity', component: DummyView },
      { path: '/wms', name: 'WMS', component: DummyView }
    ]
  })
}

function makeRect(top: number, left: number, width: number, height: number): DOMRect {
  return {
    x: left,
    y: top,
    top,
    left,
    width,
    height,
    right: left + width,
    bottom: top + height,
    toJSON: () => ({})
  } as DOMRect
}

function parseFloatingCoords(el: HTMLElement): { x: number; y: number } {
  const transformMatch = el.style.transform.match(/translate\(([-.\d]+)px,\s*([-.\d]+)px\)/)
  if (transformMatch) {
    return { x: Number(transformMatch[1]), y: Number(transformMatch[2]) }
  }
  return {
    x: Number.parseFloat(el.style.left || '0'),
    y: Number.parseFloat(el.style.top || '0')
  }
}

function appendTarget(name: string): HTMLDivElement {
  const el = document.createElement('div')
  el.setAttribute('data-help-tour', name)
  document.body.appendChild(el)
  return el
}

describe('HelpWalkthroughOverlay.vue', () => {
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

  it('skips missing targets, handles Arrow keys without bubbling, and persists completion', async () => {
    const router = createTestRouter()
    await router.push('/analytics/stock-timeline')
    await router.isReady()

    // Only mount 2 of the 3 stock_timeline targets (skipping timeline-sparkline)
    appendTarget('timeline-scrubber')
    appendTarget('timeline-compare')

    const bubbleSpy = vi.fn()
    window.addEventListener('keydown', bubbleSpy)

    const wrapper = mount(HelpWalkthroughOverlay, {
      attachTo: document.body,
      global: {
        plugins: [router],
        stubs: { 'font-awesome-icon': true }
      }
    })

    const { startTour, activeTourId, shouldShowTourPrompt } = useContextualHelp()
    expect(shouldShowTourPrompt('stock_timeline')).toBe(true)
    expect(startTour('stock_timeline')).toBe(true)
    await flushPromises()
    await nextTick()

    expect(document.body.textContent).toContain('Step 1 of 2')
    expect(document.body.textContent).toContain('Scrub through stock history')

    // ArrowRight advances directly to compare step and blocks underlying bubble listener
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))
    await flushPromises()
    await nextTick()

    expect(bubbleSpy).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Step 2 of 2')
    expect(document.body.textContent).toContain('Compare two points in time')

    // ArrowRight on last step completes and persists
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))
    await flushPromises()
    await nextTick()

    expect(activeTourId.value).toBeNull()
    expect(shouldShowTourPrompt('stock_timeline')).toBe(false)

    window.removeEventListener('keydown', bubbleSpy)
    wrapper.unmount()
  })

  it('cancels on Escape or route change without marking tour completed', async () => {
    const router = createTestRouter()
    await router.push('/analytics/stock-timeline')
    await router.isReady()

    appendTarget('timeline-scrubber')

    const wrapper = mount(HelpWalkthroughOverlay, {
      attachTo: document.body,
      global: {
        plugins: [router],
        stubs: { 'font-awesome-icon': true }
      }
    })

    const { startTour, activeTourId, shouldShowTourPrompt } = useContextualHelp()
    expect(startTour('stock_timeline')).toBe(true)
    await flushPromises()

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await nextTick()

    expect(activeTourId.value).toBeNull()
    expect(shouldShowTourPrompt('stock_timeline')).toBe(true)

    expect(startTour('stock_timeline')).toBe(true)
    await flushPromises()
    await router.push('/wms')
    await flushPromises()

    expect(activeTourId.value).toBeNull()
    expect(shouldShowTourPrompt('stock_timeline')).toBe(true)
    wrapper.unmount()
  })

function setMockViewport(width: number, height: number): () => void {
  const origInnerW = window.innerWidth
  const origInnerH = window.innerHeight
  const origClientW = Object.getOwnPropertyDescriptor(document.documentElement, 'clientWidth')
  const origClientH = Object.getOwnPropertyDescriptor(document.documentElement, 'clientHeight')

  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height })
  Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: width })
  Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: height })

  return () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: origInnerW })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: origInnerH })
    if (origClientW) {
      Object.defineProperty(document.documentElement, 'clientWidth', origClientW)
    } else {
      delete (document.documentElement as unknown as Record<string, unknown>).clientWidth
    }
    if (origClientH) {
      Object.defineProperty(document.documentElement, 'clientHeight', origClientH)
    } else {
      delete (document.documentElement as unknown as Record<string, unknown>).clientHeight
    }
  }
}

  it('keeps the walkthrough card inside the viewport and clamps spotlight for tall full-screen targets', async () => {
    const restoreViewport = setMockViewport(1280, 720)

    const router = createTestRouter()
    await router.push('/analytics/location-capacity')
    await router.isReady()

    const scrollContainer = document.createElement('main')
    scrollContainer.style.overflowY = 'auto'
    scrollContainer.getBoundingClientRect = () => makeRect(50, 0, 1280, 670)
    document.body.appendChild(scrollContainer)

    const tallTable = document.createElement('div')
    tallTable.setAttribute('data-help-tour', 'capacity-table')
    tallTable.getBoundingClientRect = () => makeRect(54, 24, 1232, 800)
    const scrollIntoViewSpy = vi.fn()
    tallTable.scrollIntoView = scrollIntoViewSpy
    scrollContainer.appendChild(tallTable)

    const wrapper = mount(HelpWalkthroughOverlay, {
      attachTo: document.body,
      global: {
        plugins: [router],
        stubs: { 'font-awesome-icon': true }
      }
    })

    const { startTour } = useContextualHelp()
    expect(startTour('location_capacity')).toBe(true)
    await flushPromises()
    await nextTick()

    const card = document.body.querySelector<HTMLElement>('[data-testid="walkthrough-card"]')
    expect(card).not.toBeNull()
    card!.getBoundingClientRect = () => makeRect(0, 0, 320, 180)
    Object.defineProperty(card!, 'offsetWidth', { configurable: true, value: 320 })
    Object.defineProperty(card!, 'offsetHeight', { configurable: true, value: 180 })

    // Trigger Floating UI recalculation via resize event
    window.dispatchEvent(new Event('resize'))
    await flushPromises()
    await nextTick()

    expect(scrollIntoViewSpy).toHaveBeenCalledWith({
      behavior: 'smooth',
      block: 'start',
      inline: 'nearest'
    })

    const { x, y } = parseFloatingCoords(card!)
    expect(x).toBeGreaterThanOrEqual(16)
    expect(x + 320).toBeLessThanOrEqual(1280 - 16)
    expect(y).toBeGreaterThanOrEqual(16)
    expect(y + 180).toBeLessThanOrEqual(720 - 16)
    // Docks cleanly near bottom when target starts under header and spans viewport
    expect(y).toBe(720 - 180 - 24)

    const arrow = document.body.querySelector<HTMLElement>('[data-testid="walkthrough-arrow"]')
    expect(arrow?.getAttribute('data-detached')).toBe('true')

    const spotlight = document.body.querySelector<HTMLElement>('[data-testid="walkthrough-spotlight"]')
    expect(spotlight).not.toBeNull()
    const spotlightTop = Number.parseFloat(spotlight!.style.top)
    const spotlightHeight = Number.parseFloat(spotlight!.style.height)
    expect(spotlightTop).toBeGreaterThanOrEqual(52)
    expect(spotlightTop + spotlightHeight).toBeLessThanOrEqual(718)

    wrapper.unmount()
    restoreViewport()
  })

  it('keeps arrow visible and centers scroll for normal-sized targets with space available', async () => {
    const restoreViewport = setMockViewport(1280, 720)

    const router = createTestRouter()
    await router.push('/analytics/location-capacity')
    await router.isReady()

    const smallTarget = appendTarget('capacity-heatmap')
    smallTarget.getBoundingClientRect = () => makeRect(400, 500, 320, 40)
    const scrollIntoViewSpy = vi.fn()
    smallTarget.scrollIntoView = scrollIntoViewSpy

    const wrapper = mount(HelpWalkthroughOverlay, {
      attachTo: document.body,
      global: {
        plugins: [router],
        stubs: { 'font-awesome-icon': true }
      }
    })

    const { startTour } = useContextualHelp()
    expect(startTour('location_capacity')).toBe(true)
    await flushPromises()
    await nextTick()

    const card = document.body.querySelector<HTMLElement>('[data-testid="walkthrough-card"]')
    expect(card).not.toBeNull()
    card!.getBoundingClientRect = () => makeRect(0, 0, 320, 180)
    Object.defineProperty(card!, 'offsetWidth', { configurable: true, value: 320 })
    Object.defineProperty(card!, 'offsetHeight', { configurable: true, value: 180 })

    window.dispatchEvent(new Event('resize'))
    await flushPromises()
    await nextTick()

    expect(scrollIntoViewSpy).toHaveBeenCalledWith({
      behavior: 'smooth',
      block: 'center',
      inline: 'nearest'
    })

    const { y } = parseFloatingCoords(card!)
    expect(y).toBe(400 - 16 - 180)

    const arrow = document.body.querySelector<HTMLElement>('[data-testid="walkthrough-arrow"]')
    expect(arrow?.getAttribute('data-detached')).toBe('false')

    wrapper.unmount()
    restoreViewport()
  })

  it('clamps card inside viewport and hides spotlight/arrow when target scrolls off-screen', async () => {
    const restoreViewport = setMockViewport(1280, 720)

    const router = createTestRouter()
    await router.push('/analytics/location-capacity')
    await router.isReady()

    const offscreenTarget = appendTarget('capacity-filters')
    offscreenTarget.getBoundingClientRect = () => makeRect(-300, 24, 1200, 120)

    const wrapper = mount(HelpWalkthroughOverlay, {
      attachTo: document.body,
      global: {
        plugins: [router],
        stubs: { 'font-awesome-icon': true }
      }
    })

    const { startTour } = useContextualHelp()
    expect(startTour('location_capacity')).toBe(true)
    await flushPromises()
    await nextTick()

    const card = document.body.querySelector<HTMLElement>('[data-testid="walkthrough-card"]')
    expect(card).not.toBeNull()
    card!.getBoundingClientRect = () => makeRect(0, 0, 320, 180)
    Object.defineProperty(card!, 'offsetWidth', { configurable: true, value: 320 })
    Object.defineProperty(card!, 'offsetHeight', { configurable: true, value: 180 })

    window.dispatchEvent(new Event('resize'))
    await flushPromises()
    await nextTick()

    const { y } = parseFloatingCoords(card!)
    expect(y).toBeGreaterThanOrEqual(16)
    expect(y + 180).toBeLessThanOrEqual(720 - 16)

    const arrow = document.body.querySelector<HTMLElement>('[data-testid="walkthrough-arrow"]')
    expect(arrow?.getAttribute('data-detached')).toBe('true')
    expect(document.body.querySelector('[data-testid="walkthrough-spotlight"]')).toBeNull()

    wrapper.unmount()
    restoreViewport()
  })
})
