import { onMounted, onUnmounted, watch, type WatchStopHandle } from 'vue'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import {
  useFirebaseListener,
  type FirebaseListenerHandle,
  type FirebaseSignalPayload
} from '@/core/presentation/composables/useFirebaseListener'

/**
 * Composable to subscribe to Firebase RTDB signal channels for the active authenticated user
 * and automatically manage listener lifecycle across auth transitions and component unmount.
 */
export function useFirebaseSync(
  permissions: string | string[],
  actionNames: string | string[] | null,
  callback: (data: FirebaseSignalPayload) => void
): void {
  const authStore = useAuthStore()
  let firebaseListener: FirebaseListenerHandle | null = null
  let stopAuthWatch: WatchStopHandle | null = null

  const permsArray = Array.isArray(permissions) ? permissions : [permissions]
  const actionsArray = actionNames
    ? Array.isArray(actionNames)
      ? actionNames
      : [actionNames]
    : null

  const stopActiveListener = (): void => {
    if (firebaseListener) {
      firebaseListener.stopListening()
      firebaseListener = null
    }
  }

  const syncWithUser = (userId: number | string | null | undefined): void => {
    stopActiveListener()
    if (userId === null || userId === undefined || String(userId).trim() === '') {
      return
    }

    firebaseListener = useFirebaseListener(userId, permsArray, data => {
      if (!actionsArray || (data.action && actionsArray.includes(data.action))) {
        callback(data)
      }
    })
    void firebaseListener.startListening()
  }

  onMounted(() => {
    stopAuthWatch = watch(
      () => authStore.user?.id,
      userId => {
        syncWithUser(userId)
      },
      { immediate: true }
    )
  })

  onUnmounted(() => {
    if (stopAuthWatch) {
      stopAuthWatch()
      stopAuthWatch = null
    }
    stopActiveListener()
  })
}
