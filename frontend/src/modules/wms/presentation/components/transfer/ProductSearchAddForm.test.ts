import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { nextTick, ref } from 'vue'
import { VueQueryPlugin, QueryClient } from '@tanstack/vue-query'
import ProductSearchAddForm from './ProductSearchAddForm.vue'
import { productApi } from '@/modules/master_data/infrastructure/product.api'
import type { Product } from '@/modules/master_data/domain/product.entity'

const { mockToast } = vi.hoisted(() => ({
  mockToast: vi.fn()
}))

vi.mock('@/core/presentation/composables/useToast', () => ({
  useToast: () => ({ toast: mockToast })
}))

vi.mock('@floating-ui/vue', () => ({
  useFloating: () => ({ floatingStyles: ref({}) }),
  autoUpdate: vi.fn(),
  offset: vi.fn(),
  flip: vi.fn(),
  shift: vi.fn(),
  size: vi.fn()
}))

vi.mock('@/modules/master_data/infrastructure/product.api', () => ({
  productApi: {
    searchProducts: vi.fn()
  }
}))

describe('ProductSearchAddForm.vue', () => {
  let queryClient: QueryClient
  const mountedWrappers: VueWrapper[] = []

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false }
      }
    })
  })

  afterEach(() => {
    while (mountedWrappers.length > 0) {
      mountedWrappers.pop()?.unmount()
    }
    vi.useRealTimers()
    queryClient.clear()
    document.body.innerHTML = ''
  })

  const mountForm = (searchLocationId: number | string | null = 7) => {
    const wrapper = mount(ProductSearchAddForm, {
      props: {
        activeTab: 'TRANSFER',
        searchLocationId
      },
      attachTo: document.body,
      global: {
        plugins: [[VueQueryPlugin, { queryClient }]],
        stubs: {
          FontAwesomeIcon: true,
          'font-awesome-icon': true,
          ScannerToggle: {
            template: '<div data-testid="scanner-toggle-stub" />'
          },
          BaseQrScanner: {
            emits: ['detect'],
            template: '<button data-testid="qr-detect-stub" @click="$emit(\'detect\', \'PP0000564\')" />'
          }
        }
      }
    })
    mountedWrappers.push(wrapper)
    return wrapper
  }

  it('requests location-scoped stock via locationId and renders current_stock on selection', async () => {
    const mockProduct: Product = {
      id: 564,
      sku: 'PP0000564',
      name: '200M-10F',
      price: 96600,
      is_package: false,
      current_stock: 42
    }
    vi.mocked(productApi.searchProducts).mockResolvedValueOnce([mockProduct])

    const wrapper = mountForm(7)
    const searchInput = wrapper.find('input[type="text"]')
    await searchInput.setValue('200M-10F')
    await vi.advanceTimersByTimeAsync(350)
    await flushPromises()
    await nextTick()

    expect(productApi.searchProducts).toHaveBeenCalledWith({
      q: '200M-10F',
      locationId: 7,
      page: 1,
      limit: 20,
      inStockOnly: false,
      excludeMediaId: null
    })

    const dropdownItem = document.body.querySelector('[data-testid="product-search-dropdown"] li') as HTMLElement | null
    expect(dropdownItem).not.toBeNull()
    expect(dropdownItem?.textContent).toContain('42')

    dropdownItem!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
    await nextTick()

    expect(wrapper.text()).toContain('42')
  })

  it('forwards camelCase locationId when scanning via camera QR modal', async () => {
    const mockProduct: Product = {
      id: 564,
      sku: 'PP0000564',
      name: '200M-10F',
      price: 96600,
      current_stock: 12
    }
    vi.mocked(productApi.searchProducts).mockResolvedValueOnce([mockProduct])

    const wrapper = mountForm(9)
    const cameraBtn = wrapper.find('button[type="button"]')
    await cameraBtn.trigger('click')
    await nextTick()

    const qrBtn = document.body.querySelector('[data-testid="qr-detect-stub"]') as HTMLButtonElement | null
    expect(qrBtn).not.toBeNull()
    qrBtn!.click()
    await flushPromises()

    expect(productApi.searchProducts).toHaveBeenCalledWith({
      q: 'PP0000564',
      locationId: 9,
      page: 1,
      limit: 1
    })
    expect(wrapper.emitted('add-product')).toEqual([[{ product: mockProduct, quantity: 1 }]])
  })
})
