import { computed } from 'vue'
import { getActivePinia } from 'pinia'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import { DEFAULT_LOCALE, DEFAULT_USER_PREFERENCES } from '@/core/domain/localization.types'

export interface MonthOption {
  value: string
  label: string
}

const warnedMissingKeys = new Set<string>()
const pluralRulesCache = new Map<string, Intl.PluralRules>()

function getPluralRules(locale: string): Intl.PluralRules | null {
  const key = locale || DEFAULT_LOCALE
  const cached = pluralRulesCache.get(key)
  if (cached) return cached
  try {
    const rules = new Intl.PluralRules(key)
    if (pluralRulesCache.size >= 16) pluralRulesCache.clear()
    pluralRulesCache.set(key, rules)
    return rules
  } catch {
    return null
  }
}

/**
 * Selects a pipe-delimited plural form (`one | other` or `zero | one | other`)
 * using browser-native `Intl.PluralRules`. Single-form strings (e.g. Indonesian)
 * are returned untouched.
 */
export function selectPluralForm(template: string, count: number, locale: string = DEFAULT_LOCALE): string {
  const forms = template.split(' | ')
  if (forms.length <= 1) return template

  if (forms.length >= 3 && count === 0) {
    return forms[0]
  }

  const rules = getPluralRules(locale)
  const category = rules ? rules.select(count) : Math.abs(count) === 1 ? 'one' : 'other'

  if (forms.length >= 3) {
    return category === 'one' ? forms[1] : forms[2]
  }
  return category === 'one' ? forms[0] : forms[1]
}

function interpolateParams(text: string, params?: Record<string, string | number>): string {
  if (!params) return text
  let result = text
  for (const [paramKey, val] of Object.entries(params)) {
    // Use replacer callback so '$' in values is never treated as regex replacement syntax
    result = result.replaceAll(`{${paramKey}}`, () => String(val))
  }
  return result
}

function formatSafeDate(
  targetDate: Date,
  locale: string,
  timeZone: string,
  options?: Intl.DateTimeFormatOptions
): string {
  let finalOpts: Intl.DateTimeFormatOptions
  if (options) {
    const hasExplicitFormat = Boolean(
      options.dateStyle ||
      options.timeStyle ||
      options.year ||
      options.month ||
      options.day ||
      options.weekday ||
      options.era ||
      options.hour ||
      options.minute ||
      options.second
    )
    // Preserve caller-specified parts (e.g. { month: 'long' }) without injecting default year/day
    finalOpts = hasExplicitFormat
      ? { timeZone, ...options }
      : { timeZone, year: 'numeric', month: 'short', day: '2-digit', ...options }
  } else {
    finalOpts = { timeZone, year: 'numeric', month: 'short', day: '2-digit' }
  }

  try {
    return new Intl.DateTimeFormat(locale, finalOpts).format(targetDate)
  } catch {
    try {
      const fallbackOpts = { ...finalOpts, timeZone: DEFAULT_USER_PREFERENCES.timezone }
      return new Intl.DateTimeFormat(DEFAULT_LOCALE, fallbackOpts).format(targetDate)
    } catch {
      try {
        return targetDate.toISOString().split('T')[0]
      } catch {
        return String(targetDate)
      }
    }
  }
}

function getSafeDateParts(
  targetDate: Date,
  locale: string,
  timeZone: string,
  monthFormat: 'short' | '2-digit'
): Record<string, string> {
  const opts: Intl.DateTimeFormatOptions = {
    timeZone,
    year: 'numeric',
    month: monthFormat,
    day: '2-digit'
  }
  try {
    const parts = new Intl.DateTimeFormat(locale, opts).formatToParts(targetDate)
    return Object.fromEntries(parts.map(p => [p.type, p.value]))
  } catch {
    try {
      const fallbackOpts = { ...opts, timeZone: DEFAULT_USER_PREFERENCES.timezone }
      const parts = new Intl.DateTimeFormat(DEFAULT_LOCALE, fallbackOpts).formatToParts(targetDate)
      return Object.fromEntries(parts.map(p => [p.type, p.value]))
    } catch {
      const y = String(targetDate.getFullYear())
      const m = String(targetDate.getMonth() + 1).padStart(2, '0')
      const d = String(targetDate.getDate()).padStart(2, '0')
      return { year: y, month: m, day: d }
    }
  }
}

