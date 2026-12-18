import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from 'vue'
import { Z_LAYER } from '@/core/presentation/constants/zLayers'
import { useOverlayLayer, type OverlayKind, type OverlayLayerHandle } from './useOverlayStack'

/**
 * Supported blocking overlay kinds that participate in stacked modal/lightbox z-index tiers.
 */
export type StackedOverlayKind = Extract<OverlayKind, 'modal' | 'lightbox'>

/**
 * Configuration for {@link useStackedOverlayLayer}.
 */
export interface StackedOverlayLayerOptions {
  readonly kind?: StackedOverlayKind
  readonly baseZIndex?: number
  readonly step?: number
  readonly parentZIndex?: MaybeRefOrGetter<number | null | undefined>
  readonly zIndexOverride?: MaybeRefOrGetter<number | null | undefined>
  readonly onDismiss: () => void
}

/**
 * Return handle from {@link useStackedOverlayLayer} combining {@link OverlayLayerHandle}
 * with a reactive, leave-transition-safe stacked `zIndex`.
 */
export interface StackedOverlayLayerHandle extends OverlayLayerHandle {
  readonly zIndex: ComputedRef<number>
}

/**
 * Registers a modal or lightbox overlay on {@link useOverlayLayer} and computes its
 * dynamic stacked z-index relative to any enclosing parent modal and lower active
 * modal/lightbox layers, preserving the last active tier during leave transitions.
 */
export function useStackedOverlayLayer(
  active: MaybeRefOrGetter<boolean>,
  options: StackedOverlayLayerOptions
): StackedOverlayLayerHandle {
  const kind: StackedOverlayKind = options.kind ?? 'modal'
  const baseZIndex = options.baseZIndex ?? (kind === 'lightbox' ? Z_LAYER.popover : Z_LAYER.modal)
  const step = options.step ?? Z_LAYER.nestedModalStep
  let lastOpenZIndex: number | null = null

  const layer = useOverlayLayer(() => Boolean(toValue(active)), {
    kind,
    onDismiss: options.onDismiss,
    getZIndex: () => zIndex.value
  })

  const zIndex = computed<number>(() => {
    const override = toValue(options.zIndexOverride)
    if (typeof override === 'number' && Number.isFinite(override)) {
      return override
    }

    const isActive = Boolean(toValue(active))
    // Preserve active stacking tier while closing so leave transitions stay above lower layers.
    if (!isActive && lastOpenZIndex !== null) {
      return lastOpenZIndex
    }

    let nextZ = baseZIndex
    const parentZ = toValue(options.parentZIndex)
    if (typeof parentZ === 'number' && Number.isFinite(parentZ)) {
      nextZ = Math.max(nextZ, parentZ + step)
    }

    const belowZ = layer.getMaxZIndexBelow(['modal', 'lightbox'])
    if (belowZ !== null) {
      nextZ = Math.max(nextZ, belowZ + step)
    }

    if (isActive) {
      lastOpenZIndex = nextZ
    }
    return nextZ
  })

  return {
    ...layer,
    zIndex
  }
}
