<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { routeLocationKey } from 'vue-router'
import { arrow, autoUpdate, flip, offset, shift, useFloating, type Middleware } from '@floating-ui/vue'
import type { HelpWalkthroughStep } from '@/core/domain/contextualHelp.types'
import { useContextualHelp } from '@/core/presentation/composables/useContextualHelp'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useOverlayLayer } from '@/core/presentation/composables/useOverlayStack'
import { Z_LAYER } from '@/core/presentation/constants/zLayers'

const SPOTLIGHT_PADDING_PX = 6
const SPOTLIGHT_VIEWPORT_INSET_PX = 2
const VIEWPORT_PADDING_PX = 16
const DOCK_BOTTOM_OFFSET_PX = 24
const TALL_TARGET_VIEWPORT_RATIO = 0.65

interface SpotlightRect {
  top: number
  left: number
  width: number
  height: number
}

interface ViewportBounds {
  top: number
  left: number
  right: number
  bottom: number
}

interface WalkthroughClampData {
  isDetached: boolean
}

function clampNumber(value: number, min: number, max: number): number {
  if (max < min) return min
  return Math.min(Math.max(value, min), max)
}

function getViewportSize(): { width: number; height: number } {
  if (typeof window === 'undefined') return { width: 0, height: 0 }
  const docEl = typeof document !== 'undefined' ? document.documentElement : null
  const width = docEl?.clientWidth || window.innerWidth
  const height = docEl?.clientHeight || window.innerHeight
  return { width, height }
}

const keepWalkthroughInViewport: Middleware = {
  name: 'keepWalkthroughInViewport',
  fn(state) {
    const { width: viewportW, height: viewportH } = getViewportSize()
    if (viewportW <= 0 || viewportH <= 0) {
      return { x: state.x, y: state.y, data: { isDetached: false } satisfies WalkthroughClampData }
    }

    const { reference, floating } = state.rects
    const maxX = Math.max(VIEWPORT_PADDING_PX, viewportW - floating.width - VIEWPORT_PADDING_PX)
    const maxY = Math.max(VIEWPORT_PADDING_PX, viewportH - floating.height - VIEWPORT_PADDING_PX)

    let nextX = clampNumber(state.x, VIEWPORT_PADDING_PX, maxX)
    let nextY = clampNumber(state.y, VIEWPORT_PADDING_PX, maxY)

    const overlapsReference =
      reference.width > 0 &&
      reference.height > 0 &&
      nextX < reference.x + reference.width &&
      nextX + floating.width > reference.x &&
      nextY < reference.y + reference.height &&
      nextY + floating.height > reference.y

    const referenceOutOfView =
      reference.width > 0 &&
      reference.height > 0 &&
      (reference.y + reference.height <= 0 ||
        reference.y >= viewportH ||
        reference.x + reference.width <= 0 ||
        reference.x >= viewportW)

    let isDetached = overlapsReference || referenceOutOfView

    if (overlapsReference) {
      const spaceAbove = Math.max(0, reference.y)
      const spaceBelow = Math.max(0, viewportH - (reference.y + reference.height))
      const visLeft = Math.max(0, reference.x)
      const visRight = Math.min(viewportW, reference.x + reference.width)
      const anchorCenterX = visRight > visLeft ? (visLeft + visRight) / 2 : viewportW / 2

      nextX = clampNumber(anchorCenterX - floating.width / 2, VIEWPORT_PADDING_PX, maxX)
      if (spaceAbove > spaceBelow && reference.y >= 120) {
        nextY = VIEWPORT_PADDING_PX
      } else {
        nextY = clampNumber(viewportH - floating.height - DOCK_BOTTOM_OFFSET_PX, VIEWPORT_PADDING_PX, maxY)
      }
    } else if (Math.abs(nextX - state.x) > 1 || Math.abs(nextY - state.y) > 1) {
      isDetached = true
    }

    return {
      x: nextX,
      y: nextY,
      data: { isDetached } satisfies WalkthroughClampData
    }
  }
}

const { t } = useI18n()
const route = inject(routeLocationKey, null)

const {
  activeTourId,
  activeStepIndex,
  activeTour,
  getMountedTourSteps,
  nextStep,
  prevStep,
  endTour
} = useContextualHelp()

