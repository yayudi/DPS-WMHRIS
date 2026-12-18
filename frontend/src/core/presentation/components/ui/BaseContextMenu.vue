<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { createReusableTemplate } from '@vueuse/core'
import { isCueOpen } from '@/core/presentation/composables/useCue'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useMobile } from '@/core/presentation/composables/useMobile'
import { useBackdropDismiss } from '@/core/presentation/composables/useBackdropDismiss'
import { useScopedPopover } from '@/core/presentation/composables/useScopedPopover'

export type ContextMenuBoundary = 'viewport' | 'modal'

export interface ContextMenuOption {
  label?: string
  action?: string
  icon?: string | string[]
  divider?: boolean
  danger?: boolean
  disabled?: boolean
  shortcut?: string
}

/**
 * Slot props exposed to the `#header` scoped slot of {@link BaseContextMenu}.
 */
export interface ContextMenuHeaderSlotProps {
  isSheetMode: boolean
  close: () => void
}

/**
 * Slot props exposed to the `#item` scoped slot of {@link BaseContextMenu}.
 */
export interface ContextMenuItemSlotProps {
  item: ContextMenuOption
  index: number
  isSheetMode: boolean
}

/**
 * Slot props exposed to the `#default` scoped slot of {@link BaseContextMenu}.
 */
export interface ContextMenuDefaultSlotProps {
  isSheetMode: boolean
  close: () => void
  options: ContextMenuOption[]
}

interface MenuBounds {
  left: number
  top: number
  right: number
  bottom: number
}

const props = withDefaults(
  defineProps<{
    visible?: boolean
    x?: number
    y?: number
    options?: ContextMenuOption[]
    viewportPadding?: number
    boundary?: ContextMenuBoundary
    mobileSheet?: boolean
    title?: string
  }>(),
  {
    visible: false,
    x: 0,
    y: 0,
    options: () => [],
    viewportPadding: 8,
    boundary: 'viewport',
    mobileSheet: true,
    title: ''
  }
)

const emit = defineEmits<{
  close: []
  action: [action: string | undefined]
}>()

defineSlots<{
  header?: (props: ContextMenuHeaderSlotProps) => unknown
  item?: (props: ContextMenuItemSlotProps) => unknown
  default?: (props: ContextMenuDefaultSlotProps) => unknown
}>()

const [DefineMenuBody, ReuseMenuBody] = createReusableTemplate()
const { t } = useI18n()
const { isMobile: viewportIsMobile } = useMobile()

const menuRef = ref<HTMLElement | null>(null)
const adjustedX = ref(0)
const adjustedY = ref(0)
const transformOrigin = ref('top left')
const isPositioned = ref(false)
const modalMaxWidth = ref<string | undefined>(undefined)
const modalMaxHeight = ref<string | undefined>(undefined)

let previouslyFocusedElement: HTMLElement | null = null
let wasFocusInsideMenuOnClose = false
let skipFocusRestoreOnClose = false
let activeListenersBound = false
let boundModalScrollEl: HTMLElement | null = null
let previousBodyOverflow: string | null = null

const closeMenu = (): void => {
  if (!props.visible) return
  if (hasModalAbove()) {
    skipFocusRestoreOnClose = true
  }
  emit('close')
}

const { modal, zIndex: resolvedZIndex, hasModalAbove, hasBlockingLayerAbove } = useScopedPopover(
  () => props.visible,
  closeMenu,
  'menu'
)

const isMobileViewport = computed<boolean>(() => modal?.isMobile.value ?? viewportIsMobile.value)
const isSheetMode = computed<boolean>(() => props.mobileSheet && isMobileViewport.value)

const lockBodyScroll = (): void => {
  if (previousBodyOverflow !== null) return
  previousBodyOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
}

const unlockBodyScroll = (): void => {
  if (previousBodyOverflow === null) return
  document.body.style.overflow = previousBodyOverflow
  previousBodyOverflow = null
}

const getBoundary = (): { bounds: MenuBounds; scopedToModal: boolean } => {
  if (props.boundary === 'modal' && modal?.panelEl.value) {
    const rect = modal.panelEl.value.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) {
      return {
        bounds: {
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom
        },
        scopedToModal: true
      }
    }
  }
  return {
    bounds: {
      left: 0,
      top: 0,
      right: window.innerWidth,
      bottom: window.innerHeight
    },
    scopedToModal: false
  }
}

