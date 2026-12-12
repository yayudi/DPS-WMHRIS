import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import { VueQueryPlugin, QueryClient } from '@tanstack/vue-query'
import { ref } from 'vue'
import MediaInfoModal from './MediaInfoModal.vue'
import { mediaApi } from '@/modules/master_data/infrastructure/media.api'
import { productApi } from '@/modules/master_data/infrastructure/product.api'

const { mockToast, mockSwalConfirm } = vi.hoisted(() => ({
  mockToast: vi.fn(),
  mockSwalConfirm: vi.fn()
}))

vi.mock('@/core/presentation/composables/useToast', () => ({
  useToast: () => ({ toast: mockToast })
}))

vi.mock('@/core/presentation/composables/useSweetAlert', () => ({
  swalConfirm: mockSwalConfirm
}))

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

vi.mock('@/modules/master_data/infrastructure/media.api', () => ({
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

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false }
      }
    })
    mockSwalConfirm.mockResolvedValue(true)
    vi.mocked(mediaApi.getMediaById).mockResolvedValue({
      id: 42,
      file_name: 'kemeja.webp',
      url: 'main/kemeja.webp',
      title: 'Foto Kemeja',
      status: 'COMPLETED',
      created_at: '2026-12-08T00:00:00Z',
      products: [
        { id: 101, sku: 'KMJ-01', name: 'Kemeja Hitam M', pivot_id: 11 }
      ]
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    queryClient.clear()
  })

  const mountModal = async (permissions: string[] = ['product_image.delete']) => {
    const wrapper = mount(MediaInfoModal, {
      props: {
        show: false,
        mediaId: 42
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
          }),
          [VueQueryPlugin, { queryClient }]
        ],
        stubs: {
          teleport: true,
          'font-awesome-icon': true
        }
      }
    })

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
})
