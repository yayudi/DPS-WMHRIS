import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { computed, effectScope, ref } from 'vue'
import { clearCues, cue } from './useCue'
import { hasOpenOverlay, resetOverlayStack, useOverlayLayer } from './useOverlayStack'

function dispatchEscape(init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, ...init })
  window.dispatchEvent(event)
  return event
}

describe('useOverlayStack', () => {
  beforeEach(() => {
    clearCues()
    resetOverlayStack()
  })

  afterEach(() => {
    clearCues()
    resetOverlayStack()
    vi.restoreAllMocks()
  })

  it('dismisses stacked overlays strictly in LIFO order on Escape (nested modal + menu)', () => {
    const scope = effectScope()
    const baseModalOpen = ref(true)
    const nestedModalOpen = ref(true)
    const contextMenuOpen = ref(true)
    const dismissalOrder: string[] = []

    const layers = scope.run(() => {
      const base = useOverlayLayer(baseModalOpen, {
        kind: 'modal',
        onDismiss: () => {
          dismissalOrder.push('base-modal')
          baseModalOpen.value = false
        }
      })
      const nested = useOverlayLayer(nestedModalOpen, {
        kind: 'modal',
        onDismiss: () => {
          dismissalOrder.push('nested-modal')
          nestedModalOpen.value = false
        }
      })
      const menu = useOverlayLayer(contextMenuOpen, {
        kind: 'menu',
        onDismiss: () => {
          dismissalOrder.push('context-menu')
          contextMenuOpen.value = false
        }
      })
      return { base, nested, menu }
    })!

    expect(hasOpenOverlay()).toBe(true)
    expect(layers.base.isTop()).toBe(false)
    expect(layers.nested.isTop()).toBe(false)
    expect(layers.menu.isTop()).toBe(true)

    dispatchEscape()
    expect(dismissalOrder).toEqual(['context-menu'])
    expect(contextMenuOpen.value).toBe(false)
    expect(layers.nested.isTop()).toBe(true)

    dispatchEscape()
    expect(dismissalOrder).toEqual(['context-menu', 'nested-modal'])
    expect(nestedModalOpen.value).toBe(false)
    expect(layers.base.isTop()).toBe(true)

    dispatchEscape()
    expect(dismissalOrder).toEqual(['context-menu', 'nested-modal', 'base-modal'])
    expect(baseModalOpen.value).toBe(false)
    expect(hasOpenOverlay()).toBe(false)

    scope.stop()
  })

  it('stops propagation in capture phase so bubble-phase window/document Escape listeners do not fire', () => {
    const scope = effectScope()
    const modalOpen = ref(true)
    const bubbleWindowSpy = vi.fn()
    const bubbleDocumentSpy = vi.fn()

    window.addEventListener('keydown', bubbleWindowSpy)
    document.addEventListener('keydown', bubbleDocumentSpy)

    scope.run(() => {
      useOverlayLayer(modalOpen, {
        kind: 'modal',
        onDismiss: () => {
          modalOpen.value = false
        }
      })
    })

    const firstEvent = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.body.dispatchEvent(firstEvent)
    expect(firstEvent.defaultPrevented).toBe(true)
    expect(modalOpen.value).toBe(false)
    expect(bubbleWindowSpy).not.toHaveBeenCalled()
    expect(bubbleDocumentSpy).not.toHaveBeenCalled()

    // Once stack is empty, Escape bubbles normally to background listeners
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(bubbleWindowSpy).toHaveBeenCalledTimes(1)
    expect(bubbleDocumentSpy).toHaveBeenCalledTimes(1)

    window.removeEventListener('keydown', bubbleWindowSpy)
    document.removeEventListener('keydown', bubbleDocumentSpy)
    scope.stop()
  })

  it('defers Escape handling and top-layer status while a blocking Cue dialog is open', async () => {
    const scope = effectScope()
    const modalOpen = ref(true)
    const onDismiss = vi.fn(() => {
      modalOpen.value = false
    })

    const layer = scope.run(() => useOverlayLayer(modalOpen, { kind: 'modal', onDismiss }))!

    const dialogPromise = cue.confirm('Confirm action?')
    expect(hasOpenOverlay()).toBe(true)
    expect(layer.isTop()).toBe(false)

    dispatchEscape()
    expect(onDismiss).not.toHaveBeenCalled()
    expect(modalOpen.value).toBe(true)

    clearCues()
    await expect(dialogPromise).resolves.toBe(false)
    expect(layer.isTop()).toBe(true)

    dispatchEscape()
    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(modalOpen.value).toBe(false)

    scope.stop()
  })

  it('ignores non-Escape keys, IME composing Escape, and already default-prevented events', () => {
    const scope = effectScope()
    const isOpen = ref(true)
    const onDismiss = vi.fn()

    scope.run(() => {
      useOverlayLayer(isOpen, { kind: 'popover', onDismiss })
    })

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }))
    dispatchEscape({ isComposing: true })

    const preventedEvent = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
    preventedEvent.preventDefault()
    window.dispatchEvent(preventedEvent)

    expect(onDismiss).not.toHaveBeenCalled()
    scope.stop()
  })

  it('promotes a re-opened layer to top and automatically unregisters on scope disposal', () => {
    const scopeA = effectScope()
    const scopeB = effectScope()
    const openA = ref(true)
    const openB = ref(true)
    const closed: string[] = []

    const layerA = scopeA.run(() =>
      useOverlayLayer(openA, {
        kind: 'modal',
        onDismiss: () => {
          closed.push('A')
          openA.value = false
        }
      })
    )!

    const layerB = scopeB.run(() =>
      useOverlayLayer(
        computed(() => openB.value),
        {
          kind: 'modal',
          onDismiss: () => {
            closed.push('B')
            openB.value = false
          }
        }
      )
    )!

    expect(layerB.isTop()).toBe(true)

    // Re-opening A puts A above B
    openA.value = false
    openA.value = true
    expect(layerA.isTop()).toBe(true)
    expect(layerB.isTop()).toBe(false)

    // Disposing scopeA unregisters A and restores B as top
    scopeA.stop()
    expect(layerB.isTop()).toBe(true)

    dispatchEscape()
    expect(closed).toEqual(['B'])
    expect(hasOpenOverlay()).toBe(false)

    scopeB.stop()
  })

  it('reports hasBlockingLayerAbove only when Cue or a higher modal/lightbox is above the layer', () => {
    const scope = effectScope()
    const firstPopoverOpen = ref(true)
    const secondPopoverOpen = ref(true)
    const higherModalOpen = ref(false)

    const { firstLayer } = scope.run(() => {
      const firstLayer = useOverlayLayer(firstPopoverOpen, { kind: 'popover', onDismiss: () => {} })
      useOverlayLayer(secondPopoverOpen, { kind: 'popover', onDismiss: () => {} })
      useOverlayLayer(higherModalOpen, { kind: 'modal', onDismiss: () => {} })
      return { firstLayer }
    })!

    // Sibling popover above does NOT block outside-click dismissal
    expect(firstLayer.hasBlockingLayerAbove()).toBe(false)

    // Higher modal DOES block
    higherModalOpen.value = true
    expect(firstLayer.hasBlockingLayerAbove()).toBe(true)

    higherModalOpen.value = false
    expect(firstLayer.hasBlockingLayerAbove()).toBe(false)

    // Cue dialog DOES block
    const p = cue.confirm('Blocking?')
    expect(firstLayer.hasBlockingLayerAbove()).toBe(true)
    clearCues()
    void p
    expect(firstLayer.hasBlockingLayerAbove()).toBe(false)

    scope.stop()
  })

  it('computes getMaxZIndexBelow across lower modal/lightbox layers while ignoring popovers and higher layers', () => {
    const scope = effectScope()
    const baseOpen = ref(true)
    const popoverOpen = ref(true)
    const customModalOpen = ref(true)
    const topModalOpen = ref(true)
    const highestModalOpen = ref(true)

    const layers = scope.run(() => {
      const base = useOverlayLayer(baseOpen, {
        kind: 'modal',
        onDismiss: () => {}
      })
      useOverlayLayer(popoverOpen, {
        kind: 'popover',
        onDismiss: () => {},
        getZIndex: () => 9999
      })
      const custom = useOverlayLayer(customModalOpen, {
        kind: 'modal',
        onDismiss: () => {},
        getZIndex: () => 7400
      })
      const top = useOverlayLayer(topModalOpen, {
        kind: 'modal',
        onDismiss: () => {},
        getZIndex: () => 7500
      })
      useOverlayLayer(highestModalOpen, {
        kind: 'lightbox',
        onDismiss: () => {},
        getZIndex: () => 12000
      })
      return { base, custom, top }
    })!

    expect(layers.base.getMaxZIndexBelow()).toBeNull()
    // Popovers are excluded, so custom sees only base modal (default Z_LAYER.modal = 7000)
    expect(layers.custom.getMaxZIndexBelow()).toBe(7000)
    // Top modal ignores highest lightbox above it and sees max below (7400)
    expect(layers.top.getMaxZIndexBelow()).toBe(7400)

    // Disabling custom leaves only base (7000) below top
    customModalOpen.value = false
    expect(layers.top.getMaxZIndexBelow()).toBe(7000)

    scope.stop()
  })
})
