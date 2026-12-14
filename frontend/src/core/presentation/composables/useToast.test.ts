import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import {
  useToast,
  clearToasts,
  pauseToast,
  resumeToast,
  MAX_VISIBLE_TOASTS,
  DEFAULT_TOAST_DURATIONS
} from './useToast'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'

describe('useToast', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    clearToasts()
    setActivePinia(createPinia())
  })

  afterEach(() => {
    clearToasts()
    vi.useRealTimers()
  })

  it('stacks rapid back-to-back toasts simultaneously and expires them independently', () => {
    const { toast, toasts } = useToast()

    const warnId = toast('1 gambar duplikat dilewati', 'warning')
    const okId = toast('2 gambar berhasil diunggah', 'success')

    expect(toasts.value).toHaveLength(2)
    expect(toasts.value.map(t => t.id)).toEqual([warnId, okId])
    expect(toasts.value[0].duration).toBe(DEFAULT_TOAST_DURATIONS.warning)
    expect(toasts.value[1].duration).toBe(DEFAULT_TOAST_DURATIONS.success)

    // Success toast expires at 3500ms while warning toast stays visible for 5000ms total
    vi.advanceTimersByTime(3500)
    expect(toasts.value).toHaveLength(1)
    expect(toasts.value[0].id).toBe(warnId)

    vi.advanceTimersByTime(1499)
    expect(toasts.value).toHaveLength(1)

    vi.advanceTimersByTime(1)
    expect(toasts.value).toHaveLength(0)
  })

  it('respects explicit custom duration override', () => {
    const { toast, toasts } = useToast()

    toast('Kustom singkat', 'info', 1200)
    expect(toasts.value).toHaveLength(1)

    vi.advanceTimersByTime(1199)
    expect(toasts.value).toHaveLength(1)

    vi.advanceTimersByTime(1)
    expect(toasts.value).toHaveLength(0)
  })

  it('freezes remaining countdown on pauseToast and dismisses after remaining time on resumeToast', () => {
    const { toast, toasts } = useToast()

    const id = toast('Pesan penting', 'info', 4000)
    vi.advanceTimersByTime(1500)

    pauseToast(id)
    expect(toasts.value[0].paused).toBe(true)
    expect(toasts.value[0].remaining).toBe(2500)

    // Advancing far past original duration while paused must not dismiss it
    vi.advanceTimersByTime(10000)
    expect(toasts.value).toHaveLength(1)

    resumeToast(id)
    expect(toasts.value[0].paused).toBe(false)

    vi.advanceTimersByTime(2499)
    expect(toasts.value).toHaveLength(1)

    vi.advanceTimersByTime(1)
    expect(toasts.value).toHaveLength(0)
  })

  it('caps active stack at MAX_VISIBLE_TOASTS by evicting the oldest toast', () => {
    const { toast, toasts } = useToast()

    for (let i = 1; i <= MAX_VISIBLE_TOASTS + 2; i++) {
      toast(`Notifikasi #${i}`, 'info')
    }

    expect(toasts.value).toHaveLength(MAX_VISIBLE_TOASTS)
    expect(toasts.value.map(t => t.message)).toEqual([
      'Notifikasi #3',
      'Notifikasi #4',
      'Notifikasi #5',
      'Notifikasi #6',
      'Notifikasi #7'
    ])
  })

  it('resolves dotted i18n keys from localeStore dictionary as fallback', () => {
    const localeStore = useLocaleStore()
    localeStore.dictionary['test.toast.resolved'] = 'Terjemahan berhasil dimuat'

    const { toast, toasts } = useToast()
    toast('test.toast.resolved', 'success')

    expect(toasts.value[0].message).toBe('Terjemahan berhasil dimuat')
  })
})
