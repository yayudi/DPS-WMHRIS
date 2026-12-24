import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import { createTestingPinia } from '@pinia/testing'
import MediaManagement from './MediaManagement.vue'
import { uploadMediaToR2, type UploadMediaOptions } from '@/modules/media/application/utils/mediaUploader'
import type { ConfirmUploadItem } from '@/modules/media/infrastructure/media.api'

const { mockToast, mockCueAlert, mockCueConfirm, mockFetchMedia, mockDeleteMedia } = vi.hoisted(() => ({
  mockToast: vi.fn(),
  mockCueAlert: vi.fn(),
  mockCueConfirm: vi.fn(),
  mockFetchMedia: vi.fn(),
  mockDeleteMedia: vi.fn()
}))

vi.mock('@floating-ui/vue', () => ({
  useFloating: () => ({ floatingStyles: ref({}), isPositioned: ref(true), middlewareData: ref({}), placement: ref('bottom-start') }),
  autoUpdate: vi.fn(),
  offset: vi.fn(),
  flip: vi.fn(),
  shift: vi.fn(),
  size: vi.fn(),
  arrow: vi.fn()
}))

vi.mock('@/core/presentation/composables/useToast', () => ({
  useToast: () => ({ toast: mockToast })
}))

vi.mock('@/core/presentation/composables/useCue', () => ({
  cue: {
    alert: mockCueAlert,
    confirm: mockCueConfirm
  }
}))

vi.mock('@/core/presentation/composables/useFirebaseSync', () => ({
  useFirebaseSync: vi.fn()
}))

vi.mock('@/core/presentation/composables/useMobile', () => ({
  useMobile: () => ({ isMobile: ref(false) })
}))

vi.mock('@/modules/media/presentation/composables/useImageActions', () => ({
  useImageActions: () => ({ downloadImage: vi.fn() })
}))

vi.mock('@/modules/media/application/useMedia', () => ({
  useMedia: () => ({
    fetchMedia: mockFetchMedia,
    deleteMedia: mockDeleteMedia
  })
}))

vi.mock('@/modules/wms/application/useProductSearch', () => ({
  useProductSearch: () => ({
    query: ref(''),
    results: ref([]),
    isSearching: ref(false),
    clear: vi.fn()
  })
}))

vi.mock('@/modules/media/application/utils/mediaUploader', async importOriginal => {
  const actual = await importOriginal<typeof import('@/modules/media/application/utils/mediaUploader')>()
  return {
    ...actual,
    uploadMediaToR2: vi.fn()
  }
})

const BaseModalStub = {
  name: 'BaseModal',
  props: ['show'],
  emits: ['close'],
  template: `
    <div v-if="show" data-testid="bulk-modal">
      <button data-testid="modal-close-trigger" @click="$emit('close')">close</button>
      <slot name="title" />
      <slot />
      <slot name="footer" />
    </div>
  `
}

