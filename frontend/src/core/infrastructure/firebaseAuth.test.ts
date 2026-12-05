import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockSignInWithCustomToken = vi.fn()
const mockHttpPost = vi.fn()
const mockSignOutFirebase = vi.fn()
const mockGetFirebaseAuth = vi.fn()

let mockGeneration = 0

vi.mock('firebase/auth', () => ({
  signInWithCustomToken: (...args: unknown[]) => mockSignInWithCustomToken(...args)
}))

vi.mock('@/core/infrastructure/http.client', () => ({
  http: {
    post: (...args: unknown[]) => mockHttpPost(...args)
  }
}))

vi.mock('@/core/infrastructure/firebase', () => ({
  getFirebaseAuth: () => mockGetFirebaseAuth(),
  getAuthGeneration: () => mockGeneration,
  signOutFirebase: (...args: unknown[]) => mockSignOutFirebase(...args)
}))

import { ensureFirebaseAuth, _resetFirebaseAuthStateForTests } from './firebaseAuth'

describe('firebaseAuth', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    _resetFirebaseAuthStateForTests()
    mockGeneration = 0
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns true immediately without hitting backend when Firebase user already matches uid', async () => {
    mockGetFirebaseAuth.mockReturnValue({
      currentUser: { uid: '42' },
      authStateReady: vi.fn().mockResolvedValue(undefined)
    })

    const result = await ensureFirebaseAuth(42)

    expect(result).toBe(true)
    expect(mockHttpPost).not.toHaveBeenCalled()
    expect(mockSignInWithCustomToken).not.toHaveBeenCalled()
  })

  it('exchanges backend custom token and signs into Firebase Auth', async () => {
    const authObj = {
      currentUser: null as { uid: string } | null,
      authStateReady: vi.fn().mockResolvedValue(undefined)
    }
    mockGetFirebaseAuth.mockReturnValue(authObj)
    mockHttpPost.mockResolvedValue({ success: true, data: { token: 'custom-jwt' } })
    mockSignInWithCustomToken.mockImplementation(async () => {
      authObj.currentUser = { uid: '2147483651' }
    })

    const result = await ensureFirebaseAuth('2147483651')

    expect(result).toBe(true)
    expect(mockHttpPost).toHaveBeenCalledWith('/auth/firebase-token', undefined, {
      silentErrorToast: true
    })
    expect(mockSignInWithCustomToken).toHaveBeenCalledWith(authObj, 'custom-jwt')
  })

  it('deduplicates concurrent calls into a single /auth/firebase-token request', async () => {
    const authObj = {
      currentUser: null,
      authStateReady: vi.fn().mockResolvedValue(undefined)
    }
    mockGetFirebaseAuth.mockReturnValue(authObj)

    let resolvePost: (val: unknown) => void = () => {}
    mockHttpPost.mockImplementation(
      () =>
        new Promise(resolve => {
          resolvePost = resolve
        })
    )
    mockSignInWithCustomToken.mockResolvedValue(undefined)

    const p1 = ensureFirebaseAuth(42)
    const p2 = ensureFirebaseAuth(42)

    await vi.waitFor(() => {
      expect(mockHttpPost).toHaveBeenCalledTimes(1)
    })

    resolvePost({ success: true, data: { token: 'shared-token' } })
    const [r1, r2] = await Promise.all([p1, p2])

    expect(r1).toBe(true)
    expect(r2).toBe(true)
    expect(mockHttpPost).toHaveBeenCalledTimes(1)
    expect(mockSignInWithCustomToken).toHaveBeenCalledTimes(1)
  })

  it('signs out previous mismatched Firebase user before signing in as new uid', async () => {
    const authObj = {
      currentUser: { uid: '10' },
      authStateReady: vi.fn().mockResolvedValue(undefined)
    }
    mockGetFirebaseAuth.mockReturnValue(authObj)
    mockSignOutFirebase.mockResolvedValue(undefined)
    mockHttpPost.mockResolvedValue({ success: true, data: { token: 'new-token' } })
    mockSignInWithCustomToken.mockResolvedValue(undefined)

    const result = await ensureFirebaseAuth(99)

    expect(result).toBe(true)
    expect(mockSignOutFirebase).toHaveBeenCalledWith({ preserveGeneration: true })
    expect(mockSignInWithCustomToken).toHaveBeenCalledWith(authObj, 'new-token')
  })

  it('applies a 30s cooldown after failure and resets after cooldown expires', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-04T10:00:00Z'))

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    mockGetFirebaseAuth.mockReturnValue({
      currentUser: null,
      authStateReady: vi.fn().mockResolvedValue(undefined)
    })
    mockHttpPost.mockRejectedValue(new Error('503 Service Unavailable'))

    const first = await ensureFirebaseAuth(42)
    expect(first).toBe(false)
    expect(mockHttpPost).toHaveBeenCalledTimes(1)

    // Within 30s cooldown -> skipped immediately
    vi.advanceTimersByTime(10_000)
    const second = await ensureFirebaseAuth(42)
    expect(second).toBe(false)
    expect(mockHttpPost).toHaveBeenCalledTimes(1)

    // Past 30s cooldown -> retries
    vi.advanceTimersByTime(25_000)
    mockHttpPost.mockResolvedValueOnce({ success: true, data: { token: 'recovered-token' } })
    mockSignInWithCustomToken.mockResolvedValueOnce(undefined)

    const third = await ensureFirebaseAuth(42)
    expect(third).toBe(true)
    expect(mockHttpPost).toHaveBeenCalledTimes(2)

    warnSpy.mockRestore()
  })

  it('aborts and signs out if logout increments generation mid-flight', async () => {
    const authObj = {
      currentUser: null,
      authStateReady: vi.fn().mockResolvedValue(undefined)
    }
    mockGetFirebaseAuth.mockReturnValue(authObj)

    let resolvePost: (val: unknown) => void = () => {}
    mockHttpPost.mockImplementation(
      () =>
        new Promise(resolve => {
          resolvePost = resolve
        })
    )
    mockSignInWithCustomToken.mockResolvedValue(undefined)
    mockSignOutFirebase.mockResolvedValue(undefined)

    const promise = ensureFirebaseAuth(42)
    await vi.waitFor(() => {
      expect(mockHttpPost).toHaveBeenCalledTimes(1)
    })

    // Simulate logout happening before token exchange completes
    mockGeneration += 1
    resolvePost({ success: true, data: { token: 'stale-token' } })

    const result = await promise
    expect(result).toBe(false)
    expect(mockSignInWithCustomToken).not.toHaveBeenCalled()
  })
})
