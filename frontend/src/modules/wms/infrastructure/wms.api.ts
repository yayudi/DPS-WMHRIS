import { http } from '@/core/infrastructure/http.client'
import { ApiError, type ApiResponse } from '@/core/domain/api.types'
import type { Product } from '../domain/product.entity'
import type { WmsFilterParams } from '../domain/wms.types'
import type { BatchExecuteResult } from '../domain/offline_scan.entity'
import type {
  ReplenishmentQueueQuery,
  ReplenishmentQueueResponse,
  ReplenishmentReconcilePayload,
  ReplenishmentReconcileResult,
  ReplenishmentTransferPayload,
  ReplenishmentTransferResult
} from '../domain/replenishment.entity'

export interface ExecutePickingPayload {
  transaction_id: number
  movement_id: number
  location_id: number
  qty_done: number
}

interface ProductPaginatedApiResponse extends ApiResponse<Product[]> {
  total?: number
}

function assertApiSuccess(
  response: Pick<ApiResponse<unknown>, 'success' | 'message' | 'error_code'>,
  fallbackKey: string
): void {
  if (!response.success) {
    throw new ApiError(response.message, fallbackKey, response.error_code)
  }
}

export const wmsApi = {
  /**
   * Fetches products with server-side filters, pagination, and search.
   */
  async fetchProducts(
    params: WmsFilterParams & Record<string, unknown>
  ): Promise<{ products: Product[]; total: number }> {
    try {
      const response = (await http.get<Product[]>('/products', { params })) as ProductPaginatedApiResponse
      assertApiSuccess(response, 'wms.dashboard.product_fetch_error')
      if (response.data && Array.isArray(response.data)) {
        return {
          products: response.data,
          total: response.total ?? 0
        }
      }
      return { products: [], total: 0 }
    } catch (error) {
      console.error('Failed to fetch products from API:', error)
      throw error
    }
  },

  /**
   * Executes real-time physical picking for a single movement item.
   */
  async executeTransaction(payload: ExecutePickingPayload): Promise<void> {
    const response = await http.post<unknown>('/wms/transactions/execute', payload)
    assertApiSuccess(response, 'wms.offline.picking_failed')
  },

  /**
   * Executes offline picking queue batch synchronization.
   */
  async batchExecuteTransactions(items: ExecutePickingPayload[]): Promise<BatchExecuteResult> {
    const response = await http.post<BatchExecuteResult>('/wms/transactions/batch-execute', { items })
    assertApiSuccess(response, 'wms.offline.sync_error')
    return response.data
  },

  /**
   * Fetches SKU-centric replenishment queue rows, tab counts, and filter facets.
   */
  async fetchReplenishmentQueue(params?: ReplenishmentQueueQuery): Promise<ReplenishmentQueueResponse> {
    const cleanParams: Record<string, string> = {}
    if (params?.tab) cleanParams.tab = params.tab
    if (params?.building) cleanParams.building = params.building
    if (params?.source_floor) cleanParams.source_floor = params.source_floor
    if (params?.search?.trim()) cleanParams.search = params.search.trim()

    const response = await http.get<ReplenishmentQueueResponse>('/wms/replenishment/queue', {
      params: cleanParams
    })
    assertApiSuccess(response, 'wms.replenishment.load_failed')
    return (
      response.data ?? {
        items: [],
        counts: { ready: 0, shortage: 0, anomaly: 0, blocked: 0, actionable_skus: 0, actionable_orders: 0 },
        target_buildings: [],
        source_floors: []
      }
    )
  },

  /**
   * Executes atomic STORAGE -> DISPLAY transfer and triggers FIFO/SLA auto-release.
   */
  async executeReplenishmentTransfer(
    payload: ReplenishmentTransferPayload
  ): Promise<ReplenishmentTransferResult> {
    const response = await http.post<ReplenishmentTransferResult>('/wms/replenishment/transfer', payload)
    assertApiSuccess(response, 'wms.replenishment.transfer_failed')
    return response.data
  },

  /**
   * Reconciles zero-deficit held orders whose display stock is already fulfillable.
   */
  async reconcileReplenishmentAnomalies(
    payload?: ReplenishmentReconcilePayload
  ): Promise<ReplenishmentReconcileResult> {
    const response = await http.post<ReplenishmentReconcileResult>(
      '/wms/replenishment/reconcile',
      payload ?? {}
    )
    assertApiSuccess(response, 'wms.replenishment.reconcile_failed')
    return response.data
  }
}
