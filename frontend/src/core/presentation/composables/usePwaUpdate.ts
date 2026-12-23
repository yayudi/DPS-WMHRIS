import { useRegisterSW } from 'virtual:pwa-register/vue'
import { watch } from 'vue'

// Global references for external access (e.g. auth.store.ts)
export let triggerPwaUpdate: ((reloadPage?: boolean) => Promise<void>) | null = null
export let isPwaUpdateAvailable = false

/**
 * Composable for detecting and handling PWA service worker updates.
 * Uses prompt-based registration — user must explicitly accept the update.
 */
export const usePwaUpdate = () => {
  const { needRefresh, updateServiceWorker } = useRegisterSW({
    onNeedRefresh() {
      isPwaUpdateAvailable = true
    },
    onRegistered(registration: ServiceWorkerRegistration | undefined) {
      if (registration) {
        // Check for updates periodically (every 1 hour)
        setInterval(() => {
          registration.update()
        }, 60 * 60 * 1000)

        // Instant update check when returning to the tab (throttled: max once per 5 minutes)
        let lastCheck = 0
        const THROTTLE_MS = 5 * 60 * 1000

        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            const now = Date.now()
            if (now - lastCheck > THROTTLE_MS) {
              registration.update()
              lastCheck = now
            }
          }
        })
      }
    },
    onRegisterError(error: unknown) {
      console.error('SW registration error:', error)
    }
  })

  const applyUpdate = async () => {
    const reg =
      typeof navigator !== 'undefined' && 'serviceWorker' in navigator
        ? await navigator.serviceWorker.getRegistration()
        : undefined

    const waiting = reg?.waiting
    if (!waiting) {
      needRefresh.value = false
      isPwaUpdateAvailable = false
      window.location.reload()
      return
    }

    let reloaded = false
    const reloadOnce = () => {
      if (reloaded) return
      reloaded = true
      needRefresh.value = false
      isPwaUpdateAvailable = false
      window.location.reload()
    }

    navigator.serviceWorker.addEventListener('controllerchange', reloadOnce, { once: true })
    waiting.addEventListener('statechange', () => {
      if (waiting.state === 'activated' || waiting.state === 'redundant') {
        reloadOnce()
      }
    })

    try {
      await updateServiceWorker(true)
    } catch {
      reloadOnce()
    }
  }

  const dismissUpdate = () => {
    needRefresh.value = false
    isPwaUpdateAvailable = false
  }

  triggerPwaUpdate = applyUpdate

  watch(needRefresh, val => {
    isPwaUpdateAvailable = val
  })

  return { needRefresh, updateServiceWorker: applyUpdate, dismissUpdate }
}
