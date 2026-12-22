import { ref } from 'vue'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { isRequestCanceled } from '@/core/infrastructure/http.client'
import { mediaApi, type MediaRequestConfig } from '../infrastructure/media.api'
import type { Media } from '../domain/media.entity'

export function useMedia() {
  const { t } = useI18n()
  const mediaList = ref<Media[]>([])
  const isLoading = ref(false)
  const error = ref<string | null>(null)

  const fetchMedia = async (params?: Record<string, any> | URLSearchParams, config?: MediaRequestConfig) => {
    isLoading.value = true
    error.value = null
    try {
      const response = await mediaApi.getMedia(params, config)
      if (Array.isArray(response)) {
        mediaList.value = response
      } else if (response && Array.isArray(response.data)) {
        mediaList.value = response.data
      } else {
        mediaList.value = []
      }
      return response
    } catch (err: any) {
      if (isRequestCanceled(err)) {
        throw err
      }
      error.value = err.message || t('media.fetch_error')
      mediaList.value = []
      throw err
    } finally {
      isLoading.value = false
    }
  }

  const deleteMedia = async (id: number | string) => {
    isLoading.value = true
    error.value = null
    try {
      await mediaApi.deleteMedia(id)
      mediaList.value = mediaList.value.filter(m => m.id !== id)
    } catch (err: any) {
      error.value = err.message || t('media.delete_error')
      throw err
    } finally {
      isLoading.value = false
    }
  }

  return {
    mediaList,
    isLoading,
    error,
    fetchMedia,
    deleteMedia
  }
}
