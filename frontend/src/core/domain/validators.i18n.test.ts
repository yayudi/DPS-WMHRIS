import { describe, it, expect, beforeEach } from 'vitest'
import { computed } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createLoginSchema } from '@/modules/auth/domain/auth.validator'
import { createShiftSchema } from '@/modules/hr/domain/shift.validator'
import { createProductSchema } from '@/modules/master_data/domain/product.validator'
import { createWmsBulkSchema } from '@/modules/wms/domain/wms.validator'
import { wmsRoutes } from '@/modules/wms/presentation/wms.routes'
import { resolveRouteDocumentTitle } from '@/app/router'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { useI18n } from '@/core/presentation/composables/useI18n'

function makeTranslator(locale: 'id-ID' | 'en-US') {
  const dict = getBaselineDictionary(locale)
  return (key: string): string => dict[key] ?? key
}

describe('Localized Zod Validator Factories', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('localizes login schema messages for id-ID and en-US and reacts to locale changes', () => {
    const localeStore = useLocaleStore()
    const { t } = useI18n()
    const reactiveSchema = computed(() => createLoginSchema(t))

    localeStore.currentLocale = 'id-ID'
    localeStore.dictionary = getBaselineDictionary('id-ID')
    const idResult = reactiveSchema.value.safeParse({ username: '', password: '12' })
    expect(idResult.success).toBe(false)
    if (!idResult.success) {
      const msgs = idResult.error.issues.map(e => e.message)
      expect(msgs).toContain('Username wajib diisi')
      expect(msgs).toContain('Password minimal 4 karakter')
    }

    localeStore.currentLocale = 'en-US'
    localeStore.dictionary = getBaselineDictionary('en-US')
    const enResult = reactiveSchema.value.safeParse({ username: 'ab', password: '' })
    expect(enResult.success).toBe(false)
    if (!enResult.success) {
      const msgs = enResult.error.issues.map(e => e.message)
      expect(msgs).toContain('Username must be at least 3 characters')
      expect(msgs).toContain('Password is required')
    }
  })

  it('localizes shift schema messages for both locales', () => {
    const invalidShift = {
      name: '',
      start_time: '99:99',
      end_time: 'bad',
      flexible_minutes: -5,
      work_days: ''
    }

    const idRes = createShiftSchema(makeTranslator('id-ID')).safeParse(invalidShift)
    expect(idRes.success).toBe(false)
    if (!idRes.success) {
      const msgs = idRes.error.issues.map(e => e.message)
      expect(msgs).toContain('Nama shift wajib diisi')
      expect(msgs).toContain('Format jam masuk tidak valid')
      expect(msgs).toContain('Format jam pulang tidak valid')
      expect(msgs).toContain('Toleransi keterlambatan tidak boleh negatif')
      expect(msgs).toContain('Pilih minimal 1 hari kerja')
    }

    const enRes = createShiftSchema(makeTranslator('en-US')).safeParse(invalidShift)
    expect(enRes.success).toBe(false)
    if (!enRes.success) {
      const msgs = enRes.error.issues.map(e => e.message)
      expect(msgs).toContain('Shift name is required')
      expect(msgs).toContain('Invalid start time format')
      expect(msgs).toContain('Invalid end time format')
      expect(msgs).toContain('Lateness tolerance cannot be negative')
      expect(msgs).toContain('Select at least 1 working day')
    }
  })

  it('localizes product schema messages for both locales', () => {
    const invalidProduct = {
      sku: 'AB',
      name: 'XY',
      category_id: null,
      price: -1,
      weight: -10
    }

    const idRes = createProductSchema(makeTranslator('id-ID')).safeParse(invalidProduct)
    expect(idRes.success).toBe(false)
    if (!idRes.success) {
      const msgs = idRes.error.issues.map(e => e.message)
      expect(msgs).toContain('SKU minimal 3 karakter')
      expect(msgs).toContain('Nama produk minimal 3 karakter')
      expect(msgs).toContain('Kategori wajib dipilih')
      expect(msgs).toContain('Harga tidak boleh negatif')
      expect(msgs).toContain('Berat tidak boleh negatif')
    }

    const enRes = createProductSchema(makeTranslator('en-US')).safeParse(invalidProduct)
    expect(enRes.success).toBe(false)
    if (!enRes.success) {
      const msgs = enRes.error.issues.map(e => e.message)
      expect(msgs).toContain('SKU must be at least 3 characters')
      expect(msgs).toContain('Product name must be at least 3 characters')
      expect(msgs).toContain('Category is required')
      expect(msgs).toContain('Price cannot be negative')
      expect(msgs).toContain('Weight cannot be negative')
    }
  })

  it('localizes WMS bulk schema row and same-location errors for both locales', () => {
    const badRow = [{ sku: '', quantity: 0 }]
    const sameLocRows = [{ sku: 'SKU-1', quantity: 5, fromLocationId: 10, toLocationId: 10 }]

    const enRowRes = createWmsBulkSchema(makeTranslator('en-US')).safeParse(badRow)
    expect(enRowRes.success).toBe(false)
    if (!enRowRes.success) {
      const msgs = enRowRes.error.issues.map(e => e.message)
      expect(msgs).toContain('SKU cannot be empty')
      expect(msgs).toContain('Quantity must be greater than 0')
    }

    const idSameRes = createWmsBulkSchema(makeTranslator('id-ID')).safeParse(sameLocRows)
    expect(idSameRes.success).toBe(false)
    if (!idSameRes.success) {
      expect(idSameRes.error.issues[0].message).toBe('Terdapat baris di mana Lokasi Asal dan Tujuan sama.')
    }

    const enSameRes = createWmsBulkSchema(makeTranslator('en-US')).safeParse(sameLocRows)
    expect(enSameRes.success).toBe(false)
    if (!enSameRes.success) {
      expect(enSameRes.error.issues[0].message).toBe(
        'There is a row where the Origin and Destination locations are the same.'
      )
    }
  })

  it('resolves all wms.routes.ts titleKey metadata in both locales', () => {
    const idDict = getBaselineDictionary('id-ID')
    const enDict = getBaselineDictionary('en-US')

    const flattenedMeta: Record<string, unknown>[] = []
    for (const r of wmsRoutes) {
      if (r.meta) flattenedMeta.push(r.meta as Record<string, unknown>)
      if (r.children) {
        for (const c of r.children) {
          if (c.meta) flattenedMeta.push(c.meta as Record<string, unknown>)
        }
      }
    }

    // No hardcoded meta.title should remain on WMS routes
    for (const meta of flattenedMeta) {
      expect(meta.title).toBeUndefined()
    }

    const titledMetas = flattenedMeta.filter(m => typeof m.titleKey === 'string')
    expect(titledMetas).toHaveLength(11)

    for (const meta of titledMetas) {
      const idTitle = resolveRouteDocumentTitle(meta, idDict)
      const enTitle = resolveRouteDocumentTitle(meta, enDict)
      expect(idTitle).toContain('— DPS Office')
      expect(enTitle).toContain('— DPS Office')
      expect(idTitle).not.toContain(meta.titleKey)
      expect(enTitle).not.toContain(meta.titleKey)
      if (meta.titleKey !== 'nav.wms') {
        expect(idTitle).not.toBe(enTitle)
      }
    }

    expect(resolveRouteDocumentTitle({}, enDict)).toBe('DPS Office - WMS & HRIS')
  })
})