describe('MediaManagement.vue bulk upload UX', () => {
  let previewSeq = 0

  beforeEach(() => {
    vi.clearAllMocks()
    previewSeq = 0
    mockFetchMedia.mockResolvedValue({
      success: true,
      data: [],
      pagination: { total: 0, page: 1, limit: 20, totalPages: 1 }
    })
    mockCueAlert.mockResolvedValue(undefined)
    globalThis.URL.createObjectURL = vi.fn(() => `blob:media-preview-${++previewSeq}`)
    globalThis.URL.revokeObjectURL = vi.fn()
  })

  const mountView = async () => {
    const wrapper = mount(MediaManagement, {
      global: {
        plugins: [
          createTestingPinia({
            createSpy: vi.fn,
            stubActions: false,
            initialState: {
              auth: {
                user: {
                  id: 1,
                  role_id: 1,
                  permissions: ['product_image.delete']
                }
              }
            }
          })
        ],
        stubs: {
          Teleport: true,
          BaseModal: BaseModalStub,
          MediaCard: true,
          MediaActionBar: true,
          MediaInfoModal: true,
          MediaLightbox: true,
          LinkProductModal: true,
          BulkLinkMediaModal: true,
          BulkEditTagsModal: true,
          ImageCropperModal: true,
          SegmentedControl: true,
          BasePagination: true,
          FloatingTooltip: true,
          'font-awesome-icon': true
        }
      }
    })
    await flushPromises()
    return wrapper
  }

  const selectUploadFiles = async (wrapper: ReturnType<typeof mount>, files: File[]) => {
    const fileInput = wrapper.find('input[type="file"]')
    Object.defineProperty(fileInput.element, 'files', { value: files, configurable: true })
    await fileInput.trigger('change')
    await flushPromises()
  }

  it('keeps bulk modal open during upload, blocks close while uploading, displays progress, and closes on completion', async () => {
    let resolveUpload!: (items: ConfirmUploadItem[]) => void
    let capturedOptions: UploadMediaOptions | undefined

    vi.mocked(uploadMediaToR2).mockImplementation(async (_files, _titles, _tags, _products, opts) => {
      capturedOptions = opts as UploadMediaOptions
      return await new Promise<ConfirmUploadItem[]>(resolve => {
        resolveUpload = resolve
      })
    })

    const wrapper = await mountView()
    const files = [
      new File(['a'], 'baju-merah.png', { type: 'image/png' }),
      new File(['b'], 'baju-biru.png', { type: 'image/png' })
    ]
    await selectUploadFiles(wrapper, files)

    expect(wrapper.find('[data-testid="bulk-modal"]').exists()).toBe(true)

    // Find Apply button inside modal footer (last button inside bulk modal)
    const modalButtons = wrapper.find('[data-testid="bulk-modal"]').findAll('button')
    const applyBtn = modalButtons[modalButtons.length - 1]
    await applyBtn.trigger('click')
    await flushPromises()

    // Modal must remain open while upload is in progress
    expect(wrapper.find('[data-testid="bulk-modal"]').exists()).toBe(true)
    expect(uploadMediaToR2).toHaveBeenCalledWith(
      files,
      ['baju-merah', 'baju-biru'],
      [],
      [],
      expect.objectContaining({
        chunkSize: 5,
        silentErrorToast: true,
        onProgress: expect.any(Function),
        onDuplicatesSkipped: expect.any(Function),
        onChunkCommitted: expect.any(Function)
      })
    )

    // Triggering @close during active upload must be ignored
    await wrapper.find('[data-testid="modal-close-trigger"]').trigger('click')
    expect(wrapper.find('[data-testid="bulk-modal"]').exists()).toBe(true)

    // Progress updates reflect in modal footer text & bar
    capturedOptions?.onProgress?.(60)
    await flushPromises()
    expect(wrapper.find('[data-testid="bulk-modal"]').text()).toContain('60%')

    // Finish upload -> modal closes, toast shown, gallery refreshed
    resolveUpload([
      { id: 1, originalName: 'baju-merah', status: 'COMPLETED' },
      { id: 2, originalName: 'baju-biru', status: 'COMPLETED' }
    ])
    await flushPromises()

    expect(wrapper.find('[data-testid="bulk-modal"]').exists()).toBe(false)
    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('2'), 'success')
    expect(mockFetchMedia).toHaveBeenCalledTimes(2)
  })

  it('retains remaining un-committed files and titles in modal when a subsequent chunk fails', async () => {
    vi.mocked(uploadMediaToR2).mockImplementation(async (_files, _titles, _tags, _products, opts) => {
      const options = opts as UploadMediaOptions
      options.onChunkCommitted?.(
        5,
        Array.from({ length: 5 }, (_, i) => ({
          id: i + 1,
          originalName: `produk-${i + 1}`,
          status: 'COMPLETED'
        }))
      )
      throw new Error('R2 timeout')
    })

    const wrapper = await mountView()
    const files = Array.from({ length: 7 }, (_, i) => new File([`f-${i}`], `produk-${i + 1}.png`, { type: 'image/png' }))
    await selectUploadFiles(wrapper, files)

    const modalButtons = wrapper.find('[data-testid="bulk-modal"]').findAll('button')
    const applyBtn = modalButtons[modalButtons.length - 1]
    await applyBtn.trigger('click')
    await flushPromises()

    // Modal stays open with only the 2 un-committed files (produk-6, produk-7) remaining
    const modal = wrapper.find('[data-testid="bulk-modal"]')
    expect(modal.exists()).toBe(true)
    expect(modal.text()).toContain('Unggah 2 Aset')

    const titleInputs = modal
      .findAll('input[type="text"]')
      .map(input => (input.element as HTMLInputElement).value)
    expect(titleInputs).toContain('produk-6')
    expect(titleInputs).toContain('produk-7')
    expect(titleInputs).not.toContain('produk-1')
    expect(titleInputs).not.toContain('produk-5')

    // Background gallery refreshed and partial summary alerted
    expect(mockFetchMedia).toHaveBeenCalledTimes(2)
    expect(mockCueAlert).toHaveBeenCalledWith(
      expect.stringContaining('5 gambar berhasil diunggah. 2 gambar tersisa gagal diunggah: R2 timeout')
    )

    // After upload finishes failing, modal close guard releases
    await wrapper.find('[data-testid="modal-close-trigger"]').trigger('click')
    expect(wrapper.find('[data-testid="bulk-modal"]').exists()).toBe(false)
  })

  it('appends dropped files when bulk modal is already open without wiping titles/tags and revokes previews on unmount', async () => {
    const wrapper = await mountView()
    const initialFile = new File(['a'], 'produk-awal.png', { type: 'image/png' })
    await selectUploadFiles(wrapper, [initialFile])

    const modal = wrapper.find('[data-testid="bulk-modal"]')
    const modalInputs = modal.findAll('input[type="text"]')
    // Last text input inside bulk modal is bulkTagsStr
    const tagsInput = modalInputs[modalInputs.length - 1]
    await tagsInput.setValue('promo, katalog')

    // Drop a second >5MB image + an invalid PDF while modal is already open
    const droppedBigImg = new File(['big'], 'produk-drop-6mb.jpg', { type: 'image/jpeg' })
    Object.defineProperty(droppedBigImg, 'size', { value: 6 * 1024 * 1024, configurable: true })
    const invalidPdf = new File(['pdf'], 'manual.pdf', { type: 'application/pdf' })

    await wrapper.find('[data-testid="media-dropzone"]').trigger('drop', {
      dataTransfer: { files: [droppedBigImg, invalidPdf] }
    })
    await flushPromises()

    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('diabaikan'), 'warning')
    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('akan dikompresi otomatis'), 'info')
    expect(wrapper.find('[data-testid="bulk-modal"]').text()).toContain('Unggah 2 Aset')

    const updatedInputs = wrapper
      .find('[data-testid="bulk-modal"]')
      .findAll('input[type="text"]')
      .map(input => (input.element as HTMLInputElement).value)
    expect(updatedInputs).toContain('produk-awal')
    expect(updatedInputs).toContain('produk-drop-6mb')
    expect(updatedInputs[updatedInputs.length - 1]).toBe('promo, katalog')

    // Unmounting must revoke active preview blob URLs
    const revokesBeforeUnmount = vi.mocked(globalThis.URL.revokeObjectURL).mock.calls.length
    wrapper.unmount()
    expect(vi.mocked(globalThis.URL.revokeObjectURL).mock.calls.length).toBeGreaterThan(revokesBeforeUnmount)
  })

  it('alerts via cue.alert when all dropped files are invalid or exceed the 25MB raw cap', async () => {
    const wrapper = await mountView()
    const hugeImg = new File(['huge'], 'raw-30mb.png', { type: 'image/png' })
    Object.defineProperty(hugeImg, 'size', { value: 30 * 1024 * 1024, configurable: true })

    await wrapper.find('[data-testid="media-dropzone"]').trigger('drop', {
      dataTransfer: { files: [hugeImg] }
    })
    await flushPromises()

    expect(mockCueAlert).toHaveBeenCalledWith(expect.stringContaining('25MB'))
    expect(wrapper.find('[data-testid="bulk-modal"]').exists()).toBe(false)
  })
})