const isActive = computed(() => activeTourId.value !== null)
const mountedSteps = shallowRef<readonly HelpWalkthroughStep[]>([])
const targetEl = shallowRef<HTMLElement | null>(null)
const spotlightRect = ref<SpotlightRect | null>(null)
const floatingRef = ref<HTMLDivElement | null>(null)
const floatingArrowRef = ref<HTMLDivElement | null>(null)

let resizeObserver: ResizeObserver | null = null

const currentStep = computed<HelpWalkthroughStep | null>(() => {
  if (!isActive.value || mountedSteps.value.length === 0) return null
  return mountedSteps.value[activeStepIndex.value] ?? null
})

const isFirstStep = computed(() => activeStepIndex.value <= 0)
const isLastStep = computed(() => activeStepIndex.value >= mountedSteps.value.length - 1)

const backdropZIndex = Z_LAYER.popover + 19
const spotlightZIndex = Z_LAYER.popover + 20
const cardZIndex = Z_LAYER.popover + 21

useOverlayLayer(isActive, {
  kind: 'modal',
  onDismiss: () => endTour(false),
  getZIndex: () => cardZIndex
})

const {
  floatingStyles,
  middlewareData,
  placement: finalPlacement,
  update: updateFloatingPosition
} = useFloating(targetEl, floatingRef, {
  placement: computed(() => currentStep.value?.placement ?? 'bottom'),
  strategy: 'fixed',
  middleware: [
    offset(16),
    flip({ padding: VIEWPORT_PADDING_PX, fallbackAxisSideDirection: 'start' }),
    shift({ padding: VIEWPORT_PADDING_PX, crossAxis: true }),
    keepWalkthroughInViewport,
    arrow({ element: floatingArrowRef, padding: 12 })
  ],
  whileElementsMounted: autoUpdate
})

const isArrowHidden = computed<boolean>(() => {
  const clampData = middlewareData.value.keepWalkthroughInViewport as WalkthroughClampData | undefined
  return Boolean(clampData?.isDetached)
})

