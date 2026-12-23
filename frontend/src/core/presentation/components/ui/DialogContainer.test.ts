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

    const alertPromise = cue.alert('Peringatan', '<img src="x" onerror="alert(1)">\nBaris 2', 'error')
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

      // Inside prompt input -> typing '/' and AltGr (Ctrl+Alt) must reach the input without defaultPrevented,
      // while @keydown.stop on panelRef prevents bubbling out to window listeners (e.g. watch(Slash))
      const promptPromise = cue.prompt({ title: 'Path Input' })
      await nextTick()
      await nextTick()

      const inputEl = w.find('[data-testid="dialog-input"]').element as HTMLInputElement
      const inputSpy = vi.fn()
      inputEl.addEventListener('keydown', inputSpy)
      inputEl.focus()

      const slashInInput = new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true })
      inputEl.dispatchEvent(slashInInput)
      expect(slashInInput.defaultPrevented).toBe(false)
      expect(inputSpy).toHaveBeenCalledTimes(1)
      expect(bubbleSpy).not.toHaveBeenCalled()

      const altGrInInput = new KeyboardEvent('keydown', {
        key: '@',
        altKey: true,
        ctrlKey: true,
        bubbles: true,
        cancelable: true
      })
      inputEl.dispatchEvent(altGrInInput)
      expect(altGrInInput.defaultPrevented).toBe(false)
      expect(inputSpy).toHaveBeenCalledTimes(2)
      expect(bubbleSpy).not.toHaveBeenCalled()

      inputEl.removeEventListener('keydown', inputSpy)

      await w.find('[data-testid="dialog-cancel"]').trigger('click')
      await expect(promptPromise).resolves.toBeNull()
    } finally {
      window.removeEventListener('keydown', bubbleSpy)
    }
  })

  it('initializes scroll lock, focus, and Escape handler for cues enqueued before mount', async () => {
    document.body.style.overflow = ''
    const preMountPromise = cue.confirm('Pre-mount Cue')

    const w = mountContainer()
    await nextTick()
    await nextTick()

    expect(w.find('[data-testid="dialog-panel"]').exists()).toBe(true)
    expect(document.body.style.overflow).toBe('hidden')
    expect(document.activeElement).toBe(w.find('[data-testid="dialog-confirm"]').element)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await expect(preMountPromise).resolves.toBe(false)
    await nextTick()
    expect(document.body.style.overflow).toBe('')
  })

  it('traps Tab on panelRef while isProcessing and restores focus when async action fails', async () => {
    const w = mountContainer()
    let rejectConfirm!: (err: Error) => void

    const promptPromise = cue.prompt({
      title: 'Async Focus Restore',
      defaultValue: 'item-1',
      onConfirm: () =>
        new Promise<void>((_resolve, reject) => {
          rejectConfirm = reject
        })
    })
    await nextTick()
    await nextTick()

    const panelEl = w.find('[data-testid="dialog-panel"]').element as HTMLElement
    const inputEl = w.find('[data-testid="dialog-input"]').element as HTMLInputElement
    expect(document.activeElement).toBe(inputEl)

    await w.find('[data-testid="dialog-confirm"]').trigger('click')
    await nextTick()
    expect(w.find('[data-testid="dialog-confirm-spinner"]').exists()).toBe(true)

    const tabDuringProcessing = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true })
    window.dispatchEvent(tabDuringProcessing)
    expect(tabDuringProcessing.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(panelEl)

    rejectConfirm(new Error('Server sibuk'))
    await nextTick()
    await nextTick()
    await nextTick()

    expect(w.find('[data-testid="dialog-error"]').text()).toBe('Server sibuk')
    expect(document.activeElement).toBe(inputEl)

    await w.find('[data-testid="dialog-cancel"]').trigger('click')
    await expect(promptPromise).resolves.toBeNull()
  })

  it('keeps prompt input focused on synchronous validation failure', async () => {
    const w = mountContainer()
    const promptPromise = cue.prompt({
      title: 'Sync Validator Focus',
      validator: value => (!value.trim() ? 'Wajib diisi' : null)
    })
    await nextTick()
    await nextTick()

    const inputEl = w.find('[data-testid="dialog-input"]').element as HTMLInputElement
    expect(document.activeElement).toBe(inputEl)

    inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    await nextTick()

    expect(w.find('[data-testid="dialog-error"]').text()).toBe('Wajib diisi')
    expect(document.activeElement).toBe(inputEl)

    await w.find('[data-testid="dialog-cancel"]').trigger('click')
    await expect(promptPromise).resolves.toBeNull()
  })

  it('renders select and textarea prompts and resolves values cleanly', async () => {
    const w = mountContainer()

    const selectPromise = cue.prompt({
      title: 'Pilih Gudang',
      inputType: 'select',
      inputOptions: [
        { value: 'GDG-1', label: 'Gudang 1' },
        { value: 'GDG-2', label: 'Gudang 2' }
      ]
    })
    await nextTick()

    const selectEl = w.find('select[data-testid="dialog-input"]')
    expect(selectEl.exists()).toBe(true)
    await w.find('[data-testid="dialog-confirm"]').trigger('click')
    await expect(selectPromise).resolves.toBe('GDG-1')
    await nextTick()

    const textareaPromise = cue.prompt({
      title: 'Catatan Multi-baris',
      inputType: 'textarea',
      inputPlaceholder: 'Tulis catatan...'
    })
    await nextTick()

    const textareaEl = w.find('textarea[data-testid="dialog-input"]')
    expect(textareaEl.exists()).toBe(true)
    await textareaEl.setValue('Baris 1\nBaris 2')
    await w.find('[data-testid="dialog-confirm"]').trigger('click')
    await expect(textareaPromise).resolves.toBe('Baris 1\nBaris 2')
  })

  it('shows deny spinner and inline error banner during async cue.choice onDeny', async () => {
    const w = mountContainer()
    let rejectDeny!: (err: Error) => void

    const choicePromise = cue.choice({
      title: 'Keluar Halaman?',
      denyText: 'Buang Draf',
      onDeny: () =>
        new Promise<void>((_resolve, reject) => {
          rejectDeny = reject
        })
    })
    await nextTick()

    await w.find('[data-testid="dialog-deny"]').trigger('click')
    await nextTick()
    expect(w.find('[data-testid="dialog-deny-spinner"]').exists()).toBe(true)

    rejectDeny(new Error('Gagal membuang draf'))
    await nextTick()
    await nextTick()
    expect(w.find('[data-testid="dialog-deny-spinner"]').exists()).toBe(false)
    expect(w.find('[data-testid="dialog-error"]').text()).toBe('Gagal membuang draf')

    await w.find('[data-testid="dialog-cancel"]').trigger('click')
    await expect(choicePromise).resolves.toBe('cancel')
  })

  it('stops panel keydown bubbling and ignores backdrop click after drag-select from panel', async () => {
    const bubbleSpy = vi.fn()
    window.addEventListener('keydown', bubbleSpy)

    try {
      const w = mountContainer()
      const confirmPromise = cue.confirm('Isolation & Drag Test')
      await nextTick()
      await nextTick()

      const panelEl = w.find('[data-testid="dialog-panel"]')
      const backdropEl = w.find('[data-testid="dialog-backdrop"]')

      panelEl.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }))
      panelEl.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }))
      expect(bubbleSpy).not.toHaveBeenCalled()

      // Simulate dragging selection from inside panel and releasing on backdrop
      await panelEl.trigger('pointerdown')
      await backdropEl.trigger('click')
      await nextTick()
      expect(w.find('[data-testid="dialog-panel"]').exists()).toBe(true)

      // Direct pointerdown + click on backdrop still dismisses
      await backdropEl.trigger('pointerdown')
      await backdropEl.trigger('click')
      await expect(confirmPromise).resolves.toBe(false)
    } finally {
      window.removeEventListener('keydown', bubbleSpy)
    }
  })

  it('handles self-contained fallback Enter confirmation while respecting danger and focus guards', async () => {
    const w = mountContainer()

    // Non-danger confirm with focus on panel confirms on Enter
    const normalPromise = cue.confirm('Confirm With Enter')
    await nextTick()
    await nextTick()

    const panelEl = w.find('[data-testid="dialog-panel"]').element as HTMLElement
    panelEl.focus()

    // Composing Enter must be ignored
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, cancelable: true }))
    await nextTick()
    expect(w.find('[data-testid="dialog-panel"]').exists()).toBe(true)

    // Real Enter confirms
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }))
    await expect(normalPromise).resolves.toBe(true)
    await nextTick()

    // Danger confirm (focusCancel: true) ignores fallback Enter even when focus is on panel
    const dangerConfirmPromise = cue.confirm({ title: 'Danger Confirm', variant: 'danger' })
    await nextTick()
    await nextTick()
    const dangerPanel = w.find('[data-testid="dialog-panel"]').element as HTMLElement
    dangerPanel.focus()

    const dangerEnter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true })
    window.dispatchEvent(dangerEnter)
    expect(dangerEnter.defaultPrevented).toBe(true)
    await nextTick()
    expect(w.find('[data-testid="dialog-panel"]').exists()).toBe(true)
    await w.find('[data-testid="dialog-cancel"]').trigger('click')
    await expect(dangerConfirmPromise).resolves.toBe(false)
    await nextTick()

    // Danger prompt ignores panel-level fallback Enter
    const dangerPromptPromise = cue.prompt({ title: 'Danger Prompt', variant: 'danger' })
    await nextTick()
    await nextTick()
    const promptPanel = w.find('[data-testid="dialog-panel"]').element as HTMLElement
    promptPanel.focus()

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }))
    await nextTick()
    expect(w.find('[data-testid="dialog-panel"]').exists()).toBe(true)
    await w.find('[data-testid="dialog-cancel"]').trigger('click')
    await expect(dangerPromptPromise).resolves.toBeNull()
  })

  it('replaces dialog-text node across queued dialogs and uses semantic on-warning foreground on warning confirm button', async () => {
    const w = mountContainer()

    const p1 = cue.confirm({ title: 'Queue 1', text: 'Long text 1', variant: 'warning' })
    const p2 = cue.confirm({ title: 'Queue 2', text: 'Long text 2' })
    await nextTick()

    expect(w.find('[data-testid="dialog-confirm"]').classes()).toContain('text-on-warning')
    const firstTextNode = w.find('[data-testid="dialog-text"]').element

    await w.find('[data-testid="dialog-confirm"]').trigger('click')
    await expect(p1).resolves.toBe(true)
    await nextTick()

    const secondTextNode = w.find('[data-testid="dialog-text"]').element
    expect(secondTextNode).not.toBe(firstTextNode)
    expect(secondTextNode.textContent?.trim()).toBe('Long text 2')

    await w.find('[data-testid="dialog-cancel"]').trigger('click')
    await expect(p2).resolves.toBe(false)
  })
})
