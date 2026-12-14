// frontend\src\composables\useAppHotkeys.js
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useMagicKeys, useEventListener } from '@vueuse/core'
import { useTheme } from './useTheme'
import { useI18n } from './useI18n'
import { useToast } from './useToast'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import { activeCue, confirmActiveCue, isCueOpen } from './useCue'

export const isCheatSheetOpen = ref(false)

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
  const { Escape, Alt_1, Alt_2, Alt_3, Alt_4, Alt_5, Alt_H, Alt_T, Alt_Q, Alt_Shift_L, Enter } = useMagicKeys()

  // Navigation
  watch(Alt_H, pressed => {
    if (pressed && !isCueOpen()) router.push('/guide')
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
    if (pressed && !isCueOpen()) {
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

  // Logout
  watch(Alt_Shift_L, pressed => {
    if (pressed && !isCueOpen()) {
      if (emitLogout) emitLogout()
    }
  })

  // Global Cue Dialog Hotkeys (cue.confirm / cue.alert / cue.choice / cue.prompt)
  watch(Enter, pressed => {
    if (pressed) {
      const activeTag = (document.activeElement as HTMLElement | null)?.tagName ?? ''
      if (['INPUT', 'TEXTAREA', 'BUTTON', 'SELECT'].includes(activeTag)) return
      if (isCueOpen() && !activeCue.value?.focusCancel && !activeCue.value?.isProcessing) {
        void confirmActiveCue()
      }
    }
  })

  return {
    isCheatSheetOpen
  }
}
