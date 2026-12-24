/**
 * Shared style recipes and strict union types for interactive button primitives
 * (`BaseButton` and `BaseIconButton`).
 *
 * All variants use semantic HSL tokens defined in `src/assets/main.css` and
 * `tailwind.config.js` (`on-*` for solid fills, `*-ink` for soft/outline/ghost/link
 * legibility across all 11 light and dark themes). Class groups are kept mutually
 * exclusive so zero-dependency Tailwind composition never suffers cascade collisions.
 */

export const BUTTON_VARIANTS = ['solid', 'soft', 'outline', 'ghost', 'link'] as const
export type ButtonVariant = (typeof BUTTON_VARIANTS)[number]

export const BUTTON_TONES = ['primary', 'neutral', 'danger', 'success', 'warning', 'accent'] as const
export type ButtonTone = (typeof BUTTON_TONES)[number]

export const BUTTON_SIZES = ['xs', 'sm', 'md', 'lg'] as const
export type ButtonSize = (typeof BUTTON_SIZES)[number]

export const BUTTON_SHAPES = ['default', 'pill'] as const
export type ButtonShape = (typeof BUTTON_SHAPES)[number]

export type ButtonHtmlType = 'button' | 'submit' | 'reset'
export type ButtonIcon = string | string[]
export type ButtonDotTone = Exclude<ButtonTone, 'neutral'>

export const BUTTON_BASE_CLASSES =
  'relative inline-flex items-center justify-center whitespace-nowrap select-none align-middle transition-[background-color,border-color,color,box-shadow,transform,opacity] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-offset-background'

export const BUTTON_FOCUS_RING_CLASSES: Record<ButtonTone, string> = {
  primary: 'focus-visible:ring-primary/50',
  neutral: 'focus-visible:ring-primary/50',
  danger: 'focus-visible:ring-danger/50',
  success: 'focus-visible:ring-success/50',
  warning: 'focus-visible:ring-warning/60',
  accent: 'focus-visible:ring-accent/50'
}

export const BUTTON_SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: 'h-7 px-2.5 text-xs font-medium gap-1.5',
  sm: 'h-[34px] px-3 text-xs font-semibold gap-1.5',
  md: 'h-[42px] px-4 text-sm font-semibold gap-2',
  lg: 'h-11 px-5 text-sm sm:text-base font-semibold gap-2.5'
}

export const BUTTON_LINK_SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: 'px-1 py-0.5 text-xs font-medium gap-1',
  sm: 'px-1 py-0.5 text-xs font-medium gap-1.5',
  md: 'px-1.5 py-1 text-sm font-medium gap-1.5',
  lg: 'px-1.5 py-1 text-base font-medium gap-2'
}

export const ICON_BUTTON_SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: 'h-7 w-7 text-xs',
  sm: 'h-[34px] w-[34px] text-sm',
  md: 'h-[42px] w-[42px] text-base',
  lg: 'h-11 w-11 text-lg'
}

export const BUTTON_RADIUS_CLASSES: Record<ButtonSize, string> = {
  xs: 'rounded-md',
  sm: 'rounded-lg',
  md: 'rounded-lg',
  lg: 'rounded-lg'
}

export const BUTTON_LINK_RADIUS_CLASSES: Record<ButtonSize, string> = {
  xs: 'rounded',
  sm: 'rounded',
  md: 'rounded-md',
  lg: 'rounded-md'
}

export const BUTTON_ICON_SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: 'text-[11px]',
  sm: 'text-xs',
  md: 'text-sm',
  lg: 'text-base'
}

export const BUTTON_DOT_TONE_CLASSES: Record<ButtonDotTone, string> = {
  primary: 'bg-primary',
  danger: 'bg-danger',
  success: 'bg-success',
  warning: 'bg-warning',
  accent: 'bg-accent'
}

interface VariantToneStyle {
  idle: string
  hover: string
  active: string
}

