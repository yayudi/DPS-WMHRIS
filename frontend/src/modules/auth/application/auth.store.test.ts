import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import { useDownloadStore } from '@/core/presentation/stores/downloadStore'
import { useUploadStore } from '@/core/presentation/stores/uploadStore'
import { useMasterDataStore } from '@/modules/master_data/application/masterData.store'
import { queryClient } from '@/plugins/vueQuery'
import { http } from '@/core/infrastructure/http.client'
import type { AuthUser } from '../domain/user.entity'

const storage: Record<string, string> = {}
if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = {
    getItem: (key: string) => storage[key] || null,
    setItem: (key: string, val: string) => { storage[key] = String(val) },
    removeItem: (key: string) => { delete storage[key] },
    clear: () => { for (const k in storage) delete storage[k] },
    key: (i: number) => Object.keys(storage)[i] || null,
    length: 0
  } as any
}

// Mock http client
vi.mock('@/core/infrastructure/http.client', () => {
  const mockHttp = {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
    blob: vi.fn(),
    upload: vi.fn()
  }
  return {
    http: mockHttp
  }
})

describe('Auth Store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    vi.clearAllMocks()
  })

  it('Should set user and update localStorage', () => {
    const store = useAuthStore()
    const mockUser: AuthUser = { id: 1, username: 'tester', role_id: 1, permissions: [] }
    store.setUser(mockUser)

    expect(store.user).toEqual(mockUser)
    expect(JSON.parse(localStorage.getItem('authUser') || '{}')).toEqual(mockUser)
    expect(store.isAuthenticated).toBe(true)
    expect(store.isAdmin).toBe(true)
  })

  it('Should revoke server session and clear user, stores, and query cache on logout', async () => {
    const store = useAuthStore()
    const downloadStore = useDownloadStore()
    const uploadStore = useUploadStore()
    const masterDataStore = useMasterDataStore()

    const mockUser: AuthUser = { id: 1, username: 'tester', role_id: 1, permissions: [] }
    store.setUser(mockUser)
    downloadStore.jobs = [{ id: 1, status: 'PROCESSING' }]
    downloadStore.pendingCount = 1
    uploadStore.jobs = [{ id: 2, status: 'PENDING' }]
    uploadStore.pendingCount = 1
    masterDataStore.users = [{ id: 1, username: 'tester' }]
    queryClient.setQueryData(['sensitive-test'], { secret: true })

    vi.mocked(http.post).mockResolvedValueOnce({ success: true, message: 'OK', data: null })
    const clearQuerySpy = vi.spyOn(queryClient, 'clear')

    await store.logout()

    expect(http.post).toHaveBeenCalledWith('/auth/logout', undefined, { silentErrorToast: true })
    expect(store.user).toBeNull()
    expect(localStorage.getItem('authUser')).toBeNull()
    expect(store.isAuthenticated).toBe(false)
    expect(downloadStore.jobs).toEqual([])
    expect(downloadStore.pendingCount).toBe(0)
    expect(uploadStore.jobs).toEqual([])
    expect(uploadStore.pendingCount).toBe(0)
    expect(masterDataStore.users).toEqual([])
    expect(clearQuerySpy).toHaveBeenCalled()
    expect(queryClient.getQueryData(['sensitive-test'])).toBeUndefined()
  })

  it('Should still clear client session if server logout fails', async () => {
    const store = useAuthStore()
    store.setUser({ id: 1, username: 'tester', role_id: 1, permissions: [] })
    vi.mocked(http.post).mockRejectedValueOnce(new Error('Network down'))

    await store.logout()

    expect(store.user).toBeNull()
    expect(localStorage.getItem('authUser')).toBeNull()
  })

  it('Should skip server logout request when skipServer is true', async () => {
    const store = useAuthStore()
    store.setUser({ id: 1, username: 'tester', role_id: 1, permissions: [] })

    await store.logout({ skipServer: true })

    expect(http.post).not.toHaveBeenCalled()
    expect(store.user).toBeNull()
  })

  it('Should check permissions correctly', () => {
    const store = useAuthStore()

    // Admin has all permissions
    store.setUser({ id: 1, username: 'admin', role_id: 1, permissions: [] })
    expect(store.hasPermission('any-permission')).toBe(true)

    // Non-admin with specific permission
    store.setUser({ id: 2, username: 'user', role_id: 2, permissions: ['product_price.view'] })
    expect(store.hasPermission('product_price.view')).toBe(true)
    expect(store.hasPermission('delete-users')).toBe(false)
    expect(store.canViewPrices).toBe(true)
  })

  it('fetchUser updates user profile on success', async () => {
    const store = useAuthStore()
    const mockProfile: AuthUser = { id: 1, username: 'fetched-user', role_id: 2, permissions: [] }

    vi.mocked(http.get).mockResolvedValueOnce({
      success: true,
      message: 'OK',
      data: mockProfile
    })

    await store.fetchUser()

    expect(http.get).toHaveBeenCalledWith('/user/profile')
    expect(store.user).toEqual(mockProfile)
    expect(store.isLoadingUser).toBe(false)
  })

  it('fetchUser clears session on failure', async () => {
    const store = useAuthStore()
    store.setUser({ id: 1, username: 'invalid-user', role_id: 2, permissions: [] })

    vi.mocked(http.get).mockRejectedValueOnce(new Error('Network error'))

    await store.fetchUser()

    expect(store.user).toBeNull()
    expect(localStorage.getItem('authUser')).toBeNull()
    expect(store.isLoadingUser).toBe(false)
  })
})
