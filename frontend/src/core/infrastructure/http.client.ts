import axios, {
  type InternalAxiosRequestConfig,
  type AxiosResponse,
  type AxiosError,
  type AxiosRequestConfig
} from 'axios'
import { getActivePinia } from 'pinia'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import { useLoadingStore } from '@/core/presentation/stores/loadingStore'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import type { ApiResponse } from '../domain/api.types'

declare module 'axios' {
  export interface AxiosRequestConfig {
    silentErrorToast?: boolean
  }
  export interface InternalAxiosRequestConfig {
    silentErrorToast?: boolean
  }
}

const instance = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 30000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json'
  }
})

instance.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    if (getActivePinia()) {
      const loadingStore = useLoadingStore()
      loadingStore.startLoading()
    }

    // Attach current active locale for backend context
    const userLocale = typeof localStorage !== 'undefined' ? localStorage.getItem('user_locale') || 'id-ID' : 'id-ID'
    config.headers['X-User-Locale'] = userLocale
    config.headers['Accept-Language'] = userLocale

    if (config.data instanceof FormData || config.responseType === 'blob') {
      config.timeout = 80000
    }

    return config
  },
  (error: AxiosError) => {
    if (getActivePinia()) {
      const loadingStore = useLoadingStore()
      loadingStore.stopLoading()
    }
    return Promise.reject(error)
  }
)

function getTranslation(
  key: string,
  fallback: string,
  localeStore?: { currentLocale?: string; dictionary?: Record<string, string> } | null
): string {
  if (localeStore?.dictionary?.[key]) {
    return localeStore.dictionary[key]
  }
  const locale =
    localeStore?.currentLocale ||
    (typeof localStorage !== 'undefined' ? localStorage.getItem('user_locale') || 'id-ID' : 'id-ID')
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(`cached_dict_${locale}`) : null
    if (raw) {
      const dict = JSON.parse(raw)
      if (dict?.[key]) return dict[key]
    }
  } catch {
    // fallback to static baseline dictionary
  }
  const baseline = getBaselineDictionary(locale)
  if (baseline?.[key]) {
    return baseline[key]
  }
  return fallback
}

instance.interceptors.response.use(
  async (response: AxiosResponse) => {
    let localeStore: any = null
    if (getActivePinia()) {
      const loadingStore = useLoadingStore()
      loadingStore.stopLoading()
      try {
        const { useLocaleStore } = await import('@/core/presentation/stores/localeStore')
        localeStore = useLocaleStore()
      } catch {
        // ignore
      }
    }

    if (response.config.responseType !== 'blob' && response.data && typeof response.data === 'object') {
      if (response.data.success === false) {
        const message = response.data.message || getTranslation('common.operation_failed', 'Operasi gagal diproses oleh server.', localeStore)
        if (!response.config?.silentErrorToast) {
          const { toast } = await import('@/core/presentation/composables/useToast').then(m => m.useToast())
          toast(message, 'error')
        }
        return Promise.reject(new Error(message))
      }
    }

    return response
  },
  async (error: AxiosError<any>) => {
    let authStore: ReturnType<typeof useAuthStore> | null = null
    let localeStore: any = null
    if (getActivePinia()) {
      authStore = useAuthStore()
      const loadingStore = useLoadingStore()
      loadingStore.stopLoading()
      try {
        const { useLocaleStore } = await import('@/core/presentation/stores/localeStore')
        localeStore = useLocaleStore()
      } catch {
        // ignore
      }
    }
    if (axios.isCancel(error) || error.code === 'ERR_CANCELED') {
      return Promise.reject(error)
    }
    const { toast } = await import('@/core/presentation/composables/useToast').then(m => m.useToast())

    if (error.response) {
      const { status, data } = error.response
      const url = error.config?.url || ''

      if (status === 401 && !url.includes('/auth/login') && !url.includes('/auth/logout')) {
        if (authStore) {
          void authStore.logout({ skipServer: true })
        }
        if (!error.config?.silentErrorToast) {
          toast(getTranslation('errors.unauthorized', 'Sesi Anda telah habis, silakan login kembali.', localeStore), 'error')
        }
        setTimeout(() => {
          window.location.href = '/login'
        }, 2000)
      } else if (status === 403) {
        if (!error.config?.silentErrorToast) {
          const fallbackForbidden = getTranslation('errors.forbidden', 'Akses ditolak.', localeStore)
          toast(data?.message || fallbackForbidden, 'warning')
        }
      } else if (status >= 400 && status !== 401 && status !== 403) {
        if (!url.includes('/auth/login')) {
          const fallbackServer = getTranslation('errors.internal_server_error', 'Terjadi kesalahan pada server.', localeStore)
          let serverMessage = data?.message || fallbackServer
          if (data?.error_code === 'VALIDATION_ERROR' && data?.message) {
            serverMessage = serverMessage.replace(/(body\.|query\.|params\.)/g, '')
            data.message = serverMessage 
          }
          if (!error.config?.silentErrorToast) {
            toast(serverMessage, 'error')
          }
        }
      }
    } else {
      if (!error.config?.silentErrorToast) {
        toast(getTranslation('errors.network_error', 'Tidak dapat terhubung ke server (Network Error).', localeStore), 'error')
      }
    }

    return Promise.reject(error)
  }
)

/**
 * Returns true when an error originates from an intentionally aborted Axios/Fetch request.
 */
export function isRequestCanceled(error: unknown): boolean {
  if (axios.isCancel(error)) return true
  if (typeof error === 'object' && error !== null) {
    const err = error as { code?: string; name?: string }
    return err.code === 'ERR_CANCELED' || err.name === 'AbortError' || err.name === 'CanceledError'
  }
  return false
}

export const http = {
  get: <T = any>(url: string, config?: AxiosRequestConfig): Promise<ApiResponse<T>> =>
    instance.get(url, config).then(res => res.data),
  post: <T = any>(url: string, data?: any, config?: AxiosRequestConfig): Promise<ApiResponse<T>> =>
    instance.post(url, data, config).then(res => res.data),
  put: <T = any>(url: string, data?: any, config?: AxiosRequestConfig): Promise<ApiResponse<T>> =>
    instance.put(url, data, config).then(res => res.data),
  patch: <T = any>(url: string, data?: any, config?: AxiosRequestConfig): Promise<ApiResponse<T>> =>
    instance.patch(url, data, config).then(res => res.data),
  delete: <T = any>(url: string, config?: AxiosRequestConfig): Promise<ApiResponse<T>> =>
    instance.delete(url, config).then(res => res.data),
  blob: (url: string, config?: AxiosRequestConfig): Promise<Blob> =>
    instance.get(url, { ...config, responseType: 'blob' }).then(res => res.data),
  upload: <T = any>(url: string, formData: FormData, config?: AxiosRequestConfig): Promise<ApiResponse<T>> =>
    instance.post(url, formData, {
      ...config,
      headers: {
        ...(config?.headers || {}),
        'Content-Type': 'multipart/form-data'
      }
    }).then(res => res.data)
}

/**
 * Raw Axios instance internal HANYA untuk kebutuhan unit testing interceptor di http.client.test.ts.
 * JANGAN diimpor di modul aplikasi atau domain apapun.
 */
export const _rawInstanceForTestingOnly = instance
