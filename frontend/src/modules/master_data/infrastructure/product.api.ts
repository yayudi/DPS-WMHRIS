import { http } from '@/core/infrastructure/http.client'
import type { Product, ProductSearchFilter } from '../domain/product.entity'
import { packageApi } from './package.api'

export interface ProductSearchPaginatedResult {
  data: Product[]
  nextCursor?: number | null
}

export type ProductSearchResponse = Product[] | ProductSearchPaginatedResult

export const productApi = {
  /**
   * Mengambil produk dengan parameter paginasi & filter kompleks
   */
  async getProducts(params: Record<string, any>): Promise<any> {
    const response = await http.get('/products', { params })
    return response
  },

  async createProduct(payload: any): Promise<any> {
    const response = await http.post('/products', payload)
    return response.data
  },

  /**
   * Mencari produk berdasarkan nama/SKU.
   */
  async searchProducts(filter: ProductSearchFilter): Promise<ProductSearchResponse> {
    const params: Record<string, string | number | boolean> = {
      q: filter.q ?? '',
      page: filter.page || 1,
      limit: filter.limit || 20
    }
    if (filter.locationId) params.locationId = filter.locationId
    if (filter.inStockOnly) params.inStockOnly = true
    if (filter.excludeMediaId) params.excludeMediaId = filter.excludeMediaId

    const response = await http.get<ProductSearchResponse>('/products/search', { params })
    if (Array.isArray(response)) {
      return response
    }
    if (response && 'nextCursor' in response && Array.isArray(response.data)) {
      return response as unknown as ProductSearchPaginatedResult
    }
    return response.data ?? (response as unknown as ProductSearchResponse)
  },

  async updateProduct(id: number | string, payload: any): Promise<any> {
    const response = await http.put(`/products/${id}`, payload)
    return response.data
  },

  async deleteProduct(id: number | string): Promise<any> {
    const response = await http.delete(`/products/${id}`)
    return response.data
  },

  async bulkAction(actionType: 'archive' | 'restore', ids: (number | string)[]): Promise<any> {
    const response = await http.post(`/products/batch/${actionType}`, { ids })
    return response.data
  },

  /**
   * Request asynchronous export job untuk produk ke background worker.
   */
  exportProducts(params: Record<string, any>): Promise<any> {
    return http.get('/products/export', { params })
  },

  /**
   * @deprecated Pindah ke packageApi.exportPackages
   */
  exportPackages(params: Record<string, any>): Promise<any> {
    return packageApi.exportPackages(params)
  },

  /**
   * @deprecated Pindah ke packageApi.uploadPackageUpdate
   */
  uploadPackageUpdate(formData: FormData): Promise<any> {
    return packageApi.uploadPackageUpdate(formData)
  },

  /**
   * Mengambil detail produk LENGKAP berdasarkan ID.
   */
  async fetchProductById(id: number | string): Promise<any> {
    const response = await http.get(`/products/${id}`)
    return response.data
  },

  /**
   * Menghubungkan media asset ke produk.
   */
  async linkMedia(productId: number | string, payload: { mediaId?: number; mediaIds?: number[]; isPrimary?: boolean }): Promise<any> {
    return http.post(`/products/${productId}/link-media`, payload)
  },

  /**
   * Menghapus gambar produk (relasi pivot).
   */
  async deleteProductImage(productId: number | string, imageId: number | string): Promise<any> {
    return http.delete(`/products/${productId}/images/${imageId}`)
  },

  /**
   * Menjadikan gambar produk sebagai gambar utama.
   */
  async setPrimaryImage(productId: number | string, imageId: number | string): Promise<any> {
    return http.put(`/products/${productId}/images/${imageId}/primary`)
  },

  /**
   * Mengambil riwayat audit log produk.
   */
  async fetchProductHistory(productId: number | string): Promise<any> {
    const response = await http.get(`/products/${productId}/history`)
    return response.data
  },

  /**
   * Mengambil daftar produk untuk dropdown admin inbound.
   */
  async fetchAllProductsAdminList(): Promise<any> {
    const response = await http.get('/products/admin-list')
    return response.data
  },

  /**
   * Mengambil detail stok (per lokasi) untuk satu produk.
   */
  async fetchProductStockDetails(productId: number | string): Promise<any> {
    const response = await http.get(`/products/${productId}/stock-details`)
    return response.data
  },

  /**
   * Mengambil sampel SKU/Produk yang ada di lokasi tertentu.
   */
  async fetchStockSampleForLocation(locationId: number | string): Promise<any> {
    const response = await http.get(`/locations/${locationId}/stock-sample`)
    return response.data
  },

  /**
   * Upload file untuk pembaruan harga produk secara massal.
   */
  uploadPriceUpdate(formData: FormData): Promise<any> {
    return http.upload('/products/batch/product-update', formData)
  },

  /**
   * Mengambil waktu terakhir harga produk diubah.
   */
  async fetchProductLastPriceUpdate(productId: number | string): Promise<string | null> {
    const response = await http.get(`/products/${productId}/last-price-update`)
    return response.data?.last_price_update || null
  }
}
