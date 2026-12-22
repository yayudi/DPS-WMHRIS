import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import { defineComponent, ref } from 'vue'
import MediaPickerModal from './MediaPickerModal.vue'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import MediaCard from '@/core/presentation/components/common/MediaCard.vue'
import { mediaApi } from '@/modules/media/infrastructure/media.api'
import { Z_LAYER } from '@/core/presentation/constants/zLayers'
import { clearCues } from '@/core/presentation/composables/useCue'
import { resetOverlayStack } from '@/core/presentation/composables/useOverlayStack'

const { mockToast, mockCopyLink, mockCopyImage, mockDownload } = vi.hoisted(() => ({
  mockToast: vi.fn(),
  mockCopyLink: vi.fn(),
  mockCopyImage: vi.fn(),
  mockDownload: vi.fn()
}))

vi.mock('@/core/presentation/composables/useToast', () => ({
  useToast: () => ({ toast: mockToast })
}))

vi.mock('@/modules/media/presentation/composables/useImageActions', () => ({
  useImageActions: () => ({
    copyLinkToClipboard: mockCopyLink,
    copyImageToClipboard: mockCopyImage,
    downloadImage: mockDownload
  })
}))

vi.mock('@/modules/media/infrastructure/media.api', () => ({
  mediaApi: {
    getMedia: vi.fn()
  }
}))

