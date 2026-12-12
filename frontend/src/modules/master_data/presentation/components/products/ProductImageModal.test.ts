import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import ProductImageModal from './ProductImageModal.vue'
import { uploadMediaToR2 } from '@/modules/master_data/application/utils/mediaUploader'
import { productApi } from '@/modules/master_data/infrastructure/product.api'

const { mockToast } = vi.hoisted(() => ({
  mockToast: vi.fn()
}))

vi.mock('@/core/presentation/composables/useToast', () => ({
  useToast: () => ({ toast: mockToast })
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

  beforeEach(() => {
    vi.clearAllMocks()
    previewSeq = 0
    vi.mocked(productApi.fetchProductById).mockResolvedValue({ id: 55, images: [] })
    globalThis.URL.createObjectURL = vi.fn(() => `blob:preview-${++previewSeq}`)
    globalThis.URL.revokeObjectURL = vi.fn()
  })

  const mountModal = async (permissions: string[] = ['product_image.delete']) => {
    const wrapper = mount(ProductImageModal, {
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
    })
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
})
