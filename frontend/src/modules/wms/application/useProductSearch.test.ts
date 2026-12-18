import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, ref } from 'vue'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { VueQueryPlugin, QueryClient } from '@tanstack/vue-query'
import { useProductSearch } from './useProductSearch'
import { productApi } from '@/modules/master_data/infrastructure/product.api'
import type { Product } from '@/modules/master_data/domain/product.entity'

vi.mock('@/modules/master_data/infrastructure/product.api', () => ({
  productApi: {
    searchProducts: vi.fn()
  }
}))

describe('useProductSearch', () => {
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
  })

  it('passes camelCase locationId and inStockOnly to productApi.searchProducts and retains current_stock', async () => {
    const apiResults: Product[] = [
      { id: 564, sku: 'PP0000564', name: '200M-10F', price: 96600, current_stock: 25 }
    ]
    vi.mocked(productApi.searchProducts).mockResolvedValueOnce(apiResults)

    const locationId = ref<number | null>(7)
    const inStockOnly = ref<boolean>(true)
    let searchApi!: ReturnType<typeof useProductSearch>

    const Harness = defineComponent({
      setup() {
        searchApi = useProductSearch({ locationId, inStockOnly })
        return {}
      },
      template: '<div />'
    })

    mountedWrappers.push(
      mount(Harness, {
        global: {
          plugins: [[VueQueryPlugin, { queryClient }]]
        }
      })
    )

    await searchApi.performSearch('200M-10F')
    await vi.advanceTimersByTimeAsync(350)
    await flushPromises()

    expect(productApi.searchProducts).toHaveBeenCalledWith({
      q: '200M-10F',
      locationId: 7,
      page: 1,
      limit: 20,
      inStockOnly: true,
      excludeMediaId: null
    })
    expect(searchApi.results.value).toHaveLength(1)
    expect(searchApi.results.value[0].current_stock).toBe(25)
  })
})