const adjustPosition = (): void => {
  const padding = props.viewportPadding
  const rawX = Number.isFinite(props.x) ? props.x : 0
  const rawY = Number.isFinite(props.y) ? props.y : 0

  const { bounds, scopedToModal } = getBoundary()
  if (scopedToModal) {
    modalMaxWidth.value = `${Math.max(120, Math.floor(bounds.right - bounds.left - padding * 2))}px`
    modalMaxHeight.value = `${Math.max(100, Math.floor(bounds.bottom - bounds.top - padding * 2))}px`
  } else {
    modalMaxWidth.value = undefined
    modalMaxHeight.value = undefined
  }

  const rect = menuRef.value?.getBoundingClientRect()
  const menuW = rect?.width || menuRef.value?.offsetWidth || 200
  const menuH = rect?.height || menuRef.value?.offsetHeight || 0

  const minX = bounds.left + padding
  const maxX = Math.max(minX, bounds.right - menuW - padding)
  let nextX = rawX
  let flippedX = false
  if (rawX + menuW + padding > bounds.right) {
    nextX = rawX - menuW
    flippedX = true
  }
  nextX = Math.min(Math.max(minX, nextX), maxX)

  const minY = bounds.top + padding
  const maxY = Math.max(minY, bounds.bottom - menuH - padding)
  let nextY = rawY
  let flippedY = false
  if (rawY + menuH + padding > bounds.bottom) {
    nextY = rawY - menuH
    flippedY = true
  }
  nextY = Math.min(Math.max(minY, nextY), maxY)

  adjustedX.value = Math.round(nextX)
  adjustedY.value = Math.round(nextY)
  transformOrigin.value = `${flippedY ? 'bottom' : 'top'} ${flippedX ? 'right' : 'left'}`
}

const handleOutsideEvent = (event: MouseEvent): void => {
  const target = event.target as Node | null
  if (!props.visible || isSheetMode.value || hasBlockingLayerAbove()) return
  if (menuRef.value && target && !menuRef.value.contains(target)) {
    closeMenu()
  }
}

const handleScroll = (event: Event): void => {
  if (!props.visible || isSheetMode.value) return
  const target = event.target as Node | null
  if (menuRef.value && target && (target === menuRef.value || menuRef.value.contains(target))) {
    return
  }
  closeMenu()
}

const handleResize = (): void => {
  if (props.visible && !isSheetMode.value) {
    adjustPosition()
  }
}

const { handleBackdropPointerDown, handleBackdropClick } = useBackdropDismiss({
  canDismiss: () => !hasBlockingLayerAbove(),
  onDismiss: closeMenu,
  resetSources: [() => props.visible, isSheetMode]
})

const bindModalScrollListener = (scrollEl: HTMLElement | null): void => {
  if (boundModalScrollEl === scrollEl) return
  if (boundModalScrollEl) {
    boundModalScrollEl.removeEventListener('scroll', handleScroll)
    boundModalScrollEl = null
  }
  if (props.visible && !isSheetMode.value && scrollEl) {
    scrollEl.addEventListener('scroll', handleScroll, { passive: true })
    boundModalScrollEl = scrollEl
  }
}

const bindActiveListeners = (): void => {
  if (!activeListenersBound) {
    document.addEventListener('click', handleOutsideEvent)
    document.addEventListener('contextmenu', handleOutsideEvent)
    window.addEventListener('scroll', handleScroll, { capture: true, passive: true })
    window.addEventListener('resize', handleResize)
    activeListenersBound = true
  }
  bindModalScrollListener(modal?.scrollEl.value ?? null)
}

const unbindActiveListeners = (): void => {
  if (activeListenersBound) {
    document.removeEventListener('click', handleOutsideEvent)
    document.removeEventListener('contextmenu', handleOutsideEvent)
    window.removeEventListener('scroll', handleScroll, true)
    window.removeEventListener('resize', handleResize)
    activeListenersBound = false
  }
  bindModalScrollListener(null)
}

const getEnabledMenuButtons = (): HTMLButtonElement[] => {
  if (!menuRef.value) return []
  return Array.from(
    menuRef.value.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not(:disabled)')
  )
}

const isEditableTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target.isContentEditable
  )
}

const handleMenuKeydown = (event: KeyboardEvent): void => {
  if (!props.visible) return

  if (event.key === 'Tab') {
    event.preventDefault()
    closeMenu()
    return
  }

  if (isEditableTarget(event.target)) {
    return
  }

  const buttons = getEnabledMenuButtons()
  const activeButton = document.activeElement as HTMLButtonElement | null
  const currentIndex = activeButton ? buttons.indexOf(activeButton) : -1

  switch (event.key) {
    case 'ArrowDown': {
      event.preventDefault()
      if (buttons.length === 0) return
      const nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % buttons.length
      buttons[nextIndex]?.focus({ preventScroll: true })
      break
    }
    case 'ArrowUp': {
      event.preventDefault()
      if (buttons.length === 0) return
      const prevIndex = currentIndex <= 0 ? buttons.length - 1 : currentIndex - 1
      buttons[prevIndex]?.focus({ preventScroll: true })
      break
    }
    case 'Home': {
      event.preventDefault()
      buttons[0]?.focus({ preventScroll: true })
      break
    }
    case 'End': {
      event.preventDefault()
      buttons[buttons.length - 1]?.focus({ preventScroll: true })
      break
    }
    case 'Enter':
    case ' ': {
      if (currentIndex !== -1) {
        event.preventDefault()
        buttons[currentIndex]?.click()
      }
      break
    }
  }
}