export function useI18n() {
  const store = useLocaleStore()

  /**
   * Mengambil teks terjemahan dan menyisipkan parameter dinamis.
   * Mendukung defaultValue jika key belum terdaftar di kamus.
   */
  const t = (key: string, params?: Record<string, string | number>, defaultValue?: string): string => {
    const raw = store.dictionary[key]
    if (raw === undefined) {
      if (import.meta.env.DEV && store.isInitialized && !store.isLoading && !warnedMissingKeys.has(key)) {
        warnedMissingKeys.add(key)
        console.warn(`[I18N Missing Key] Key "${key}" not found in locale "${store.currentLocale}"`)
      }
    }
    const text = raw ?? defaultValue ?? key
    return interpolateParams(text, params)
  }

  /**
   * Translates a pipe-delimited plural key (`one | other` or `zero | one | other`)
   * using `Intl.PluralRules` and automatically injects `{count}` before interpolation.
   */
  const tp = (
    key: string,
    count: number,
    params?: Record<string, string | number>,
    defaultValue?: string
  ): string => {
    const raw = store.dictionary[key]
    if (raw === undefined) {
      if (import.meta.env.DEV && store.isInitialized && !store.isLoading && !warnedMissingKeys.has(key)) {
        warnedMissingKeys.add(key)
        console.warn(`[I18N Missing Key] Key "${key}" not found in locale "${store.currentLocale}"`)
      }
    }
    const template = raw ?? defaultValue ?? key
    const selected = selectPluralForm(template, count, store.currentLocale || DEFAULT_LOCALE)
    return interpolateParams(selected, { count, ...params })
  }

  /**
   * Pemformatan tanggal regional terpusat menggunakan zona waktu dan format tanggal user.
   * Dilengkapi penanganan tabrakan opsi ECMA-402 dan fallback defensif terhadap timezone/locale tidak valid.
   */
  const d = (date: Date | string | number, options?: Intl.DateTimeFormatOptions): string => {
    if (!date) return ''
    const targetDate = typeof date === 'string' || typeof date === 'number' ? new Date(date) : date
    if (isNaN(targetDate.getTime())) return String(date)

    const timeZone = store.preferences?.timezone || DEFAULT_USER_PREFERENCES.timezone
    const locale = store.currentLocale || DEFAULT_LOCALE

    if (options) {
      return formatSafeDate(targetDate, locale, timeZone, options)
    }

    const pattern = store.preferences?.date_format || DEFAULT_USER_PREFERENCES.date_format
    if (pattern === 'DD MMM YYYY') {
      const map = getSafeDateParts(targetDate, locale, timeZone, 'short')
      return `${map.day} ${map.month} ${map.year}`
    }

    if (pattern === 'DD/MM/YYYY') {
      const numMap = getSafeDateParts(targetDate, 'en-US', timeZone, '2-digit')
      return `${numMap.day}/${numMap.month}/${numMap.year}`
    }

    const isoMap = getSafeDateParts(targetDate, 'en-US', timeZone, '2-digit')
    return `${isoMap.year}-${isoMap.month}-${isoMap.day}`
  }

  /**
   * Pemformatan waktu (jam:menit:detik) regional terpusat menggunakan zona waktu dan bahasa user.
   */
  const tTime = (
    date: Date | string | number,
    options?: Intl.DateTimeFormatOptions
  ): string => {
    if (!date) return ''
    const targetDate = typeof date === 'string' || typeof date === 'number' ? new Date(date) : date
    if (isNaN(targetDate.getTime())) return String(date)

    const timeZone = store.preferences?.timezone || DEFAULT_USER_PREFERENCES.timezone
    const locale = store.currentLocale || DEFAULT_LOCALE
    const finalOpts: Intl.DateTimeFormatOptions = options
      ? { timeZone, ...options }
      : { timeZone, hour: '2-digit', minute: '2-digit', second: '2-digit' }

    try {
      return new Intl.DateTimeFormat(locale, finalOpts).format(targetDate)
    } catch {
      try {
        const fallbackOpts = { ...finalOpts, timeZone: DEFAULT_USER_PREFERENCES.timezone }
        return new Intl.DateTimeFormat(DEFAULT_LOCALE, fallbackOpts).format(targetDate)
      } catch {
        try {
          return targetDate.toISOString().split('T')[1]?.slice(0, 8) || String(targetDate)
        } catch {
          return String(targetDate)
        }
      }
    }
  }

  /**
   * Pemformatan gabungan tanggal dan waktu sesuai preferensi regional user.
   */
  const dt = (date: Date | string | number, timeOptions?: Intl.DateTimeFormatOptions): string => {
    if (!date) return ''
    const formattedDate = d(date)
    const formattedTime = tTime(date, timeOptions ?? { hour: '2-digit', minute: '2-digit' })
    if (!formattedTime) return formattedDate
    return `${formattedDate} ${formattedTime}`
  }

  /**
   * Pemformatan angka dan mata uang regional terpusat dengan fallback defensif.
   */
  const n = (number: number, options?: Intl.NumberFormatOptions): string => {
    if (typeof number !== 'number' || isNaN(number)) return '0'
    const locale = store.currentLocale || 'id-ID'
    try {
      return new Intl.NumberFormat(locale, options).format(number)
    } catch {
      try {
        return new Intl.NumberFormat('id-ID', options).format(number)
      } catch {
        return String(number)
      }
    }
  }

  /**
   * Returns a localized month name (1-based: 1..12) using UTC mid-month to avoid timezone boundary shifts.
   */
  const getMonthName = (month: number, format: 'long' | 'short' = 'long'): string => {
    if (!Number.isInteger(month) || month < 1 || month > 12) return ''
    const locale = store.currentLocale || DEFAULT_LOCALE
    const label = formatSafeDate(new Date(Date.UTC(2025, month - 1, 15)), locale, 'UTC', { month: format })
    return label ? label.charAt(0).toUpperCase() + label.slice(1) : ''
  }

  /**
   * Returns localized month select options ('01'..'12') reactive to the active locale.
   */
  const getMonthOptions = (format: 'long' | 'short' = 'long'): MonthOption[] => {
    return Array.from({ length: 12 }, (_, idx) => ({
      value: String(idx + 1).padStart(2, '0'),
      label: getMonthName(idx + 1, format)
    }))
  }

  return {
    t,
    tp,
    d,
    tTime,
    dt,
    n,
    getMonthName,
    getMonthOptions,
    currentLocale: computed(() => store.currentLocale),
    activeLocale: computed(() => store.currentLocale),
    availableLocales: computed(() => store.availableLocales),
    preferences: computed(() => store.preferences),
    isLoading: computed(() => store.isLoading),
    setLocale: store.setLocale,
    cycleLocale: store.cycleLocale,
    initLocale: store.initLocale
  }
}

/**
 * Pinia-safe i18n helper for leaf UI primitives (e.g. ToastContainer, BaseSpinner)
 * that may be mounted in isolated unit tests without an active Pinia instance.
 */
export function useOptionalI18n(): {
  t: (key: string, params?: Record<string, string | number>, defaultValue?: string) => string
  tp: (key: string, count: number, params?: Record<string, string | number>, defaultValue?: string) => string
} {
  if (getActivePinia()) {
    return useI18n()
  }
  const locale =
    typeof localStorage !== 'undefined' ? localStorage.getItem('user_locale') || DEFAULT_LOCALE : DEFAULT_LOCALE
  const dict = getBaselineDictionary(locale)
  const t = (key: string, params?: Record<string, string | number>, defaultValue?: string): string => {
    return interpolateParams(dict[key] ?? defaultValue ?? key, params)
  }
  const tp = (
    key: string,
    count: number,
    params?: Record<string, string | number>,
    defaultValue?: string
  ): string => {
    const selected = selectPluralForm(dict[key] ?? defaultValue ?? key, count, locale)
    return interpolateParams(selected, { count, ...params })
  }
  return { t, tp }
}
