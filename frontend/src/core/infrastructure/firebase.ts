import { initializeApp, type FirebaseApp } from 'firebase/app'
import { getAuth, signOut, type Auth } from 'firebase/auth'
import { getDatabase, type Database } from 'firebase/database'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

export const isFirebaseConfigured: boolean = Boolean(
  firebaseConfig.apiKey && (firebaseConfig.databaseURL || firebaseConfig.projectId)
)

export const firebaseApp: FirebaseApp | null = isFirebaseConfigured
  ? initializeApp(firebaseConfig)
  : null

export const firebaseDb: Database | null = firebaseApp ? getDatabase(firebaseApp) : null

let authInstance: Auth | null = null
let authGeneration = 0

export function getFirebaseAuth(): Auth | null {
  if (!firebaseApp || !firebaseConfig.apiKey) {
    return null
  }
  if (!authInstance) {
    try {
      authInstance = getAuth(firebaseApp)
    } catch {
      return null
    }
  }
  return authInstance
}

export function getAuthGeneration(): number {
  return authGeneration
}

export async function signOutFirebase(options?: { preserveGeneration?: boolean }): Promise<void> {
  if (!options?.preserveGeneration) {
    authGeneration += 1
  }
  const auth = authInstance ?? getFirebaseAuth()
  if (!auth?.currentUser) {
    return
  }
  try {
    await signOut(auth)
  } catch {
    // Ignore sign-out errors during teardown
  }
}