const VARIANT_TONE_STYLES: Record<ButtonVariant, Record<ButtonTone, VariantToneStyle>> = {
  solid: {
    primary: {
      idle: 'bg-primary text-on-primary border border-transparent shadow-sm',
      hover: 'hover:bg-primary/90',
      active:
        'bg-primary text-on-primary border border-transparent shadow-sm ring-2 ring-primary/45 ring-offset-1 ring-offset-background'
    },
    neutral: {
      idle: 'bg-text text-background border border-transparent shadow-sm',
      hover: 'hover:bg-text/90',
      active:
        'bg-text text-background border border-transparent shadow-sm ring-2 ring-text/30 ring-offset-1 ring-offset-background'
    },
    danger: {
      idle: 'bg-danger text-on-danger border border-transparent shadow-sm',
      hover: 'hover:bg-danger/90',
      active:
        'bg-danger text-on-danger border border-transparent shadow-sm ring-2 ring-danger/45 ring-offset-1 ring-offset-background'
    },
    success: {
      idle: 'bg-success text-on-success border border-transparent shadow-sm',
      hover: 'hover:bg-success/90',
      active:
        'bg-success text-on-success border border-transparent shadow-sm ring-2 ring-success/45 ring-offset-1 ring-offset-background'
    },
    warning: {
      idle: 'bg-warning text-on-warning border border-transparent shadow-sm',
      hover: 'hover:bg-warning/90',
      active:
        'bg-warning text-on-warning border border-transparent shadow-sm ring-2 ring-warning/50 ring-offset-1 ring-offset-background'
    },
    accent: {
      idle: 'bg-accent text-on-accent border border-transparent shadow-sm',
      hover: 'hover:bg-accent/90',
      active:
        'bg-accent text-on-accent border border-transparent shadow-sm ring-2 ring-accent/45 ring-offset-1 ring-offset-background'
    }
  },
  soft: {
    primary: {
      idle: 'bg-primary/10 text-primary-ink border border-primary/25',
      hover: 'hover:bg-primary/20 hover:border-primary/40',
      active: 'bg-primary/20 text-primary-ink border border-primary/50'
    },
    neutral: {
      idle: 'bg-secondary/50 text-text border border-border/60',
      hover: 'hover:bg-secondary/80 hover:border-border',
      active: 'bg-secondary text-text border border-border'
    },
    danger: {
      idle: 'bg-danger/10 text-danger-ink border border-danger/25',
      hover: 'hover:bg-danger/20 hover:border-danger/40',
      active: 'bg-danger/20 text-danger-ink border border-danger/50'
    },
    success: {
      idle: 'bg-success/10 text-success-ink border border-success/25',
      hover: 'hover:bg-success/20 hover:border-success/40',
      active: 'bg-success/20 text-success-ink border border-success/50'
    },
    warning: {
      idle: 'bg-warning/15 text-warning-ink border border-warning/35',
      hover: 'hover:bg-warning/25 hover:border-warning/50',
      active: 'bg-warning/25 text-warning-ink border border-warning/60'
    },
    accent: {
      idle: 'bg-accent/10 text-accent-ink border border-accent/25',
      hover: 'hover:bg-accent/20 hover:border-accent/40',
      active: 'bg-accent/20 text-accent-ink border border-accent/50'
    }
  },
  outline: {
    primary: {
      idle: 'bg-surface text-primary-ink border border-primary/45 shadow-sm',
      hover: 'hover:bg-primary/10 hover:border-primary/70',
      active: 'bg-primary/15 text-primary-ink border border-primary shadow-sm'
    },
    neutral: {
      idle: 'bg-surface text-text border border-border shadow-sm',
      hover: 'hover:bg-secondary/40 hover:border-border',
      active: 'bg-primary/10 text-primary-ink border border-primary/50 shadow-sm'
    },
    danger: {
      idle: 'bg-surface text-danger-ink border border-danger/45 shadow-sm',
      hover: 'hover:bg-danger/10 hover:border-danger/70',
      active: 'bg-danger/15 text-danger-ink border border-danger shadow-sm'
    },
    success: {
      idle: 'bg-surface text-success-ink border border-success/45 shadow-sm',
      hover: 'hover:bg-success/10 hover:border-success/70',
      active: 'bg-success/15 text-success-ink border border-success shadow-sm'
    },
    warning: {
      idle: 'bg-surface text-warning-ink border border-warning/55 shadow-sm',
      hover: 'hover:bg-warning/15 hover:border-warning/80',
      active: 'bg-warning/20 text-warning-ink border border-warning shadow-sm'
    },
    accent: {
      idle: 'bg-surface text-accent-ink border border-accent/45 shadow-sm',
      hover: 'hover:bg-accent/10 hover:border-accent/70',
      active: 'bg-accent/15 text-accent-ink border border-accent shadow-sm'
    }
  },
  ghost: {
    primary: {
      idle: 'bg-transparent text-primary-ink border border-transparent',
      hover: 'hover:bg-primary/10',
      active: 'bg-primary/15 text-primary-ink border border-primary/35'
    },
    neutral: {
      idle: 'bg-transparent text-text/80 border border-transparent',
      hover: 'hover:bg-secondary/50 hover:text-text',
      active: 'bg-primary/15 text-primary-ink border border-primary/35'
    },
    danger: {
      idle: 'bg-transparent text-danger-ink border border-transparent',
      hover: 'hover:bg-danger/10',
      active: 'bg-danger/15 text-danger-ink border border-danger/35'
    },
    success: {
      idle: 'bg-transparent text-success-ink border border-transparent',
      hover: 'hover:bg-success/10',
      active: 'bg-success/15 text-success-ink border border-success/35'
    },
    warning: {
      idle: 'bg-transparent text-warning-ink border border-transparent',
      hover: 'hover:bg-warning/15',
      active: 'bg-warning/20 text-warning-ink border border-warning/40'
    },
    accent: {
      idle: 'bg-transparent text-accent-ink border border-transparent',
      hover: 'hover:bg-accent/10',
      active: 'bg-accent/15 text-accent-ink border border-accent/35'
    }
  },
  link: {
    primary: {
      idle: 'bg-transparent text-primary-ink border border-transparent',
      hover: 'hover:underline underline-offset-4',
      active: 'bg-transparent text-primary-ink border border-transparent underline underline-offset-4'
    },
    neutral: {
      idle: 'bg-transparent text-muted border border-transparent',
      hover: 'hover:text-text hover:underline underline-offset-4',
      active: 'bg-transparent text-text border border-transparent underline underline-offset-4'
    },
    danger: {
      idle: 'bg-transparent text-danger-ink border border-transparent',
      hover: 'hover:underline underline-offset-4',
      active: 'bg-transparent text-danger-ink border border-transparent underline underline-offset-4'
    },
    success: {
      idle: 'bg-transparent text-success-ink border border-transparent',
      hover: 'hover:underline underline-offset-4',
      active: 'bg-transparent text-success-ink border border-transparent underline underline-offset-4'
    },
    warning: {
      idle: 'bg-transparent text-warning-ink border border-transparent',
      hover: 'hover:underline underline-offset-4',
      active: 'bg-transparent text-warning-ink border border-transparent underline underline-offset-4'
    },
    accent: {
      idle: 'bg-transparent text-accent-ink border border-transparent',
      hover: 'hover:underline underline-offset-4',
      active: 'bg-transparent text-accent-ink border border-transparent underline underline-offset-4'
    }
  }
}

