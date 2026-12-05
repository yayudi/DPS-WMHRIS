import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockOnValue = vi.fn()
const mockOff = vi.fn()
const mockDbRef = vi.fn((_db: unknown, path: string) => ({ path }))
const mockEnsureFirebaseAuth = vi.fn()

vi.mock('firebase/database', () => ({
  ref: (db: unknown, path: string) => mockDbRef(db, path),
  onValue: (...args: unknown[]) => mockOnValue(...args),
  off: (...args: unknown[]) => mockOff(...args)
}))

vi.mock('@/core/infrastructure/firebase', () => ({
  firebaseDb: {}
}))

vi.mock('@/core/infrastructure/firebaseAuth', () => ({
  ensureFirebaseAuth: (...args: unknown[]) => mockEnsureFirebaseAuth(...args)
}))

import { useFirebaseListener, type FirebaseSignalPayload } from './useFirebaseListener'

describe('useFirebaseListener', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockEnsureFirebaseAuth.mockResolvedValue(true)
  })

  it('authenticates first, ignores stale initial snapshots (>15s old), delivers fresh signals, and logs subscription errors', async () => {
    const callbacks: Record<string, { next: (snap: { val: () => FirebaseSignalPayload | null }) => void; err: (e: Error) => void }> = {}
    mockOnValue.mockImplementation((targetRef: { path: string }, nextCb, errCb) => {
      callbacks[targetRef.path] = { next: nextCb, err: errCb }
    })

    const onSignal = vi.fn()
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const listener = useFirebaseListener(42, ['BACKGROUND_JOBS'], onSignal)
    await listener.startListening()

    expect(mockEnsureFirebaseAuth).toHaveBeenCalledWith('42')
    expect(listener.isListening.value).toBe(true)

    const permChannel = callbacks['signals/permissions/BACKGROUND_JOBS']
    expect(permChannel).toBeDefined()

    // Stale historical snapshot (>15s before mount) must be ignored
    permChannel.next({
      val: () => ({ action: 'EXPORT_COMPLETED', last_updated: Date.now() - 60000 })
    })
    expect(onSignal).not.toHaveBeenCalled()

    // Fresh signal triggers callback
    const freshPayload = { action: 'JOB_PROGRESS', last_updated: Date.now() + 100 }
    permChannel.next({ val: () => freshPayload })
    expect(onSignal).toHaveBeenCalledTimes(1)
    expect(onSignal).toHaveBeenCalledWith(freshPayload)

    // RTDB error callback logs warning rather than throwing silently
    permChannel.err(new Error('PERMISSION_DENIED'))
    expect(warnSpy).toHaveBeenCalled()

    listener.stopListening()
    expect(mockOff).toHaveBeenCalledTimes(2)
    expect(listener.isListening.value).toBe(false)
    warnSpy.mockRestore()
  })

  it('does not attach RTDB listeners when Firebase Auth fails', async () => {
    mockEnsureFirebaseAuth.mockResolvedValue(false)
    const onSignal = vi.fn()

    const listener = useFirebaseListener(42, ['MASTER_DATA'], onSignal)
    await listener.startListening()

    expect(mockEnsureFirebaseAuth).toHaveBeenCalledWith('42')
    expect(mockOnValue).not.toHaveBeenCalled()
    expect(listener.isListening.value).toBe(false)
  })

  it('cancels subscription if stopListening is called while Firebase Auth is still resolving', async () => {
    let resolveAuth: (ok: boolean) => void = () => {}
    mockEnsureFirebaseAuth.mockImplementation(
      () =>
        new Promise<boolean>(resolve => {
          resolveAuth = resolve
        })
    )

    const listener = useFirebaseListener(42, ['MASTER_DATA'], vi.fn())
    const startPromise = listener.startListening()

    listener.stopListening()
    resolveAuth(true)
    await startPromise

    expect(mockOnValue).not.toHaveBeenCalled()
    expect(listener.isListening.value).toBe(false)
  })
})
