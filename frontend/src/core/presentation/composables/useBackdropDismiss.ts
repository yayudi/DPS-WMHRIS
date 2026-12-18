import { getCurrentScope, onScopeDispose, watch, type WatchSource } from 'vue'

/**
 * Configuration for {@link useBackdropDismiss}.
 */
export interface BackdropDismissOptions {
  /** Predicate returning true when clicking the backdrop is allowed to dismiss the overlay. */
  readonly canDismiss: () => boolean
  /** Callback invoked when a direct, non-dragged backdrop click completes. */
  readonly onDismiss: () => void
  /** Optional reactive source(s) whose changes clear any pending drag-out state. */
  readonly resetSources?: WatchSource<unknown> | readonly WatchSource<unknown>[]
}

/**
 * Event handlers returned by {@link useBackdropDismiss} to bind onto an overlay backdrop element.
 */
export interface BackdropDismissHandle {
  readonly handleBackdropPointerDown: (event: Event) => void
  readonly handleBackdropClick: () => void
  readonly resetBackdropDismiss: () => void
}

/**
 * Coordinates drag-out-safe backdrop dismissal (`pointerdown` / `mousedown` + `click.self`)
 * while respecting top-layer / blocking-overlay ownership checks.
 */
export function useBackdropDismiss(options: BackdropDismissOptions): BackdropDismissHandle {
  let pointerDownRejected = false

  const resetBackdropDismiss = (): void => {
    pointerDownRejected = false
  }

  const handleBackdropPointerDown = (event: Event): void => {
    pointerDownRejected = event.target !== event.currentTarget || !options.canDismiss()
  }

  const handleBackdropClick = (): void => {
    const rejected = pointerDownRejected
    pointerDownRejected = false
    if (rejected || !options.canDismiss()) return
    options.onDismiss()
  }

  if (options.resetSources) {
    watch(options.resetSources, resetBackdropDismiss)
  }

  if (getCurrentScope()) {
    onScopeDispose(resetBackdropDismiss)
  }

  return {
    handleBackdropPointerDown,
    handleBackdropClick,
    resetBackdropDismiss
  }
}
