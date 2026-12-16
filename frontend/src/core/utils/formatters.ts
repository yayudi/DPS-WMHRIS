import { ref } from 'vue'
import { DEFAULT_LOCALE } from '@/core/domain/localization.types'

/**
 * Cached Intl.NumberFormat instances for better performance.
 * Currency remains anchored to Indonesian Rupiah ('id-ID') as a domain convention.
 */
const idrFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0
})

function resolveInitialFormatterLocale(): string {
  if (typeof localStorage === 'undefined') return DEFAULT_LOCALE
  return localStorage.getItem('user_locale') || DEFAULT_LOCALE
}

const activeFormatterLocale = ref<string>(resolveInitialFormatterLocale())
const numberFormatterCache = new Map<string, Intl.NumberFormat>()

/**
 * Synchronizes the reactive locale used by formatNumber() with the active UI locale.
 */
export function setFormatterLocale(locale: string): void {
  activeFormatterLocale.value = locale || DEFAULT_LOCALE
}

function getCachedNumberFormatter(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const cacheKey = `${locale}|${JSON.stringify(options)}`
  const cached = numberFormatterCache.get(cacheKey)
  if (cached) return cached

  let formatter: Intl.NumberFormat
  try {
    formatter = new Intl.NumberFormat(locale, options)
  } catch {
    formatter = new Intl.NumberFormat(DEFAULT_LOCALE, options)
  }

  if (numberFormatterCache.size >= 64) {
    numberFormatterCache.clear()
  }
  numberFormatterCache.set(cacheKey, formatter)
  return formatter
}

/**
 * Formats a numeric value into Indonesian Rupiah (IDR, e.g., "Rp 5.000").
 */
export function formatCurrency(value: number | string | null | undefined): string {
  if (value == null || value === '') return '-'
  const num = Number(value)
  if (isNaN(num)) return String(value)
  return idrFormatter.format(num)
}

// Alias for backward compatibility
export const formatRupiah = formatCurrency

/**
 * Formats a numeric value using the active UI locale with cached Intl.NumberFormat instances.
 * Accepts either a decimal precision number (maximumFractionDigits) or Intl.NumberFormatOptions.
 */
export function formatNumber(
  val: number | string | null | undefined,
  options: number | Intl.NumberFormatOptions = {}
): string {
  if (val == null || val === '') return '-'
  const num = Number(val)
  if (isNaN(num)) return String(val)

  const locale = activeFormatterLocale.value || DEFAULT_LOCALE
  const resolvedOptions: Intl.NumberFormatOptions =
    typeof options === 'number'
      ? {
          minimumFractionDigits: 0,
          maximumFractionDigits: Math.max(0, Math.min(20, Math.trunc(options)))
        }
      : {
          minimumFractionDigits: 0,
          maximumFractionDigits: 0,
          ...options
        }

  return getCachedNumberFormatter(locale, resolvedOptions).format(num)
}

/**
 * Memformat string comma-separated tags atau JSON array menjadi array
 * @param {string|array} tagsStr
 * @returns {string[]}
 */
export const formatTags = tagsStr => {
  if (!tagsStr) return []
  if (Array.isArray(tagsStr)) return tagsStr

  // Coba parse sebagai JSON array dulu
  if (typeof tagsStr === 'string') {
    try {
      const parsed = JSON.parse(tagsStr)
      if (Array.isArray(parsed)) return parsed
    } catch {
      // Jika bukan JSON, fallback ke comma-separated
      return tagsStr
        .split(',')
        .map(t => t.trim())
        .filter(Boolean)
    }
  }
  return []
}

/**
 * Generate a dynamic export name based on filters
 * @param {string} prefix - Prefix for the file name (e.g., 'stock_report', 'batch_log')
 * @param {Array<string|null|undefined>} parts - Array of string parts to append (falsy values are ignored)
 * @returns {string} - The generated export name
 */
export const generateDynamicExportName = (prefix, parts = []) => {
  const validParts = parts.filter(Boolean).map(p => String(p).replace(/[^a-zA-Z0-9_-]/g, '_'))

  return [prefix, ...validParts].join('_').substring(0, 100)
}

export type TranslateFn = (key: string, params?: Record<string, string | number>, defaultValue?: string) => string

export const JOB_TYPE_I18N_MAP: Readonly<Record<string, string>> = {
  STOCK_REPORT: 'analytics.reports.job_stock_report',
  PRODUCT_MASTER: 'analytics.reports.job_product_master',
  PACKAGES: 'analytics.reports.job_packages',
  EXPORT_PACKAGES: 'analytics.reports.job_packages',
  BATCH_LOG: 'analytics.reports.job_batch_log',
  BATCH_LOG_EXPORT: 'analytics.reports.job_batch_log',
  STOCK_MOVEMENT: 'analytics.reports.job_stock_movement',
  STATISTICS_STOCK_MOVEMENT: 'analytics.reports.job_stock_movement',
  STOCK_TIMELINE: 'analytics.reports.job_stock_timeline',
  STATISTICS_STOCK_TIMELINE: 'analytics.reports.job_stock_timeline',
  LOCATION_CAPACITY: 'analytics.reports.job_location_capacity',
  STATISTICS_LOCATION_CAPACITY: 'analytics.reports.job_location_capacity'
}

