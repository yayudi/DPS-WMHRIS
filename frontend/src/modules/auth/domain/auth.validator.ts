import { z } from 'zod'

export type ValidationTranslator = (key: string) => string

export const createLoginSchema = (t: ValidationTranslator) =>
  z.object({
    username: z
      .string()
      .min(1, t('auth.validation.username_required'))
      .min(3, t('auth.validation.username_min')),
    password: z
      .string()
      .min(1, t('auth.validation.password_required'))
      .min(4, t('auth.validation.password_min'))
  })

export type LoginDTO = z.infer<ReturnType<typeof createLoginSchema>>
