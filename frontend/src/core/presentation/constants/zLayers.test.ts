import { describe, it, expect } from 'vitest'
import { Z_LAYER, parseTailwindZIndex } from './zLayers'

describe('zLayers', () => {
  it('enforces a strictly ascending canonical stacking scale', () => {
    expect(Z_LAYER.modal).toBe(7000)
    expect(Z_LAYER.modal + Z_LAYER.modalChildOffset).toBeLessThan(Z_LAYER.popover)
    expect(Z_LAYER.popover).toBe(9999)
    expect(Z_LAYER.popover).toBeLessThan(Z_LAYER.dialog)
    expect(Z_LAYER.dialog).toBeLessThan(Z_LAYER.toast)
  })

  it('extracts numeric z-index values from arbitrary and standard Tailwind classes', () => {
    expect(parseTailwindZIndex('z-[8000]')).toBe(8000)
    expect(parseTailwindZIndex('fixed z-[7500] bg-black')).toBe(7500)
    expect(parseTailwindZIndex('z-50')).toBe(50)
    expect(parseTailwindZIndex('z-50 z-[8200]')).toBe(8200)
    expect(parseTailwindZIndex('z-[-10]')).toBe(-10)
  })

  it('returns null for missing, dynamic CSS-var, or non-z-index classes', () => {
    expect(parseTailwindZIndex(undefined)).toBeNull()
    expect(parseTailwindZIndex('')).toBeNull()
    expect(parseTailwindZIndex('z-auto')).toBeNull()
    expect(parseTailwindZIndex('z-[var(--z-modal)]')).toBeNull()
    expect(parseTailwindZIndex('custom-z-50')).toBeNull()
  })
})
