import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockOnValue = vi.fn()
const mockOff = vi.fn()
const mockDbRef = vi.fn((_db, path) => ({ path }))

vi.mock('firebase/database', () => ({
  ref: (...args: any[]) => mockDbRef(...args),
  onValue: (...args: any[]) => mockOnValue(...args),
  off: (...args: any[]) => mockOff(...args)
}))

vi.mock('@/core/infrastructure/firebase', () => ({
  firebaseDb: {}
}))

import { useFirebaseListener } from './useFirebaseListener'

describe('useFirebaseListener', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('ignores stale initial snapshots (>15s old), delivers fresh signals, and logs subscription errors', () => {
    const callbacks: Record<string, { next: Function; err: Function }> = {}
    mockOnValue.mockImplementation((targetRef, nextCb, errCb) => {
      callbacks[targetRef.path] = { next: nextCb, err: errCb }
    })

    const onSignal = vi.fn()
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const listener = useFirebaseListener(42, ['BACKGROUND_JOBS'], onSignal)
    listener.startListening()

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
    warnSpy.mockRestore()
  })
})
