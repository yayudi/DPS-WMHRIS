import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { effectScope, nextTick, ref, type EffectScope } from 'vue'
import { isCheatSheetOpen, isLanguageToggleShortcut, useAppHotkeys, useLanguageHotkey } from './useAppHotkeys'
import { resetOverlayStack, useOverlayLayer } from './useOverlayStack'
import { resetContextualHelpState, useContextualHelp } from './useContextualHelp'

const listeners: Array<(e: KeyboardEvent) => void | Promise<void>> = []
const cycleLocaleMock = vi.fn()
const toastMock = vi.fn()
const routerPushMock = vi.fn()
const isCueOpenMock = vi.fn(() => false)

const magicKeys = {
  Escape: ref(false),
  Alt_1: ref(false),
  Alt_2: ref(false),
  Alt_3: ref(false),
  Alt_4: ref(false),
  Alt_5: ref(false),
  Alt_H: ref(false),
  Alt_T: ref(false),
  Alt_Q: ref(false),
  Alt_Shift_L: ref(false)
}

vi.mock('@vueuse/core', () => ({
  useMagicKeys: vi.fn(() => magicKeys),
  useEventListener: vi.fn((_event: string, cb: (e: KeyboardEvent) => void) => {
    listeners.push(cb)
  })
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: routerPushMock })
}))

vi.mock('./useTheme', () => ({
  useTheme: () => ({
    themes: ['terang'],
    currentTheme: ref('terang'),
    applyTheme: vi.fn()
  })
}))

vi.mock('@/modules/auth/application/auth.store', () => ({
  useAuthStore: () => ({ hasPermission: vi.fn(() => true) })
}))

vi.mock('./useCue', () => ({
  isCueOpen: () => isCueOpenMock()
}))

vi.mock('./useI18n', () => ({
  useI18n: () => ({
    cycleLocale: cycleLocaleMock,
    t: (key: string, params?: Record<string, string>) =>
      params?.name ? `${key}:${params.name}` : key
  })
}))

vi.mock('./useToast', () => ({
  useToast: () => ({
    toast: toastMock
  })
}))

function createKeyboardEvent(overrides: Partial<KeyboardEvent> = {}): KeyboardEvent {
  return {
    key: 'l',
    code: 'KeyL',
    altKey: false,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    repeat: false,
    isComposing: false,
    preventDefault: vi.fn(),
    ...overrides
  } as unknown as KeyboardEvent
}

describe('isLanguageToggleShortcut', () => {
  it('accepts Alt + L and macOS Option + L (KeyL)', () => {
    expect(isLanguageToggleShortcut(createKeyboardEvent({ altKey: true }))).toBe(true)
    expect(
      isLanguageToggleShortcut(createKeyboardEvent({ altKey: true, key: '¬', code: 'KeyL' }))
    ).toBe(true)
  })

  it('rejects Alt + Shift + L (Logout), AltGr, Ctrl + L, Meta, repeat, and IME composition', () => {
    expect(isLanguageToggleShortcut(createKeyboardEvent({ altKey: true, shiftKey: true }))).toBe(false)
    expect(isLanguageToggleShortcut(createKeyboardEvent({ altKey: true, ctrlKey: true }))).toBe(false)
    expect(isLanguageToggleShortcut(createKeyboardEvent({ altKey: true, metaKey: true }))).toBe(false)
    expect(isLanguageToggleShortcut(createKeyboardEvent({ ctrlKey: true }))).toBe(false)
    expect(isLanguageToggleShortcut(createKeyboardEvent({ altKey: true, key: 't', code: 'KeyT' }))).toBe(false)
    expect(isLanguageToggleShortcut(createKeyboardEvent({ altKey: true, repeat: true }))).toBe(false)
    expect(isLanguageToggleShortcut(createKeyboardEvent({ altKey: true, isComposing: true }))).toBe(false)
  })
})

describe('useLanguageHotkey', () => {
  beforeEach(() => {
    listeners.length = 0
    vi.clearAllMocks()
  })

  it('cycles language and displays confirmation toast on Alt + L', async () => {
    cycleLocaleMock.mockResolvedValueOnce({ code: 'en-US', name: 'English' })
    useLanguageHotkey()

    expect(listeners).toHaveLength(1)
    const event = createKeyboardEvent({ altKey: true })
    await listeners[0](event)

    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(cycleLocaleMock).toHaveBeenCalledOnce()
    expect(toastMock).toHaveBeenCalledWith('core.locale.switched_toast:English', 'info', 2000)
  })

  it('ignores non-matching shortcuts such as Alt + Shift + L', async () => {
    useLanguageHotkey()

    const logoutEvent = createKeyboardEvent({ altKey: true, shiftKey: true })
    await listeners[0](logoutEvent)

    expect(logoutEvent.preventDefault).not.toHaveBeenCalled()
    expect(cycleLocaleMock).not.toHaveBeenCalled()
    expect(toastMock).not.toHaveBeenCalled()
  })

  it('ignores Alt + L when a blocking dialog is open', async () => {
    isCueOpenMock.mockReturnValue(true)
    useLanguageHotkey()

    const event = createKeyboardEvent({ altKey: true })
    await listeners[0](event)

    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(cycleLocaleMock).not.toHaveBeenCalled()
    isCueOpenMock.mockReturnValue(false)
  })
})