const handleItemClick = (item: ContextMenuOption): void => {
  if (item.disabled) return
  emit('action', item.action)
  closeMenu()
}

watch(
  () => props.visible,
  (isVisible, wasVisible) => {
    if (isVisible && !wasVisible) {
      skipFocusRestoreOnClose = false
      isPositioned.value = isSheetMode.value
      previouslyFocusedElement =
        document.activeElement instanceof HTMLElement ? document.activeElement : null
    } else if (!isVisible && wasVisible) {
      wasFocusInsideMenuOnClose = Boolean(
        menuRef.value &&
          document.activeElement instanceof Node &&
          menuRef.value.contains(document.activeElement)
      )
      isPositioned.value = false
      unbindActiveListeners()
    }
  },
  { immediate: true, flush: 'sync' }
)

watch(
  [() => props.visible, isSheetMode],
  ([isVisible, sheetMode]) => {
    if (isVisible && sheetMode) {
      lockBodyScroll()
    } else {
      unlockBodyScroll()
    }
  },
  { immediate: true, flush: 'sync' }
)

watch(isSheetMode, sheetActive => {
  if (!props.visible) return
  if (sheetActive) {
    unbindActiveListeners()
    isPositioned.value = true
  } else {
    void nextTick().then(() => {
      if (!props.visible || !menuRef.value || isSheetMode.value) return
      adjustPosition()
      isPositioned.value = true
      bindActiveListeners()
    })
  }
})

watch(
  () => modal?.scrollEl.value ?? null,
  scrollEl => {
    if (props.visible && !isSheetMode.value) {
      bindModalScrollListener(scrollEl)
    }
  }
)

watch(
  [() => props.visible, () => props.x, () => props.y, () => props.options, () => props.boundary],
  async ([isVisible], prev) => {
    const wasVisible = prev?.[0] ?? false
    if (!isVisible) {
      if (wasVisible && wasFocusInsideMenuOnClose && !skipFocusRestoreOnClose && !isCueOpen()) {
        await nextTick()
        const active = document.activeElement
        const focusTakenElsewhere =
          active instanceof HTMLElement &&
          active !== document.body &&
          (!menuRef.value || !menuRef.value.contains(active))
        if (!focusTakenElsewhere && previouslyFocusedElement?.isConnected) {
          previouslyFocusedElement.focus({ preventScroll: true })
        }
      }
      wasFocusInsideMenuOnClose = false
      skipFocusRestoreOnClose = false
      previouslyFocusedElement = null
      return
    }

    await nextTick()
    if (!props.visible || !menuRef.value) return

    if (isSheetMode.value) {
      unbindActiveListeners()
      isPositioned.value = true
    } else {
      adjustPosition()
      isPositioned.value = true
      bindActiveListeners()
    }

    if (!wasVisible) {
      menuRef.value.focus({ preventScroll: true })
    }
  },
  { immediate: true, flush: 'post' }
)

onUnmounted(() => {
  unbindActiveListeners()
  unlockBodyScroll()
  previouslyFocusedElement = null
  wasFocusInsideMenuOnClose = false
  skipFocusRestoreOnClose = false
})
</script>

