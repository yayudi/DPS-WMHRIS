import { ref, computed, onMounted, onUnmounted } from 'vue'

export const THEMES = [
  'terang',
  'gelap',
  'sepia',
  'gurun',
  'darah',
  'hutan',
  'lautan',
  'pantai',
  'sunset',
  'permen',
  'retro'
] as const

export type ThemeName = (typeof THEMES)[number]

/**
 * Maps internal CSS `data-theme` identifiers to their i18n dictionary keys.
 */
export const THEME_LABEL_KEYS: Readonly<Record<ThemeName, string>> = {
  terang: 'core.theme.name_terang',
  gelap: 'core.theme.name_gelap',
  sepia: 'core.theme.name_sepia',
  gurun: 'core.theme.name_gurun',
  darah: 'core.theme.name_darah',
  hutan: 'core.theme.name_hutan',
  lautan: 'core.theme.name_lautan',
  pantai: 'core.theme.name_pantai',
  sunset: 'core.theme.name_sunset',
  permen: 'core.theme.name_permen',
  retro: 'core.theme.name_retro'
}

export const DARK_THEMES: readonly ThemeName[] = [
  'gelap',
  'darah',
  'hutan',
  'lautan',
  'sunset',
  'retro'
]

export interface ThemeColors {
  primary: string
  secondary: string
  accent: string
  success: string
  warning: string
  danger: string
  text: string
  muted: string
  background: string
  surface: string
  border: string
  onPrimary: string
  onAccent: string
  onSuccess: string
  onWarning: string
  onDanger: string
  primaryInk: string
  accentInk: string
  successInk: string
  warningInk: string
  dangerInk: string
}

const isValidTheme = (value: string | null): value is ThemeName =>
  value !== null && (THEMES as readonly string[]).includes(value)

const currentTheme = ref<ThemeName>('terang')
if (typeof window !== 'undefined') {
  const stored = localStorage.getItem('theme')
  currentTheme.value = isValidTheme(stored) ? stored : 'terang'
}

const themes: string[] = [...THEMES]

/**
 * Global resolved theme palette (synced with CSS custom properties in main.css).
 * Initial defaults mirror the calibrated `terang` light theme.
 */
const themeColors = ref<ThemeColors>({
  primary: '#1d4fd7',
  secondary: '#d2dce7',
  accent: '#7c3bed',
  success: '#0a9969',
  warning: '#f59f0a',
  danger: '#e01f1f',
  text: '#0f172a',
  muted: '#4c5f76',
  background: '#f7f9fc',
  surface: '#ffffff',
  border: '#b9c7d8',
  onPrimary: '#ffffff',
  onAccent: '#ffffff',
  onSuccess: '#ffffff',
  onWarning: '#0f172a',
  onDanger: '#ffffff',
  primaryInk: '#1843c3',
  accentInk: '#5c19e6',
  successInk: '#067450',
  warningInk: '#914808',
  dangerInk: '#bf1717'
})

let observer: MutationObserver | null = null
let instanceCount = 0

const isThemeChanging = ref(false)

let updateTimer: ReturnType<typeof setTimeout> | null = null

const parseCssHslToHex = (rawVal: string, fallback: string): string => {
  const val = rawVal.trim()
  if (!val) return fallback
  const parts = val.replace(/%/g, '').split(/\s+/)
  if (parts.length < 3) return fallback

  const h = parseFloat(parts[0])
  const s = parseFloat(parts[1]) / 100
  const l = parseFloat(parts[2]) / 100
  if (Number.isNaN(h) || Number.isNaN(s) || Number.isNaN(l)) return fallback

  const a = s * Math.min(l, 1 - l)
  const f = (n: number, k = (n + h / 30) % 12): number =>
    l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1)

  const toHex = (x: number): string =>
    Math.round(Math.min(1, Math.max(0, x)) * 255)
      .toString(16)
      .padStart(2, '0')

  return `#${toHex(f(0))}${toHex(f(8))}${toHex(f(4))}`
}

const updateThemeColors = (): void => {
  if (typeof window === 'undefined') return

  if (updateTimer) clearTimeout(updateTimer)
  updateTimer = setTimeout(() => {
    const style = getComputedStyle(document.documentElement)
    const cur = themeColors.value
    const getHex = (varName: string, fallback: string): string =>
      parseCssHslToHex(style.getPropertyValue(varName), fallback)

    const newColors: ThemeColors = {
      primary: getHex('--color-primary', cur.primary),
      secondary: getHex('--color-secondary', cur.secondary),
      accent: getHex('--color-accent', cur.accent),
      success: getHex('--color-success', cur.success),
      warning: getHex('--color-warning', cur.warning),
      danger: getHex('--color-danger', cur.danger),
      text: getHex('--color-text', cur.text),
      muted: getHex('--color-muted', cur.muted),
      background: getHex('--color-background', cur.background),
      surface: getHex('--color-surface', cur.surface),
      border: getHex('--color-border', cur.border),
      onPrimary: getHex('--color-on-primary', cur.onPrimary),
      onAccent: getHex('--color-on-accent', cur.onAccent),
      onSuccess: getHex('--color-on-success', cur.onSuccess),
      onWarning: getHex('--color-on-warning', cur.onWarning),
      onDanger: getHex('--color-on-danger', cur.onDanger),
      primaryInk: getHex('--color-primary-ink', cur.primaryInk),
      accentInk: getHex('--color-accent-ink', cur.accentInk),
      successInk: getHex('--color-success-ink', cur.successInk),
      warningInk: getHex('--color-warning-ink', cur.warningInk),
      dangerInk: getHex('--color-danger-ink', cur.dangerInk)
    }

    const keys = Object.keys(newColors) as (keyof ThemeColors)[]
    const changed = keys.some(key => newColors[key] !== cur[key])

    if (changed) {
      // Briefly unmount ApexCharts instances so theme options apply cleanly
      isThemeChanging.value = true

      setTimeout(() => {
        themeColors.value = newColors

        const metaThemeColor = document.querySelector('meta[name="theme-color"]')
        if (metaThemeColor) {
          metaThemeColor.setAttribute('content', newColors.background)
        }

        setTimeout(() => {
          isThemeChanging.value = false
        }, 50)
      }, 50)
    }
  }, 100)
}

const getBrightness = (hex: string): number => {
  if (!hex || hex.length < 7) return 255
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return 255
  return (r * 299 + g * 587 + b * 114) / 1000
}

const isDarkTheme = computed<boolean>(() => {
  if ((DARK_THEMES as readonly string[]).includes(currentTheme.value)) return true
  return getBrightness(themeColors.value.background) < 128
})

export function useTheme() {
  const applyTheme = (themeName: string): void => {
    const resolved: ThemeName = isValidTheme(themeName) ? themeName : 'terang'
    currentTheme.value = resolved
    if (typeof window !== 'undefined') {
      document.documentElement.setAttribute('data-theme', resolved)
      localStorage.setItem('theme', resolved)
      updateThemeColors()
    }
  }

  const initTheme = (): void => {
    applyTheme(currentTheme.value)
  }

  onMounted(() => {
    instanceCount++
    if (instanceCount === 1 && typeof window !== 'undefined') {
      updateThemeColors()
      observer = new MutationObserver(() => updateThemeColors())
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme', 'class']
      })
    }
  })

  onUnmounted(() => {
    instanceCount--
    if (instanceCount === 0 && observer) {
      observer.disconnect()
      observer = null
    }
  })

  return {
    themes,
    currentTheme,
    applyTheme,
    initTheme,
    themeColors,
    isDarkTheme,
    isThemeChanging
  }
}
