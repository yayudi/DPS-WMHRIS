import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { Z_LAYER } from '@/core/presentation/constants/zLayers'
import { clearCues } from './useCue'
import { resetOverlayStack } from './useOverlayStack'
import { useStackedOverlayLayer } from './useStackedOverlayLayer'

describe('useStackedOverlayLayer', () => {
  beforeEach(() => {
    clearCues()
    resetOverlayStack()
  })

  afterEach(() => {
    clearCues()
    resetOverlayStack()
    vi.restoreAllMocks()
  })

  it('stacks sibling modal and lightbox tiers dynamically and preserves last active zIndex while closing', () => {
    const scope = effectScope()
    const modal1Open = ref(true)
    const modal2Open = ref(false)
    const lightboxOpen = ref(false)

    const layers = scope.run(() => {
      const modal1 = useStackedOverlayLayer(modal1Open, {
        kind: 'modal',
        onDismiss: () => {
          modal1Open.value = false
        }
      })
      const modal2 = useStackedOverlayLayer(modal2Open, {
        kind: 'modal',
        onDismiss: () => {
          modal2Open.value = false
        }
      })
      const lightbox = useStackedOverlayLayer(lightboxOpen, {
        kind: 'lightbox',
        onDismiss: () => {
          lightboxOpen.value = false
        }
      })
      return { modal1, modal2, lightbox }
    })!

    expect(layers.modal1.zIndex.value).toBe(Z_LAYER.modal)

    modal2Open.value = true
    expect(layers.modal2.zIndex.value).toBe(Z_LAYER.modal + Z_LAYER.nestedModalStep)

    // Lightbox defaults to Z_LAYER.popover (9999), staying above 7100
    lightboxOpen.value = true
    expect(layers.lightbox.zIndex.value).toBe(Z_LAYER.popover)

    // Closing modal2 preserves its last active tier (7100) during leave transition
    modal2Open.value = false
    expect(layers.modal2.zIndex.value).toBe(Z_LAYER.modal + Z_LAYER.nestedModalStep)

    scope.stop()
  })

  it('respects parentZIndex and explicit zIndexOverride', () => {
    const scope = effectScope()
    const open = ref(true)
    const parentZ = ref(7300)
    const overrideZ = ref<number | null>(null)

    const layer = scope.run(() =>
      useStackedOverlayLayer(open, {
        kind: 'modal',
        parentZIndex: parentZ,
        zIndexOverride: overrideZ,
        onDismiss: () => {
          open.value = false
        }
      })
    )!

    expect(layer.zIndex.value).toBe(7300 + Z_LAYER.nestedModalStep)

    overrideZ.value = 8888
    expect(layer.zIndex.value).toBe(8888)

    scope.stop()
  })
})
