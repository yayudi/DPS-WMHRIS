import { readonly, ref } from 'vue'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { useToast, type ToastType } from '@/core/presentation/composables/useToast'

export type { ToastType }
export type CueIcon = 'success' | 'error' | 'warning' | 'info' | 'question'
export type CueKind = 'alert' | 'confirm' | 'choice' | 'prompt'
export type CueVariant = 'primary' | 'danger' | 'warning'
export type CueChoiceResult = 'confirm' | 'deny' | 'cancel'
export type CueInputType = 'text' | 'textarea' | 'number' | 'password' | 'select'

export interface CueSelectOption {
  value: string
  label: string
}

export interface CueConfirmOptions {
  icon?: CueIcon
  variant?: CueVariant
  /** Focus the Cancel button initially to guard against accidental Enter confirmation (defaults to true when variant === 'danger'). */
  focusCancel?: boolean
  /** Optional async preConfirm callback; keeps the dialog open with a loading spinner and blocks dismissal until settled. */
  onConfirm?: () => void | Promise<void>
}

export interface CueConfirmConfig extends CueConfirmOptions {
  title: string
  text?: string
  confirmText?: string
  cancelText?: string
}

export interface CueChoiceOptions {
  title: string
  text?: string
  icon?: CueIcon
  confirmText?: string
  denyText?: string
  cancelText?: string
  variant?: CueVariant
  focusCancel?: boolean
  onConfirm?: () => void | Promise<void>
  onDeny?: () => void | Promise<void>
}

export interface CuePromptOptions {
  title: string
  text?: string
  icon?: CueIcon
  inputType?: CueInputType
  inputLabel?: string
  inputPlaceholder?: string
  defaultValue?: string
  inputOptions?: readonly CueSelectOption[]
  confirmText?: string
  cancelText?: string
  variant?: CueVariant
  /** Synchronous or async validator returning an error message string when invalid, or null/undefined/empty string when valid. */
  validator?: (value: string) => string | null | undefined | Promise<string | null | undefined>
  /** Optional async preConfirm callback invoked after validation passes; keeps the dialog open with a spinner until settled. */
  onConfirm?: (value: string) => void | Promise<void>
}

export interface CueState {
  id: number
  kind: CueKind
  title: string
  text: string
  icon: CueIcon
  variant: CueVariant
  focusCancel: boolean
  confirmText: string
  denyText: string
  cancelText: string
  showDeny: boolean
  showCancel: boolean
  inputType?: CueInputType
  inputLabel?: string
  inputPlaceholder?: string
  inputOptions?: readonly CueSelectOption[]
  inputValue: string
  errorMessage: string
  isProcessing: boolean
  processingAction: 'confirm' | 'deny' | null
}

interface InternalCueOutcome {
  action: CueChoiceResult
  value: string
}

interface InternalCueEntry {
  state: CueState
  validator?: (value: string) => string | null | undefined | Promise<string | null | undefined>
  onConfirm?: (value: string) => void | Promise<void>
  onDeny?: () => void | Promise<void>
  resolve: (outcome: InternalCueOutcome) => void
}

const VALID_ICONS: ReadonlySet<string> = new Set<CueIcon>(['success', 'error', 'warning', 'info', 'question'])
const VALID_VARIANTS: ReadonlySet<string> = new Set<CueVariant>(['primary', 'danger', 'warning'])

const activeCueRef = ref<CueState | null>(null)
let activeEntry: InternalCueEntry | null = null
let hookOwnerEntry: InternalCueEntry | null = null
const cueQueue: InternalCueEntry[] = []
let nextCueId = 1

/**
 * Reactive read-only state of the currently visible Cue dialog (null when closed).
 */
export const activeCue = readonly(activeCueRef)

function resolveI18nFallback(key: string, fallback: string): string {
  try {
    const localeStore = useLocaleStore()
    return localeStore.dictionary[key] ?? fallback
  } catch {
    return fallback
  }
}

function isPromiseLike<T>(value: unknown): value is PromiseLike<T> {
  return (
    (typeof value === 'object' || typeof value === 'function') &&
    value !== null &&
    typeof (value as { then?: unknown }).then === 'function'
  )
}

function resolveSafeVariant(variant?: CueVariant): CueVariant {
  return variant && VALID_VARIANTS.has(variant) ? variant : 'primary'
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (typeof err === 'string' && err.trim().length > 0) {
    return err.trim()
  }
  if (typeof err === 'object' && err !== null) {
    const maybeAxios = err as { response?: { data?: { message?: unknown } }; message?: unknown }
    if (typeof maybeAxios.response?.data?.message === 'string' && maybeAxios.response.data.message.trim().length > 0) {
      return maybeAxios.response.data.message.trim()
    }
    if (typeof maybeAxios.message === 'string' && maybeAxios.message.trim().length > 0) {
      return maybeAxios.message.trim()
    }
  }
  return fallback
}

