import { computed, inject, watch, type ComputedRef, type WatchSource } from 'vue'
import { MODAL_CONTEXT, type ModalContext } from '@/core/presentation/components/ui/modalContext'
import { Z_LAYER } from '@/core/presentation/constants/zLayers'
import { useOverlayLayer, type OverlayKind } from './useOverlayStack'

/**
 * Handle returned by {@link useScopedPopover} exposing modal context,
 * dynamic z-index, and top-layer ownership check.
 */
export interface ScopedPopoverHandle {
  readonly modal: ModalContext | null
  readonly zIndex: ComputedRef<number>
  readonly isTop: () => boolean
  readonly hasModalAbove: () => boolean
  readonly hasBlockingLayerAbove: () => boolean
}

/**
 * Registers an anchored popover/menu on the shared LIFO overlay stack and
 * computes its z-index relative to an enclosing `BaseModal` (or any lower
 * active modal/lightbox when called from a wrapper component hosting a modal).
 * Automatically dismisses the popover/menu when a higher modal or lightbox opens above it.
 */
export function useScopedPopover(
  active: WatchSource<boolean>,
  onDismiss: () => void,
  kind: OverlayKind = 'popover'
): ScopedPopoverHandle {
  const modal = inject(MODAL_CONTEXT, null)
  const { isTop, hasModalAbove, hasBlockingLayerAbove, getMaxZIndexBelow } = useOverlayLayer(active, {
    kind,
    onDismiss,
    getZIndex: () => zIndex.value
  })

  watch(
    () => hasModalAbove(),
    modalOpenedAbove => {
      if (modalOpenedAbove) {
        onDismiss()
      }
    },
    { flush: 'sync' }
  )

  const zIndex = computed<number>(() => {
    if (modal) {
      return modal.zIndex.value + Z_LAYER.modalChildOffset
    }
    const belowZ = getMaxZIndexBelow(['modal', 'lightbox'])
    if (belowZ !== null) {
      return Math.max(Z_LAYER.popover, belowZ + Z_LAYER.modalChildOffset)
    }
    return Z_LAYER.popover
  })
  return { modal, zIndex, isTop, hasModalAbove, hasBlockingLayerAbove }
}
