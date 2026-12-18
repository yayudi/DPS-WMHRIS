import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import ProductImageModal from './ProductImageModal.vue'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import MediaCard from '@/core/presentation/components/common/MediaCard.vue'
import { uploadMediaToR2 } from '@/modules/master_data/application/utils/mediaUploader'
import { productApi } from '@/modules/master_data/infrastructure/product.api'
import { Z_LAYER } from '@/core/presentation/constants/zLayers'
import { clearCues, cue } from '@/core/presentation/composables/useCue'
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

vi.mock('@/modules/master_data/presentation/composables/useImageActions', () => ({
  useImageActions: () => ({
    copyLinkToClipboard: mockCopyLink,
    copyImageToClipboard: mockCopyImage,
    downloadImage: mockDownload
  })
}))

vi.mock('@/core/presentation/composables/useFirebaseSync', () => ({
  useFirebaseSync: vi.fn()
}))

vi.mock('@/modules/master_data/application/utils/mediaUploader', async importOriginal => {
  const actual = await importOriginal<typeof import('@/modules/master_data/application/utils/mediaUploader')>()
  return {
    ...actual,
    uploadMediaToR2: vi.fn()
  }
})

vi.mock('@/modules/master_data/infrastructure/product.api', () => ({
  productApi: {
    fetchProductById: vi.fn(),
    deleteProductImage: vi.fn(),
    setPrimaryImage: vi.fn(),
    linkMedia: vi.fn()
  }
}))