function syncActiveCueState(): void {
  activeCueRef.value = activeEntry ? { ...activeEntry.state } : null
}

function advanceQueue(): void {
  const next = cueQueue.shift() ?? null
  activeEntry = next
  syncActiveCueState()
}

function enqueueCue(
  descriptor: Omit<CueState, 'id' | 'errorMessage' | 'isProcessing' | 'processingAction'>,
  hooks?: Pick<InternalCueEntry, 'validator' | 'onConfirm' | 'onDeny'>
): Promise<InternalCueOutcome> {
  if (hookOwnerEntry !== null && hookOwnerEntry === activeEntry) {
    return Promise.reject(
      new Error(
        '[useCue] Cannot open a blocking Cue dialog while a validator/onConfirm/onDeny hook is active; use cue.toast() instead.'
      )
    )
  }

  return new Promise<InternalCueOutcome>(resolve => {
    const entry: InternalCueEntry = {
      state: {
        ...descriptor,
        id: nextCueId++,
        errorMessage: '',
        isProcessing: false,
        processingAction: null
      },
      validator: hooks?.validator,
      onConfirm: hooks?.onConfirm,
      onDeny: hooks?.onDeny,
      resolve
    }

    if (!activeEntry) {
      activeEntry = entry
      syncActiveCueState()
    } else {
      cueQueue.push(entry)
    }
  })
}

function settleActiveCue(outcome: InternalCueOutcome): void {
  if (!activeEntry) return
  const current = activeEntry
  advanceQueue()
  current.resolve(outcome)
}

/**
 * Returns true if a blocking Cue dialog is currently displayed.
 */
export function isCueOpen(): boolean {
  return activeEntry !== null
}

/**
 * Updates the input value for an active prompt dialog and clears any displayed validation error.
 */
export function updateActiveCueInput(value: string): void {
  if (!activeEntry || activeEntry.state.isProcessing) return
  activeEntry.state.inputValue = value
  if (activeEntry.state.errorMessage) {
    activeEntry.state.errorMessage = ''
  }
  syncActiveCueState()
}

/**
 * Runs optional validation and async preConfirm handlers, then resolves the active Cue dialog with confirm.
 * Keeps the dialog open with an inline error message if validation fails or onConfirm rejects.
 */
export async function confirmActiveCue(): Promise<void> {
  if (!activeEntry || activeEntry.state.isProcessing) return
  const entry = activeEntry

  if (entry.state.kind === 'prompt' && entry.validator) {
    let validationError: string | null | undefined
    hookOwnerEntry = entry
    try {
      const validationResult = entry.validator(entry.state.inputValue)
      if (isPromiseLike<string | null | undefined>(validationResult)) {
        entry.state.errorMessage = ''
        entry.state.isProcessing = true
        entry.state.processingAction = 'confirm'
        syncActiveCueState()
        validationError = await validationResult
      } else {
        validationError = validationResult
      }
    } catch (err: unknown) {
      if (activeEntry !== entry) return
      entry.state.errorMessage = extractErrorMessage(err, resolveI18nFallback('common.status.error', 'Terjadi kesalahan'))
      entry.state.isProcessing = false
      entry.state.processingAction = null
      syncActiveCueState()
      return
    } finally {
      if (hookOwnerEntry === entry) {
        hookOwnerEntry = null
      }
    }

    if (activeEntry !== entry) return
    if (typeof validationError === 'string' && validationError.trim().length > 0) {
      entry.state.errorMessage = validationError.trim()
      entry.state.isProcessing = false
      entry.state.processingAction = null
      syncActiveCueState()
      return
    }
  }

  if (entry.onConfirm) {
    entry.state.errorMessage = ''
    entry.state.isProcessing = true
    entry.state.processingAction = 'confirm'
    syncActiveCueState()

    hookOwnerEntry = entry
    try {
      await entry.onConfirm(entry.state.inputValue)
      if (activeEntry !== entry) return
    } catch (err: unknown) {
      if (activeEntry !== entry) return
      entry.state.errorMessage = extractErrorMessage(err, resolveI18nFallback('common.status.error', 'Terjadi kesalahan'))
      entry.state.isProcessing = false
      entry.state.processingAction = null
      syncActiveCueState()
      return
    } finally {
      if (hookOwnerEntry === entry) {
        hookOwnerEntry = null
      }
    }
  }

  if (activeEntry !== entry) return
  settleActiveCue({ action: 'confirm', value: entry.state.inputValue })
}