describe('MediaPickerModal.vue', () => {
  let previewSeq = 0
  const mountedWrappers: VueWrapper[] = []

  const trackWrapper = <T extends VueWrapper>(wrapper: T): T => {
    mountedWrappers.push(wrapper)
    return wrapper
  }

  beforeEach(() => {
    vi.clearAllMocks()
    clearCues()
    resetOverlayStack()
    previewSeq = 0
    vi.mocked(mediaApi.getMedia).mockResolvedValue([] as never)
    globalThis.URL.createObjectURL = vi.fn(() => `blob:picker-preview-${++previewSeq}`)
    globalThis.URL.revokeObjectURL = vi.fn()
  })

  afterEach(() => {
    while (mountedWrappers.length > 0) {
      mountedWrappers.pop()?.unmount()
    }
    vi.restoreAllMocks()
    clearCues()
    resetOverlayStack()
    document.body.innerHTML = ''
  })

  const mountPicker = async () => {
    const wrapper = trackWrapper(
      mount(MediaPickerModal, {
        props: {
          show: false
        },
        global: {
          plugins: [
            createTestingPinia({
              createSpy: vi.fn,
              stubActions: false,
              initialState: {
                auth: {
                  user: {
                    id: 1,
                    role_id: 2,
                    permissions: []
                  }
                }
              }
            })
          ],
          stubs: {
            BaseModal: { template: '<div><slot name="title" /><slot /></div>' },
            MediaCard: true,
            MediaLightbox: true,
            'font-awesome-icon': true
          }
        }
      })
    )
    await wrapper.setProps({ show: true })
    await flushPromises()
    return wrapper
  }

  const mountFullOverlayPicker = async () => {
    const wrapper = trackWrapper(
      mount(MediaPickerModal, {
        props: {
          show: false
        },
        attachTo: document.body,
        global: {
          plugins: [
            createTestingPinia({
              createSpy: vi.fn,
              stubActions: false,
              initialState: {
                auth: {
                  user: {
                    id: 1,
                    role_id: 2,
                    permissions: []
                  }
                }
              }
            })
          ],
          stubs: {
            Teleport: true,
            'font-awesome-icon': true
          }
        }
      })
    )
    await wrapper.setProps({ show: true })
    await flushPromises()
    return wrapper
  }

  it('resets stale fileTitles on reopen and revokes blob previews on remove, close, and unmount', async () => {
    const wrapper = await mountPicker()

    const fileA = new File(['a'], 'lama-1.png', { type: 'image/png' })
    const fileB = new File(['b'], 'lama-2.png', { type: 'image/png' })
    const fileInput = wrapper.find('input[type="file"]')
    Object.defineProperty(fileInput.element, 'files', { value: [fileA, fileB], configurable: true })
    await fileInput.trigger('change')

    // Remove first item -> revokes its preview
    const removeButtons = wrapper.findAll('button').filter(b => b.classes().includes('bg-danger/10'))
    expect(removeButtons).toHaveLength(2)
    await removeButtons[0].trigger('click')
    expect(globalThis.URL.revokeObjectURL).toHaveBeenCalledWith('blob:picker-preview-1')

    // Close & reopen modal -> revokes second preview and clears stale fileTitles
    await wrapper.setProps({ show: false })
    await flushPromises()
    expect(globalThis.URL.revokeObjectURL).toHaveBeenCalledWith('blob:picker-preview-2')

    await wrapper.setProps({ show: true })
    await flushPromises()

    const fileC = new File(['c'], 'baru-1.png', { type: 'image/png' })
    Object.defineProperty(fileInput.element, 'files', { value: [fileC], configurable: true })
    await fileInput.trigger('change')

    // Text inputs: index 0 is searchQuery, index 1 is fileTitles[0]
    const textInputs = wrapper.findAll('input[type="text"]')
    expect((textInputs[1].element as HTMLInputElement).value).toBe('baru-1')

    wrapper.unmount()
    expect(globalThis.URL.revokeObjectURL).toHaveBeenCalledWith('blob:picker-preview-3')
  })

  it('notifies auto-compression for >5MB images and rejects SVG/oversized files', async () => {
    const wrapper = await mountPicker()

    const sevenMbImg = new File(['big'], 'foto-7mb.jpg', { type: 'image/jpeg' })
    Object.defineProperty(sevenMbImg, 'size', { value: 7 * 1024 * 1024, configurable: true })
    const svgImg = new File(['<svg />'], 'icon.svg', { type: 'image/svg+xml' })
    const hugeImg = new File(['huge'], 'oversized-30mb.png', { type: 'image/png' })
    Object.defineProperty(hugeImg, 'size', { value: 30 * 1024 * 1024, configurable: true })

    const fileInput = wrapper.find('input[type="file"]')
    Object.defineProperty(fileInput.element, 'files', {
      value: [sevenMbImg, svgImg, hugeImg],
      configurable: true
    })
    await fileInput.trigger('change')

    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('diabaikan'), 'warning')
    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('akan dikompresi otomatis'), 'info')

    // Only the 7MB photo remains queued
    const textInputs = wrapper.findAll('input[type="text"]')
    expect(textInputs).toHaveLength(2)
    expect((textInputs[1].element as HTMLInputElement).value).toBe('foto-7mb')
  })

  it('opens gallery context menu without triggering card selection, supports lightbox preview, clipboard copy, and explicit select', async () => {
    const galleryItems = [
      { id: 1, title: 'Banner Pending', main_path: 'main/pending.webp', status: 'PENDING' },
      { id: 2, title: 'Logo Utama', main_path: 'main/logo.webp', status: 'COMPLETED' }
    ]
    vi.mocked(mediaApi.getMedia).mockResolvedValue(galleryItems as never)

    const wrapper = await mountFullOverlayPicker()

    // Clicking ellipsis on first card opens menu WITHOUT emitting select/close
    const triggers = wrapper.findAll('[data-testid="picker-gallery-menu-trigger"]')
    expect(triggers).toHaveLength(2)
    await triggers[0].trigger('click', { clientX: 180, clientY: 160 })
    await flushPromises()

    expect(wrapper.emitted('select')).toBeUndefined()
    expect(wrapper.emitted('close')).toBeUndefined()
    expect(wrapper.find('[role="menu"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="media-picker-menu-header"]').text()).toContain('Banner Pending')
    expect(wrapper.find('[data-testid="media-picker-menu-header"]').text()).toContain('Proses')

    // Preview opens MediaLightbox on top and closes only lightbox on Escape
    const previewBtn = wrapper.findAll('[role="menuitem"]').find(item => item.text().includes('Pratinjau Gambar'))
    await previewBtn!.trigger('click')
    await flushPromises()
    expect(document.body.querySelectorAll('[role="dialog"]')).toHaveLength(2)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await flushPromises()
    expect(document.body.querySelectorAll('[role="dialog"]')).toHaveLength(1)
    expect(wrapper.emitted('close')).toBeUndefined()

    // Right-click second card -> copy link and explicit select actions work
    const cards = wrapper.findAllComponents(MediaCard)
    await cards[1].trigger('contextmenu', { clientX: 240, clientY: 180 })
    await flushPromises()
    expect(wrapper.find('[data-testid="media-picker-menu-header"]').text()).toContain('Logo Utama')

    const copyBtn = wrapper.findAll('[role="menuitem"]').find(item => item.text().includes('Salin Tautan'))
    await copyBtn!.trigger('click')
    await flushPromises()
    expect(mockCopyLink).toHaveBeenCalledWith(expect.stringContaining('main/logo.webp'))

    await cards[1].trigger('contextmenu', { clientX: 240, clientY: 180 })
    await flushPromises()
    const selectBtn = wrapper.findAll('[role="menuitem"]').find(item => item.text().includes('Pilih Media'))
    await selectBtn!.trigger('click')
    await flushPromises()
    expect(wrapper.emitted('select')?.[0]).toEqual([galleryItems[1]])
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('adapts context menu for queued uploads (rename focus retention + cancel upload) and stacks cleanly above a host sibling modal', async () => {
    vi.mocked(mediaApi.getMedia).mockResolvedValue([
      { id: 9, title: 'Produk Galeri', main_path: 'main/galeri.webp', status: 'COMPLETED' }
    ] as never)

    const Host = defineComponent({
      components: { BaseModal, MediaPickerModal },
      setup() {
        const hostOpen = ref(true)
        const pickerOpen = ref(false)
        return { hostOpen, pickerOpen }
      },
      template: `
        <div>
          <BaseModal :show="hostOpen" title="Parent Gallery" @close="hostOpen = false">
            <div>Host Content</div>
          </BaseModal>
          <MediaPickerModal :show="pickerOpen" @close="pickerOpen = false" />
        </div>
      `
    })

    const wrapper = trackWrapper(
      mount(Host, {
        attachTo: document.body,
        global: {
          plugins: [
            createTestingPinia({
              createSpy: vi.fn,
              stubActions: false,
              initialState: {
                auth: {
                  user: {
                    id: 1,
                    role_id: 2,
                    permissions: []
                  }
                }
              }
            })
          ],
          stubs: {
            Teleport: true,
            'font-awesome-icon': true
          }
        }
      })
    )
    await flushPromises()

    wrapper.vm.pickerOpen = true
    await flushPromises()

    // Sibling MediaPickerModal stacks at 7100 above host BaseModal (7000)
    const pickerComponent = wrapper.findComponent(MediaPickerModal)
    const pickerBackdrop = pickerComponent.find('.fixed.inset-0')
    expect(pickerBackdrop.attributes('style')).toContain(`z-index: ${Z_LAYER.modal + Z_LAYER.nestedModalStep}`)

    // Queue file and open queued context menu -> layers at 7110
    const queuedFile = new File(['abc'], 'foto-katalog.png', { type: 'image/png' })
    Object.defineProperty(queuedFile, 'size', { value: 3072, configurable: true })
    const fileInput = pickerComponent.find('input[type="file"]')
    Object.defineProperty(fileInput.element, 'files', { value: [queuedFile], configurable: true })
    await fileInput.trigger('change')
    await flushPromises()

    await pickerComponent.find('[data-testid="picker-queued-menu-trigger"]').trigger('click', {
      clientX: 200,
      clientY: 220
    })
    await flushPromises()

    const menu = pickerComponent.find('[role="menu"]')
    expect(menu.attributes('style')).toContain(
      `z-index: ${Z_LAYER.modal + Z_LAYER.nestedModalStep + Z_LAYER.modalChildOffset}`
    )
    expect(pickerComponent.find('[data-testid="media-picker-menu-header"]').text()).toContain('foto-katalog')
    expect(pickerComponent.find('[data-testid="media-picker-menu-header"]').text()).toContain('3.0 KB')
    expect(pickerComponent.findAll('[role="menuitem"]').map(i => i.text())).toEqual(['Edit Judul', 'Batal Unggah'])

    // Rename focuses title input without menu stealing focus back
    const renameBtn = pickerComponent.findAll('[role="menuitem"]').find(i => i.text().includes('Edit Judul'))
    await renameBtn!.trigger('click')
    await flushPromises()
    const titleInput = pickerComponent.find('[data-testid="picker-queued-row"] input[type="text"]')
      .element as HTMLInputElement
    expect(document.activeElement).toBe(titleInput)

    // Re-open queued menu and cancel upload via context menu
    await pickerComponent.find('[data-testid="picker-queued-menu-trigger"]').trigger('click', {
      clientX: 200,
      clientY: 220
    })
    await flushPromises()
    const removeBtn = pickerComponent.findAll('[role="menuitem"]').find(i => i.text().includes('Batal Unggah'))
    await removeBtn!.trigger('click')
    await flushPromises()
    expect(pickerComponent.find('[data-testid="picker-queued-row"]').exists()).toBe(false)
    expect(globalThis.URL.revokeObjectURL).toHaveBeenCalledWith('blob:picker-preview-1')

    // Re-open gallery menu -> 3-layer LIFO Escape: menu -> MediaPickerModal -> host BaseModal
    await pickerComponent.find('[data-testid="picker-gallery-menu-trigger"]').trigger('click', {
      clientX: 220,
      clientY: 240
    })
    await flushPromises()
    expect(pickerComponent.find('[role="menu"]').exists()).toBe(true)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await flushPromises()
    expect(pickerComponent.find('[role="menu"]').exists()).toBe(false)
    expect(wrapper.vm.pickerOpen).toBe(true)
    expect(wrapper.vm.hostOpen).toBe(true)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await flushPromises()
    expect(wrapper.vm.pickerOpen).toBe(false)
    expect(wrapper.vm.hostOpen).toBe(true)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await flushPromises()
    expect(wrapper.vm.hostOpen).toBe(false)
  })

  it('forwards searchBy scope and AbortSignal to mediaApi.getMedia and resets scope on reopen', async () => {
    vi.useFakeTimers()
    try {
      const wrapper = await mountPicker()
      expect(mediaApi.getMedia).toHaveBeenCalledWith(
        expect.objectContaining({ searchBy: 'media', search: '' }),
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      )

      const searchInput = wrapper.find('input[type="text"]')
      await searchInput.setValue('KMJ-99')
      vi.advanceTimersByTime(550)
      await flushPromises()

      vi.mocked(mediaApi.getMedia).mockClear()
      const scopeBtn = wrapper.find('button[aria-haspopup="listbox"]')
      await scopeBtn.trigger('click')
      await flushPromises()
      const productOpt = Array.from(document.body.querySelectorAll<HTMLElement>('[role="option"]')).find(o =>
        o.textContent?.includes('Produk')
      )
      expect(productOpt).toBeDefined()
      productOpt!.click()
      await flushPromises()

      expect(mediaApi.getMedia).toHaveBeenCalledWith(
        expect.objectContaining({ searchBy: 'product', search: 'KMJ-99' }),
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      )

      // Close & reopen resets searchBy back to 'media'
      vi.mocked(mediaApi.getMedia).mockClear()
      await wrapper.setProps({ show: false })
      await flushPromises()
      await wrapper.setProps({ show: true })
      await flushPromises()

      expect(mediaApi.getMedia).toHaveBeenCalledWith(
        expect.objectContaining({ searchBy: 'media', search: '' }),
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      )
    } finally {
      vi.useRealTimers()
    }
  })
})
