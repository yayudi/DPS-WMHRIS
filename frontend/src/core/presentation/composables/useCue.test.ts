import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { watch } from 'vue'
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

  it('resolves cue.alert as plain text without HTML execution', async () => {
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

    const p2 = cue.alert('HTML Attempt', '<b>bold</b>', 'error')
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

  it('syncs select prompt default inputValue with first option when no defaultValue or placeholder is set', async () => {
    const options = [
      { value: 'A1', label: 'Rak A1' },
      { value: 'B2', label: 'Rak B2' }
    ]

    const autoDefaultPromise = cue.prompt({
      title: 'Pilih Rak',
      inputType: 'select',
      inputOptions: options
    })
    expect(activeCue.value?.inputValue).toBe('A1')
    await confirmActiveCue()
    await expect(autoDefaultPromise).resolves.toBe('A1')

    const withPlaceholderPromise = cue.prompt({
      title: 'Pilih Rak',
      inputType: 'select',
      inputPlaceholder: '-- Pilih --',
      inputOptions: options
    })
    expect(activeCue.value?.inputValue).toBe('')
    cancelActiveCue()
    await expect(withPlaceholderPromise).resolves.toBeNull()

    const withExplicitDefault = cue.prompt({
      title: 'Pilih Rak',
      inputType: 'select',
      defaultValue: 'B2',
      inputOptions: options
    })
    expect(activeCue.value?.inputValue).toBe('B2')
    await confirmActiveCue()
    await expect(withExplicitDefault).resolves.toBe('B2')
  })

  it('evaluates synchronous prompt validator without toggling isProcessing', async () => {
    const processingSnapshots: boolean[] = []
    const stopWatch = watch(
      activeCue,
      state => {
        if (state) processingSnapshots.push(state.isProcessing)
      },
      { flush: 'sync' }
    )

    try {
      const promptPromise = cue.prompt({
        title: 'Kode Konfirmasi',
        variant: 'danger',
        validator: value => (value.trim() !== 'DELETE' ? 'Ketik DELETE untuk lanjut' : null)
      })
      expect(activeCue.value?.focusCancel).toBe(true)

      await confirmActiveCue()
      expect(activeCue.value?.errorMessage).toBe('Ketik DELETE untuk lanjut')
      expect(processingSnapshots.every(flag => flag === false)).toBe(true)

      updateActiveCueInput('DELETE')
      await confirmActiveCue()
      await expect(promptPromise).resolves.toBe('DELETE')
      expect(processingSnapshots.every(flag => flag === false)).toBe(true)
    } finally {
      stopWatch()
    }
  })

  it('fails fast instead of deadlocking when a blocking cue is invoked inside validator, onConfirm, or onDeny', async () => {
    const confirmPromise = cue.confirm({
      title: 'Nested Confirm',
      onConfirm: async () => {
        await cue.alert('Nested alert')
      }
    })

    await confirmActiveCue()
    expect(isCueOpen()).toBe(true)
    expect(activeCue.value?.isProcessing).toBe(false)
    expect(activeCue.value?.errorMessage).toContain('Cannot open a blocking Cue dialog')

    cancelActiveCue()
    await expect(confirmPromise).resolves.toBe(false)

    const validatorPromise = cue.prompt({
      title: 'Nested Validator',
      validator: async () => {
        await cue.confirm('Blocked nested')
        return null
      }
    })
    await confirmActiveCue()
    expect(activeCue.value?.isProcessing).toBe(false)
    expect(activeCue.value?.errorMessage).toContain('Cannot open a blocking Cue dialog')
    cancelActiveCue()
    await expect(validatorPromise).resolves.toBeNull()

    // Ensure clearCues() resets hook ownership while an async hook is still pending
    let releaseHook!: () => void
    const pendingPromise = cue.confirm({
      title: 'Pending Before Clear',
      onConfirm: () =>
        new Promise<void>(resolve => {
          releaseHook = resolve
        })
    })
    const confirmTask = confirmActiveCue()
    clearCues()
    await expect(pendingPromise).resolves.toBe(false)

    const freshPromise = cue.alert('Fresh Cue After Clear')
    expect(activeCue.value?.title).toBe('Fresh Cue After Clear')
    releaseHook()
    await confirmTask
    await confirmActiveCue()
    await expect(freshPromise).resolves.toBeUndefined()
  })

  it('handles async onDeny failure in cue.choice with inline error and allows retry', async () => {
    let attempts = 0
    const choicePromise = cue.choice({
      title: 'Tutup Draf?',
      onDeny: async () => {
        attempts++
        if (attempts === 1) {
          throw { response: { data: { message: 'Gagal menghapus draf' } } }
        }
      }
    })

    await denyActiveCue()
    expect(isCueOpen()).toBe(true)
    expect(activeCue.value?.isProcessing).toBe(false)
    expect(activeCue.value?.errorMessage).toBe('Gagal menghapus draf')

    await denyActiveCue()
    await expect(choicePromise).resolves.toBe('deny')
    expect(isCueOpen()).toBe(false)
  })
})