describe('useAppHotkeys dialog integration', () => {
  let scope: EffectScope | null = null

  const runHotkeysInScope = (emitLogout?: () => void) => {
    scope = effectScope()
    return scope.run(() => useAppHotkeys(emitLogout))
  }

  beforeEach(() => {
    vi.clearAllMocks()
    magicKeys.Escape.value = false
    magicKeys.Alt_1.value = false
    magicKeys.Alt_H.value = false
    magicKeys.Alt_Q.value = false
    magicKeys.Alt_Shift_L.value = false
    isCheatSheetOpen.value = false
    resetContextualHelpState()
    isCueOpenMock.mockReturnValue(false)
    document.body.innerHTML = ''
  })

  afterEach(() => {
    resetOverlayStack()
    resetContextualHelpState()
    scope?.stop()
    scope = null
  })

  it('does not close cheat sheet on Escape while a dialog is open', async () => {
    runHotkeysInScope()
    isCheatSheetOpen.value = true
    isCueOpenMock.mockReturnValue(true)

    magicKeys.Escape.value = true
    await nextTick()
    expect(isCheatSheetOpen.value).toBe(true)

    magicKeys.Escape.value = false
    await nextTick()
    isCueOpenMock.mockReturnValue(false)

    magicKeys.Escape.value = true
    await nextTick()
    expect(isCheatSheetOpen.value).toBe(false)
  })

  it('does not close cheat sheet on Escape while a registered overlay layer is open', async () => {
    runHotkeysInScope()
    const layerOpen = ref(true)
    scope!.run(() => {
      useOverlayLayer(layerOpen, { kind: 'menu', onDismiss: () => {} })
    })
    isCheatSheetOpen.value = true

    magicKeys.Escape.value = true
    await nextTick()
    expect(isCheatSheetOpen.value).toBe(true)

    magicKeys.Escape.value = false
    await nextTick()
    layerOpen.value = false

    magicKeys.Escape.value = true
    await nextTick()
    expect(isCheatSheetOpen.value).toBe(false)
  })

  it('ignores Alt_1 navigation, Alt_Q cheat sheet, and Alt_Shift_L logout while a dialog is open', async () => {
    const emitLogout = vi.fn()
    runHotkeysInScope(emitLogout)
    isCueOpenMock.mockReturnValue(true)

    magicKeys.Alt_1.value = true
    magicKeys.Alt_Q.value = true
    magicKeys.Alt_Shift_L.value = true
    await nextTick()

    expect(routerPushMock).not.toHaveBeenCalled()
    expect(isCheatSheetOpen.value).toBe(false)
    expect(emitLogout).not.toHaveBeenCalled()

    // Reset keys, close dialog, verify hotkeys resume normally
    magicKeys.Alt_1.value = false
    magicKeys.Alt_Q.value = false
    magicKeys.Alt_Shift_L.value = false
    await nextTick()

    isCueOpenMock.mockReturnValue(false)
    magicKeys.Alt_1.value = true
    magicKeys.Alt_Q.value = true
    magicKeys.Alt_Shift_L.value = true
    await nextTick()

    expect(routerPushMock).toHaveBeenCalledWith('/wms')
    expect(isCheatSheetOpen.value).toBe(true)
    expect(emitLogout).toHaveBeenCalledOnce()
  })

  it('toggles ContextualHelpDrawer on Alt_H instead of navigating to /guide', async () => {
    runHotkeysInScope()
    const { isDrawerOpen } = useContextualHelp()
    expect(isDrawerOpen.value).toBe(false)

    // Ignored while Cue dialog is open
    isCueOpenMock.mockReturnValue(true)
    magicKeys.Alt_H.value = true
    await nextTick()
    expect(isDrawerOpen.value).toBe(false)
    expect(routerPushMock).not.toHaveBeenCalled()

    magicKeys.Alt_H.value = false
    await nextTick()
    isCueOpenMock.mockReturnValue(false)

    magicKeys.Alt_H.value = true
    await nextTick()
    expect(isDrawerOpen.value).toBe(true)
    expect(routerPushMock).not.toHaveBeenCalled()

    magicKeys.Alt_H.value = false
    await nextTick()
    magicKeys.Alt_H.value = true
    await nextTick()
    expect(isDrawerOpen.value).toBe(false)
  })

  it('ignores Alt_Shift_L logout while focus is inside an editable input or textarea', async () => {
    const emitLogout = vi.fn()
    runHotkeysInScope(emitLogout)

    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()

    magicKeys.Alt_Shift_L.value = true
    await nextTick()
    expect(emitLogout).not.toHaveBeenCalled()

    magicKeys.Alt_Shift_L.value = false
    await nextTick()
    input.blur()

    magicKeys.Alt_Shift_L.value = true
    await nextTick()
    expect(emitLogout).toHaveBeenCalledOnce()
  })
})
