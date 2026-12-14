import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import DialogContainer from './DialogContainer.vue'
import { clearCues, cue } from '@/core/presentation/composables/useCue'

describe('DialogContainer.vue', () => {
  let wrapper: VueWrapper | null = null

  beforeEach(() => {
    clearCues()
    setActivePinia(createPinia())
  })

  afterEach(() => {
    clearCues()
    if (wrapper) {
      wrapper.unmount()
      wrapper = null
    }
    document.body.innerHTML = ''
    document.body.style.overflow = ''
  })

  const mountContainer = () => {
    wrapper = mount(DialogContainer, {
      attachTo: document.body,
      global: {
        stubs: {
          Teleport: true,
          'font-awesome-icon': true
        }
      }
    })
    return wrapper
  }

  it('renders 1-button alert safely without executing HTML tags', async () => {
    const w = mountContainer()

    const alertPromise = cue.alert('Peringatan', '<img src="x" onerror="alert(1)">\nBaris 2', 'error', true)
    await nextTick()

    const panel = w.find('[data-testid="dialog-panel"]')
    expect(panel.exists()).toBe(true)
    expect(panel.attributes('role')).toBe('alertdialog')
    expect(panel.attributes('aria-modal')).toBe('true')
    expect(panel.attributes('aria-labelledby')).toBeTruthy()
    expect(panel.attributes('aria-describedby')).toBeTruthy()
    expect(w.find('[data-testid="dialog-cancel"]').exists()).toBe(false)
    expect(w.find('[data-testid="dialog-deny"]').exists()).toBe(false)
    expect(w.find('[data-testid="dialog-confirm"]').exists()).toBe(true)

    // XSS safety: literal text rendered, no injected <img> tag
    expect(w.find('[data-testid="dialog-text"]').text()).toContain('<img src="x" onerror="alert(1)">')
    expect(w.find('img').exists()).toBe(false)

    await w.find('[data-testid="dialog-confirm"]').trigger('click')
    await expect(alertPromise).resolves.toBeUndefined()
    await nextTick()
    expect(w.find('[data-testid="dialog-panel"]').exists()).toBe(false)
  })

  it('renders 2-button confirm dialog and supports backdrop click and Escape dismissal', async () => {
    const w = mountContainer()

    const backdropPromise = cue.confirm('Hapus produk?')
    await nextTick()
    expect(w.find('[data-testid="dialog-cancel"]').exists()).toBe(true)
    expect(w.find('[data-testid="dialog-confirm"]').exists()).toBe(true)

    await w.find('[data-testid="dialog-backdrop"]').trigger('click')
    await expect(backdropPromise).resolves.toBe(false)

    const escPromise = cue.confirm('Hapus media?')
    await nextTick()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await expect(escPromise).resolves.toBe(false)
  })

  it('styles danger confirm with bg-danger and auto-focuses Cancel button', async () => {
    const w = mountContainer()

    const dangerPromise = cue.confirm({
      title: 'Hapus permanen?',
      variant: 'danger'
    })
    await nextTick()
    await nextTick()

    const confirmBtn = w.find('[data-testid="dialog-confirm"]')
    const cancelBtn = w.find('[data-testid="dialog-cancel"]')

    expect(confirmBtn.classes()).toContain('bg-danger')
    expect(document.activeElement).toBe(cancelBtn.element)

    await cancelBtn.trigger('click')
    await expect(dangerPromise).resolves.toBe(false)
  })

  it('renders 3-button choice dialog and resolves deny button clicks', async () => {
    const w = mountContainer()

    const choicePromise = cue.choice({
      title: 'Kembali?',
      text: 'Simpan draf atau hapus isian?',
      confirmText: 'Simpan Draf',
      denyText: 'Hapus Isian',
      cancelText: 'Batal'
    })
    await nextTick()

    expect(w.find('[data-testid="dialog-confirm"]').text()).toBe('Simpan Draf')
    expect(w.find('[data-testid="dialog-deny"]').text()).toBe('Hapus Isian')
    expect(w.find('[data-testid="dialog-cancel"]').text()).toBe('Batal')

    await w.find('[data-testid="dialog-deny"]').trigger('click')
    await expect(choicePromise).resolves.toBe('deny')
  })

  it('renders prompt input, validates safely, shows async spinner, and blocks dismissal while processing', async () => {
    const w = mountContainer()
    let finishSave!: () => void

    const promptPromise = cue.prompt({
      title: 'Alasan Penolakan',
      inputType: 'text',
      inputLabel: 'Catatan',
      inputPlaceholder: 'Masukkan alasan...',
      validator: value => (!value.trim() ? '<b>Wajib diisi</b>' : null),
      onConfirm: () =>
        new Promise<void>(resolve => {
          finishSave = resolve
        })
    })
    await nextTick()
    await nextTick()

    const panel = w.find('[data-testid="dialog-panel"]')
    expect(panel.attributes('role')).toBe('dialog')

    const input = w.find('[data-testid="dialog-input"]')
    expect(input.exists()).toBe(true)
    expect(document.activeElement).toBe(input.element)

    // Trigger submit with empty input -> inline XSS-safe error
    await input.trigger('keydown.enter')
    await nextTick()
    const errorEl = w.find('[data-testid="dialog-error"]')
    expect(errorEl.exists()).toBe(true)
    expect(errorEl.text()).toBe('<b>Wajib diisi</b>')
    expect(w.find('b').exists()).toBe(false)

    // Enter valid value -> error clears and async onConfirm enters processing lock
    await input.setValue('Stok rusak')
    await nextTick()
    expect(w.find('[data-testid="dialog-error"]').exists()).toBe(false)

    await w.find('[data-testid="dialog-confirm"]').trigger('click')
    await nextTick()

    expect(w.find('[data-testid="dialog-confirm-spinner"]').exists()).toBe(true)
    expect((w.find('[data-testid="dialog-confirm"]').element as HTMLButtonElement).disabled).toBe(true)
    expect((w.find('[data-testid="dialog-cancel"]').element as HTMLButtonElement).disabled).toBe(true)
    expect((w.find('[data-testid="dialog-input"]').element as HTMLInputElement).disabled).toBe(true)

    // Backdrop click and Escape must NOT close while processing
    await w.find('[data-testid="dialog-backdrop"]').trigger('click')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await nextTick()
    expect(w.find('[data-testid="dialog-panel"]').exists()).toBe(true)

    finishSave()
    await expect(promptPromise).resolves.toBe('Stok rusak')
    await nextTick()
    expect(w.find('[data-testid="dialog-panel"]').exists()).toBe(false)
  })

  it('auto-focuses confirm button, traps Tab/Shift+Tab focus, and restores previous focus on close', async () => {
    const triggerBtn = document.createElement('button')
    triggerBtn.textContent = 'Trigger'
    document.body.appendChild(triggerBtn)
    triggerBtn.focus()
    expect(document.activeElement).toBe(triggerBtn)

    const w = mountContainer()
    const confirmPromise = cue.confirm('Konfirmasi')
    await nextTick()
    await nextTick()

    const cancelEl = w.find('[data-testid="dialog-cancel"]').element as HTMLButtonElement
    const confirmEl = w.find('[data-testid="dialog-confirm"]').element as HTMLButtonElement
    expect(document.activeElement).toBe(confirmEl)

    // Tab from last button (confirm) wraps to first button (cancel)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', cancelable: true }))
    expect(document.activeElement).toBe(cancelEl)

    // Shift+Tab from first button (cancel) wraps back to last button (confirm)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true }))
    expect(document.activeElement).toBe(confirmEl)

    await w.find('[data-testid="dialog-confirm"]').trigger('click')
    await expect(confirmPromise).resolves.toBe(true)
    await nextTick()

    expect(document.activeElement).toBe(triggerBtn)
  })

  it('locks body scroll on open and restores exact prior overflow on close and unmount', async () => {
    const w = mountContainer()
    document.body.style.overflow = ''

    const firstPromise = cue.confirm('Konfirmasi Scroll')
    await nextTick()
    expect(document.body.style.overflow).toBe('hidden')

    await w.find('[data-testid="dialog-confirm"]').trigger('click')
    await expect(firstPromise).resolves.toBe(true)
    await nextTick()
    expect(document.body.style.overflow).toBe('')

    // Preserves pre-existing overflow='hidden' from an underlying lightbox/overlay
    document.body.style.overflow = 'hidden'
    const secondPromise = cue.confirm('Over Lightbox')
    await nextTick()
    expect(document.body.style.overflow).toBe('hidden')

    await w.find('[data-testid="dialog-cancel"]').trigger('click')
    await expect(secondPromise).resolves.toBe(false)
    await nextTick()
    expect(document.body.style.overflow).toBe('hidden')

    // Restores prior overflow cleanly if container unmounts while dialog is open
    document.body.style.overflow = 'auto'
    const thirdPromise = cue.confirm('Unmount Cleanup')
    await nextTick()
    expect(document.body.style.overflow).toBe('hidden')

    w.unmount()
    wrapper = null
    expect(document.body.style.overflow).toBe('auto')
    clearCues()
    await expect(thirdPromise).resolves.toBe(false)
  })

  it('ignores prompt Enter submission during IME composition and submits once composed', async () => {
    const w = mountContainer()

    const promptPromise = cue.prompt({
      title: 'Catatan IME',
      defaultValue: 'Nihongo'
    })
    await nextTick()
    await nextTick()

    const inputEl = w.find('[data-testid="dialog-input"]').element as HTMLInputElement
    const composingEvent = new KeyboardEvent('keydown', {
      key: 'Enter',
      isComposing: true,
      bubbles: true,
      cancelable: true
    })
    inputEl.dispatchEvent(composingEvent)
    await nextTick()
    expect(w.find('[data-testid="dialog-panel"]').exists()).toBe(true)

    const submitEvent = new KeyboardEvent('keydown', {
      key: 'Enter',
      isComposing: false,
      bubbles: true,
      cancelable: true
    })
    inputEl.dispatchEvent(submitEvent)
    await expect(promptPromise).resolves.toBe('Nihongo')
    await nextTick()
    expect(w.find('[data-testid="dialog-panel"]').exists()).toBe(false)
  })

  it('blocks Alt+* and bare "/" background shortcuts in capture phase while allowing "/" inside prompt inputs', async () => {
    const bubbleSpy = vi.fn()
    window.addEventListener('keydown', bubbleSpy)

    try {
      const w = mountContainer()
      const confirmPromise = cue.confirm('Shield Test')
      await nextTick()
      await nextTick()

      const altS = new KeyboardEvent('keydown', { key: 's', altKey: true, bubbles: true, cancelable: true })
      window.dispatchEvent(altS)
      expect(altS.defaultPrevented).toBe(true)
      expect(bubbleSpy).not.toHaveBeenCalled()

      // Focus is on confirm button -> bare '/' must be blocked from stealing search focus
      const slashOnBtn = new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true })
      window.dispatchEvent(slashOnBtn)
      expect(slashOnBtn.defaultPrevented).toBe(true)
      expect(bubbleSpy).not.toHaveBeenCalled()

      await w.find('[data-testid="dialog-cancel"]').trigger('click')
      await expect(confirmPromise).resolves.toBe(false)
      await nextTick()

      // Inside prompt input -> typing '/' and AltGr (Ctrl+Alt) must NOT be blocked
      const promptPromise = cue.prompt({ title: 'Path Input' })
      await nextTick()
      await nextTick()

      const inputEl = w.find('[data-testid="dialog-input"]').element as HTMLInputElement
      inputEl.focus()

      const slashInInput = new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true })
      inputEl.dispatchEvent(slashInInput)
      expect(slashInInput.defaultPrevented).toBe(false)
      expect(bubbleSpy).toHaveBeenCalledTimes(1)

      const altGrInInput = new KeyboardEvent('keydown', {
        key: '@',
        altKey: true,
        ctrlKey: true,
        bubbles: true,
        cancelable: true
      })
      inputEl.dispatchEvent(altGrInInput)
      expect(altGrInInput.defaultPrevented).toBe(false)
      expect(bubbleSpy).toHaveBeenCalledTimes(2)

      await w.find('[data-testid="dialog-cancel"]').trigger('click')
      await expect(promptPromise).resolves.toBeNull()
    } finally {
      window.removeEventListener('keydown', bubbleSpy)
    }
  })
})
