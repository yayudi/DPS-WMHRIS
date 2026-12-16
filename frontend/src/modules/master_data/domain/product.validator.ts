import { z } from 'zod'

export type ValidationTranslator = (key: string) => string

export const createProductSchema = (t: ValidationTranslator) =>
  z.object({
    sku: z
      .string()
      .min(3, t('master_data.product.validation.sku_min'))
      .max(50, t('master_data.product.validation.sku_max')),
    name: z
      .string()
      .min(3, t('master_data.product.validation.name_min'))
      .max(100, t('master_data.product.validation.name_max')),
    category_id: z
      .union([z.number(), z.string()])
      .nullable()
      .refine(val => val !== null, {
        message: t('master_data.product.validation.category_required')
      }),
    price: z.number().min(0, t('master_data.product.validation.price_non_negative')),
    weight: z.number().min(0, t('master_data.product.validation.weight_non_negative')),
    is_package: z.boolean().default(false)
  })

export type ProductFormDTO = z.infer<ReturnType<typeof createProductSchema>>
