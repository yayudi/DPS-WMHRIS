<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import {
  activeCue,
  cancelActiveCue,
  confirmActiveCue,
  denyActiveCue,
  updateActiveCueInput,
  type CueIcon,
  type CueVariant
} from '@/core/presentation/composables/useCue'

const panelRef = ref<HTMLElement | null>(null)
const inputRef = ref<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null>(null)
const cancelBtnRef = ref<HTMLButtonElement | null>(null)
const confirmBtnRef = ref<HTMLButtonElement | null>(null)
let previouslyFocusedElement: HTMLElement | null = null
let previousBodyOverflow: string | null = null
let pointerDownInsidePanel = false

function lockBodyScroll(): void {
  if (previousBodyOverflow !== null) return
  previousBodyOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
}

function unlockBodyScroll(): void {
  if (previousBodyOverflow === null) return
  document.body.style.overflow = previousBodyOverflow
  previousBodyOverflow = null
}

const titleId = computed(() => (activeCue.value ? `app-dialog-title-${activeCue.value.id}` : undefined))
const descId = computed(() =>
  activeCue.value && activeCue.value.text ? `app-dialog-desc-${activeCue.value.id}` : undefined
)
const inputId = computed(() =>
  activeCue.value && activeCue.value.kind === 'prompt' ? `app-dialog-input-${activeCue.value.id}` : undefined
)
const errorId = computed(() =>
  activeCue.value && activeCue.value.errorMessage ? `app-dialog-error-${activeCue.value.id}` : undefined
)
const dialogRole = computed(() => (activeCue.value?.kind === 'prompt' ? 'dialog' : 'alertdialog'))

const iconNameMap: Record<CueIcon, string> = {
  success: 'fa-solid fa-circle-check',
  error: 'fa-solid fa-circle-xmark',
  warning: 'fa-solid fa-exclamation-triangle',
  info: 'fa-solid fa-info-circle',
  question: 'fa-solid fa-circle-question'
}

const iconToneMap: Record<CueIcon, string> = {
  success: 'bg-success/15 text-success border-success/25',
  error: 'bg-danger/15 text-danger border-danger/25',
  warning: 'bg-warning/15 text-warning border-warning/25',
  info: 'bg-primary/15 text-primary border-primary/25',
  question: 'bg-primary/15 text-primary border-primary/25'
}

const confirmToneMap: Record<CueVariant, string> = {
  primary: 'bg-primary hover:opacity-90 text-on-primary focus:ring-primary/50',
  danger: 'bg-danger hover:opacity-90 text-on-danger focus:ring-danger/50',
  warning: 'bg-warning hover:opacity-90 text-on-warning focus:ring-warning/50'
}

const FOCUSABLE_SELECTOR =
  'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])'

function handleInputChange(event: Event): void {
  const target = event.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null
  if (!target) return
  updateActiveCueInput(target.value)
}

function handleBackdropPointerDown(event: Event): void {
  pointerDownInsidePanel = event.target !== event.currentTarget
}

function handleBackdropClick(): void {
  const startedInside = pointerDownInsidePanel
  pointerDownInsidePanel = false
  if (startedInside || !activeCue.value || activeCue.value.isProcessing) return
  cancelActiveCue()
}

function focusActiveControl(): void {
  const current = activeCue.value
  if (!current) return
  if (current.kind === 'prompt' && inputRef.value) {
    inputRef.value.focus()
  } else if (current.focusCancel && current.showCancel && cancelBtnRef.value) {
    cancelBtnRef.value.focus()
  } else if (confirmBtnRef.value) {
    confirmBtnRef.value.focus()
  } else {
    panelRef.value?.focus()
  }
}

function handleConfirmClick(): void {
  void confirmActiveCue()
}

function handlePromptInputEnter(event: KeyboardEvent): void {
  if (event.isComposing || event.key === 'Process') return
  event.preventDefault()
  void confirmActiveCue()
}

function handleDenyClick(): void {
  void denyActiveCue()
}