describe('ProductImageModal.vue', () => {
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
    vi.mocked(productApi.fetchProductById).mockResolvedValue({ id: 55, images: [] })
    globalThis.URL.createObjectURL = vi.fn(() => `blob:preview-${++previewSeq}`)
    globalThis.URL.revokeObjectURL = vi.fn()
  })

  afterEach(() => {
    while (mountedWrappers.length > 0) {
      mountedWrappers.pop()?.unmount()
    }
    vi.restoreAllMocks()
    clearCues()
    resetOverlayStack()
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  const mountModal = async (permissions: string[] = ['product_image.delete']) => {
    const wrapper = trackWrapper(
      mount(ProductImageModal, {
      props: {
        show: false,
        productData: { id: 55, sku: 'SKU-55', name: 'Produk Test' }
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
                  permissions
                }
              }
            }
          })
        ],
        stubs: {
          BaseModal: { template: '<div><slot name="title" /><slot /></div>' },
          MediaCard: true,
          MediaActionBar: true,
          MediaLightbox: true,
          ImageCropperModal: true,
          MediaPickerModal: true,
          'font-awesome-icon': true
        }
      }
    }))
    await wrapper.setProps({ show: true })
    await flushPromises()
    return wrapper
  }

  const mountFullOverlayModal = async (permissions: string[] = ['product_image.delete']) => {
    const wrapper = trackWrapper(
      mount(ProductImageModal, {
        props: {
          show: false,
          productData: { id: 55, sku: 'SKU-55', name: 'Produk Test' }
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
                    permissions
                  }
                }
              }
            })
          ],
          stubs: {
            Teleport: true,
            MediaActionBar: true,
            ImageCropperModal: true,
            MediaPickerModal: true,
            'font-awesome-icon': true
          }
        }
      })
    )
    await wrapper.setProps({ show: true })
    await flushPromises()
    return wrapper
  }

  it('allows any authenticated non-admin role to upload even without product_image.delete', async () => {
    const wrapper = await mountModal([])
    expect(wrapper.find('input[type="file"]').exists()).toBe(true)
  })

  it('shows success toast and resets queue when uploadMediaToR2 returns confirmed array', async () => {
    vi.useFakeTimers()
    vi.mocked(uploadMediaToR2).mockResolvedValue([
      { id: 901, originalName: 'Kemeja Biru', status: 'COMPLETED' }
    ])

    const wrapper = await mountModal()

    const file = new File(['img'], 'kemeja-biru.png', { type: 'image/png' })
    const fileInput = wrapper.find('input[type="file"]')
    Object.defineProperty(fileInput.element, 'files', { value: [file], configurable: true })
    await fileInput.trigger('change')

    const saveBtn = wrapper.findAll('button').find(b => b.text().includes('(1)'))
    expect(saveBtn).toBeDefined()
    await saveBtn!.trigger('click')
    await flushPromises()

    expect(uploadMediaToR2).toHaveBeenCalledWith(
      [file],
      ['kemeja-biru'],
      [],
      [55],
      expect.objectContaining({
        onProgress: expect.any(Function),
        onDuplicatesSkipped: expect.any(Function)
      })
    )
    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('1'), 'success')
    expect(wrapper.findAll('button').find(b => b.text().includes('(1)'))).toBeUndefined()

    vi.advanceTimersByTime(1500)
    await flushPromises()
    expect(productApi.fetchProductById).toHaveBeenCalledTimes(2)
    expect(wrapper.emitted('refresh')).toBeTruthy()
    vi.useRealTimers()
  })

  it('surfaces duplicate warning ID from backend duplicate field and toasts R2 failure', async () => {
    const wrapper = await mountModal()

    const file = new File(['img'], 'kemeja-merah.png', { type: 'image/png' })
    const fileInput = wrapper.find('input[type="file"]')
    Object.defineProperty(fileInput.element, 'files', { value: [file], configurable: true })
    await fileInput.trigger('change')

    vi.mocked(uploadMediaToR2).mockRejectedValueOnce({
      response: {
        data: {
          error_code: 'DUPLICATE_MEDIA',
          message: 'Aset sudah ada',
          duplicate: 77
        }
      }
    })

    const saveBtn = wrapper.findAll('button').find(b => b.text().includes('(1)'))
    await saveBtn!.trigger('click')
    await flushPromises()

    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('77'), 'warning')

    vi.mocked(uploadMediaToR2).mockRejectedValueOnce(new Error('Network Error'))
    await saveBtn!.trigger('click')
    await flushPromises()

    expect(mockToast).toHaveBeenCalledWith('Network Error', 'error')
  })

  it('resets stale fileTitles and uploadTagsStr and revokes blob URLs on reopen, item removal, and unmount', async () => {
    const wrapper = await mountModal()

    const fileA = new File(['a'], 'baju-lama.png', { type: 'image/png' })
    const fileB = new File(['b'], 'baju-kedua.png', { type: 'image/png' })
    const fileInput = wrapper.find('input[type="file"]')
    Object.defineProperty(fileInput.element, 'files', { value: [fileA, fileB], configurable: true })
    await fileInput.trigger('change')

    // Edit tags and remove the first queued file -> revokes its preview URL
    const textInputs = wrapper.findAll('input[type="text"]')
    const tagsInput = textInputs[textInputs.length - 1]
    await tagsInput.setValue('promo, lama')

    const removeButtons = wrapper.findAll('button[title]').filter(b => b.classes().includes('bg-danger/10'))
    expect(removeButtons.length).toBe(2)
    await removeButtons[0].trigger('click')
    expect(globalThis.URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-1')

    // Close and reopen modal -> remaining preview revoked, titles & tags reset cleanly
    await wrapper.setProps({ show: false })
    await flushPromises()
    expect(globalThis.URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-2')

    await wrapper.setProps({ show: true })
    await flushPromises()

    const fileC = new File(['c'], 'baju-baru.png', { type: 'image/png' })
    Object.defineProperty(fileInput.element, 'files', { value: [fileC], configurable: true })
    await fileInput.trigger('change')

    const reopenedInputs = wrapper.findAll('input[type="text"]')
    expect((reopenedInputs[0].element as HTMLInputElement).value).toBe('baju-baru')
    expect((reopenedInputs[reopenedInputs.length - 1].element as HTMLInputElement).value).toBe('')

    wrapper.unmount()
    expect(globalThis.URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-3')
  })

  it('queues >5MB image with auto-compress notice and ignores non-image or >25MB files', async () => {
    const wrapper = await mountModal()

    const sixMbPhoto = new File(['big'], 'kamera-6mb.jpg', { type: 'image/jpeg' })
    Object.defineProperty(sixMbPhoto, 'size', { value: 6 * 1024 * 1024, configurable: true })
    const hugePhoto = new File(['huge'], 'raw-30mb.png', { type: 'image/png' })
    Object.defineProperty(hugePhoto, 'size', { value: 30 * 1024 * 1024, configurable: true })
    const pdfFile = new File(['pdf'], 'invoice.pdf', { type: 'application/pdf' })

    const fileInput = wrapper.find('input[type="file"]')
    Object.defineProperty(fileInput.element, 'files', {
      value: [sixMbPhoto, hugePhoto, pdfFile],
      configurable: true
    })
    await fileInput.trigger('change')

    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('diabaikan'), 'warning')
    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('akan dikompresi otomatis'), 'info')
    expect(wrapper.findAll('button').find(b => b.text().includes('(1)'))).toBeDefined()
  })

  it('opens saved-photo context menu via ellipsis and right-click with #header, disabled primary badge, and LIFO Escape', async () => {
    vi.mocked(productApi.fetchProductById).mockResolvedValue({
      id: 55,
      images: [
        { id: 10, title: 'Foto Utama', image_path: 'main/utama.webp', is_primary: true },
        { id: 11, title: 'Foto Samping', image_path: 'main/samping.webp', is_primary: false }
      ]
    })
    vi.mocked(productApi.setPrimaryImage).mockResolvedValue({ success: true, message: 'Primary updated' })
    vi.mocked(productApi.deleteProductImage).mockResolvedValue({ success: true, message: 'Deleted' })
    vi.spyOn(cue, 'confirm').mockResolvedValue(true)

    const wrapper = await mountFullOverlayModal(['product_image.delete'])
    expect(wrapper.findComponent(BaseModal).exists()).toBe(true)

    // Click ellipsis on primary image -> menu layers above modal and marks set_primary disabled with badge
    const triggers = wrapper.findAll('[data-testid="saved-image-menu-trigger"]')
    expect(triggers).toHaveLength(2)
    await triggers[0].trigger('click', { clientX: 200, clientY: 160 })
    await flushPromises()

    const menu = wrapper.find('[role="menu"]')
    expect(menu.exists()).toBe(true)
    expect(menu.attributes('style')).toContain(`z-index: ${Z_LAYER.modal + Z_LAYER.modalChildOffset}`)
    expect(wrapper.find('[data-testid="product-image-menu-header"]').text()).toContain('Foto Utama')
    expect(wrapper.find('[data-testid="product-image-menu-primary-badge"]').exists()).toBe(true)

    const menuItems = wrapper.findAll('[role="menuitem"]')
    const setPrimaryItem = menuItems.find(item => item.text().includes('Jadikan Utama'))
    expect(setPrimaryItem?.attributes('aria-disabled')).toBe('true')

    // First Escape closes only the context menu, keeping ProductImageModal open
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await flushPromises()
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    expect(wrapper.emitted('close')).toBeUndefined()

    // Right-click secondary photo -> set_primary is enabled and triggers API + refresh
    const cards = wrapper.findAllComponents(MediaCard)
    await cards[1].trigger('contextmenu', { clientX: 260, clientY: 200 })
    await flushPromises()
    expect(wrapper.find('[data-testid="product-image-menu-header"]').text()).toContain('Foto Samping')
    expect(wrapper.find('[data-testid="product-image-menu-primary-badge"]').exists()).toBe(false)

    const secondarySetPrimary = wrapper.findAll('[role="menuitem"]').find(item => item.text().includes('Jadikan Utama'))
    expect(secondarySetPrimary?.attributes('aria-disabled')).toBeUndefined()
    await secondarySetPrimary!.trigger('click')
    await flushPromises()
    expect(productApi.setPrimaryImage).toHaveBeenCalledWith(55, 11)

    // Re-open menu on secondary card -> Copy Link and Delete actions delegate properly
    await cards[1].trigger('contextmenu', { clientX: 260, clientY: 200 })
    await flushPromises()
    const copyLinkBtn = wrapper.findAll('[role="menuitem"]').find(item => item.text().includes('Salin Tautan'))
    await copyLinkBtn!.trigger('click')
    await flushPromises()
    expect(mockCopyLink).toHaveBeenCalledWith(expect.stringContaining('main/samping.webp'))

    await cards[1].trigger('contextmenu', { clientX: 260, clientY: 200 })
    await flushPromises()
    const previewBtn = wrapper.findAll('[role="menuitem"]').find(item => item.text().includes('Pratinjau Gambar'))
    await previewBtn!.trigger('click')
    await flushPromises()
    expect(document.body.querySelectorAll('[role="dialog"]')).toHaveLength(2)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await flushPromises()
    expect(document.body.querySelectorAll('[role="dialog"]')).toHaveLength(1)

    await cards[1].trigger('contextmenu', { clientX: 260, clientY: 200 })
    await flushPromises()
    const deleteBtn = wrapper.findAll('[role="menuitem"]').find(item => item.text().includes('Hapus Gambar'))
    await deleteBtn!.trigger('click')
    await flushPromises()
    expect(productApi.deleteProductImage).toHaveBeenCalledWith(55, 11)
  })

  it('omits delete action without product_image.delete and adapts context menu cleanly for queued upload items', async () => {
    vi.mocked(productApi.fetchProductById).mockResolvedValue({
      id: 55,
      images: [{ id: 10, title: 'Foto Produk', image_path: 'main/foto.webp', is_primary: false }]
    })

    const wrapper = await mountFullOverlayModal([])

    // Without delete permission, delete action is absent on saved photo menu
    await wrapper.find('[data-testid="saved-image-menu-trigger"]').trigger('click', { clientX: 150, clientY: 150 })
    await flushPromises()
    expect(wrapper.findAll('[role="menuitem"]').some(item => item.text().includes('Hapus Gambar'))).toBe(false)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await flushPromises()

    // Queue an upload file -> queued menu renders queued header and crop/rename/remove actions only
    const queuedFile = new File(['hello'], 'stiker-baru.png', { type: 'image/png' })
    Object.defineProperty(queuedFile, 'size', { value: 2048, configurable: true })
    const fileInput = wrapper.find('input[type="file"]')
    Object.defineProperty(fileInput.element, 'files', { value: [queuedFile], configurable: true })
    await fileInput.trigger('change')
    await flushPromises()

    await wrapper.find('[data-testid="queued-image-menu-trigger"]').trigger('click', { clientX: 220, clientY: 320 })
    await flushPromises()

    expect(wrapper.find('[data-testid="product-image-menu-header"]').text()).toContain('stiker-baru')
    expect(wrapper.find('[data-testid="product-image-menu-header"]').text()).toContain('2.0 KB')
    const queuedItems = wrapper.findAll('[role="menuitem"]')
    expect(queuedItems.map(i => i.text())).toEqual(['Crop Gambar', 'Edit Judul', 'Batal Unggah'])

    // Rename focuses the corresponding title input without focus jumping back to menu trigger
    const renameBtn = queuedItems.find(item => item.text().includes('Edit Judul'))
    await renameBtn!.trigger('click')
    await flushPromises()
    const titleInput = wrapper.find('[data-testid="queued-image-row"] input[type="text"]').element as HTMLInputElement
    expect(document.activeElement).toBe(titleInput)

    // Cancel Upload via queued context menu removes file and revokes preview URL
    await wrapper.find('[data-testid="queued-image-menu-trigger"]').trigger('click', { clientX: 220, clientY: 320 })
    await flushPromises()
    const removeBtn = wrapper.findAll('[role="menuitem"]').find(item => item.text().includes('Batal Unggah'))
    await removeBtn!.trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="queued-image-row"]').exists()).toBe(false)
    expect(globalThis.URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-1')
  })
})
