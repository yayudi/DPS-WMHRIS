import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import {
  activeCue,
  cancelActiveCue,
  clearCues,
  confirmActiveCue,
  cue,
  denyActiveCue,
  isCueOpen,
  updateActiveCueInput,
  useCue
} from './useCue'
import { clearToasts, useToast } from './useToast'

describe('useCue', () => {
  beforeEach(() => {
    clearCues()
    clearToasts()
    setActivePinia(createPinia())
  })

  afterEach(() => {
    clearCues()
    clearToasts()
    vi.restoreAllMocks()
  })

  it('resolves cue.confirm to true on confirm and false on cancel', async () => {
    const firstPromise = cue.confirm('Hapus item?', 'Aksi tidak bisa dibatalkan')
    expect(cue.isOpen()).toBe(true)
    expect(isCueOpen()).toBe(true)
    expect(activeCue.value).toMatchObject({
      kind: 'confirm',
      title: 'Hapus item?',
      text: 'Aksi tidak bisa dibatalkan',
      icon: 'warning',
      variant: 'primary',
      focusCancel: false,
      showCancel: true,
      showDeny: false
    })

    await confirmActiveCue()
    await expect(firstPromise).resolves.toBe(true)
    expect(cue.isOpen()).toBe(false)

    const secondPromise = cue.confirm('Yakin?')
    cancelActiveCue()
    await expect(secondPromise).resolves.toBe(false)
  })

  it('supports config object overload with danger variant defaulting focusCancel to true', async () => {
    const dangerPromise = cue.confirm({
      title: 'Hapus permanen?',
      text: 'Data tidak dapat dikembalikan',
      variant: 'danger'
    })

    expect(activeCue.value).toMatchObject({
      kind: 'confirm',
      title: 'Hapus permanen?',
      text: 'Data tidak dapat dikembalikan',
      variant: 'danger',
      focusCancel: true
    })
    expect(activeCue.value?.confirmText).not.toContain('Enter')

    await confirmActiveCue()
    await expect(dangerPromise).resolves.toBe(true)

    const overridePromise = cue.confirm({
      title: 'Override focus?',
      variant: 'danger',
      focusCancel: false
    })
    expect(activeCue.value?.focusCancel).toBe(false)
    cancelActiveCue()
    await expect(overridePromise).resolves.toBe(false)
  })

  it('resolves cue.alert as plain text and warns on HTML flag in dev', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const p1 = cue.alert('Info', 'Baris 1\nBaris 2', 'success')
    expect(activeCue.value).toMatchObject({
      kind: 'alert',
      title: 'Info',
      text: 'Baris 1\nBaris 2',
      icon: 'success',
      showCancel: false,
      showDeny: false
    })
    await confirmActiveCue()
    await expect(p1).resolves.toBeUndefined()

    const p2 = cue.alert('HTML Attempt', '<b>bold</b>', 'error', true)
    expect(warnSpy).toHaveBeenCalled()
    expect(activeCue.value?.text).toBe('<b>bold</b>')
    cancelActiveCue()
    await expect(p2).resolves.toBeUndefined()
  })

  it('resolves cue.choice with confirm, deny, or cancel outcomes and localized fallback', async () => {
    const pConfirm = cue.choice({
      title: 'Tutup?',
      text: 'Simpan draf?',
      confirmText: 'Simpan',
      denyText: 'Hapus',
      cancelText: 'Batal'
    })
    expect(activeCue.value).toMatchObject({
      kind: 'choice',
      icon: 'question',
      showDeny: true,
      showCancel: true,
      confirmText: 'Simpan',
      denyText: 'Hapus',
      cancelText: 'Batal'
    })
    await confirmActiveCue()
    await expect(pConfirm).resolves.toBe('confirm')

    const pDeny = cue.choice({ title: 'Tutup?' })
    expect(activeCue.value?.denyText).toBeTruthy()
    await denyActiveCue()
    await expect(pDeny).resolves.toBe('deny')

    const pCancel = cue.choice({ title: 'Tutup?' })
    cancelActiveCue()
    await expect(pCancel).resolves.toBe('cancel')
  })

  it('locks dismissal during async onConfirm, surfaces error on failure, and allows retry', async () => {
    let rejectFirst!: (err: unknown) => void
    let resolveSecond!: () => void
    let attempts = 0

    const dialogPromise = cue.confirm({
      title: 'Rekonsiliasi?',
      variant: 'warning',
      onConfirm: () => {
        attempts++
        if (attempts === 1) {
          return new Promise<void>((_resolve, reject) => {
            rejectFirst = reject
          })
        }
        return new Promise<void>(resolve => {
          resolveSecond = resolve
        })
      }
    })

    const firstAttempt = confirmActiveCue()
    expect(activeCue.value?.isProcessing).toBe(true)
    expect(activeCue.value?.processingAction).toBe('confirm')

    cancelActiveCue()
    await confirmActiveCue()
    expect(isCueOpen()).toBe(true)
    expect(attempts).toBe(1)

    rejectFirst({ response: { data: { message: 'Server sibuk' } } })
    await firstAttempt

    expect(isCueOpen()).toBe(true)
    expect(activeCue.value?.isProcessing).toBe(false)
    expect(activeCue.value?.errorMessage).toBe('Server sibuk')

    const secondAttempt = confirmActiveCue()
    expect(activeCue.value?.isProcessing).toBe(true)
    expect(activeCue.value?.errorMessage).toBe('')
    resolveSecond()
    await secondAttempt

    await expect(dialogPromise).resolves.toBe(true)
    expect(isCueOpen()).toBe(false)
  })

  it('validates and executes async onConfirm in cue.prompt, returning string or null on cancel', async () => {
    const submittedValues: string[] = []
    const promptPromise = cue.prompt({
      title: 'Alasan Penolakan',
      inputType: 'textarea',
      inputLabel: 'Alasan',
      defaultValue: '  ',
      validator: async val => (!val.trim() ? 'Alasan wajib diisi' : null),
      onConfirm: async val => {
        submittedValues.push(val.trim())
      }
    })

    expect(activeCue.value).toMatchObject({
      kind: 'prompt',
      inputType: 'textarea',
      inputLabel: 'Alasan',
      inputValue: '  '
    })

    await confirmActiveCue()
    expect(isCueOpen()).toBe(true)
    expect(activeCue.value?.errorMessage).toBe('Alasan wajib diisi')
    expect(submittedValues).toHaveLength(0)

    updateActiveCueInput('Barang rusak saat pengiriman')
    expect(activeCue.value?.errorMessage).toBe('')

    await confirmActiveCue()
    await expect(promptPromise).resolves.toBe('Barang rusak saat pengiriman')
    expect(submittedValues).toEqual(['Barang rusak saat pengiriman'])

    const cancelledPrompt = cue.prompt({ title: 'Catatan?' })
    cancelActiveCue()
    await expect(cancelledPrompt).resolves.toBeNull()
  })

  it('ignores stale async onConfirm resolution after cue.clear()', async () => {
    let resolvePending!: () => void
    const p1 = cue.confirm({
      title: 'Navigated away',
      onConfirm: () =>
        new Promise<void>(resolve => {
          resolvePending = resolve
        })
    })

    const confirmTask = confirmActiveCue()
    cue.clear()
    await expect(p1).resolves.toBe(false)

    const p2 = cue.confirm('Dialog Baru')
    resolvePending()
    await confirmTask

    expect(activeCue.value?.title).toBe('Dialog Baru')
    cancelActiveCue()
    await expect(p2).resolves.toBe(false)
  })

  it('queues concurrent dialogs in FIFO order without clobbering', async () => {
    const p1 = cue.confirm('Dialog 1')
    const p2 = cue.alert('Dialog 2', 'Detail 2')
    const p3 = cue.choice({ title: 'Dialog 3' })

    expect(activeCue.value?.title).toBe('Dialog 1')
    await confirmActiveCue()
    await expect(p1).resolves.toBe(true)

    expect(activeCue.value?.title).toBe('Dialog 2')
    await confirmActiveCue()
    await expect(p2).resolves.toBeUndefined()

    expect(activeCue.value?.title).toBe('Dialog 3')
    await denyActiveCue()
    await expect(p3).resolves.toBe('deny')

    expect(isCueOpen()).toBe(false)
    expect(activeCue.value).toBeNull()
  })

  it('resolves all active and queued dialogs safely when clearCues is called', async () => {
    const p1 = cue.confirm('Queued 1')
    const p2 = cue.choice({ title: 'Queued 2' })
    const p3 = cue.prompt({ title: 'Queued 3' })

    clearCues()

    expect(isCueOpen()).toBe(false)
    await expect(p1).resolves.toBe(false)
    await expect(p2).resolves.toBe('cancel')
    await expect(p3).resolves.toBeNull()
  })

  it('bridges cue.toast and useCue().toast directly to useToast stack', () => {
    const { toasts } = useToast()
    const { toast } = useCue()

    const id1 = cue.toast('Saved via cue.toast', 'success', 0)
    const id2 = toast('Info via useCue', 'info', 0)

    expect(id1).toBeGreaterThan(0)
    expect(id2).toBeGreaterThan(id1)
    expect(toasts.value).toHaveLength(2)
    expect(toasts.value[0]).toMatchObject({ message: 'Saved via cue.toast', type: 'success' })
    expect(toasts.value[1]).toMatchObject({ message: 'Info via useCue', type: 'info' })
  })
})
