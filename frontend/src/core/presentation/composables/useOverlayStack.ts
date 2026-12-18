import { getCurrentScope, onScopeDispose, shallowRef, watch, type WatchSource } from 'vue'
import { Z_LAYER } from '@/core/presentation/constants/zLayers'
import { isCueOpen } from './useCue'

const DEFAULT_Z_BY_KIND: Record<OverlayKind, number> = {
  modal: Z_LAYER.modal,
  lightbox: Z_LAYER.popover,
  menu: Z_LAYER.popover,
  popover: Z_LAYER.popover
}

/**
 * Supported non-Cue overlay categories participating in LIFO Escape dismissal.
 */
export type OverlayKind = 'modal' | 'menu' | 'popover' | 'lightbox'

/**
 * Options passed when registering an overlay layer.
 */
export interface OverlayLayerOptions {
  readonly kind: OverlayKind
  readonly onDismiss: () => void
  readonly getZIndex?: () => number
}

/**
 * Handle returned by {@link useOverlayLayer} to query whether the layer is currently topmost.
 */
export interface OverlayLayerHandle {
  readonly layerId: symbol
  readonly isTop: () => boolean
  readonly hasModalAbove: () => boolean
  readonly hasBlockingLayerAbove: () => boolean
  readonly getMaxZIndexBelow: (kinds?: readonly OverlayKind[]) => number | null
}

interface OverlayEntry {
  readonly id: symbol
  readonly kind: OverlayKind
  readonly onDismiss: () => void
  readonly getZIndex?: () => number
}

const stack = shallowRef<readonly OverlayEntry[]>([])
let isEscapeListenerAttached = false

function handleWindowEscapeCapture(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return

  // Defer to DialogContainer's capture shield and headless Cue guards when a Cue dialog is active.
  if (isCueOpen()) return

  const top = stack.value.at(-1)
  if (!top) return

  event.preventDefault()
  event.stopPropagation()
  event.stopImmediatePropagation()
  top.onDismiss()
}

function syncEscapeListener(): void {
  if (typeof window === 'undefined') return

  if (stack.value.length > 0 && !isEscapeListenerAttached) {
    window.addEventListener('keydown', handleWindowEscapeCapture, true)
    isEscapeListenerAttached = true
  } else if (stack.value.length === 0 && isEscapeListenerAttached) {
    window.removeEventListener('keydown', handleWindowEscapeCapture, true)
    isEscapeListenerAttached = false
  }
}

/**
 * Registers an overlay layer in the shared LIFO stack while `active` is truthy.
 * Pressing Escape invokes only the topmost active layer's `onDismiss` callback and
 * halts propagation before bubble-phase hotkey listeners can run.
 */
export function useOverlayLayer(
  active: WatchSource<boolean>,
  options: OverlayLayerOptions
): OverlayLayerHandle {
  const layerId = Symbol(options.kind)

  const pushLayer = (): void => {
    const entry: OverlayEntry = {
      id: layerId,
      kind: options.kind,
      onDismiss: options.onDismiss,
      getZIndex: options.getZIndex
    }
    stack.value = [...stack.value.filter(item => item.id !== layerId), entry]
    syncEscapeListener()
  }

  const removeLayer = (): void => {
    const next = stack.value.filter(item => item.id !== layerId)
    if (next.length !== stack.value.length) {
      stack.value = next
      syncEscapeListener()
    }
  }

  watch(
    active,
    isActive => {
      if (isActive) {
        pushLayer()
      } else {
        removeLayer()
      }
    },
    { immediate: true, flush: 'sync' }
  )

  if (getCurrentScope()) {
    onScopeDispose(removeLayer)
  }

  const hasModalAbove = (): boolean => {
    const index = stack.value.findIndex(item => item.id === layerId)
    if (index === -1) return false
    return stack.value
      .slice(index + 1)
      .some(item => item.kind === 'modal' || item.kind === 'lightbox')
  }

  return {
    layerId,
    isTop: (): boolean => !isCueOpen() && stack.value.at(-1)?.id === layerId,
    hasModalAbove,
    hasBlockingLayerAbove: (): boolean => isCueOpen() || hasModalAbove(),
    getMaxZIndexBelow: (kinds: readonly OverlayKind[] = ['modal', 'lightbox']): number | null => {
      const index = stack.value.findIndex(item => item.id === layerId)
      if (index <= 0) return null

      let maxZ: number | null = null
      for (let i = 0; i < index; i++) {
        const entry = stack.value[i]
        if (!entry || !kinds.includes(entry.kind)) continue
        const entryZ = entry.getZIndex ? entry.getZIndex() : DEFAULT_Z_BY_KIND[entry.kind]
        if (Number.isFinite(entryZ)) {
          maxZ = maxZ === null ? entryZ : Math.max(maxZ, entryZ)
        }
      }
      return maxZ
    }
  }
}

/**
 * Returns true if any registered overlay layer or blocking Cue dialog is currently active.
 */
export function hasOpenOverlay(): boolean {
  return stack.value.length > 0 || isCueOpen()
}

/**
 * Clears all registered overlay layers and detaches the global Escape listener.
 * Intended for deterministic test teardown.
 */
export function resetOverlayStack(): void {
  if (stack.value.length > 0) {
    stack.value = []
  }
  syncEscapeListener()
}
