import { describe, it, expect, vi } from 'vitest'
import { resolveContextMenuCoordinates, useContextMenu } from './useContextMenu'

describe('useContextMenu', () => {
  it('preserves explicit pointer coordinates', () => {
    const { contextMenu, openContextMenu, closeContextMenu } = useContextMenu<{ id: number }>()

    openContextMenu({ clientX: 240, clientY: 185 }, { id: 7 })
    expect(contextMenu.value).toEqual({
      visible: true,
      x: 240,
      y: 185,
      row: { id: 7 }
    })

    closeContextMenu()
    expect(contextMenu.value.visible).toBe(false)
  })

  it('falls back to trigger element bounding rect on keyboard activation (0, 0)', () => {
    const btn = document.createElement('button')
    vi.spyOn(btn, 'getBoundingClientRect').mockReturnValue({
      left: 100,
      top: 50,
      width: 40,
      height: 30,
      right: 140,
      bottom: 80,
      x: 100,
      y: 50,
      toJSON: () => ({})
    })

    const { contextMenu, openContextMenu } = useContextMenu<string>()
    openContextMenu({ clientX: 0, clientY: 0, currentTarget: btn }, 'row-1')

    expect(contextMenu.value.visible).toBe(true)
    expect(contextMenu.value.x).toBe(120)
    expect(contextMenu.value.y).toBe(80)
    expect(contextMenu.value.row).toBe('row-1')
  })

  it('keeps (0, 0) when no HTMLElement currentTarget is provided', () => {
    expect(resolveContextMenuCoordinates({ clientX: 0, clientY: 0 })).toEqual({ x: 0, y: 0 })
    expect(resolveContextMenuCoordinates({ clientX: 0, clientY: 0, currentTarget: null })).toEqual({ x: 0, y: 0 })
  })
})
