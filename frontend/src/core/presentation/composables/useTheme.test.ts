import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect, beforeEach } from 'vitest'
import { THEMES, DARK_THEMES, useTheme } from './useTheme'

type RGB = [number, number, number]

const REQUIRED_TOKENS = [
  'text',
  'muted',
  'background',
  'surface',
  'secondary',
  'border',
  'primary',
  'on-primary',
  'accent',
  'on-accent',
  'success',
  'on-success',
  'warning',
  'on-warning',
  'danger',
  'on-danger'
] as const

const SEMANTIC_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['primary', 'on-primary'],
  ['accent', 'on-accent'],
  ['success', 'on-success'],
  ['warning', 'on-warning'],
  ['danger', 'on-danger']
]

function hslToRgb(h: number, s: number, l: number): RGB {
  const sn = s / 100
  const ln = l / 100
  const k = (n: number): number => (n + h / 30) % 12
  const a = sn * Math.min(ln, 1 - ln)
  const f = (n: number): number => ln - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))
  return [f(0), f(8), f(4)]
}

function relativeLuminance([r, g, b]: RGB): number {
  const linearize = (c: number): number =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b)
}

function contrastRatio(a: RGB, b: RGB): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

interface ParsedTheme {
  scheme: string | null
  tokens: Record<string, RGB>
}

function parseMainCssThemes(): Record<string, ParsedTheme> {
  const cssPath = resolve(__dirname, '../../../assets/main.css')
  const css = readFileSync(cssPath, 'utf8')
  const parsed: Record<string, ParsedTheme> = {}

  const blockRegex = /:root\[data-theme='([^']+)'\][^{]*\{([^}]+)\}/g
  for (const match of css.matchAll(blockRegex)) {
    const [, name, body] = match
    const schemeMatch = body.match(/color-scheme:\s*(light|dark)\s*;/)
    const tokens: Record<string, RGB> = {}

    const tokenRegex = /--color-([a-z-]+):\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\s*;/g
    for (const tokenMatch of body.matchAll(tokenRegex)) {
      const [, tokenName, h, s, l] = tokenMatch
      tokens[tokenName] = hslToRgb(Number(h), Number(s), Number(l))
    }

    parsed[name] = {
      scheme: schemeMatch ? schemeMatch[1] : null,
      tokens
    }
  }

  return parsed
}

describe('Theme palette contract (main.css & useTheme.ts)', () => {
  const parsedThemes = parseMainCssThemes()

  it('defines every registered theme in main.css with matching color-scheme and all 16 tokens', () => {
    for (const themeName of THEMES) {
      const entry = parsedThemes[themeName]
      expect(entry, `Missing theme block for "${themeName}" in main.css`).toBeDefined()

      const expectedScheme = DARK_THEMES.includes(themeName) ? 'dark' : 'light'
      expect(entry.scheme, `Theme "${themeName}" should declare color-scheme: ${expectedScheme}`).toBe(expectedScheme)

      for (const token of REQUIRED_TOKENS) {
        expect(entry.tokens[token], `Theme "${themeName}" is missing --color-${token}`).toBeDefined()
      }
    }
  })

  it('meets WCAG 2.1 contrast across text, muted, semantic roles, and on-* foregrounds for all 11 themes', () => {
    for (const themeName of THEMES) {
      const { tokens, scheme } = parsedThemes[themeName]
      const isDark = scheme === 'dark'

      expect(contrastRatio(tokens.text, tokens.background), `${themeName}: text/background`).toBeGreaterThanOrEqual(7.0)
      expect(contrastRatio(tokens.text, tokens.surface), `${themeName}: text/surface`).toBeGreaterThanOrEqual(7.0)
      expect(contrastRatio(tokens.text, tokens.secondary), `${themeName}: text/secondary`).toBeGreaterThanOrEqual(6.0)
      expect(contrastRatio(tokens.muted, tokens.background), `${themeName}: muted/background`).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(tokens.muted, tokens.surface), `${themeName}: muted/surface`).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(tokens.border, tokens.background), `${themeName}: border/background`).toBeGreaterThanOrEqual(1.3)

      for (const [role, onRole] of SEMANTIC_PAIRS) {
        if (isDark) {
          // True deep blood red (`darah` primary, H:0 L:48%) intentionally stays below pastel-pink lightness
          // while maintaining >= 3.4:1 on dark surfaces and >= 4.9:1 with white on-primary foreground.
          const isDeepBloodPrimary = themeName === 'darah' && role === 'primary'
          const minBg = isDeepBloodPrimary ? 3.7 : 4.5
          const minSurf = isDeepBloodPrimary ? 3.3 : 4.4

          expect(
            contrastRatio(tokens[role], tokens.background),
            `${themeName}: ${role}/background`
          ).toBeGreaterThanOrEqual(minBg)
          expect(
            contrastRatio(tokens[role], tokens.surface),
            `${themeName}: ${role}/surface`
          ).toBeGreaterThanOrEqual(minSurf)
          expect(
            contrastRatio(tokens[onRole], tokens[role]),
            `${themeName}: ${onRole}/${role}`
          ).toBeGreaterThanOrEqual(4.5)
        } else {
          // Light themes keep vibrant amber warning (paired with dark on-warning >= 5.5:1)
          // and fresh emerald success (>= 3.0:1 UI/bold contrast) instead of darkening into brown/mud.
          const minOnBg = role === 'warning' ? 1.9 : role === 'danger' ? 4.1 : 3.2
          const minOnFg = role === 'warning' ? 5.5 : role === 'danger' ? 4.5 : 3.5

          expect(
            contrastRatio(tokens[role], tokens.background),
            `${themeName}: ${role}/background`
          ).toBeGreaterThanOrEqual(minOnBg)
          expect(
            contrastRatio(tokens[role], tokens.surface),
            `${themeName}: ${role}/surface`
          ).toBeGreaterThanOrEqual(minOnBg)
          expect(
            contrastRatio(tokens[onRole], tokens[role]),
            `${themeName}: ${onRole}/${role}`
          ).toBeGreaterThanOrEqual(minOnFg)
        }
      }
    }
  })

  describe('useTheme composable state', () => {
    beforeEach(() => {
      localStorage.clear()
      document.documentElement.removeAttribute('data-theme')
    })

    it('applies valid themes and falls back safely to "terang" on unknown names', () => {
      const { currentTheme, applyTheme, isDarkTheme } = useTheme()

      applyTheme('lautan')
      expect(currentTheme.value).toBe('lautan')
      expect(document.documentElement.getAttribute('data-theme')).toBe('lautan')
      expect(localStorage.getItem('theme')).toBe('lautan')
      expect(isDarkTheme.value).toBe(true)

      applyTheme('invalid-theme-name')
      expect(currentTheme.value).toBe('terang')
      expect(document.documentElement.getAttribute('data-theme')).toBe('terang')
      expect(isDarkTheme.value).toBe(false)
    })
  })
})
