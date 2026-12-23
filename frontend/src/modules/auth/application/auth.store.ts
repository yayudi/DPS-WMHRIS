import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { authApi } from '../infrastructure/auth.api'
import type { AuthUser } from '../domain/user.entity'
import { triggerPwaUpdate, isPwaUpdateAvailable } from '@/core/presentation/composables/usePwaUpdate'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { useDownloadStore } from '@/core/presentation/stores/downloadStore'
import { useUploadStore } from '@/core/presentation/stores/uploadStore'
import { useMasterDataStore } from '@/modules/master_data/application/masterData.store'
import { queryClient } from '@/plugins/vueQuery'
import { signOutFirebase } from '@/core/infrastructure/firebase'

export interface LogoutOptions {
  skipServer?: boolean
}

export const useAuthStore = defineStore('auth', () => {
  // Coba muat user dari local storage saat inisialisasi
  const storedUser = localStorage.getItem('authUser')
  const user = ref<AuthUser | null>(storedUser ? JSON.parse(storedUser) : null)
  const isLoadingUser = ref(false)

  function setToken() {
    if (isPwaUpdateAvailable && triggerPwaUpdate) {
      triggerPwaUpdate(true)
    }
  }

  function setUser(newUser: AuthUser | null) {
    user.value = newUser
    if (newUser) {
      localStorage.setItem('authUser', JSON.stringify(newUser))
      if (newUser.preferences) {
        useLocaleStore().syncUserPreferences(newUser.preferences)
      }
    } else {
      localStorage.removeItem('authUser')
    }
  }

  function clearToken(): void {
    localStorage.removeItem('authUser')
    user.value = null
    useLocaleStore().resetPreferences()
    useDownloadStore().reset()
    useUploadStore().reset()
    useMasterDataStore().clearCache()
    queryClient.clear()
    void signOutFirebase()
  }

  async function logout(options?: LogoutOptions): Promise<void> {
    if (!options?.skipServer) {
      try {
        await authApi.logout()
      } catch {
        // Proceed with client-side session teardown even if server logout fails
      }
    }
    clearToken()
    if (isPwaUpdateAvailable && triggerPwaUpdate) {
      void triggerPwaUpdate(true)
    }
  }

  const isAuthenticated = computed(() => !!user.value)
  
  // Catatan: Walaupun role_id di backend dinamis, UI legacy mungkin masih mengandalkan ID hardcoded.
  // Pengecekan idealnya menggunakan hasPermission.
  const isAdmin = computed(() => user.value?.role_id === 1)
  const isSales = computed(() => user.value?.role_id === 2)
  const isGudang = computed(() => user.value?.role_id === 3)
  
  const username = computed(() => user.value?.username)

  const canViewPrices = computed(() => hasPermission('product_price.view'))

  const hasPermission = (permissionName: string) => {
    if (isAdmin.value) return true
    if (!user.value || !Array.isArray(user.value.permissions)) return false
    return user.value.permissions.includes(permissionName)
  }

  async function fetchUser() {
    isLoadingUser.value = true
    try {
      const response = await authApi.getProfile()
      // API mereturn ApiResponse<AuthUser> dimana objek user ada di dalam properti 'data'
      if (response.success && response.data) {
        setUser(response.data)
      } else {
        clearToken()
      }
    } catch (error) {
      console.error(error)
      clearToken() 
    } finally {
      isLoadingUser.value = false
    }
  }

  function updateUserNickname(newNickname: string) {
    if (user.value) {
      const updatedUser = { ...user.value, nickname: newNickname }
      setUser(updatedUser)
    }
  }

  return {
    user,
    isLoadingUser,
    setToken,
    setUser,
    clearToken,
    logout,
    isAuthenticated,
    username,
    isAdmin,
    isSales,
    isGudang,
    fetchUser,
    canViewPrices,
    updateUserNickname,
    hasPermission
  }
})