/**
 * Runs optional async onDeny handler, then resolves the active Cue dialog with deny (or cancel if deny is unavailable).
 */
export async function denyActiveCue(): Promise<void> {
  if (!activeEntry || activeEntry.state.isProcessing) return
  if (!activeEntry.state.showDeny) {
    cancelActiveCue()
    return
  }

  const entry = activeEntry
  if (entry.onDeny) {
    entry.state.errorMessage = ''
    entry.state.isProcessing = true
    entry.state.processingAction = 'deny'
    syncActiveCueState()

    hookOwnerEntry = entry
    try {
      await entry.onDeny()
      if (activeEntry !== entry) return
    } catch (err: unknown) {
      if (activeEntry !== entry) return
      entry.state.errorMessage = extractErrorMessage(err, resolveI18nFallback('common.status.error', 'Terjadi kesalahan'))
      entry.state.isProcessing = false
      entry.state.processingAction = null
      syncActiveCueState()
      return
    } finally {
      if (hookOwnerEntry === entry) {
        hookOwnerEntry = null
      }
    }
  }

  if (activeEntry !== entry) return
  settleActiveCue({ action: 'deny', value: entry.state.inputValue })
}

/**
 * Resolves the currently visible Cue dialog with cancel/dismiss (ignored while an async action is processing).
 */
export function cancelActiveCue(): void {
  if (!activeEntry || activeEntry.state.isProcessing) return
  settleActiveCue({ action: 'cancel', value: '' })
}

/**
 * Dismisses the active Cue dialog and clears all queued dialogs, resolving pending promises cleanly.
 */
export function clearCues(): void {
  const pending: InternalCueEntry[] = []
  if (activeEntry) {
    pending.push(activeEntry)
  }
  while (cueQueue.length > 0) {
    const item = cueQueue.shift()
    if (item) pending.push(item)
  }
  activeEntry = null
  hookOwnerEntry = null
  syncActiveCueState()

  for (const entry of pending) {
    entry.resolve({ action: 'cancel', value: '' })
  }
}

/**
 * Confirmation dialog (replacement for window.confirm).
 * Supports positional arguments or a config object with danger variant, focusCancel safety, and async onConfirm loader.
 */
export function cueConfirm(config: CueConfirmConfig): Promise<boolean>
export function cueConfirm(
  title: string,
  text?: string,
  confirmText?: string,
  cancelText?: string,
  options?: CueConfirmOptions
): Promise<boolean>
export async function cueConfirm(
  titleOrConfig: string | CueConfirmConfig,
  text: string = '',
  confirmText?: string,
  cancelText?: string,
  options?: CueConfirmOptions
): Promise<boolean> {
  const isConfigObject = typeof titleOrConfig === 'object' && titleOrConfig !== null
  const resolvedTitle = isConfigObject ? titleOrConfig.title : titleOrConfig
  const resolvedText = isConfigObject ? (titleOrConfig.text ?? '') : text
  const rawConfirmText = isConfigObject ? titleOrConfig.confirmText : confirmText
  const rawCancelText = isConfigObject ? titleOrConfig.cancelText : cancelText
  const resolvedOptions: CueConfirmOptions | undefined = isConfigObject ? titleOrConfig : options

  const variant = resolveSafeVariant(resolvedOptions?.variant)
  const focusCancel = resolvedOptions?.focusCancel ?? variant === 'danger'
  const safeIcon: CueIcon =
    resolvedOptions?.icon && VALID_ICONS.has(resolvedOptions.icon) ? resolvedOptions.icon : 'warning'

  const defaultConfirm = focusCancel
    ? resolveI18nFallback('common.btn.yes', 'Ya')
    : resolveI18nFallback('common.btn.yes_enter', 'Ya (Enter)')
  const resolvedConfirm = rawConfirmText ?? defaultConfirm
  const resolvedCancel = rawCancelText ?? resolveI18nFallback('common.btn.cancel_esc', 'Batal (Esc)')

  const outcome = await enqueueCue(
    {
      kind: 'confirm',
      title: resolvedTitle,
      text: resolvedText,
      icon: safeIcon,
      variant,
      focusCancel,
      confirmText: resolvedConfirm,
      denyText: '',
      cancelText: resolvedCancel,
      showDeny: false,
      showCancel: true,
      inputValue: ''
    },
    resolvedOptions?.onConfirm ? { onConfirm: () => resolvedOptions.onConfirm?.() } : undefined
  )

  return outcome.action === 'confirm'
}

/**
 * General alert dialog (replacement for window.alert).
 * Renders content safely as plain text with preserved newlines (no raw HTML injection).
 */
