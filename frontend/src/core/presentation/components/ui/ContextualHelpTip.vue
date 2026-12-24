<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId, watch } from 'vue'
import { arrow, autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/vue'
import { getHelpMetric } from '@/core/application/helpRegistry'
import type { HelpMetricId, HelpPlacement } from '@/core/domain/contextualHelp.types'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useMobile } from '@/core/presentation/composables/useMobile'
import { useScopedPopover } from '@/core/presentation/composables/useScopedPopover'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'

defineOptions({
  inheritAttrs: false
})

const props = withDefaults(
  defineProps<{
    metricId?: HelpMetricId
    title?: string
    placement?: HelpPlacement
    enableHover?: boolean
    label?: string
    iconClass?: string
  }>(),
  {
    placement: 'top',
    enableHover: true,
    iconClass: 'text-xs'
  }
)

const { t } = useI18n()
const { isMobile } = useMobile()
const popoverId = `help-tip-${useId()}`

const triggerRef = ref<HTMLButtonElement | null>(null)
const floatingRef = ref<HTMLDivElement | null>(null)
const floatingArrowRef = ref<HTMLDivElement | null>(null)

const isOpen = ref(false)
const isPinned = ref(false)
let hoverCloseTimer: ReturnType<typeof setTimeout> | null = null

const metric = computed(() => (props.metricId ? getHelpMetric(props.metricId) : null))

const resolvedTitle = computed(() => {
  if (props.title) return props.title
  if (metric.value) return t(metric.value.titleKey)
  return ''
})

const triggerLabel = computed(() => {
  if (props.label) return props.label
  if (resolvedTitle.value) return t('help.tip.aria_label', { title: resolvedTitle.value })
  return t('help.tip.aria_label_default')
})

const { zIndex } = useScopedPopover(isOpen, close, 'popover')

