import { signInWithCustomToken } from 'firebase/auth'
import { getAuthGeneration, getFirebaseAuth, signOutFirebase } from '@/core/infrastructure/firebase'
import { http } from '@/core/infrastructure/http.client'

const AUTH_FAILURE_COOLDOWN_MS = 30_000

let pendingAuthPromise: Promise<boolean> | null = null
let pendingAuthUid: string | null = null
let pendingAuthGen = -1

let lastFailureAtMs = 0
let lastFailureUid: string | null = null
let lastFailureGen = -1

export async function ensureFirebaseAuth(expectedUid: string | number): Promise<boolean> {
  const uid = String(expectedUid).trim()
  if (!uid) {
    return false
  }

  const auth = getFirebaseAuth()
  if (!auth) {
    return false
  }

  const startGen = getAuthGeneration()

  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady()
  }

  if (getAuthGeneration() !== startGen) {
    return false
  }

  if (auth.currentUser?.uid === uid) {
    return true
  }

  if (pendingAuthPromise && pendingAuthUid === uid && pendingAuthGen === startGen) {
    return pendingAuthPromise
  }

  if (
    lastFailureUid === uid &&
    lastFailureGen === startGen &&
    Date.now() - lastFailureAtMs < AUTH_FAILURE_COOLDOWN_MS
  ) {
    return false
  }

  const authTask = (async (): Promise<boolean> => {
    try {
      if (auth.currentUser && auth.currentUser.uid !== uid) {
        await signOutFirebase({ preserveGeneration: true })
      }

      if (getAuthGeneration() !== startGen) {
        return false
      }

      const response = await http.post<{ token: string }>(
        '/auth/firebase-token',
        undefined,
        { silentErrorToast: true }
      )

      if (!response.success || !response.data?.token) {
        throw new Error('Firebase custom token response was empty')
      }

      if (getAuthGeneration() !== startGen) {
        return false
      }

      await signInWithCustomToken(auth, response.data.token)

      if (getAuthGeneration() !== startGen) {
        await signOutFirebase({ preserveGeneration: true })
        return false
      }

      lastFailureAtMs = 0
      lastFailureUid = null
      lastFailureGen = -1
      return true
    } catch (err) {
      lastFailureAtMs = Date.now()
      lastFailureUid = uid
      lastFailureGen = startGen
      console.warn('[firebaseAuth] Failed to authenticate Firebase client:', err)
      return false
    } finally {
      pendingAuthPromise = null
      pendingAuthUid = null
      pendingAuthGen = -1
    }
  })()

  pendingAuthPromise = authTask
  pendingAuthUid = uid
  pendingAuthGen = startGen

  return authTask
}

export function _resetFirebaseAuthStateForTests(): void {
  pendingAuthPromise = null
  pendingAuthUid = null
  pendingAuthGen = -1
  lastFailureAtMs = 0
  lastFailureUid = null
  lastFailureGen = -1
}