const arrowStyle = computed<Record<string, string>>(() => {
  const coords = middlewareData.value.arrow
  const rawSide = finalPlacement.value.split('-')[0]
  const side: 'top' | 'bottom' | 'left' | 'right' =
    rawSide === 'bottom' || rawSide === 'left' || rawSide === 'right' ? rawSide : 'top'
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

function getVisibleClipBounds(el: HTMLElement): ViewportBounds {
  const { width: viewportW, height: viewportH } = getViewportSize()
  let top = 0
  let left = 0
  let right = viewportW
  let bottom = viewportH

  if (typeof window === 'undefined' || viewportW <= 0 || viewportH <= 0) {
    return { top, left, right, bottom }
  }

  let parent: HTMLElement | null = el.parentElement
  while (parent && parent !== document.body && parent !== document.documentElement) {
    const style = window.getComputedStyle(parent)
    const clipsY = style.overflowY === 'auto' || style.overflowY === 'scroll'
    const clipsX = style.overflowX === 'auto' || style.overflowX === 'scroll'
    if (clipsY || clipsX) {
      const parentRect = parent.getBoundingClientRect()
      if (parentRect.width > 0 && parentRect.height > 0) {
        if (clipsY) {
          top = Math.max(top, parentRect.top)
          bottom = Math.min(bottom, parentRect.bottom)
        }
        if (clipsX) {
          left = Math.max(left, parentRect.left)
          right = Math.min(right, parentRect.right)
        }
      }
    }
    parent = parent.parentElement
  }

  return { top, left, right, bottom }
}

function updateSpotlightRect(): void {
  const el = targetEl.value
  if (!el || !el.isConnected) {
    spotlightRect.value = null
    return
  }
  const rect = el.getBoundingClientRect()
  const bounds = getVisibleClipBounds(el)

  if (bounds.right <= bounds.left || bounds.bottom <= bounds.top) {
    spotlightRect.value = {
      top: Math.max(0, rect.top - SPOTLIGHT_PADDING_PX),
      left: Math.max(0, rect.left - SPOTLIGHT_PADDING_PX),
      width: rect.width + SPOTLIGHT_PADDING_PX * 2,
      height: rect.height + SPOTLIGHT_PADDING_PX * 2
    }
    return
  }

  if (
    rect.width > 0 &&
    rect.height > 0 &&
    (rect.bottom <= bounds.top || rect.top >= bounds.bottom || rect.right <= bounds.left || rect.left >= bounds.right)
  ) {
    spotlightRect.value = null
    return
  }

  const inset = SPOTLIGHT_VIEWPORT_INSET_PX
  const clampedTop = Math.max(bounds.top + inset, rect.top - SPOTLIGHT_PADDING_PX)
  const clampedLeft = Math.max(bounds.left + inset, rect.left - SPOTLIGHT_PADDING_PX)
  const clampedRight = Math.min(bounds.right - inset, rect.right + SPOTLIGHT_PADDING_PX)
  const clampedBottom = Math.min(bounds.bottom - inset, rect.bottom + SPOTLIGHT_PADDING_PX)
  const width = clampedRight - clampedLeft
  const height = clampedBottom - clampedTop

  if (width <= 0 || height <= 0) {
    spotlightRect.value = null
    return
  }

  spotlightRect.value = {
    top: clampedTop,
    left: clampedLeft,
    width,
    height
  }
}

function detachObservers(): void {
  resizeObserver?.disconnect()
  resizeObserver = null
  if (typeof window !== 'undefined') {
    window.removeEventListener('resize', updateSpotlightRect)
    window.removeEventListener('scroll', updateSpotlightRect, true)
  }
}

function attachObservers(el: HTMLElement): void {
  detachObservers()
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(updateSpotlightRect)
    resizeObserver.observe(el)
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', updateSpotlightRect)
    window.addEventListener('scroll', updateSpotlightRect, true)
  }
}

async function syncCurrentStep(shouldScroll: boolean): Promise<void> {
  if (!activeTourId.value) {
    mountedSteps.value = []
    targetEl.value = null
    spotlightRect.value = null
    detachObservers()
    return
  }

  const steps = getMountedTourSteps(activeTourId.value)
  mountedSteps.value = steps

  if (steps.length === 0) {
    endTour(false)
    return
  }

  const safeIdx = Math.min(Math.max(activeStepIndex.value, 0), steps.length - 1)
  const step = steps[safeIdx]
  const el = typeof document !== 'undefined' ? document.querySelector<HTMLElement>(step.targetSelector) : null
  if (!el) {
    endTour(false)
    return
  }

  targetEl.value = el
  if (shouldScroll && typeof el.scrollIntoView === 'function') {
    const rect = el.getBoundingClientRect()
    const { height: viewportH } = getViewportSize()
    const isTallTarget = viewportH > 0 && rect.height > viewportH * TALL_TARGET_VIEWPORT_RATIO
    el.scrollIntoView({
      behavior: 'smooth',
      block: isTallTarget ? 'start' : 'center',
      inline: 'nearest'
    })
  }

  attachObservers(el)
  await nextTick()
  updateSpotlightRect()
  updateFloatingPosition()
}

function handleKeydownCapture(event: KeyboardEvent): void {
  if (!isActive.value || event.isComposing) return
  if (event.key === 'ArrowRight') {
    event.preventDefault()
    event.stopPropagation()
    event.stopImmediatePropagation()
    nextStep()
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    event.stopPropagation()
    event.stopImmediatePropagation()
    prevStep()
  }
}

watch(
  [activeTourId, activeStepIndex],
  ([tourId]) => {
    void syncCurrentStep(Boolean(tourId))
  },
  { immediate: true, flush: 'sync' }
)

watch(
  isActive,
  active => {
    if (typeof window === 'undefined') return
    if (active) {
      window.addEventListener('keydown', handleKeydownCapture, true)
    } else {
      window.removeEventListener('keydown', handleKeydownCapture, true)
      detachObservers()
    }
  },
  { immediate: true, flush: 'sync' }
)

watch(
  () => route?.fullPath,
  () => {
    if (isActive.value) {
      endTour(false)
    }
  }
)

onBeforeUnmount(() => {
  detachObservers()
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', handleKeydownCapture, true)
  }
})
</script>

