import { ref, onUnmounted, getCurrentInstance } from 'vue';
import { ref as dbRef, onValue, off } from 'firebase/database';
import { firebaseDb } from '@/core/infrastructure/firebase';

const STALE_SNAPSHOT_THRESHOLD_MS = 15000

const isFreshSignal = (data: Record<string, unknown> | null, mountedAtMs: number): boolean => {
  if (!data || !data.action) return false
  const lastUpdated = typeof data.last_updated === 'number' ? data.last_updated : null
  if (lastUpdated !== null && lastUpdated < mountedAtMs - STALE_SNAPSHOT_THRESHOLD_MS) {
    return false
  }
  return true
}

/**
 * Composable untuk mendengarkan sinyal real-time dari Firebase
 * @param {string} userId - ID User yang sedang login
 * @param {Array<string>} permissions - Array permission milik user
 * @param {Function} onSignalReceived - Callback yang dipanggil saat ada sinyal masuk
 */
export const useFirebaseListener = (userId, permissions = [], onSignalReceived) => {
  const isListening = ref(false);
  let userSignalRef = null;
  let permissionRefs = [];

  const startListening = () => {
    if (!userId) return;
    const mountedAtMs = Date.now();
    
    // Listen for personal user signals
    const safeUserId = String(userId).replace(/[.#$[\]]/g, '_');
    userSignalRef = dbRef(firebaseDb, `signals/users/${safeUserId}`);
    onValue(
      userSignalRef,
      (snapshot) => {
        const data = snapshot.val();
        if (isFreshSignal(data, mountedAtMs)) {
          onSignalReceived(data);
        }
      },
      (err) => {
        console.warn('[useFirebaseListener] User signal subscription error:', err);
      }
    );

    // Listen for shared task signals based on permissions
    if (permissions && Array.isArray(permissions)) {
      permissions.forEach(permission => {
        const safePermission = permission.replace(/[.#$[\]]/g, '_');
        const pRef = dbRef(firebaseDb, `signals/permissions/${safePermission}`);
        onValue(
          pRef,
          (snapshot) => {
            const data = snapshot.val();
            if (isFreshSignal(data, mountedAtMs)) {
              onSignalReceived(data);
            }
          },
          (err) => {
            console.warn(`[useFirebaseListener] Permission (${safePermission}) subscription error:`, err);
          }
        );
        permissionRefs.push(pRef);
      });
    }

    isListening.value = true;
  };

  const stopListening = () => {
    if (!isListening.value && !userSignalRef && permissionRefs.length === 0) return;

    if (userSignalRef) {
      try {
        off(userSignalRef);
      } catch (err) {
        console.warn('[useFirebaseListener] Failed to detach user signal listener:', err);
      }
      userSignalRef = null;
    }

    permissionRefs.forEach(pRef => {
      try {
        off(pRef);
      } catch (err) {
        console.warn('[useFirebaseListener] Failed to detach permission listener:', err);
      }
    });
    permissionRefs = [];

    isListening.value = false;
  };

  // Otomatis stop listening saat komponen di-unmount jika berada dalam lifecycle setup
  if (getCurrentInstance()) {
    onUnmounted(() => {
      stopListening();
    });
  }

  return {
    isListening,
    startListening,
    stopListening
  };
};