describe('MediaManagement.vue scoped search', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    mockFetchMedia.mockResolvedValue({
      success: true,
      data: [],
      pagination: { total: 0, page: 1, limit: 20, totalPages: 1 }
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const mountScopedView = async () => {
    const wrapper = mount(MediaManagement, {
      global: {
        plugins: [
          createTestingPinia({
            createSpy: vi.fn,
            stubActions: false,
            initialState: {
              auth: {
                user: {
                  id: 1,
                  role_id: 1,
                  permissions: ['product_image.delete']
                }
              }
            }
          })
        ],
        stubs: {
          Teleport: true,
          BaseModal: BaseModalStub,
          MediaCard: true,
          MediaActionBar: true,
          MediaInfoModal: true,
          MediaLightbox: true,
          LinkProductModal: true,
          BulkLinkMediaModal: true,
          BulkEditTagsModal: true,
          ImageCropperModal: true,
          SegmentedControl: true,
          BasePagination: true,
          FloatingTooltip: true,
          'font-awesome-icon': true
        }
      }
    })
    await flushPromises()
    return wrapper
  }

  it('sends searchBy=media by default and switches to searchBy=product with orphaned -> linked auto-switch', async () => {
    const wrapper = await mountScopedView()
    const initialParams = mockFetchMedia.mock.calls[0][0] as URLSearchParams
    expect(initialParams.get('searchBy')).toBe('media')
    expect(mockFetchMedia.mock.calls[0][1]).toEqual(expect.objectContaining({ signal: expect.any(AbortSignal) }))

    // Put linkStatusFilter into orphaned via SegmentedControl stub
    const segControls = wrapper.findAllComponents({ name: 'SegmentedControl' })
    expect(segControls.length).toBeGreaterThan(0)
    await segControls[0].vm.$emit('update:modelValue', 'orphaned')
    await flushPromises()

    // Type search query and flush debounce
    const searchInput = wrapper.find('input[type="text"]')
    await searchInput.setValue('KMJ-01')
    vi.advanceTimersByTime(450)
    await flushPromises()

    const beforeSwitchParams = mockFetchMedia.mock.calls.at(-1)?.[0] as URLSearchParams
    expect(beforeSwitchParams.get('search')).toBe('KMJ-01')
    expect(beforeSwitchParams.get('searchBy')).toBe('media')
    expect(JSON.parse(beforeSwitchParams.get('linkStatus') || '{}')).toEqual({ include: ['orphaned'], exclude: [] })

    // Switch SearchInput scope to 'product' -> auto-switches linkStatus to 'linked' and refetches once
    mockFetchMedia.mockClear()
    const scopeBtn = wrapper.find('button[aria-haspopup="listbox"]')
    await scopeBtn.trigger('click')
    await flushPromises()
    const productOpt = wrapper.findAll('[role="option"]').find(o => o.text().includes('Produk'))
    expect(productOpt).toBeDefined()
    await productOpt!.trigger('click')
    await flushPromises()

    expect(mockFetchMedia).toHaveBeenCalledTimes(1)
    const afterSwitchParams = mockFetchMedia.mock.calls[0][0] as URLSearchParams
    expect(afterSwitchParams.get('searchBy')).toBe('product')
    expect(afterSwitchParams.get('search')).toBe('KMJ-01')
    expect(JSON.parse(afterSwitchParams.get('linkStatus') || '{}')).toEqual({ include: ['linked'], exclude: [] })

    wrapper.unmount()
  })
})
