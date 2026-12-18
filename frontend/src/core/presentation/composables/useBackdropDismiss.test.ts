import { describe, it, expect, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { useBackdropDismiss } from './useBackdropDismiss'

describe('useBackdropDismiss', () => {
  it('dismisses only on direct backdrop pointerdown + click when canDismiss is true', () => {
    const scope = effectScope()
    const onDismiss = vi.fn()
    const canDismiss = ref(true)

    const backdrop = document.createElement('div')
    const childPanel = document.createElement('div')
    backdrop.appendChild(childPanel)

    const { handleBackdropPointerDown, handleBackdropClick } = scope.run(() =>
      useBackdropDismiss({
        canDismiss: () => canDismiss.value,
        onDismiss
      })
    )!

    // Drag-out: pointerdown started inside childPanel, click ended on backdrop -> rejected
    handleBackdropPointerDown({ target: childPanel, currentTarget: backdrop } as unknown as Event)
    handleBackdropClick()
    expect(onDismiss).not.toHaveBeenCalled()

    // Direct backdrop click while blocked (canDismiss=false) -> rejected
    canDismiss.value = false
    handleBackdropPointerDown({ target: backdrop, currentTarget: backdrop } as unknown as Event)
    handleBackdropClick()
    expect(onDismiss).not.toHaveBeenCalled()

    // Direct backdrop click while unblocked -> invokes onDismiss
    canDismiss.value = true
    handleBackdropPointerDown({ target: backdrop, currentTarget: backdrop } as unknown as Event)
    handleBackdropClick()
    expect(onDismiss).toHaveBeenCalledTimes(1)

    scope.stop()
  })

  it('resets rejected pointerdown state when resetSources change', async () => {
    const scope = effectScope()
    const onDismiss = vi.fn()
    const visible = ref(true)
    const backdrop = document.createElement('div')
    const childPanel = document.createElement('div')

    const { handleBackdropPointerDown, handleBackdropClick } = scope.run(() =>
      useBackdropDismiss({
        canDismiss: () => true,
        onDismiss,
        resetSources: visible
      })
    )!

    // Reject pointerdown without firing click
    handleBackdropPointerDown({ target: childPanel, currentTarget: backdrop } as unknown as Event)

    // Toggling visibility clears stale rejected state
    visible.value = false
    await nextTick()
    visible.value = true
    await nextTick()

    handleBackdropClick()
    expect(onDismiss).toHaveBeenCalledTimes(1)

    scope.stop()
  })
})
