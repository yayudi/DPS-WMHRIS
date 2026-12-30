import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockAuthStore = { token: 'secret-jwt-token' }

vi.mock('@/stores/auth.js', () => ({
  useAuthStore: () => mockAuthStore,
}))

vi.mock('@/api/axios', () => ({
  default: { defaults: { baseURL: 'https://api.example.com/api' } },
}))

describe('useImageUrl', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.unstubAllEnvs()
    mockAuthStore.token = 'secret-jwt-token'
  })

  it('stripTokenParam removes only the token query parameter', async () => {
    const { stripTokenParam } = await import('@/composables/useImageUrl.js')

    expect(stripTokenParam('https://cdn.example.com/main/a.webp?token=abc&v=1')).toBe(
      'https://cdn.example.com/main/a.webp?v=1'
    )
    expect(stripTokenParam('https://cdn.example.com/main/a.webp?token=abc')).toBe(
      'https://cdn.example.com/main/a.webp'
    )
    expect(stripTokenParam('/uploads/main/a.webp?token=abc&size=sm')).toBe(
      '/uploads/main/a.webp?size=sm'
    )
    expect(stripTokenParam('/uploads/main/a.webp?token=abc')).toBe('/uploads/main/a.webp')
    expect(stripTokenParam('')).toBe('')
  })

  it('resolveUrl omits token when includeToken is false', async () => {
    vi.stubEnv('VITE_API_MEDIA_URL', '')
    const { resolveUrl } = await import('@/composables/useImageUrl.js')

    expect(resolveUrl('main/a.webp')).toBe('https://api.example.com/uploads/main/a.webp?token=secret-jwt-token')
    expect(resolveUrl('main/a.webp', { includeToken: false })).toBe('https://api.example.com/uploads/main/a.webp')
  })

  it('resolveUrl never appends token when VITE_API_MEDIA_URL CDN is configured', async () => {
    vi.stubEnv('VITE_API_MEDIA_URL', 'https://r2.example.com')
    const { resolveUrl } = await import('@/composables/useImageUrl.js')

    expect(resolveUrl('main/a.webp')).toBe('https://r2.example.com/main/a.webp')
  })
})