<template>
  <Teleport to="body">
    <Transition name="walkthrough-fade">
      <div v-if="isActive && currentStep" class="fixed inset-0 pointer-events-none" :style="{ zIndex: backdropZIndex }">
        <!-- Dismiss backdrop -->
        <div
          class="fixed inset-0 pointer-events-auto"
          :class="spotlightRect ? 'bg-transparent' : 'bg-black/45'"
          :style="{ zIndex: backdropZIndex }"
          aria-hidden="true"
          @click="endTour(false)"
        />

        <!-- Spotlight frame -->
        <div
          v-if="spotlightRect"
          data-testid="walkthrough-spotlight"
          class="fixed rounded-xl border-2 border-primary pointer-events-none transition-all duration-200 ease-out"
          :style="{
            zIndex: spotlightZIndex,
            top: `${spotlightRect.top}px`,
            left: `${spotlightRect.left}px`,
            width: `${spotlightRect.width}px`,
            height: `${spotlightRect.height}px`,
            boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.45)'
          }"
          aria-hidden="true"
        />

        <!-- Floating Step Card -->
        <div
          ref="floatingRef"
          data-testid="walkthrough-card"
          role="dialog"
          aria-modal="true"
          :aria-label="t(currentStep.titleKey)"
          :style="[floatingStyles, { zIndex: cardZIndex }]"
          class="fixed pointer-events-auto w-[min(20rem,calc(100vw-2rem))] rounded-2xl border border-primary/40 bg-background text-text shadow-2xl"
          @click.stop
        >
          <div class="max-h-[calc(100dvh-2rem)] overflow-y-auto p-4">
            <div class="flex items-start justify-between gap-2 mb-1.5">
              <div class="min-w-0">
                <p v-if="activeTour" class="text-[10px] font-bold uppercase tracking-wider text-primary">
                  {{ t('help.tour.step_counter', { current: activeStepIndex + 1, total: mountedSteps.length }) }}
                  · {{ t(activeTour.titleKey) }}
                </p>
                <h3 class="text-sm font-bold text-text mt-0.5 leading-snug">
                  {{ t(currentStep.titleKey) }}
                </h3>
              </div>
              <button
                type="button"
                class="shrink-0 rounded-lg p-1 text-text/45 hover:bg-secondary/20 hover:text-text transition-colors"
                :aria-label="t('help.tour.skip')"
                @click="endTour(false)"
              >
                <font-awesome-icon icon="fa-solid fa-xmark" class="text-xs" aria-hidden="true" />
              </button>
            </div>

            <p class="text-xs leading-relaxed text-text/80">
              {{ t(currentStep.bodyKey) }}
            </p>

            <div class="mt-4 flex items-center justify-between gap-2">
              <button
                type="button"
                class="text-xs font-semibold text-text/55 hover:text-text transition-colors"
                @click="endTour(false)"
              >
                {{ t('help.tour.skip') }}
              </button>

              <div class="flex items-center gap-2">
                <button
                  v-if="!isFirstStep"
                  type="button"
                  class="inline-flex items-center gap-1 rounded-lg border border-secondary/40 bg-background px-2.5 py-1.5 text-xs font-bold text-text/80 hover:bg-secondary/15 transition-colors"
                  @click="prevStep"
                >
                  <font-awesome-icon icon="fa-solid fa-arrow-left" class="text-[10px]" aria-hidden="true" />
                  <span>{{ t('help.tour.back') }}</span>
                </button>

                <button
                  type="button"
                  class="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-background hover:bg-primary/90 transition-colors"
                  @click="nextStep"
                >
                  <span>{{ isLastStep ? t('help.tour.finish') : t('help.tour.next') }}</span>
                  <font-awesome-icon
                    :icon="isLastStep ? 'fa-solid fa-check' : 'fa-solid fa-arrow-right'"
                    class="text-[10px]"
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>
          </div>

          <div
            ref="floatingArrowRef"
            data-testid="walkthrough-arrow"
            :data-detached="isArrowHidden ? 'true' : 'false'"
            class="absolute h-2.5 w-2.5 rotate-45 border border-primary/40 bg-background pointer-events-none transition-opacity duration-150"
            :class="isArrowHidden ? 'opacity-0 invisible' : 'opacity-100 visible'"
            :style="arrowStyle"
            aria-hidden="true"
          />
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.walkthrough-fade-enter-active,
.walkthrough-fade-leave-active {
  transition: opacity 0.18s ease;
}

.walkthrough-fade-enter-from,
.walkthrough-fade-leave-to {
  opacity: 0;
}
</style>
