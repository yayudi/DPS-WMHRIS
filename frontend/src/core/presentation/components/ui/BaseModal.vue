<script setup lang="ts">
import { computed, inject, provide, ref } from 'vue'
import { useMobile } from '@/core/presentation/composables/useMobile'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useBackdropDismiss } from '@/core/presentation/composables/useBackdropDismiss'
import { useStackedOverlayLayer } from '@/core/presentation/composables/useStackedOverlayLayer'
import { Z_LAYER, parseTailwindZIndex } from '@/core/presentation/constants/zLayers'
import { MODAL_CONTEXT } from './modalContext'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'

export interface BaseModalProps {
  show?: boolean
  title?: string
  maxWidth?: string
  height?: string
  zIndex?: number
  zIndexClass?: string
}

const { isMobile } = useMobile()
const { t } = useI18n()

const props = withDefaults(defineProps<BaseModalProps>(), {
  show: false,
  title: 'Judul Modal',
  maxWidth: 'max-w-xl',
  height: '',
  zIndex: undefined,
  zIndexClass: undefined
})

const emit = defineEmits<{
  close: []
}>()

const parentModal = inject(MODAL_CONTEXT, null)
const panelRef = ref<HTMLElement | null>(null)
const bodyRef = ref<HTMLElement | null>(null)

const closeModal = (): void => {
  emit('close')
}

const { zIndex: resolvedZIndex, isTop } = useStackedOverlayLayer(() => props.show, {
  kind: 'modal',
  onDismiss: closeModal,
  parentZIndex: () => parentModal?.zIndex.value ?? null,
  zIndexOverride: () => {
    if (typeof props.zIndex === 'number' && Number.isFinite(props.zIndex)) {
      return props.zIndex
    }
    return parseTailwindZIndex(props.zIndexClass)
  }
})

const resolvedZIndexClass = computed<string>(() => {
  if (props.zIndexClass) return props.zIndexClass
  if (typeof props.zIndex === 'number' || parentModal) return ''
  return resolvedZIndex.value === Z_LAYER.modal ? 'z-[7000]' : ''
})

const { handleBackdropPointerDown, handleBackdropClick } = useBackdropDismiss({
  canDismiss: isTop,
  onDismiss: closeModal,
  resetSources: () => props.show
})

provide(MODAL_CONTEXT, {
  zIndex: resolvedZIndex,
  panelEl: panelRef,
  scrollEl: bodyRef,
  isMobile,
  isTop,
  close: closeModal
})
</script>

<template>
  <!-- Menggunakan <transition> untuk animasi muncul/hilang -->
  <transition
    :enter-active-class="isMobile ? 'transition ease-out duration-300' : 'transition ease-out duration-200'"
    :enter-from-class="isMobile ? 'transform translate-y-full opacity-0' : 'transform opacity-0 scale-95'"
    :enter-to-class="isMobile ? 'transform translate-y-0 opacity-100' : 'transform opacity-100 scale-100'"
    :leave-active-class="isMobile ? 'transition ease-in duration-200' : 'transition ease-in duration-100'"
    :leave-from-class="isMobile ? 'transform translate-y-0 opacity-100' : 'transform opacity-100 scale-100'"
    :leave-to-class="isMobile ? 'transform translate-y-full opacity-0' : 'transform opacity-0 scale-95'"
  >
    <!-- Backdrop (area gelap di belakang) -->
    <div
      v-if="show"
      @pointerdown="handleBackdropPointerDown"
      @mousedown="handleBackdropPointerDown"
      @click.self="handleBackdropClick"
      class="fixed inset-0 bg-text bg-opacity-60 flex justify-center transition-all duration-300"
      :class="[resolvedZIndexClass, isMobile ? 'items-end p-0' : 'items-center p-4']"
      :style="{ zIndex: resolvedZIndex }"
    >
      <!-- Panel Modal -->
      <div
        ref="panelRef"
        role="dialog"
        aria-modal="true"
        class="bg-surface border border-border/70 shadow-xl w-full flex flex-col transition-all duration-300 max-h-[90vh]"
        :class="isMobile ? 'max-w-full rounded-t-2xl rounded-b-none mb-0' : [height, maxWidth, 'rounded-xl']"
      >
        <!-- Header Modal -->
        <div class="px-4 py-3 flex justify-between items-center gap-3 shrink-0">
          <h3 class="font-bold text-text text-lg min-w-0 truncate">
            <!-- Slot untuk judul kustom jika diperlukan -->
            <slot name="title">{{ title === 'Judul Modal' ? t('common.modal.title') : title }}</slot>
          </h3>
          <BaseIconButton
            size="sm"
            variant="ghost"
            tone="neutral"
            icon="fa-solid fa-xmark"
            :aria-label="t('common.btn.close')"
            :title="t('common.btn.close')"
            class="shrink-0 -mr-1"
            @click="closeModal"
          />
        </div>

        <!-- Konten Utama Modal -->
        <div ref="bodyRef" class="px-4 pb-4 overflow-y-auto custom-scrollbar flex-1">
          <!-- Slot default untuk konten apa pun -->
          <slot />
        </div>

        <!-- Footer Modal (opsional) -->
        <div
          v-if="$slots.footer"
          class="py-3 px-4 bg-secondary/35 border-t border-border/60 flex justify-end gap-2 shrink-0"
          :class="isMobile ? 'rounded-none justify-center' : 'rounded-b-xl'"
        >
          <slot name="footer" />
        </div>
      </div>
    </div>
  </transition>
</template>
