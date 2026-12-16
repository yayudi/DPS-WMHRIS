import { useI18n } from '@/core/presentation/composables/useI18n'
import { DEFAULT_LOCALE } from '@/core/domain/localization.types'

const INVESTIGATION_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit'
}

// Standalone fallback helper for formatting investigation timestamps
export const formatDate = (dateStr?: string | Date | number | null): string => {
  if (!dateStr) return '-'
  try {
    const { d } = useI18n()
    return d(dateStr, INVESTIGATION_DATE_OPTIONS) || '-'
  } catch {
    return new Date(dateStr).toLocaleString(DEFAULT_LOCALE, INVESTIGATION_DATE_OPTIONS)
  }
}

// Helper to group transactions by SKU for the inner table
export const groupTransactionsBySku = transactions => {
  if (!transactions) return []
  const grouped = {}
  transactions.forEach(trx => {
    const key = trx.productId || trx.sku || 'Unknown'
    if (!grouped[key]) {
      grouped[key] = {
        sku: trx.sku || 'No SKU',
        productName: trx.productName || 'Unknown Product',
        records: []
      }
    }
    grouped[key].records.push(trx)
  })

  // Calculate issue flags
  Object.values(grouped).forEach(group => {
    group.issueFlag = 'UNKNOWN'
  })

  return Object.values(grouped)
}

export function useInvestigationLogic() {
  const { d } = useI18n()

  const formatLocalizedDate = (dateStr?: string | Date | number | null): string => {
    if (!dateStr) return '-'
    return d(dateStr, INVESTIGATION_DATE_OPTIONS) || '-'
  }

  return {
    formatDate: formatLocalizedDate,
    groupTransactionsBySku
  }
}
