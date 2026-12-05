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

vi.mock('@/modules/master_data/application/utils/mediaUploader', () => ({
  uploadMediaToR2: vi.fn()
}))

vi.mock('@/modules/master_data/infrastructure/product.api', () => ({
  productApi: {
    fetchProductById: vi.fn(),
    deleteProductImage: vi.fn(),
    setPrimaryImage: vi.fn(),
    linkMedia: vi.fn()
  }
}))

describe('ProductImageModal.vue', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(productApi.fetchProductById).mockResolvedValue({ id: 55, images: [] })
    globalThis.URL.createObjectURL = vi.fn(() => 'blob:preview-url')
  })

  const mountModal = async () => {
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
                  permissions: ['product.image.upload', 'product.image.delete']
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

    expect(uploadMediaToR2).toHaveBeenCalledWith([file], ['kemeja-biru'], [], [55])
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
})