function handleKeydown(event: KeyboardEvent): void {
  if (!activeCue.value) return

  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    event.stopImmediatePropagation()
    if (!activeCue.value.isProcessing) {
      cancelActiveCue()
    }
    return
  }

  if (event.key === 'Tab' && panelRef.value) {
    const focusables = Array.from(panelRef.value.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
    if (focusables.length === 0) {
      event.preventDefault()
      panelRef.value.focus()
      return
    }

    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    const current = document.activeElement as HTMLElement | null

    if (event.shiftKey) {
      if (!current || current === first || !panelRef.value.contains(current)) {
        event.preventDefault()
        last.focus()
      }
    } else if (!current || current === last || !panelRef.value.contains(current)) {
      event.preventDefault()
      first.focus()
    }
    return
  }

  // Self-contained fallback Enter confirmation when focus is outside interactive controls (e.g. panel or body)
  if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
    if (event.isComposing || event.key === 'Process' || event.repeat) return
    const activeTag = (document.activeElement as HTMLElement | null)?.tagName ?? ''
    if (!['INPUT', 'TEXTAREA', 'BUTTON', 'SELECT', 'A'].includes(activeTag)) {
      event.preventDefault()
      event.stopPropagation()
      event.stopImmediatePropagation()
      if (!activeCue.value.isProcessing && !activeCue.value.focusCancel) {
        void confirmActiveCue()
      }
    }
    return
  }

  // Block Alt+* background shortcuts (excluding AltGr = Ctrl+Alt) while a blocking dialog is open
  if (event.altKey && !event.ctrlKey && !event.metaKey) {
    event.preventDefault()
    event.stopPropagation()
    event.stopImmediatePropagation()
    return
  }

  // Block bare '/' search-focus shortcuts unless typing inside a prompt input/textarea
  if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey) {
    const activeTag = (document.activeElement as HTMLElement | null)?.tagName ?? ''
    if (!['INPUT', 'TEXTAREA'].includes(activeTag)) {
      event.preventDefault()
      event.stopPropagation()
      event.stopImmediatePropagation()
    }
  }
}

watch(
  () => activeCue.value?.id ?? null,
  async (newId, oldId) => {
    pointerDownInsidePanel = false

    if (newId !== null && oldId == null) {
      previouslyFocusedElement = document.activeElement instanceof HTMLElement ? document.activeElement : null
      lockBodyScroll()
      window.addEventListener('keydown', handleKeydown, true)
    }

    if (newId !== null) {
      await nextTick()
      if (activeCue.value?.id !== newId) return
      focusActiveControl()
      return
    }

    if (oldId != null) {
      window.removeEventListener('keydown', handleKeydown, true)
      unlockBodyScroll()
      if (previouslyFocusedElement && previouslyFocusedElement.isConnected) {
        previouslyFocusedElement.focus()
      }
      previouslyFocusedElement = null
    }
  },
  { flush: 'post', immediate: true }
)

watch(
  () => activeCue.value?.isProcessing ?? false,
  async (isProcessing, wasProcessing) => {
    if (!wasProcessing || isProcessing) return
    const currentId = activeCue.value?.id ?? null
    if (currentId === null) return
    await nextTick()
    if (activeCue.value?.id !== currentId || activeCue.value.isProcessing) return
    focusActiveControl()
  },
  { flush: 'post' }
)

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown, true)
  unlockBodyScroll()
  previouslyFocusedElement = null
  pointerDownInsidePanel = false
})
</script>

