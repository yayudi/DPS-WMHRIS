import { readonly, ref } from 'vue'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'

export type ToastType = 'info' | 'success' | 'error' | 'warning'

export const MAX_VISIBLE_TOASTS = 5

export const DEFAULT_TOAST_DURATIONS: Record<ToastType, number> = {
  info: 3500,
  success: 3500,
  warning: 5000,
  error: 5000
}

export interface ToastItem {
  id: number
  message: string
  type: ToastType
  duration: number
  remaining: number
  paused: boolean
  startedAt: number
}

const I18N_KEY_PATTERN = /^[a-z0-9_]+(\.[a-z0-9_.-]+)+$/i
const VALID_TOAST_TYPES: ReadonlySet<string> = new Set<ToastType>(['info', 'success', 'error', 'warning'])

const toasts = ref<ToastItem[]>([])
const timers = new Map<number, ReturnType<typeof setTimeout>>()
let nextToastId = 1

function clearTimer(id: number): void {
  const handle = timers.get(id)
  if (handle !== undefined) {
    clearTimeout(handle)
    timers.delete(id)
  }
}

function scheduleDismiss(id: number, delayMs: number): void {
  clearTimer(id)
  if (delayMs <= 0) {
    dismissToast(id)
    return
  }
  const handle = setTimeout(() => {
    dismissToast(id)
  }, delayMs)
  timers.set(id, handle)
}

/**
 * Dismisses a single active toast by ID and clears its auto-dismiss timer.
 */
export function dismissToast(id: number): void {
  clearTimer(id)
  const index = toasts.value.findIndex(item => item.id === id)
  if (index !== -1) {
    toasts.value.splice(index, 1)
  }
}

/**
 * Pauses the auto-dismiss countdown for a hovered toast.
 */
export function pauseToast(id: number): void {
  const item = toasts.value.find(entry => entry.id === id)
  if (!item || item.paused || item.duration <= 0) return

  clearTimer(id)
  const elapsed = Date.now() - item.startedAt
  item.remaining = Math.max(0, item.remaining - elapsed)
  item.paused = true
}

/**
 * Resumes the auto-dismiss countdown for a previously paused toast.
 */
export function resumeToast(id: number): void {
  const item = toasts.value.find(entry => entry.id === id)
  if (!item || !item.paused || item.duration <= 0) return

  item.paused = false
  item.startedAt = Date.now()
  scheduleDismiss(id, item.remaining)
}

/**
 * Clears all active toasts and cancels their pending timers.
 */
export function clearToasts(): void {
  for (const id of Array.from(timers.keys())) {
    clearTimer(id)
  }
  toasts.value = []
}

function resolveMessage(msg: string): string {
  let resolvedMsg = typeof msg === 'string' ? msg.trim() : String(msg ?? '')
  if (resolvedMsg && I18N_KEY_PATTERN.test(resolvedMsg)) {
    try {
      const localeStore = useLocaleStore()
      resolvedMsg = localeStore.dictionary[resolvedMsg] ?? resolvedMsg
    } catch {
      // Ignore when Pinia is not initialized yet
    }
  }
  return resolvedMsg
}

/**
 * Composable for displaying stacked non-blocking toast notifications.
 * Maintains up to MAX_VISIBLE_TOASTS concurrent notifications with independent timers.
 */
export function useToast() {
  const toast = (msg: string, type: ToastType = 'info', duration?: number): number => {
    const safeType: ToastType = VALID_TOAST_TYPES.has(type) ? type : 'info'
    const resolvedMsg = resolveMessage(msg)
    const resolvedDuration =
      typeof duration === 'number' && Number.isFinite(duration)
        ? Math.max(0, duration)
        : DEFAULT_TOAST_DURATIONS[safeType]

    // Evict oldest toast(s) when stack reaches capacity
    while (toasts.value.length >= MAX_VISIBLE_TOASTS) {
      const oldest = toasts.value[0]
      if (!oldest) break
      dismissToast(oldest.id)
    }

    const id = nextToastId++
    const item: ToastItem = {
      id,
      message: resolvedMsg,
      type: safeType,
      duration: resolvedDuration,
      remaining: resolvedDuration,
      paused: false,
      startedAt: Date.now()
    }

    toasts.value.push(item)
    if (resolvedDuration > 0) {
      scheduleDismiss(id, resolvedDuration)
    }

    return id
  }

  return {
    toast,
    toasts: readonly(toasts),
    dismissToast,
    pauseToast,
    resumeToast,
    clearToasts
  }
}
