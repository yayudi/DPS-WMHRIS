/**
 * Shared style recipes and strict union types for page and surface layout primitives
 * (`PageContainer` and `SurfaceCard`) plus standardized table chrome classes.
 *
 * Elevation contract across all 11 light and dark themes:
 * - App canvas (`App.vue` `<main>`): `bg-secondary/5`
 * - Primary elevated card (`SurfaceCard` default/table): `bg-surface border border-border`
 * - Toolbar / docked footer bands: `bg-secondary/15` separated by `border-border/80`
 * - Recessed nested sub-panels (`recessed`): `bg-secondary/15 border border-border/70`
 */

export const PAGE_CONTAINER_MODES = ['scroll', 'viewport'] as const
export type PageContainerMode = (typeof PAGE_CONTAINER_MODES)[number]

export const PAGE_CONTAINER_MAX_WIDTHS = ['full', '7xl', '4xl', '2xl'] as const
export type PageContainerMaxWidth = (typeof PAGE_CONTAINER_MAX_WIDTHS)[number]

export const SURFACE_CARD_VARIANTS = ['default', 'table', 'recessed'] as const
export type SurfaceCardVariant = (typeof SURFACE_CARD_VARIANTS)[number]

export const SURFACE_CARD_PADDINGS = ['none', 'sm', 'md', 'lg'] as const
export type SurfaceCardPadding = (typeof SURFACE_CARD_PADDINGS)[number]

export const SURFACE_CARD_OVERFLOWS = ['hidden', 'visible'] as const
export type SurfaceCardOverflow = (typeof SURFACE_CARD_OVERFLOWS)[number]

export const PAGE_CONTAINER_MODE_CLASSES: Record<PageContainerMode, string> = {
  scroll: 'flex flex-col gap-4',
  viewport: 'flex flex-col flex-1 min-h-0 gap-4 overflow-hidden'
}

export const PAGE_CONTAINER_MAX_WIDTH_CLASSES: Record<PageContainerMaxWidth, string> = {
  full: '',
  '7xl': 'max-w-7xl mx-auto',
  '4xl': 'max-w-4xl mx-auto',
  '2xl': 'max-w-2xl mx-auto'
}

export const SURFACE_CARD_VARIANT_CLASSES: Record<SurfaceCardVariant, string> = {
  default: 'bg-surface border border-border rounded-xl shadow-sm',
  table: 'bg-surface border border-border rounded-xl shadow-sm',
  recessed: 'bg-secondary/15 border border-border/70 rounded-lg'
}

export const SURFACE_CARD_PADDING_CLASSES: Record<SurfaceCardPadding, string> = {
  none: '',
  sm: 'p-3 sm:p-4',
  md: 'p-4 sm:p-5',
  lg: 'p-5 sm:p-8'
}

/**
 * Shared Tailwind class tokens for headers, bands, data tables, and empty states
 * rendered inside `SurfaceCard`. Sticky cells stay opaque `bg-surface` to avoid
 * content bleed-through during horizontal/vertical scrolling.
 */
export const TABLE_CHROME = {
  headerBand: 'shrink-0 bg-surface border-b border-border/80 px-4 py-3 sm:px-5 rounded-t-xl',
  toolbarBand: 'shrink-0 bg-secondary/15 border-b border-border/80 px-4 py-3 sm:px-5',
  footerBand: 'shrink-0 bg-secondary/15 border-t border-border/80 rounded-b-xl overflow-hidden',
  scrollArea: 'flex-1 min-h-0 overflow-auto custom-scrollbar',
  table: 'w-full text-sm text-left text-text border-collapse',
  thead: 'bg-surface border-b border-border text-[11px] font-bold uppercase tracking-wider text-muted sticky top-0 z-20',
  th: 'px-4 py-3 whitespace-nowrap',
  stickyCell: 'bg-surface',
  tbody: 'divide-y divide-border/50 bg-surface',
  tr: 'hover:bg-primary/5 transition-colors',
  emptyState: 'flex flex-col items-center justify-center p-12 text-center text-muted'
} as const

export interface ResolvePageContainerOptions {
  mode: PageContainerMode
  maxWidth: PageContainerMaxWidth
  animate: boolean
}

/**
 * Computes the root class list for `PageContainer`. Never emits outer padding,
 * `bg-background`, or `min-h-screen`/`h-screen` because `App.vue` owns them.
 */
export function resolvePageContainerClasses(options: ResolvePageContainerOptions): string[] {
  const classes: string[] = ['w-full', 'text-text', PAGE_CONTAINER_MODE_CLASSES[options.mode]]
  const widthClass = PAGE_CONTAINER_MAX_WIDTH_CLASSES[options.maxWidth]
  if (widthClass) classes.push(widthClass)
  if (options.animate) classes.push('animate-fade-in')
  return classes
}

export interface ResolveSurfaceCardOptions {
  variant: SurfaceCardVariant
  overflow: SurfaceCardOverflow
  fillHeight: boolean
  hasStructuredSlots: boolean
}

/**
 * Computes the outer container class list for `SurfaceCard`.
 */
export function resolveSurfaceCardClasses(options: ResolveSurfaceCardOptions): string[] {
  const classes: string[] = [SURFACE_CARD_VARIANT_CLASSES[options.variant]]
  if (options.overflow === 'hidden') {
    classes.push('overflow-hidden')
  }
  if (options.hasStructuredSlots || options.fillHeight) {
    classes.push('flex flex-col')
  }
  if (options.fillHeight) {
    classes.push('flex-1 min-h-0')
  }
  return classes
}

export interface ResolveSurfaceCardBodyOptions {
  padding: SurfaceCardPadding
  fillHeight: boolean
  scrollable: boolean
}

/**
 * Computes the body wrapper class list for `SurfaceCard`.
 */
export function resolveSurfaceCardBodyClasses(options: ResolveSurfaceCardBodyOptions): string[] {
  const classes: string[] = []
  const paddingClass = SURFACE_CARD_PADDING_CLASSES[options.padding]
  if (paddingClass) classes.push(paddingClass)
  if (options.fillHeight) {
    classes.push('flex-1 min-h-0 flex flex-col')
  }
  if (options.scrollable) {
    classes.push('flex-1 min-h-0 overflow-auto custom-scrollbar')
  }
  return classes
}