export interface ResolveButtonClassesOptions {
  variant: ButtonVariant
  tone: ButtonTone
  size: ButtonSize
  shape: ButtonShape
  isDisabled: boolean
  active?: boolean
  block?: boolean
  iconOnly?: boolean
}

/**
 * Resolves the complete, conflict-free Tailwind class list for `BaseButton` and `BaseIconButton`.
 */
export function resolveButtonClasses(options: ResolveButtonClassesOptions): string[] {
  const { variant, tone, size, shape, isDisabled, active = false, block = false, iconOnly = false } = options
  const style = VARIANT_TONE_STYLES[variant][tone]

  const sizeClass = iconOnly
    ? ICON_BUTTON_SIZE_CLASSES[size]
    : variant === 'link'
      ? BUTTON_LINK_SIZE_CLASSES[size]
      : BUTTON_SIZE_CLASSES[size]

  const radiusClass =
    shape === 'pill'
      ? 'rounded-full'
      : variant === 'link' && !iconOnly
        ? BUTTON_LINK_RADIUS_CLASSES[size]
        : BUTTON_RADIUS_CLASSES[size]

  const classes: string[] = [
    BUTTON_BASE_CLASSES,
    BUTTON_FOCUS_RING_CLASSES[tone],
    sizeClass,
    radiusClass,
    active ? style.active : style.idle
  ]

  if (block && !iconOnly) {
    classes.push('w-full')
  }

  if (isDisabled) {
    classes.push('opacity-50 cursor-not-allowed')
  } else {
    classes.push('cursor-pointer', style.hover)
    if (variant !== 'link') {
      classes.push('active:scale-[0.98]')
    }
  }

  return classes
}

/**
 * Normalizes `rel` attribute for external anchor links opened in a new tab.
 */
export function resolveLinkRel(target?: string, rel?: string): string | undefined {
  if (rel) return rel
  if (target === '_blank') return 'noopener noreferrer'
  return undefined
}
