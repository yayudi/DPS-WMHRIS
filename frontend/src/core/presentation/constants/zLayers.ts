/**
 * Canonical numeric z-index tiers shared across modals, nested modals,
 * popovers/context menus, blocking dialogs, and toasts.
 * Keep CSS variables in `src/assets/main.css` synchronized with these values.
 */
export const Z_LAYER = {
  modal: 7000,
  nestedModalStep: 100,
  modalChildOffset: 10,
  popover: 9999,
  dialog: 100100,
  toast: 100200
} as const

export type ZLayerKey = keyof typeof Z_LAYER

const TAILWIND_Z_INDEX_PATTERN = /(?:^|\s)z-(?:\[(-?\d+)\]|(\d+))(?=\s|$)/g

/**
 * Extracts a numeric z-index from a Tailwind z-index utility string
 * (e.g. `'z-[8000]'` -> `8000`, `'z-50'` -> `50`), or returns `null`
 * when no literal numeric utility class is present.
 */
export function parseTailwindZIndex(zIndexClass?: string): number | null {
  if (!zIndexClass) return null
  const trimmed = zIndexClass.trim()
  if (!trimmed) return null

  let resolved: number | null = null
  for (const match of trimmed.matchAll(TAILWIND_Z_INDEX_PATTERN)) {
    const raw = match[1] ?? match[2]
    if (!raw) continue
    const parsed = Number.parseInt(raw, 10)
    if (Number.isSafeInteger(parsed)) {
      resolved = parsed
    }
  }
  return resolved
}
