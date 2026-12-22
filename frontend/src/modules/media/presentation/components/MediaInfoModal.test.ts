import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import { VueQueryPlugin, QueryClient } from '@tanstack/vue-query'
import { ref } from 'vue'
import MediaInfoModal from './MediaInfoModal.vue'
import { mediaApi } from '@/modules/media/infrastructure/media.api'
import { productApi } from '@/modules/master_data/infrastructure/product.api'
import { Z_LAYER } from '@/core/presentation/constants/zLayers'
import { clearCues } from '@/core/presentation/composables/useCue'
import { resetOverlayStack } from '@/core/presentation/composables/useOverlayStack'

const { mockToast, mockCueConfirm, mockCopyToClipboard, mockCopyLink, mockCopyImage, mockDownload } = vi.hoisted(
  () => ({
    mockToast: vi.fn(),
    mockCueConfirm: vi.fn(),
    mockCopyToClipboard: vi.fn(),
    mockCopyLink: vi.fn(),
    mockCopyImage: vi.fn(),
    mockDownload: vi.fn()
  })
)

vi.mock('@/core/presentation/composables/useToast', () => ({
  useToast: () => ({ toast: mockToast })
}))

vi.mock('@/core/presentation/composables/useClipboard', () => ({
  useClipboard: () => ({ copyToClipboard: mockCopyToClipboard })
}))

vi.mock('@/modules/media/presentation/composables/useImageActions', () => ({
  useImageActions: () => ({
    copyLinkToClipboard: mockCopyLink,
    copyImageToClipboard: mockCopyImage,
    downloadImage: mockDownload
  })
}))

vi.mock('@/core/presentation/composables/useCue', async importOriginal => {
  const actual = await importOriginal<typeof import('@/core/presentation/composables/useCue')>()
  return {
    ...actual,
    cue: {
      ...actual.cue,
      confirm: mockCueConfirm
    }
  }
})

vi.mock('@floating-ui/vue', () => ({
  useFloating: () => ({ floatingStyles: ref({}) }),
  autoUpdate: vi.fn(),
  offset: vi.fn(),
  flip: vi.fn(),
  shift: vi.fn(),
  size: vi.fn()
}))

vi.mock('@vueuse/core', async importOriginal => {
  const actual = await importOriginal<typeof import('@vueuse/core')>()
  return {
    ...actual,
    useMagicKeys: () => ({ Alt_S: ref(false) }),
    useMediaQuery: () => ref(false)
  }
})

vi.mock('@/modules/media/infrastructure/media.api', () => ({
  mediaApi: {
    getMediaById: vi.fn(),
    updateMediaTags: vi.fn(),
    updateMediaTitle: vi.fn()
  }
}))

vi.mock('@/modules/master_data/infrastructure/product.api', () => ({
  productApi: {
    searchProducts: vi.fn(),
    linkMedia: vi.fn(),
    deleteProductImage: vi.fn()
  }
}))