<template>
  <DefineMenuBody>
    <slot :isSheetMode="isSheetMode" :close="closeMenu" :options="options">
      <template v-for="(item, index) in options" :key="index">
        <div v-if="item.divider" role="separator" class="h-px bg-secondary/10 my-1.5"></div>
        <button
          v-else
          type="button"
          role="menuitem"
          :aria-disabled="item.disabled || undefined"
          @click="handleItemClick(item)"
          class="w-full text-left flex items-center gap-3 transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary/50"
          :class="[
            isSheetMode ? 'min-h-[44px] px-4 py-3 text-base' : 'px-4 py-1.5',
            item.danger
              ? 'hover:bg-danger/10 focus-visible:bg-danger/10 text-danger'
              : 'hover:bg-secondary/10 focus-visible:bg-secondary/10 text-text/80 hover:text-text focus-visible:text-text',
            item.disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
          ]"
          :disabled="item.disabled"
        >
          <slot name="item" :item="item" :index="index" :isSheetMode="isSheetMode">
            <font-awesome-icon v-if="item.icon" :icon="item.icon" class="w-4 text-center opacity-70 shrink-0" />
            <span class="flex-1">{{ item.label }}</span>
            <span
              v-if="item.shortcut && !isSheetMode"
              class="text-[10px] text-text/40 tracking-widest font-mono ml-4"
            >
              {{ item.shortcut }}
            </span>
          </slot>
        </button>
      </template>
    </slot>
  </DefineMenuBody>

  <Teleport to="body">
    <Transition :name="isSheetMode ? 'sheet-slide' : 'fade-scale'" mode="out-in">
      <div
        v-if="visible && isSheetMode"
        key="sheet"
        data-testid="context-menu-backdrop"
        class="fixed inset-0 bg-text/60 flex items-end justify-center"
        :style="{ zIndex: resolvedZIndex }"
        @pointerdown="handleBackdropPointerDown"
        @mousedown="handleBackdropPointerDown"
        @click.self.stop="handleBackdropClick"
        @contextmenu.prevent
      >
        <div
          ref="menuRef"
          role="menu"
          aria-orientation="vertical"
          :aria-label="title || t('common.label.actions')"
          tabindex="-1"
          class="sheet-panel w-full bg-background border-t border-secondary/20 rounded-t-2xl shadow-2xl pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col max-h-[80vh] focus:outline-none"
          @click.stop
          @contextmenu.prevent
          @keydown="handleMenuKeydown"
        >
          <div class="w-10 h-1 rounded-full bg-secondary/40 mx-auto mb-2 shrink-0"></div>
          <div
            v-if="$slots.header || title"
            data-testid="context-menu-header"
            class="px-4 pb-2 border-b border-secondary/15 shrink-0"
          >
            <slot name="header" :isSheetMode="isSheetMode" :close="closeMenu">
              <div data-testid="context-menu-title" class="text-sm font-bold text-text truncate">
                {{ title }}
              </div>
            </slot>
          </div>
          <div class="overflow-y-auto custom-scrollbar flex-1 py-1">
            <ReuseMenuBody />
          </div>
          <div class="border-t border-secondary/15 pt-1 mt-1 px-2 shrink-0">
            <button
              type="button"
              data-testid="context-menu-cancel"
              class="w-full min-h-[44px] px-4 py-2.5 rounded-xl text-center text-sm font-semibold text-text/80 hover:bg-secondary/10 transition-colors cursor-pointer"
              @click="closeMenu"
            >
              {{ t('common.btn.cancel') }}
            </button>
          </div>
        </div>
      </div>

      <div
        v-else-if="visible"
        key="floating"
        ref="menuRef"
        role="menu"
        aria-orientation="vertical"
        :aria-label="title || t('common.label.actions')"
        tabindex="-1"
        class="fixed bg-background/95 backdrop-blur-md border border-secondary/20 shadow-xl rounded-lg py-1.5 min-w-[200px] max-w-[calc(100vw-16px)] max-h-[calc(100vh-16px)] overflow-y-auto text-sm focus:outline-none"
        :class="{ 'invisible pointer-events-none': !isPositioned }"
        :style="{
          top: `${adjustedY}px`,
          left: `${adjustedX}px`,
          zIndex: resolvedZIndex,
          transformOrigin,
          maxWidth: modalMaxWidth,
          maxHeight: modalMaxHeight
        }"
        @click.stop
        @contextmenu.prevent
        @keydown="handleMenuKeydown"
      >
        <div
          v-if="$slots.header"
          data-testid="context-menu-header"
          class="px-3.5 pt-1 pb-2 mb-1 border-b border-secondary/15"
        >
          <slot name="header" :isSheetMode="isSheetMode" :close="closeMenu" />
        </div>
        <ReuseMenuBody />
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.fade-scale-enter-active,
.fade-scale-leave-active {
  transition: opacity 0.15s ease, transform 0.15s cubic-bezier(0.16, 1, 0.3, 1);
}

.fade-scale-enter-from,
.fade-scale-leave-to {
  opacity: 0;
  transform: scale(0.95);
}

.sheet-slide-enter-active,
.sheet-slide-leave-active {
  transition: opacity 0.2s ease;
}

.sheet-slide-enter-active .sheet-panel,
.sheet-slide-leave-active .sheet-panel {
  transition: transform 0.2s ease-out;
}

.sheet-slide-enter-from,
.sheet-slide-leave-to {
  opacity: 0;
}

.sheet-slide-enter-from .sheet-panel,
.sheet-slide-leave-to .sheet-panel {
  transform: translateY(100%);
}
</style>
