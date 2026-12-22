import { http } from '@/core/infrastructure/http.client'
import type { ApiResponse } from '@/core/domain/api.types'
import type { Media } from '../domain/media.entity'

export interface PresignedUrlFileRequest {
  name: string
  type: string
  sizeBytes?: number
  thumbSizeBytes?: number
}

export interface PresignedUrlEntry {
  originalName: string
  main: string
  thumb: string
  mainKey: string
  thumbKey: string
}

export interface ConfirmUploadAssetPayload {
  title: string
  tags: string[]
  hash: string
  sizeBytes: number
  width: number
  height: number
  mainPath: string
  thumbnailPath: string
}

export interface ConfirmUploadPayload {
  assets: ConfirmUploadAssetPayload[]
  products: number[] | number
}

export interface MediaUploadRequestConfig {
  silentErrorToast?: boolean
}

export interface ConfirmUploadItem {
  id: number
  originalName: string
  status: string
}

export interface MediaRequestConfig {
  signal?: AbortSignal
  silentErrorToast?: boolean
}

export const mediaApi = {
  /**
   * Mengambil daftar media (dengan pagination & filter)
   */
  async getMedia(
    params?: Record<string, unknown> | URLSearchParams,
    config?: MediaRequestConfig
  ): Promise<ApiResponse<Media[]>> {
    return http.get<Media[]>('/media', { ...config, params })
  },

  /**
   * Mengambil detail media berdasarkan ID
   */
  async getMediaById(id: number | string): Promise<Media> {
    const response = await http.get<Media>(`/media/${id}`)
    return response.data
  },

  /**
   * Menghapus media
   */
  async deleteMedia(id: number | string): Promise<unknown> {
    const response = await http.delete<unknown>(`/media/${id}`)
    return response.data
  },

  /**
   * Memperbarui tags dari media
   */
  async updateMediaTags(id: number | string, tags: string[]): Promise<ApiResponse<unknown>> {
    return http.put<unknown>(`/media/${id}/tags`, { tags })
  },

  /**
   * Memperbarui judul dari media
   */
  async updateMediaTitle(id: number | string, title: string): Promise<ApiResponse<unknown>> {
    return http.put<unknown>(`/media/${id}/title`, { title })
  },

  /**
   * Mengecek hash SHA-256 yang sudah terdaftar sebelum upload ke R2
   */
  async checkHashes(hashes: string[], config?: MediaUploadRequestConfig): Promise<Record<string, number>> {
    const response = await http.post<Record<string, number>>('/media/check-hashes', { hashes }, config)
    return response.data || {}
  },

  /**
   * Mendapatkan presigned URL untuk upload ke R2
   */
  async getPresignedUrl(
    files: PresignedUrlFileRequest[],
    config?: MediaUploadRequestConfig
  ): Promise<PresignedUrlEntry[]> {
    const response = await http.post<PresignedUrlEntry[]>('/media/presigned-url', { files }, config)
    return response.data
  },

  /**
   * Konfirmasi ke backend bahwa upload selesai
   */
  async confirmUpload(
    payload: ConfirmUploadPayload,
    config?: MediaUploadRequestConfig
  ): Promise<ConfirmUploadItem[]> {
    const response = await http.post<ConfirmUploadItem[]>('/media/confirm', payload, config)
    return response.data
  }
}
