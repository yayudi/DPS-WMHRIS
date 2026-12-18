import { ref, type Ref } from 'vue'

/**
 * Reactive state backing a context menu trigger and active row selection.
 */
export interface ContextMenuState<TRow = unknown> {
  visible: boolean
  x: number
  y: number
  row: TRow | null
}

/**
 * Minimal pointer/mouse event coordinates required to open a context menu.
 * When keyboard activation produces `(0, 0)` coordinates with an HTML `currentTarget`,
 * {@link resolveContextMenuCoordinates} falls back to the trigger element's bounding rect.
 */
export type ContextMenuTriggerEvent = Pick<MouseEvent, 'clientX' | 'clientY'> & {
  currentTarget?: EventTarget | null
}

/**
 * Resolves viewport anchor coordinates for pointer or keyboard-triggered menu events.
 */
export function resolveContextMenuCoordinates(event: ContextMenuTriggerEvent): { x: number; y: number } {
  if (event.clientX === 0 && event.clientY === 0 && event.currentTarget instanceof HTMLElement) {
    const rect = event.currentTarget.getBoundingClientRect()
    return {
      x: Math.round(rect.left + rect.width / 2),
      y: Math.round(rect.bottom)
    }
  }
  return {
    x: event.clientX,
    y: event.clientY
  }
}

/**
 * Return signature of {@link useContextMenu}.
 */
export interface UseContextMenuReturn<TRow = unknown> {
  contextMenu: Ref<ContextMenuState<TRow>>
  openContextMenu: (event: ContextMenuTriggerEvent, row: TRow) => void
  closeContextMenu: () => void
}

/**
 * Composable for managing context menu visibility, coordinates, and active row payload.
 */
export function useContextMenu<TRow = unknown>(): UseContextMenuReturn<TRow> {
  const contextMenu = ref<ContextMenuState<TRow>>({
    visible: false,
    x: 0,
    y: 0,
    row: null
  }) as Ref<ContextMenuState<TRow>>

  const openContextMenu = (event: ContextMenuTriggerEvent, row: TRow): void => {
    const { x, y } = resolveContextMenuCoordinates(event)
    contextMenu.value = {
      visible: true,
      x,
      y,
      row
    }
  }

  const closeContextMenu = (): void => {
    contextMenu.value.visible = false
  }

  return {
    contextMenu,
    openContextMenu,
    closeContextMenu
  }
}
