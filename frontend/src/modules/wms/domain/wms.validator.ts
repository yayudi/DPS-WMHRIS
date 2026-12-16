import { z } from 'zod'

export type ValidationTranslator = (key: string) => string

export const createWmsRowSchema = (t: ValidationTranslator) =>
  z.object({
    sku: z.string().min(1, t('wms.validation.sku_required')),
    quantity: z.number().positive(t('wms.validation.quantity_positive')),
    fromLocationId: z.union([z.number(), z.string(), z.null()]).optional(),
    toLocationId: z.union([z.number(), z.string(), z.null()]).optional()
  })

export const createWmsBulkSchema = (t: ValidationTranslator) =>
  z.array(createWmsRowSchema(t)).refine(
    rows => {
      for (const row of rows) {
        if (row.fromLocationId && row.toLocationId && row.fromLocationId === row.toLocationId) {
          return false
        }
      }
      return true
    },
    {
      message: t('wms.validation.same_origin_destination')
    }
  )

export type WmsRowDTO = z.infer<ReturnType<typeof createWmsRowSchema>>