const {
  floatingStyles,
  middlewareData,
  placement: finalPlacement
} = useFloating(triggerRef, floatingRef, {
  placement: computed(() => props.placement),
  strategy: 'fixed',
  middleware: [
    offset(8),
    flip({ padding: 12, fallbackAxisSideDirection: 'start' }),
    shift({ padding: 12, crossAxis: true }),
    arrow({ element: floatingArrowRef, padding: 6 })
  ],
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

function clearHoverTimer(): void {
  if (hoverCloseTimer !== null) {
    clearTimeout(hoverCloseTimer)
    hoverCloseTimer = null
  }
}

function close(): void {
  clearHoverTimer()
  isPinned.value = false
  isOpen.value = false
}

function handleToggle(): void {
  clearHoverTimer()
  if (isOpen.value && isPinned.value) {
    close()
    return
  }
  isPinned.value = true
  isOpen.value = true
}

function handlePointerEnter(): void {
  if (!props.enableHover || isMobile.value) return
  clearHoverTimer()
  isOpen.value = true
}

function handlePointerLeave(): void {
  if (!props.enableHover || isMobile.value || isPinned.value) return
  clearHoverTimer()
  hoverCloseTimer = setTimeout(() => {
    if (!isPinned.value) {
      isOpen.value = false
    }
  }, 120)
}

function handleDocumentPointerDown(event: PointerEvent): void {
  if (!isOpen.value) return
  const target = event.target as Node | null
  if (!target) return
  if (triggerRef.value?.contains(target) || floatingRef.value?.contains(target)) {
    return
  }
  close()
}

watch(
  isOpen,
  open => {
    if (typeof document === 'undefined') return
    if (open) {
      document.addEventListener('pointerdown', handleDocumentPointerDown, true)
    } else {
      document.removeEventListener('pointerdown', handleDocumentPointerDown, true)
    }
  },
  { flush: 'sync' }
)

onBeforeUnmount(() => {
  clearHoverTimer()
  if (typeof document !== 'undefined') {
    document.removeEventListener('pointerdown', handleDocumentPointerDown, true)
  }
})
</script>

<template>
  <span class="inline-flex items-center align-middle shrink-0">
    <button
      ref="triggerRef"
      type="button"
      class="inline-flex items-center justify-center rounded-full p-0.5 text-muted hover:text-primary-ink focus-visible:text-primary-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 active:scale-95 transition-colors cursor-pointer"
      :class="isOpen ? 'text-primary-ink' : ''"
      :aria-expanded="isOpen"
      :aria-controls="isOpen ? popoverId : undefined"
      aria-haspopup="dialog"
      :aria-label="triggerLabel"
      @click.stop="handleToggle"
      @pointerdown.stop
      @keydown.enter.stop
      @keydown.space.stop
      @mouseenter="handlePointerEnter"
      @mouseleave="handlePointerLeave"
    >
      <font-awesome-icon icon="fa-solid fa-info-circle" :class="iconClass" aria-hidden="true" />
    </button>

    <Teleport to="body">
      <Transition name="help-tip-fade">
        <div
          v-if="isOpen"
          :id="popoverId"
          ref="floatingRef"
          role="dialog"
          :aria-label="resolvedTitle || triggerLabel"
          v-bind="$attrs"
          :style="[floatingStyles, { zIndex }]"
          class="fixed w-[min(18rem,calc(100vw-1.5rem))] rounded-xl border border-border bg-surface text-left text-xs font-normal normal-case tracking-normal text-text shadow-xl whitespace-normal"
          @click.stop
          @mouseenter="handlePointerEnter"
          @mouseleave="handlePointerLeave"
        >
          <div class="max-h-[calc(100dvh-2rem)] overflow-y-auto p-3.5">
            <div class="flex items-start justify-between gap-2 mb-2">
              <h4 v-if="resolvedTitle" class="text-xs font-bold text-primary leading-snug">
                {{ resolvedTitle }}
              </h4>
              <BaseIconButton
                size="xs"
                variant="ghost"
                tone="neutral"
                icon="fa-solid fa-xmark"
                :aria-label="t('common.btn.close')"
                class="shrink-0 -mt-1 -mr-1"
                @click.stop="close"
              />
            </div>

            <div v-if="metric" class="space-y-2.5 leading-relaxed">
              <p class="text-text/80">{{ t(metric.summaryKey) }}</p>

              <div
                v-if="metric.formulaKey"
                class="rounded-lg border border-border/70 bg-secondary/10 px-2.5 py-2 text-[11px] font-mono text-text/90 flex items-start gap-2"
              >
                <font-awesome-icon icon="fa-solid fa-calculator" class="text-primary mt-0.5 shrink-0" aria-hidden="true" />
                <span>{{ t(metric.formulaKey) }}</span>
              </div>

              <div
                v-if="metric.readingGuideKey"
                class="rounded-lg border border-primary/20 bg-primary/5 px-2.5 py-2 text-[11px] text-text/80 flex items-start gap-2"
              >
                <font-awesome-icon icon="fa-solid fa-lightbulb" class="text-warning mt-0.5 shrink-0" aria-hidden="true" />
                <span>{{ t(metric.readingGuideKey) }}</span>
              </div>
            </div>

            <div v-else class="text-text/80 leading-relaxed">
              <slot />
            </div>
          </div>

          <div
            ref="floatingArrowRef"
            class="absolute h-2.5 w-2.5 rotate-45 border border-border bg-surface pointer-events-none"
            :style="arrowStyle"
            aria-hidden="true"
          />
        </div>
      </Transition>
    </Teleport>
  </span>
</template>

<style scoped>
.help-tip-fade-enter-active,
.help-tip-fade-leave-active {
  transition:
    opacity 0.16s ease,
    transform 0.16s ease;
}

.help-tip-fade-enter-from,
.help-tip-fade-leave-to {
  opacity: 0;
  transform: translateY(3px);
}
</style>
