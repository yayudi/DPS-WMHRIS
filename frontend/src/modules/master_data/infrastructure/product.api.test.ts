import { describe, it, expect, vi, beforeEach } from 'vitest'
import { productApi } from './product.api'
import { http } from '@/core/infrastructure/http.client'
import type { ApiResponse } from '@/core/domain/api.types'
import type { Product } from '../domain/product.entity'

vi.mock('@/core/infrastructure/http.client', () => ({
  http: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
    blob: vi.fn(),
    upload: vi.fn()
  }
}))

describe('productApi.searchProducts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('forwards camelCase locationId, inStockOnly, and excludeMediaId query params and preserves current_stock', async () => {
    const mockProducts: Product[] = [
      { id: 564, sku: 'PP0000564', name: '200M-10F', price: 96600, current_stock: 18, total_stock: 30 }
    ]
    vi.mocked(http.get).mockResolvedValueOnce(mockProducts as unknown as ApiResponse<Product[]>)

    const res = await productApi.searchProducts({
      q: '200M-10F',
      locationId: 7,
      inStockOnly: true,
      excludeMediaId: 42,
      page: 2,
      limit: 10
    })

    expect(http.get).toHaveBeenCalledWith('/products/search', {
      params: {
        q: '200M-10F',
        page: 2,
        limit: 10,
        locationId: 7,
        inStockOnly: true,
        excludeMediaId: 42
      }
    })
    expect(res).toEqual(mockProducts)
  })

  it('omits unset optional filters and unwraps ApiResponse payloads', async () => {
    const wrapped: ApiResponse<Product[]> = {
      success: true,
      message: 'OK',
      data: [{ id: 1, sku: 'SKU-1', name: 'Item 1' }]
    }
    vi.mocked(http.get).mockResolvedValueOnce(wrapped)

    const res = await productApi.searchProducts({
      q: 'SKU-1',
      locationId: null,
      inStockOnly: false,
      excludeMediaId: null
    })

    expect(http.get).toHaveBeenCalledWith('/products/search', {
      params: {
        q: 'SKU-1',
        page: 1,
        limit: 20
      }
    })
    expect(res).toEqual(wrapped.data)
  })

  it('preserves paginated search payloads with nextCursor', async () => {
    const paginated = {
      data: [{ id: 1, sku: 'SKU-1', name: 'Item 1', current_stock: 5 }],
      nextCursor: 2
    }
    vi.mocked(http.get).mockResolvedValueOnce(paginated as unknown as ApiResponse<typeof paginated>)

    const res = await productApi.searchProducts({ q: 'SKU', locationId: 3 })

    expect(res).toEqual(paginated)
  })
})
