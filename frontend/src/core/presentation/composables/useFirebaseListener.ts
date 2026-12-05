import { ref, onUnmounted, getCurrentInstance, type Ref } from 'vue'
import { ref as dbRef, onValue, off, type DatabaseReference } from 'firebase/database'
import { firebaseDb } from '@/core/infrastructure/firebase'
import { ensureFirebaseAuth } from '@/core/infrastructure/firebaseAuth'

const STALE_SNAPSHOT_THRESHOLD_MS = 15000

export interface FirebaseSignalPayload {
  action?: string
  last_updated?: number
  [key: string]: unknown
}

export interface FirebaseListenerHandle {
  isListening: Ref<boolean>
  startListening: () => Promise<void>
  stopListening: () => void
}

const isFreshSignal = (data: FirebaseSignalPayload | null, mountedAtMs: number): boolean => {
  if (!data || !data.action) return false
  const lastUpdated = typeof data.last_updated === 'number' ? data.last_updated : null
  if (lastUpdated !== null && lastUpdated < mountedAtMs - STALE_SNAPSHOT_THRESHOLD_MS) {
    return false
  }
  return true
}

const sanitizePathSegment = (raw: string | number): string =>
  String(raw).trim().replace(/[.#$[\]/\\]/g, '_')

/**
 * Composable for subscribing to real-time Firebase RTDB user and permission signals.
 */
export const useFirebaseListener = (
  userId: string | number | null | undefined,
  permissions: string[] = [],
  onSignalReceived: (data: FirebaseSignalPayload) => void
): FirebaseListenerHandle => {
  const isListening = ref(false)
  let userSignalRef: DatabaseReference | null = null
  let permissionRefs: DatabaseReference[] = []
  let activeSession = 0

  const detachListeners = (): void => {
    if (userSignalRef) {
      try {
        off(userSignalRef)
      } catch (err) {
        console.warn('[useFirebaseListener] Failed to detach user signal listener:', err)
      }
      userSignalRef = null
    }

    permissionRefs.forEach(pRef => {
      try {
        off(pRef)
      } catch (err) {
        console.warn('[useFirebaseListener] Failed to detach permission listener:', err)
      }
    })
    permissionRefs = []
    isListening.value = false
  }

  const startListening = async (): Promise<void> => {
    if (!firebaseDb || userId === null || userId === undefined || String(userId).trim() === '') {
      return
    }

    const session = ++activeSession
    detachListeners()

    const safeUserId = sanitizePathSegment(userId)
    if (!safeUserId) {
      return
    }

    const authenticated = await ensureFirebaseAuth(safeUserId)
    if (!authenticated || session !== activeSession) {
      return
    }

    const mountedAtMs = Date.now()

    // Listen for personal user signals
    userSignalRef = dbRef(firebaseDb, `signals/users/${safeUserId}`)
    onValue(
      userSignalRef,
      snapshot => {
        const data = snapshot.val() as FirebaseSignalPayload | null
        if (isFreshSignal(data, mountedAtMs) && data) {
          onSignalReceived(data)
        }
      },
      err => {
        console.warn('[useFirebaseListener] User signal subscription error:', err)
      }
    )

    // Listen for shared task signals based on permissions
    if (Array.isArray(permissions)) {
      permissions.forEach(permission => {
        if (!firebaseDb) return
        const safePermission = sanitizePathSegment(permission)
        if (!safePermission) return

        const pRef = dbRef(firebaseDb, `signals/permissions/${safePermission}`)
        onValue(
          pRef,
          snapshot => {
            const data = snapshot.val() as FirebaseSignalPayload | null
            if (isFreshSignal(data, mountedAtMs) && data) {
              onSignalReceived(data)
            }
          },
          err => {
            console.warn(`[useFirebaseListener] Permission (${safePermission}) subscription error:`, err)
          }
        )
        permissionRefs.push(pRef)
      })
    }

    isListening.value = true
  }

  const stopListening = (): void => {
    activeSession += 1
    if (!isListening.value && !userSignalRef && permissionRefs.length === 0) return
    detachListeners()
  }

  if (getCurrentInstance()) {
    onUnmounted(() => {
      stopListening()
    })
  }

  return {
    isListening,
    startListening,
    stopListening
  }
}
