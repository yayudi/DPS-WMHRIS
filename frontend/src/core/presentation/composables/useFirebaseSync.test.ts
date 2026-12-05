import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref, defineComponent, nextTick } from 'vue'
import { createTestingPinia } from '@pinia/testing'
import { useFirebaseSync } from '@/core/presentation/composables/useFirebaseSync'
import { useFirebaseListener, type FirebaseSignalPayload } from '@/core/presentation/composables/useFirebaseListener'
import { useAuthStore } from '@/modules/auth/application/auth.store'

vi.mock('@/core/presentation/composables/useFirebaseListener', () => ({
  useFirebaseListener: vi.fn()
}))

describe('useFirebaseSync composable', () => {
  let mockStartListening: ReturnType<typeof vi.fn<() => Promise<void>>>
  let mockStopListening: ReturnType<typeof vi.fn<() => void>>

  beforeEach(() => {
    vi.clearAllMocks()
    mockStartListening = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
    mockStopListening = vi.fn<() => void>()

    vi.mocked(useFirebaseListener).mockReturnValue({
      isListening: ref(false),
      startListening: mockStartListening,
      stopListening: mockStopListening
    })
  })

  const mountHelper = (setupFn: () => void, initialAuthState: { user: { id: number } | null } = { user: { id: 1 } }) => {
    const TestComponent = defineComponent({
      template: '<div></div>',
      setup() {
        setupFn()
        return {}
      }
    })

    return mount(TestComponent, {
      global: {
        plugins: [
          createTestingPinia({
            createSpy: vi.fn,
            initialState: {
              auth: initialAuthState
            }
          })
        ]
      }
    })
  }

  it('sets up listener on mount and cleans up on unmount', () => {
    const mockCallback = vi.fn()

    const wrapper = mountHelper(() => {
      useFirebaseSync('TEST_PERM', 'TEST_ACTION', mockCallback)
    })

    expect(useFirebaseListener).toHaveBeenCalledWith(1, ['TEST_PERM'], expect.any(Function))
    expect(mockStartListening).toHaveBeenCalled()

    wrapper.unmount()
    expect(mockStopListening).toHaveBeenCalled()
  })

  it('handles array of permissions and actions, firing callback appropriately', () => {
    const mockCallback = vi.fn()
    let fireEvent: (data: FirebaseSignalPayload) => void = () => {}

    vi.mocked(useFirebaseListener).mockImplementation((_userId, _perms, cb) => {
      fireEvent = cb
      return {
        isListening: ref(true),
        startListening: mockStartListening,
        stopListening: mockStopListening
      }
    })

    mountHelper(() => {
      useFirebaseSync(['PERM1', 'PERM2'], ['ACTION_A', 'ACTION_B'], mockCallback)
    })

    expect(useFirebaseListener).toHaveBeenCalledWith(1, ['PERM1', 'PERM2'], expect.any(Function))

    // Valid action
    fireEvent({ action: 'ACTION_A', data: 123 })
    expect(mockCallback).toHaveBeenCalledWith({ action: 'ACTION_A', data: 123 })

    // Another valid action
    fireEvent({ action: 'ACTION_B', data: 456 })
    expect(mockCallback).toHaveBeenCalledWith({ action: 'ACTION_B', data: 456 })

    // Invalid action (should be ignored)
    fireEvent({ action: 'ACTION_C', data: 789 })
    expect(mockCallback).toHaveBeenCalledTimes(2)
  })

  it('triggers callback for all actions if actionNames is null', () => {
    const mockCallback = vi.fn()
    let fireEvent: (data: FirebaseSignalPayload) => void = () => {}

    vi.mocked(useFirebaseListener).mockImplementation((_userId, _perms, cb) => {
      fireEvent = cb
      return {
        isListening: ref(true),
        startListening: mockStartListening,
        stopListening: mockStopListening
      }
    })

    mountHelper(() => {
      useFirebaseSync('PERM', null, mockCallback)
    })

    fireEvent({ action: 'ANY_RANDOM_ACTION', payload: 'test' })
    expect(mockCallback).toHaveBeenCalledWith({ action: 'ANY_RANDOM_ACTION', payload: 'test' })
  })

  it('does not create a guest listener when user is null', () => {
    mountHelper(
      () => {
        useFirebaseSync('PERM', 'ACTION', vi.fn())
      },
      { user: null }
    )

    expect(useFirebaseListener).not.toHaveBeenCalled()
    expect(mockStartListening).not.toHaveBeenCalled()
  })

  it('stops active listener when authStore.user clears on logout', async () => {
    mountHelper(() => {
      useFirebaseSync('MASTER_DATA', 'REFRESH_MEDIA', vi.fn())
    })

    expect(mockStartListening).toHaveBeenCalledTimes(1)

    const authStore = useAuthStore()
    authStore.user = null
    await nextTick()

    expect(mockStopListening).toHaveBeenCalledTimes(1)
  })
})
