<script setup lang="ts">
import { computed, ref, toRef } from 'vue'
import { arrow, autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/vue'
import type { HelpPlacement } from '@/core/domain/contextualHelp.types'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { Z_LAYER } from '@/core/presentation/constants/zLayers'

defineOptions({
  inheritAttrs: false
})

const props = withDefaults(
  defineProps<{
    show: boolean
    referenceEl: HTMLElement | null
    title?: string
    loading?: boolean
    placement?: HelpPlacement
    showArrow?: boolean
    interactive?: boolean
    closable?: boolean
    zIndex?: number
  }>(),
  {
    title: '',
    loading: false,
    placement: 'top',
    showArrow: true,
    interactive: false,
    closable: true,
    zIndex: Z_LAYER.popover
  }
)

const emit = defineEmits<{
  close: []
}>()

const { t } = useI18n()

const floatingRef = ref<HTMLDivElement | null>(null)
const floatingArrowRef = ref<HTMLDivElement | null>(null)

const {
  floatingStyles,
  middlewareData,
  placement: finalPlacement
} = useFloating(toRef(props, 'referenceEl'), floatingRef, {
  placement: computed(() => props.placement),
  strategy: 'fixed',
  middleware: [
    offset(8),
    flip({ padding: 12, fallbackAxisSideDirection: 'start' }),
    shift({ padding: 12, crossAxis: true }),
    props.showArrow ? arrow({ element: floatingArrowRef, padding: 6 }) : undefined
  ].filter(Boolean),
  whileElementsMounted: autoUpdate
})

const arrowBaseSide = computed<'top' | 'bottom' | 'left' | 'right'>(() => {
  const side = finalPlacement.value.split('-')[0]
  if (side === 'bottom' || side === 'left' || side === 'right') return side
  return 'top'
})

const arrowStyle = computed<Record<string, string>>(() => {
  const coords = middlewareData.value.arrow
  const side = arrowBaseSide.value
  const staticSideMap: Record<'top' | 'bottom' | 'left' | 'right', string> = {
    top: 'bottom',
    bottom: 'top',
    left: 'right',
    right: 'left'
  }
  const styles: Record<string, string> = {
    left: coords?.x != null ? `${coords.x}px` : '',
    top: coords?.y != null ? `${coords.y}px` : '',
    [staticSideMap[side]]: '-5px'
  }
  if (side === 'top' || side === 'left') styles.borderTop = 'none'
  if (side === 'top' || side === 'right') styles.borderLeft = 'none'
  if (side === 'bottom' || side === 'left') styles.borderRight = 'none'
  if (side === 'bottom' || side === 'right') styles.borderBottom = 'none'
  return styles
})
</script>

<template>
  <Teleport to="body">
    <Transition name="detail-popover-fade">
      <div
        v-if="show"
        ref="floatingRef"
        role="dialog"
        :aria-label="title || undefined"
        :style="[floatingStyles, { zIndex }]"
        v-bind="$attrs"
        class="fixed min-w-[180px] max-w-[min(22rem,calc(100vw-1.5rem))] rounded-xl border border-secondary/50 bg-background text-xs text-text shadow-xl backdrop-blur-md"
        :class="!interactive ? 'pointer-events-none' : ''"
        @click.stop
      >
        <div class="max-h-[calc(100dvh-2rem)] overflow-y-auto p-3 custom-scrollbar">
          <div
            v-if="title || (interactive && closable)"
            class="mb-2 flex items-center justify-between gap-2 border-b border-primary/40 pb-1.5"
          >
            <div v-if="title" class="text-[10px] font-bold uppercase tracking-wider text-primary truncate">
              {{ title }}
            </div>
            <button
              v-if="interactive && closable"
              type="button"
              class="shrink-0 rounded p-0.5 text-text/45 hover:bg-secondary/20 hover:text-text transition-colors"
              :aria-label="t('common.btn.close')"
              @click.stop="emit('close')"
            >
              <font-awesome-icon icon="fa-solid fa-xmark" class="text-xs" aria-hidden="true" />
            </button>
          </div>

          <div v-if="loading" class="flex items-center justify-center py-2">
            <font-awesome-icon icon="fa-solid fa-circle-notch" spin class="text-lg text-primary" aria-hidden="true" />
          </div>

          <slot v-else />
        </div>

        <div
          v-if="showArrow"
          ref="floatingArrowRef"
          class="pointer-events-none absolute h-2.5 w-2.5 rotate-45 border border-secondary/50 bg-background"
          :style="arrowStyle"
          aria-hidden="true"
        />
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.detail-popover-fade-enter-active,
.detail-popover-fade-leave-active {
  transition:
    opacity 0.16s ease,
    transform 0.16s ease;
}

.detail-popover-fade-enter-from,
.detail-popover-fade-leave-to {
  opacity: 0;
  transform: translateY(3px);
}
</style>