export const cueAlert = async (
  title: string,
  content: string = '',
  icon: CueIcon = 'info'
): Promise<void> => {
  const safeIcon: CueIcon = VALID_ICONS.has(icon) ? icon : 'info'
  const resolvedClose = resolveI18nFallback('common.btn.close', 'Tutup')

  await enqueueCue({
    kind: 'alert',
    title,
    text: content,
    icon: safeIcon,
    variant: 'primary',
    focusCancel: false,
    confirmText: resolvedClose,
    denyText: '',
    cancelText: '',
    showDeny: false,
    showCancel: false,
    inputValue: ''
  })
}

/**
 * Three-way choice dialog (Confirm / Deny / Cancel).
 * Returns 'confirm', 'deny', or 'cancel'.
 */
export const cueChoice = async (options: CueChoiceOptions): Promise<CueChoiceResult> => {
  const safeIcon: CueIcon = options.icon && VALID_ICONS.has(options.icon) ? options.icon : 'question'
  const variant = resolveSafeVariant(options.variant)
  const focusCancel = options.focusCancel ?? variant === 'danger'
  const resolvedConfirm =
    options.confirmText ??
    (focusCancel
      ? resolveI18nFallback('common.btn.yes', 'Ya')
      : resolveI18nFallback('common.btn.yes_enter', 'Ya'))
  const resolvedDeny = options.denyText ?? resolveI18nFallback('common.btn.no', 'Tidak')
  const resolvedCancel = options.cancelText ?? resolveI18nFallback('common.btn.cancel_esc', 'Batal')

  const outcome = await enqueueCue(
    {
      kind: 'choice',
      title: options.title,
      text: options.text ?? '',
      icon: safeIcon,
      variant,
      focusCancel,
      confirmText: resolvedConfirm,
      denyText: resolvedDeny,
      cancelText: resolvedCancel,
      showDeny: true,
      showCancel: true,
      inputValue: ''
    },
    options.onConfirm || options.onDeny
      ? {
          onConfirm: options.onConfirm ? () => options.onConfirm?.() : undefined,
          onDeny: options.onDeny
        }
      : undefined
  )

  return outcome.action
}

/**
 * Interactive prompt dialog with input validation and optional async preConfirm execution.
 * Returns the submitted string value on confirm, or null if cancelled/dismissed.
 */
export const cuePrompt = async (options: CuePromptOptions): Promise<string | null> => {
  const safeIcon: CueIcon = options.icon && VALID_ICONS.has(options.icon) ? options.icon : 'question'
  const variant = resolveSafeVariant(options.variant)
  const focusCancel = variant === 'danger'
  const inputType: CueInputType = options.inputType ?? 'text'
  const initialInputValue =
    options.defaultValue ??
    (inputType === 'select' && !options.inputPlaceholder ? (options.inputOptions?.[0]?.value ?? '') : '')
  const resolvedConfirm = options.confirmText ?? resolveI18nFallback('common.btn.confirm', 'Konfirmasi')
  const resolvedCancel = options.cancelText ?? resolveI18nFallback('common.btn.cancel_esc', 'Batal (Esc)')

  const outcome = await enqueueCue(
    {
      kind: 'prompt',
      title: options.title,
      text: options.text ?? '',
      icon: safeIcon,
      variant,
      focusCancel,
      confirmText: resolvedConfirm,
      denyText: '',
      cancelText: resolvedCancel,
      showDeny: false,
      showCancel: true,
      inputType,
      inputLabel: options.inputLabel,
      inputPlaceholder: options.inputPlaceholder,
      inputOptions: options.inputOptions,
      inputValue: initialInputValue
    },
    options.validator || options.onConfirm
      ? {
          validator: options.validator,
          onConfirm: options.onConfirm
        }
      : undefined
  )

  return outcome.action === 'confirm' ? outcome.value : null
}

/**
 * Stacked non-blocking toast bridge delegating directly to useToast().
 */
export const cueToast = (msg: string, type: ToastType = 'info', duration?: number): number => {
  return useToast().toast(msg, type, duration)
}

/**
 * Primary Cue namespace for blocking dialogs (confirm, alert, choice, prompt) and toast cues.
 */
export const cue = {
  confirm: cueConfirm,
  alert: cueAlert,
  choice: cueChoice,
  prompt: cuePrompt,
  toast: cueToast,
  isOpen: isCueOpen,
  clear: clearCues
} as const

/**
 * Composable exposing the Cue namespace, dialog helpers, and reactive queue controls.
 */
export function useCue() {
  return {
    cue,
    confirm: cueConfirm,
    alert: cueAlert,
    choice: cueChoice,
    prompt: cuePrompt,
    toast: cueToast,
    activeCue,
    isCueOpen,
    updateActiveCueInput,
    confirmActiveCue,
    denyActiveCue,
    cancelActiveCue,
    clearCues
  }
}