describe('MediaInfoModal.vue', () => {
  let queryClient: QueryClient
  const mountedWrappers: VueWrapper[] = []

  const trackWrapper = <T extends VueWrapper>(wrapper: T): T => {
    mountedWrappers.push(wrapper)
    return wrapper
  }

  beforeEach(() => {
    vi.clearAllMocks()
    clearCues()
    resetOverlayStack()
    vi.useFakeTimers()
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false }
      }
    })
    mockCueConfirm.mockResolvedValue(true)
    vi.mocked(mediaApi.getMediaById).mockResolvedValue({
      id: 42,
      file_name: 'kemeja.webp',
      url: 'main/kemeja.webp',
      main_path: 'main/kemeja.webp',
      title: 'Foto Kemeja',
      status: 'COMPLETED',
      width: 800,
      height: 600,
      size_bytes: 2048,
      created_at: '2026-12-08T00:00:00Z',
      products: [
        { id: 101, sku: 'KMJ-01', name: 'Kemeja Hitam M', pivot_id: 11 }
      ]
    })
  })

  afterEach(() => {
    while (mountedWrappers.length > 0) {
      mountedWrappers.pop()?.unmount()
    }
    clearCues()
    resetOverlayStack()
    vi.useRealTimers()
    queryClient.clear()
    document.body.innerHTML = ''
  })

  const mountModal = async (permissions: string[] = ['product_image.delete']) => {
    const wrapper = trackWrapper(
      mount(MediaInfoModal, {
      props: {
        show: false,
        mediaId: 42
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
          }),
          [VueQueryPlugin, { queryClient }]
        ],
        stubs: {
          teleport: true,
          'font-awesome-icon': true
        }
      }
    }))

    await wrapper.setProps({ show: true })
    await flushPromises()
    return wrapper
  }

  it('hides unlink button when user lacks product_image.delete while keeping product linking available', async () => {
    const wrapper = await mountModal([])
    expect(wrapper.find('input[type="text"]').exists()).toBe(true)
    const unlinkBtn = wrapper.findAll('button').find(btn => btn.classes().includes('bg-danger/10'))
    expect(unlinkBtn).toBeUndefined()
  })

  it('passes excludeMediaId to searchProducts and hides already attached products from search results', async () => {
    vi.mocked(productApi.searchProducts).mockResolvedValue([
      { id: 101, sku: 'KMJ-01', name: 'Kemeja Hitam M' },
      { id: 102, sku: 'KMJ-02', name: 'Kemeja Hitam L' }
    ])

    const wrapper = await mountModal()
    const searchInput = wrapper.find('input[type="text"]')
    await searchInput.setValue('Kemeja')

    vi.advanceTimersByTime(350)
    await flushPromises()

    expect(productApi.searchProducts).toHaveBeenCalledWith(
      expect.objectContaining({
        q: 'Kemeja',
        limit: 5,
        excludeMediaId: 42
      })
    )

    const dropdownButtons = wrapper.findAll('button').filter(btn => btn.text().includes('KMJ-'))
    expect(dropdownButtons).toHaveLength(1)
    expect(dropdownButtons[0].text()).toContain('KMJ-02')
    expect(dropdownButtons[0].text()).toContain('Kemeja Hitam L')
    expect(dropdownButtons[0].text()).not.toContain('KMJ-01')
  })

  it('invalidates cached search queries after linking and unlinking a product', async () => {
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')

    vi.mocked(productApi.searchProducts).mockResolvedValue([
      { id: 102, sku: 'KMJ-02', name: 'Kemeja Hitam L' }
    ])
    vi.mocked(productApi.linkMedia).mockResolvedValue({ success: true, message: 'Linked' })
    vi.mocked(productApi.deleteProductImage).mockResolvedValue({ success: true, message: 'Unlinked' })

    const wrapper = await mountModal()
    const searchInput = wrapper.find('input[type="text"]')
    await searchInput.setValue('Kemeja')

    vi.advanceTimersByTime(350)
    await flushPromises()

    const linkBtn = wrapper.findAll('button').find(btn => btn.text().includes('KMJ-02'))
    expect(linkBtn).toBeDefined()
    await linkBtn!.trigger('click')
    await flushPromises()

    expect(productApi.linkMedia).toHaveBeenCalledWith(102, { mediaIds: [42] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['productSearch'] })

    invalidateSpy.mockClear()
    const unlinkBtn = wrapper.findAll('button').find(btn => btn.attributes('title') !== undefined && btn.classes().includes('bg-danger/10'))
    expect(unlinkBtn).toBeDefined()
    await unlinkBtn!.trigger('click')
    await flushPromises()

    expect(productApi.deleteProductImage).toHaveBeenCalledWith(101, 11)
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['productSearch'] })
  })

  it('hosts inside BaseModal with LIFO Escape and layers the search dropdown above BaseModal', async () => {
    vi.mocked(productApi.searchProducts).mockResolvedValue([
      { id: 102, sku: 'KMJ-02', name: 'Kemeja Hitam L' }
    ])

    const wrapper = await mountModal()
    const backdrop = wrapper.find('.fixed.inset-0')
    expect(backdrop.attributes('style')).toContain(`z-index: ${Z_LAYER.modal}`)
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true)

    const searchInput = wrapper.find('input[type="text"]')
    await searchInput.setValue('Kemeja')
    vi.advanceTimersByTime(350)
    await flushPromises()

    const dropdown = wrapper.find('[data-testid="media-info-product-dropdown"]')
    expect(dropdown.exists()).toBe(true)
    expect(dropdown.attributes('style')).toContain(`z-index: ${Z_LAYER.popover}`)

    // First Escape closes only the product search dropdown, leaving MediaInfoModal open
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await flushPromises()
    expect(wrapper.find('[data-testid="media-info-product-dropdown"]').exists()).toBe(false)
    expect(wrapper.emitted('close')).toBeUndefined()

    // Re-focusing search input restores results without needing to retype
    await searchInput.trigger('focus')
    await flushPromises()
    expect(wrapper.find('[data-testid="media-info-product-dropdown"]').exists()).toBe(true)

    // Backdrop click closes only the search dropdown first; second backdrop click closes MediaInfoModal
    await backdrop.trigger('mousedown')
    await backdrop.trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="media-info-product-dropdown"]').exists()).toBe(false)
    expect(wrapper.emitted('close')).toBeUndefined()

    await backdrop.trigger('mousedown')
    await backdrop.trigger('click')
    await flushPromises()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('opens preview context menu with #header metadata, lightbox preview, copy link, and inline edit trigger', async () => {
    const wrapper = await mountModal(['product_image.delete'])

    await wrapper.find('[data-testid="media-info-preview-menu-trigger"]').trigger('click', {
      clientX: 160,
      clientY: 140
    })
    await flushPromises()

    const menu = wrapper.find('[role="menu"]')
    expect(menu.exists()).toBe(true)
    expect(menu.attributes('style')).toContain(`z-index: ${Z_LAYER.modal + Z_LAYER.modalChildOffset}`)
    expect(wrapper.find('[data-testid="media-info-menu-header"]').text()).toContain('Foto Kemeja')
    expect(wrapper.find('[data-testid="media-info-menu-header"]').text()).toContain('800×600 px • 2.0 KB')

    // Preview opens MediaLightbox on top and closes only lightbox on Escape
    const previewBtn = wrapper.findAll('[role="menuitem"]').find(item => item.text().includes('Pratinjau Gambar'))
    await previewBtn!.trigger('click')
    await flushPromises()
    expect(document.body.querySelectorAll('[role="dialog"]')).toHaveLength(2)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await flushPromises()
    expect(document.body.querySelectorAll('[role="dialog"]')).toHaveLength(1)
    expect(wrapper.emitted('close')).toBeUndefined()

    // Right-clicking preview pane supports Copy Link and Edit Title
    const previewPane = wrapper.find('[data-testid="media-info-preview-pane"]')
    await previewPane.trigger('contextmenu', { clientX: 180, clientY: 160 })
    await flushPromises()
    const copyLinkBtn = wrapper.findAll('[role="menuitem"]').find(item => item.text().includes('Salin Tautan'))
    await copyLinkBtn!.trigger('click')
    await flushPromises()
    expect(mockCopyLink).toHaveBeenCalledWith(expect.stringContaining('main/kemeja.webp'))

    await previewPane.trigger('contextmenu', { clientX: 180, clientY: 160 })
    await flushPromises()
    const editTitleBtn = wrapper.findAll('[role="menuitem"]').find(item => item.text().includes('Edit Judul'))
    await editTitleBtn!.trigger('click')
    await flushPromises()
    expect(wrapper.find('input[placeholder]').exists()).toBe(true)
    expect((wrapper.find('input[type="text"]').element as HTMLInputElement).value).toBe('Foto Kemeja')
  })

  it('opens attached-product context menu with SKU copy, permission-gated unlink, and LIFO Escape', async () => {
    vi.mocked(productApi.deleteProductImage).mockResolvedValue({ success: true, message: 'Unlinked' })

    // Without delete permission: unlink option is absent and Escape closes only the menu
    const restrictedWrapper = await mountModal([])
    await restrictedWrapper.find('[data-testid="media-info-product-menu-trigger"]').trigger('click', {
      clientX: 220,
      clientY: 280
    })
    await flushPromises()

    expect(restrictedWrapper.find('[data-testid="media-info-menu-header"]').text()).toContain('Kemeja Hitam M')
    expect(restrictedWrapper.find('[data-testid="media-info-menu-header"]').text()).toContain('KMJ-01')
    expect(restrictedWrapper.findAll('[role="menuitem"]').map(i => i.text())).toEqual(['Salin SKU', 'Salin Nama'])

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await flushPromises()
    expect(restrictedWrapper.find('[role="menu"]').exists()).toBe(false)
    expect(restrictedWrapper.emitted('close')).toBeUndefined()
    restrictedWrapper.unmount()

    // With delete permission: Copy SKU and Unlink both execute properly
    const wrapper = await mountModal(['product_image.delete'])
    const productRow = wrapper.find('[data-testid="media-info-product-row"]')
    await productRow.trigger('contextmenu', { clientX: 240, clientY: 300 })
    await flushPromises()

    const copySkuBtn = wrapper.findAll('[role="menuitem"]').find(item => item.text().includes('Salin SKU'))
    await copySkuBtn!.trigger('click')
    await flushPromises()
    expect(mockCopyToClipboard).toHaveBeenCalledWith('KMJ-01', 'SKU')

    await productRow.trigger('contextmenu', { clientX: 240, clientY: 300 })
    await flushPromises()
    const unlinkMenuItem = wrapper.findAll('[role="menuitem"]').find(item => item.classes().includes('text-danger'))
    expect(unlinkMenuItem).toBeDefined()
    await unlinkMenuItem!.trigger('click')
    await flushPromises()
    expect(productApi.deleteProductImage).toHaveBeenCalledWith(101, 11)
  })

  it('filters attached products client-side by SKU or name and resets filter on reopen', async () => {
    vi.mocked(mediaApi.getMediaById).mockResolvedValue({
      id: 42,
      file_name: 'kemeja.webp',
      url: 'main/kemeja.webp',
      main_path: 'main/kemeja.webp',
      title: 'Foto Kemeja',
      status: 'COMPLETED',
      products: [
        { id: 101, sku: 'KMJ-01', name: 'Kemeja Hitam M', pivot_id: 11 },
        { id: 102, sku: 'CLN-02', name: 'Celana Chino Cream', pivot_id: 12 }
      ]
    })

    const wrapper = await mountModal()
    expect(wrapper.findAll('[data-testid="media-info-product-row"]')).toHaveLength(2)

    const filterInput = wrapper.find('[data-testid="media-info-attached-filter"]')
    await filterInput.setValue('cln-02')
    await flushPromises()
    const skuMatches = wrapper.findAll('[data-testid="media-info-product-row"]')
    expect(skuMatches).toHaveLength(1)
    expect(skuMatches[0].text()).toContain('Celana Chino Cream')

    await filterInput.setValue('hitam')
    await flushPromises()
    const nameMatches = wrapper.findAll('[data-testid="media-info-product-row"]')
    expect(nameMatches).toHaveLength(1)
    expect(nameMatches[0].text()).toContain('KMJ-01')

    await filterInput.setValue('tidak-ada')
    await flushPromises()
    expect(wrapper.findAll('[data-testid="media-info-product-row"]')).toHaveLength(0)
    expect(wrapper.find('[data-testid="media-info-attached-empty"]').exists()).toBe(true)

    await wrapper.find('[data-testid="media-info-attached-filter-clear"]').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('[data-testid="media-info-product-row"]')).toHaveLength(2)

    // Filter resets when modal closes and reopens
    await filterInput.setValue('cln-02')
    await wrapper.setProps({ show: false })
    await flushPromises()
    await wrapper.setProps({ show: true })
    await flushPromises()
    expect((wrapper.find('[data-testid="media-info-attached-filter"]').element as HTMLInputElement).value).toBe('')
    expect(wrapper.findAll('[data-testid="media-info-product-row"]')).toHaveLength(2)
  })
})