/**
 * Menerjemahkan kode job_type (e.g. 'STOCK_REPORT') menjadi label yang ramah pengguna.
 */
export const formatJobType = (type?: string | null, t: TranslateFn | null = null): string => {
  if (!type) return '-'
  const i18nKey = JOB_TYPE_I18N_MAP[type]
  if (i18nKey && t) {
    return t(i18nKey)
  }
  return type
    .split('_')
    .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ')
}

/**
 * Format string file path ke nama file yang lebih rapi
 * @param {string} filePath - Path / URL asli
 * @param {string} type - Tipe job (e.g. 'STOCK_REPORT', 'BATCH_LOG')
 * @param {TranslateFn|null} [t] - Optional translation function from useI18n
 * @returns {string} - Nama file yang sudah di-format
 */
export const formatFileName = (filePath?: string | null, type?: string | null, t: TranslateFn | null = null): string => {
  if (!filePath) return t ? t('core.import.processing_file') : 'Memproses file...'

  const parts = filePath.split('/')
  let filename = parts[parts.length - 1]
  try {
    filename = decodeURIComponent(filename)
  } catch {
    // Ignore if not a valid URI component
  }

  // Deteksi nama file random UUID dari backend lama (misal: 1788406595673-e33fefc5-....xlsx)
  if (/^\d{13}-[a-f0-9-]+\.[a-z0-9]+$/i.test(filename)) {
    if (!type) return t ? t('core.import.document_report') : 'Laporan Dokumen'
    const prettyType = formatJobType(type, t)
    return t ? `${t('core.import.report_prefix')} ${prettyType}` : `Laporan ${prettyType}`
  }

  // Deteksi format baru: timestamp-namakustom.xlsx (strip timestamp-nya)
  if (/^\d{13}-/.test(filename)) {
    return filename.substring(14)
  }

  return filename
}

/**
 * Returns true when the given file path or filename points to a .zip archive (ignoring query strings).
 */
export const isZipArchiveFile = (filePath?: string | null): boolean => {
  if (!filePath) return false
  const cleanPath = String(filePath).split('?')[0].trim().toLowerCase()
  return cleanPath.endsWith('.zip')
}

/** @deprecated Use `useI18n().d()` or `useI18n().dt()` instead. */
export { formatDate } from './time'

/**
 * Palet warna untuk color-coding dinamis.
 * Digunakan oleh gedung, purpose, dan label dinamis lainnya.
 * @type {string[]}
 */
const DYNAMIC_COLOR_PALETTE = [
  'bg-primary/10 text-primary ring-primary/20',
  'bg-accent/10 text-accent ring-accent/20',
  'bg-info/10 text-info ring-info/20',
  'bg-success/10 text-success ring-success/20',
  'bg-warning/10 text-warning ring-warning/20',
  'bg-danger/10 text-danger ring-danger/20'
]

const FALLBACK_COLOR = 'bg-secondary/10 text-text/60 ring-secondary/20'

/**
 * Menghasilkan class Tailwind color berdasarkan string apapun (hash deterministik).
 * Warna konsisten untuk string yang sama di seluruh aplikasi.
 * @param {string | null | undefined} label - Nama gedung, purpose, atau label lainnya
 * @returns {string} Tailwind classes
 */
export const getDynamicColorClass = (label?: string | null): string => {
  if (!label) return FALLBACK_COLOR
  const str = String(label).trim()
  if (!str) return FALLBACK_COLOR

  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i)
    hash |= 0
  }
  const index = Math.abs(hash) % DYNAMIC_COLOR_PALETTE.length
  return DYNAMIC_COLOR_PALETTE[index]
}

/**
 * Mendapatkan class Tailwind berdasarkan tipe purpose lokasi (dinamis, hash-based)
 * @param {string | null | undefined} purpose
 * @returns {string} Tailwind classes
 */
export const getLocationPurposeColorClass = (purpose?: string | null): string =>
  getDynamicColorClass(purpose?.toUpperCase())

/**
 * Mendapatkan class Tailwind berdasarkan nama gedung (dinamis, hash-based)
 * @param {string | null | undefined} building
 * @returns {string} Tailwind classes
 */
export const getLocationBuildingColorClass = (building?: string | null): string =>
  getDynamicColorClass(building)