<template>
  <Teleport to="body">
    <Transition name="dialog-fade">
      <div
        v-if="activeCue"
        data-testid="dialog-backdrop"
        class="fixed inset-0 z-[var(--z-dialog)] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
        @pointerdown="handleBackdropPointerDown"
        @mousedown="handleBackdropPointerDown"
        @click.self="handleBackdropClick"
      >
        <div
          ref="panelRef"
          tabindex="-1"
          :role="dialogRole"
          aria-modal="true"
          :aria-labelledby="titleId"
          :aria-describedby="descId"
          :aria-busy="activeCue.isProcessing ? 'true' : undefined"
          data-testid="dialog-panel"
          :data-dialog-kind="activeCue.kind"
          :data-dialog-icon="activeCue.icon"
          :data-dialog-variant="activeCue.variant"
          class="dialog-panel w-full max-w-md rounded-xl bg-background text-text border border-secondary/50 shadow-2xl p-6 flex flex-col items-center text-center gap-4 focus:outline-none"
          @keydown.stop
        >
          <div
            class="w-14 h-14 rounded-full border flex items-center justify-center text-2xl shrink-0"
            :class="iconToneMap[activeCue.icon]"
          >
            <font-awesome-icon :icon="iconNameMap[activeCue.icon]" />
          </div>

          <h2 :id="titleId" data-testid="dialog-title" class="text-lg font-bold text-text whitespace-pre-line break-words">
            {{ activeCue.title }}
          </h2>

          <p
            v-if="activeCue.text"
            :key="activeCue.id"
            :id="descId"
            data-testid="dialog-text"
            class="text-sm text-text/85 leading-relaxed whitespace-pre-line break-words max-h-60 overflow-y-auto custom-scrollbar w-full"
          >
            {{ activeCue.text }}
          </p>

          <!-- Prompt Form Input -->
          <div v-if="activeCue.kind === 'prompt'" class="w-full text-left space-y-1.5">
            <label
              v-if="activeCue.inputLabel"
              :for="inputId"
              data-testid="dialog-input-label"
              class="block text-xs font-semibold text-text/80"
            >
              {{ activeCue.inputLabel }}
            </label>

            <textarea
              v-if="activeCue.inputType === 'textarea'"
              :id="inputId"
              ref="inputRef"
              rows="3"
              data-testid="dialog-input"
              :value="activeCue.inputValue"
              :placeholder="activeCue.inputPlaceholder"
              :disabled="activeCue.isProcessing"
              :aria-invalid="activeCue.errorMessage ? 'true' : undefined"
              :aria-describedby="errorId"
              class="w-full rounded-lg border border-secondary/60 bg-background px-3 py-2 text-sm text-text focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary disabled:opacity-60 resize-y"
              @input="handleInputChange"
            ></textarea>

            <select
              v-else-if="activeCue.inputType === 'select'"
              :id="inputId"
              ref="inputRef"
              data-testid="dialog-input"
              :value="activeCue.inputValue"
              :disabled="activeCue.isProcessing"
              :aria-invalid="activeCue.errorMessage ? 'true' : undefined"
              :aria-describedby="errorId"
              class="w-full rounded-lg border border-secondary/60 bg-background px-3 py-2 text-sm text-text focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary disabled:opacity-60"
              @change="handleInputChange"
            >
              <option v-if="activeCue.inputPlaceholder" value="" disabled>
                {{ activeCue.inputPlaceholder }}
              </option>
              <option v-for="opt in activeCue.inputOptions ?? []" :key="opt.value" :value="opt.value">
                {{ opt.label }}
              </option>
            </select>

            <input
              v-else
              :id="inputId"
              ref="inputRef"
              :type="activeCue.inputType || 'text'"
              data-testid="dialog-input"
              :value="activeCue.inputValue"
              :placeholder="activeCue.inputPlaceholder"
              :disabled="activeCue.isProcessing"
              :aria-invalid="activeCue.errorMessage ? 'true' : undefined"
              :aria-describedby="errorId"
              class="w-full rounded-lg border border-secondary/60 bg-background px-3 py-2 text-sm text-text focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary disabled:opacity-60"
              @input="handleInputChange"
              @keydown.enter="handlePromptInputEnter"
            />
          </div>

          <!-- Inline Validation / Async Failure Banner (Plain Text, XSS-Safe) -->
          <p
            v-if="activeCue.errorMessage"
            :id="errorId"
            role="alert"
            data-testid="dialog-error"
            class="w-full text-xs text-danger bg-danger/10 border border-danger/25 rounded-lg px-3 py-2 text-left whitespace-pre-line break-words"
          >
            {{ activeCue.errorMessage }}
          </p>

          <div class="w-full flex flex-wrap items-center justify-center gap-2 pt-2">
            <button
              v-if="activeCue.showCancel"
              ref="cancelBtnRef"
              type="button"
              data-testid="dialog-cancel"
              :disabled="activeCue.isProcessing"
              class="bg-secondary hover:opacity-90 text-text font-semibold py-2.5 px-5 rounded-lg transition-all focus:outline-none focus:ring-2 focus:ring-primary/50 disabled:opacity-60 disabled:cursor-not-allowed"
              @click="cancelActiveCue"
            >
              {{ activeCue.cancelText }}
            </button>

            <button
              v-if="activeCue.showDeny"
              type="button"
              data-testid="dialog-deny"
              :disabled="activeCue.isProcessing"
              class="bg-danger hover:opacity-90 text-on-danger font-semibold py-2.5 px-5 rounded-lg transition-all inline-flex items-center justify-center gap-2 focus:outline-none focus:ring-2 focus:ring-danger/50 disabled:opacity-60 disabled:cursor-not-allowed"
              @click="handleDenyClick"
            >
              <font-awesome-icon
                v-if="activeCue.isProcessing && activeCue.processingAction === 'deny'"
                icon="fa-solid fa-spinner"
                class="animate-spin"
                data-testid="dialog-deny-spinner"
              />
              <span>{{ activeCue.denyText }}</span>
            </button>

            <button
              ref="confirmBtnRef"
              type="button"
              data-testid="dialog-confirm"
              :disabled="activeCue.isProcessing"
              class="font-semibold py-2.5 px-5 rounded-lg transition-all inline-flex items-center justify-center gap-2 focus:outline-none focus:ring-2 disabled:opacity-60 disabled:cursor-not-allowed"
              :class="confirmToneMap[activeCue.variant]"
              @click="handleConfirmClick"
            >
              <font-awesome-icon
                v-if="activeCue.isProcessing && activeCue.processingAction === 'confirm'"
                icon="fa-solid fa-spinner"
                class="animate-spin"
                data-testid="dialog-confirm-spinner"
              />
              <span>{{ activeCue.confirmText }}</span>
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.dialog-fade-enter-active,
.dialog-fade-leave-active {
  transition: opacity 0.18s ease;
}

.dialog-fade-enter-active .dialog-panel,
.dialog-fade-leave-active .dialog-panel {
  transition: transform 0.18s ease, opacity 0.18s ease;
}

.dialog-fade-enter-from,
.dialog-fade-leave-to {
  opacity: 0;
}

.dialog-fade-enter-from .dialog-panel,
.dialog-fade-leave-to .dialog-panel {
  opacity: 0;
  transform: scale(0.95);
}
</style>
