import { z } from 'zod'

export type ValidationTranslator = (key: string) => string

export const createShiftSchema = (t: ValidationTranslator) =>
  z.object({
    name: z
      .string()
      .min(1, t('hris.shift.validation.name_required'))
      .max(50, t('hris.shift.validation.name_max')),
    start_time: z
      .string()
      .regex(/^([01]\d|2[0-3]):?([0-5]\d)$/, t('hris.shift.validation.start_time_invalid')),
    end_time: z
      .string()
      .regex(/^([01]\d|2[0-3]):?([0-5]\d)$/, t('hris.shift.validation.end_time_invalid')),
    flexible_minutes: z.number().min(0, t('hris.shift.validation.flexible_minutes_non_negative')),
    work_days: z.string().min(1, t('hris.shift.validation.work_days_min')),
    is_default: z.boolean().optional()
  })

export type ShiftFormDTO = z.infer<ReturnType<typeof createShiftSchema>>
