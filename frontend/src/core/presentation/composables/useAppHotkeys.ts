// frontend\src\composables\useAppHotkeys.js
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useMagicKeys, useEventListener } from '@vueuse/core'
import { useTheme } from './useTheme'
import { useI18n } from './useI18n'
import { useToast } from './useToast'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import { isCueOpen } from './useCue'
import { hasOpenOverlay } from './useOverlayStack'
import { useContextualHelp } from './useContextualHelp'

export const isCheatSheetOpen = ref(false)

/**
 * Returns true when the given element is an editable form control or contentEditable region.
 */
export function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}

/**
 * Memeriksa apakah KeyboardEvent cocok dengan pintasan Alt + L (tanpa Shift/Ctrl/Meta).
 */
export function isLanguageToggleShortcut(e: KeyboardEvent): boolean {
  if (e.repeat || e.isComposing) return false
  if (!e.altKey || e.shiftKey || e.ctrlKey || e.metaKey) return false
  return e.code === 'KeyL' || e.key?.toLowerCase() === 'l'
}

/**
 * Mendaftarkan pintasan keyboard global Alt + L untuk mengganti bahasa secara bergiliran.
 */
export function useLanguageHotkey(): void {
  const { cycleLocale, t } = useI18n()
  const { toast } = useToast()

  useEventListener('keydown', async (e: KeyboardEvent) => {
    if (isCueOpen() || !isLanguageToggleShortcut(e)) return
    e.preventDefault()

    const switched = await cycleLocale()
    if (switched) {
      toast(t('core.locale.switched_toast', { name: switched.name }), 'info', 2000)
    }
  })
}

export function useAppHotkeys(emitLogout?: () => void) {
  const router = useRouter()
  const auth = useAuthStore()
  const { themes, currentTheme, applyTheme } = useTheme()
  const { toggleDrawer } = useContextualHelp()
  const { Escape, Alt_1, Alt_2, Alt_3, Alt_4, Alt_5, Alt_H, Alt_T, Alt_Q, Alt_Shift_L } = useMagicKeys()

  // Contextual Help Drawer (in-context help without leaving the current screen)
  watch(Alt_H, pressed => {
    if (pressed && !isCueOpen()) toggleDrawer()
  })

  // Cycle Theme
  watch(Alt_T, pressed => {
    if (pressed && !isCueOpen()) {
      const currentIndex = themes.indexOf(currentTheme.value)
      const nextIndex = (currentIndex + 1) % themes.length
      applyTheme(themes[nextIndex])
    }
  })

  watch(Escape, pressed => {
    if (pressed && !hasOpenOverlay()) {
      isCheatSheetOpen.value = false
    }
  })

  // Navigation
  watch(Alt_1, pressed => {
    if (pressed && !isCueOpen()) router.push('/wms')
  })
  watch(Alt_2, pressed => {
    if (pressed && !isCueOpen() && auth.hasPermission('product_image.view')) router.push('/media')
  })
  watch(Alt_3, pressed => {
    if (pressed && !isCueOpen()) router.push('/absensi')
  })
  watch(Alt_4, pressed => {
    if (pressed && !isCueOpen() && auth.hasPermission('report.view')) router.push('/stats')
  })
  watch(Alt_5, pressed => {
    if (pressed && !isCueOpen() && auth.hasPermission('user.manage')) router.push('/admin/users')
  })

  // Toggle Cheat Sheet
  watch(Alt_Q, pressed => {
    if (pressed && !isCueOpen()) {
      isCheatSheetOpen.value = !isCheatSheetOpen.value
    }
  })

  // Logout (blocked while a dialog is open or user is typing in an editable input)
  watch(Alt_Shift_L, pressed => {
    const activeEl = typeof document !== 'undefined' ? document.activeElement : null
    if (pressed && !isCueOpen() && !isEditableElement(activeEl)) {
      if (emitLogout) emitLogout()
    }
  })

  return {
    isCheatSheetOpen
  }
}
