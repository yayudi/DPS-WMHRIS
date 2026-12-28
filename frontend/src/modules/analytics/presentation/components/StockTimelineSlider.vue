<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { analyticsApi } from '@/modules/analytics/infrastructure/analytics.api'
import { isCueOpen } from '@/core/presentation/composables/useCue'
import { useContextualHelp } from '@/core/presentation/composables/useContextualHelp'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'
import ContextualHelpBanner from '@/core/presentation/components/ui/ContextualHelpBanner.vue'
import { useI18n } from '@/core/infrastructure/localization'

interface TimelineAnomalyPoint {
  index: number
  x: number
  y: number
  type: 'up' | 'down'
  netChange: number
  createdAt?: string
  balanceAfter: number
}

const { t, dt } = useI18n()
const {
  isDrawerOpen,
  activeTourId,
  shouldShowTourPrompt,
  dismissPrompt,
  startTour
} = useContextualHelp()

const showTourPrompt = computed(() => shouldShowTourPrompt('stock_timeline') && !activeTourId.value)
const hoveredAnomaly = ref<TimelineAnomalyPoint | null>(null)

const handleStartTour = (): void => {
  startTour('stock_timeline')
}

const jumpToAnomaly = (point: TimelineAnomalyPoint): void => {
  sliderIndex.value = point.index
}

const props = withDefaults(
  defineProps<{
    productId: string | number
    buildings?: string[]
  }>(),
  {
    buildings: () => []
  }
)

const page = ref(1)
const limit = ref(100)

const isPending = ref(false)
const error = ref<any>(null)
const timelineResult = ref<{ data: any[]; totalPages: number }>({ data: [], totalPages: 1 })

const fetchTimeline = async () => {
  if (!props.productId) return
  isPending.value = true
  error.value = null
  try {
    const res = await analyticsApi.getProductStockTimeline(
      String(props.productId),
      page.value,
      limit.value,
      props.buildings
    )
    timelineResult.value = res.data
  } catch (err) {
    console.error(err) // Auto-added to prevent unused var
    error.value = err
  } finally {
    isPending.value = false
  }
}

onMounted(() => {
  fetchTimeline()
  window.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
})

watch(
  [() => props.productId, () => props.buildings, page],
  () => {
    fetchTimeline()
  },
  { deep: true }
)

const actualData = computed(() => timelineResult.value?.data || [])
const actualTotalPages = computed(() => timelineResult.value?.totalPages || 1)

const sliderIndex = ref(0)

// API returns newest first (index 0). We reverse it so slider left (0) is oldest, right (max) is newest.
const baseReversedData = computed(() => [...actualData.value].reverse())

// Movement Type Filter
const hiddenMovementTypes = ref<Set<string>>(new Set())

const availableMovementTypes = computed(() => {
  const types = new Set<string>(baseReversedData.value.map(d => d.movement_type))
  return Array.from(types).sort()
})

const toggleMovementTypeFilter = (type: string) => {
  const newSet = new Set(hiddenMovementTypes.value)
  if (newSet.has(type)) {
    newSet.delete(type)
  } else {
    newSet.add(type)
  }
  hiddenMovementTypes.value = newSet
  compareIndex.value = null // Reset compare mode on filter change
}

const reversedData = computed(() => {
  return baseReversedData.value.filter(d => !hiddenMovementTypes.value.has(d.movement_type))
})

watch(reversedData, newData => {
  if (newData.length > 0) {
    sliderIndex.value = newData.length - 1 // Default to newest point on load
  }
})

const currentPoint = computed(() => {
  if (reversedData.value.length === 0) return null
  return reversedData.value[sliderIndex.value]
})

// Since page 1 is newest, "Previous" means going to older records (page + 1)
const prevPage = () => {
  if (page.value < actualTotalPages.value) page.value++
}
const nextPage = () => {
  if (page.value > 1) page.value--
}

// UI helpers
const formatDate = (dateString?: string) => {
  if (!dateString) return '-'
  return dt(dateString) || '-'
}

// Keyboard Navigation & Sparkline
const handleKeydown = (e: KeyboardEvent) => {
  if (isCueOpen() || isDrawerOpen.value || activeTourId.value !== null || reversedData.value.length === 0) return
  // Jangan navigasi jika user sedang mengetik di input box (seperti kotak pencarian)
  const target = e.target as HTMLElement | null
  if (target && ['INPUT', 'TEXTAREA'].includes(target.tagName)) return

  if (e.key === 'ArrowLeft') {
    e.preventDefault()
    if (sliderIndex.value > 0) sliderIndex.value--
  } else if (e.key === 'ArrowRight') {
    e.preventDefault()
    if (sliderIndex.value < reversedData.value.length - 1) sliderIndex.value++
  }
}

const sparklinePoints = computed(() => {
  const data = reversedData.value
  if (data.length < 2) return ''

  const balances = data.map(d => d.balance_after)
  const min = Math.min(...balances)
  const max = Math.max(...balances)
  const range = max - min || 1 // Hindari division by zero

  const height = 40 // Relative height untuk SVG viewBox
  return data
    .map((d, i) => {
      const x = (i / (data.length - 1)) * 100
      const y = height - ((d.balance_after - min) / range) * height
      return `${x},${y}`
    })
    .join(' ')
})

const currentSparklineX = computed(() => {
  if (reversedData.value.length < 2) return 0
  return (sliderIndex.value / (reversedData.value.length - 1)) * 100
})

const anomalies = computed<TimelineAnomalyPoint[]>(() => {
  const data = reversedData.value
  if (data.length < 2) return []

  const balances = data.map(d => d.balance_after)
  const min = Math.min(...balances)
  const max = Math.max(...balances)
  const range = max - min || 1
  const height = 40

  const result: TimelineAnomalyPoint[] = []
  data.forEach((d, i) => {
    // Anomaly rule: change > 25% of balance range and magnitude > 5 pcs
    const isAnomaly = Math.abs(d.net_change) > range * 0.25 && Math.abs(d.net_change) > 5
    if (!isAnomaly) return

    result.push({
      index: i,
      x: (i / (data.length - 1)) * 100,
      y: height - ((d.balance_after - min) / range) * height,
      type: d.net_change > 0 ? 'up' : 'down',
      netChange: Number(d.net_change),
      createdAt: d.created_at,
      balanceAfter: Number(d.balance_after ?? 0)
    })
  })
  return result
})

const parsedNotes = computed(() => {
  if (!currentPoint.value || !currentPoint.value.notes) {
    return { text: t('analytics.timeline.default_note'), ref: null }
  }

  const notes = currentPoint.value.notes
  // Cari pola referensi seperti INV/..., SO-..., PO-...
  const refMatch = notes.match(/(?:Ref:|Invoice:|PO:)?\s*(INV\/[A-Za-z0-9/\-_]+|[A-Z]{2,3}-\d+)/i)

  if (refMatch) {
    const fullMatch = refMatch[0]
    const refCode = refMatch[1] || fullMatch.replace(/(?:Ref:|Invoice:|PO:)\s*/i, '')
    let cleanText = notes.replace(fullMatch, '').replace(/[()]/g, '').trim()
    if (cleanText.toLowerCase() === 'sale') cleanText = t('analytics.timeline.sale_text')

    return {
      text: cleanText || t('analytics.timeline.system_trx'),
      ref: refCode.trim()
    }
  }

  return { text: notes, ref: null }
})

// Mode Perbandingan (Compare Mode)
const compareIndex = ref<number | null>(null)

const toggleCompare = () => {
  if (compareIndex.value === null) {
    compareIndex.value = sliderIndex.value
  } else {
    compareIndex.value = null
  }
}

const compareStats = computed(() => {
  if (compareIndex.value === null || reversedData.value.length === 0) return null

  const startIdx = Math.min(compareIndex.value, sliderIndex.value)
  const endIdx = Math.max(compareIndex.value, sliderIndex.value)

  if (startIdx === endIdx) return { net: 0, in: 0, out: 0, adjust: 0 }

  let totalIn = 0
  let totalOut = 0
  let totalAdjust = 0

  for (let i = startIdx + 1; i <= endIdx; i++) {
    const mov = reversedData.value[i]
    if (mov.movement_type === 'ADJUSTMENT' || mov.movement_type === 'STOCK_OPNAME') {
      totalAdjust += mov.net_change
    } else if (mov.net_change > 0) {
      totalIn += mov.net_change
    } else if (mov.net_change < 0) {
      totalOut += Math.abs(mov.net_change)
    }
  }

  const netDelta = reversedData.value[endIdx].balance_after - reversedData.value[startIdx].balance_after

  return { net: netDelta, in: totalIn, out: totalOut, adjust: totalAdjust }
})

const compareSparklineX = computed(() => {
  if (compareIndex.value === null || reversedData.value.length < 2) return null
  return (compareIndex.value / (reversedData.value.length - 1)) * 100
})
</script>

<template>
  <div class="flex flex-col relative w-full h-full">
    <div class="max-w-3xl mx-auto w-full h-full">
      <!-- MAIN CONTENT -->
      <div v-if="isPending" class="py-20 flex flex-col items-center justify-center gap-4">
        <font-awesome-icon icon="fa-solid fa-circle-notch" spin class="text-4xl text-primary" />
        <p class="text-text/50 text-sm animate-pulse">{{ t('analytics.timeline.loading') }}</p>
      </div>

      <div
        v-else-if="error"
        class="py-20 flex items-center justify-center text-danger border border-danger/20 bg-danger/5 rounded-2xl"
      >
        {{ error.message }}
      </div>

      <div v-else-if="reversedData.length > 0" class="flex flex-col gap-6">
        <!-- Dismissible First-Visit Tour Prompt -->
        <div
          v-if="showTourPrompt"
          data-testid="timeline-tour-prompt"
          class="flex items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/5 px-4 py-2.5 text-xs text-text/80"
        >
          <button
            type="button"
            class="inline-flex items-center gap-2 font-semibold text-primary hover:underline text-left rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            @click="handleStartTour"
          >
            <font-awesome-icon icon="fa-solid fa-play-circle" class="text-sm shrink-0" aria-hidden="true" />
            <span>{{ t('analytics.timeline.tour_prompt') }}</span>
          </button>
          <BaseIconButton
            size="xs"
            variant="ghost"
            tone="neutral"
            icon="fa-solid fa-xmark"
            class="shrink-0"
            :aria-label="t('common.btn.close')"
            @click="dismissPrompt('stock_timeline')"
          />
        </div>

        <!-- Current Status Card -->
        <div
          class="bg-surface rounded-2xl p-8 sm:p-10 border border-border shadow-sm flex flex-col items-center justify-center text-center relative overflow-hidden"
        >
          <!-- Decorative Background Elements -->
          <div class="absolute -top-10 -right-10 w-40 h-40 bg-primary/5 rounded-full blur-3xl"></div>
          <div class="absolute -bottom-10 -left-10 w-40 h-40 bg-accent/5 rounded-full blur-3xl"></div>

          <span
            class="relative z-10 text-xs sm:text-sm uppercase font-bold tracking-widest text-muted mb-3 bg-secondary/20 px-4 py-1 rounded-full border border-border/70"
          >
            {{ t('analytics.timeline.point_in_time', { time: formatDate(currentPoint.created_at) }) }}
          </span>

          <div class="relative z-10 flex items-center gap-2 text-7xl font-black text-text mb-6 mt-2 tracking-tighter">
            <span style="font-family: 'Doto', sans-serif">{{ currentPoint.balance_after ?? 0 }}</span>
            <span class="text-2xl text-text/40 font-medium tracking-normal">Pcs</span>
          </div>

          <div
            class="relative z-10 inline-flex items-center gap-3 px-6 py-3 rounded-full font-bold text-sm shadow-sm"
            :class="
              currentPoint.net_change > 0
                ? 'bg-success/10 text-success-ink border border-success/25'
                : currentPoint.net_change < 0
                  ? 'bg-danger/10 text-danger-ink border border-danger/25'
                  : 'bg-secondary/20 text-muted border border-border/70'
            "
          >
            <font-awesome-icon
              :icon="
                currentPoint.net_change > 0
                  ? 'fa-solid fa-arrow-trend-up'
                  : currentPoint.net_change < 0
                    ? 'fa-solid fa-arrow-trend-down'
                    : 'fa-solid fa-minus'
              "
            />
            {{ currentPoint.net_change > 0 ? '+' : '' }}{{ currentPoint.net_change }}
            <span class="opacity-70 font-medium">({{ currentPoint.movement_type }})</span>
          </div>

          <!-- Compare Mode Control & Delta Panel -->
          <div data-help-tour="timeline-compare" class="relative z-10 w-full flex flex-col items-center">
            <div
              v-if="compareStats"
              class="mt-5 bg-warning/10 border border-warning/20 rounded-xl p-4 w-full max-w-md text-left"
            >
              <div class="text-xs font-bold text-warning/80 uppercase mb-2 flex items-center justify-between">
                <span>{{ t('analytics.timeline.compare_results') }}</span>
                <font-awesome-icon icon="fa-solid fa-code-compare" />
              </div>
              <ContextualHelpBanner
                v-if="compareIndex === sliderIndex"
                hint-id="analytics.timeline.compare_anchor_hint"
                data-testid="compare-anchor-hint"
                tone="warning"
                align="start"
                class="mb-3"
              >
                {{ t('analytics.timeline.compare_anchor_hint') }}
              </ContextualHelpBanner>
              <div class="grid grid-cols-3 gap-2 text-sm">
                <div class="flex flex-col">
                  <span class="text-text/40 text-[10px] uppercase">{{ t('analytics.timeline.compare_in') }}</span>
                  <span class="font-bold text-success">+{{ compareStats.in }}</span>
                </div>
                <div class="flex flex-col border-l border-r border-warning/20 px-2">
                  <span class="text-text/40 text-[10px] uppercase">{{ t('analytics.timeline.compare_out') }}</span>
                  <span class="font-bold text-danger">-{{ compareStats.out }}</span>
                </div>
                <div class="flex flex-col text-right">
                  <span class="text-text/40 text-[10px] uppercase">{{ t('analytics.timeline.compare_net') }}</span>
                  <span
                    class="font-bold"
                    :class="compareStats.net > 0 ? 'text-success' : compareStats.net < 0 ? 'text-danger' : 'text-text/60'"
                  >
                    {{ compareStats.net > 0 ? '+' : '' }}{{ compareStats.net }}
                  </span>
                </div>
              </div>
            </div>

            <BaseButton
              size="xs"
              :variant="compareIndex !== null ? 'soft' : 'outline'"
              :tone="compareIndex !== null ? 'danger' : 'neutral'"
              :active="compareIndex !== null"
              :icon="compareIndex !== null ? 'fa-solid fa-times' : 'fa-solid fa-crosshairs'"
              class="mt-5"
              @click="toggleCompare"
            >
              {{ compareIndex !== null ? t('analytics.timeline.compare_cancel') : t('analytics.timeline.compare_start') }}
            </BaseButton>
          </div>

          <div class="relative z-10 mt-6 pt-5 border-t border-secondary/10 w-full max-w-md">
            <p class="text-sm text-text/80 font-medium mb-2">{{ t('analytics.timeline.trx_notes') }}</p>

            <div v-if="parsedNotes.ref" class="mb-3 flex justify-center">
              <span
                data-testid="timeline-doc-ref"
                class="inline-flex items-center gap-2 px-3 py-1.5 bg-primary/10 text-primary border border-primary/20 rounded-lg text-xs font-bold font-mono"
              >
                <font-awesome-icon icon="fa-solid fa-file-invoice" aria-hidden="true" />
                {{ parsedNotes.ref }}
              </span>
            </div>

            <p class="text-sm text-text/60 italic leading-relaxed">"{{ parsedNotes.text }}"</p>
            <div class="flex items-center justify-center gap-2 mt-3 text-xs text-text/40">
              <font-awesome-icon icon="fa-solid fa-user" />
              {{ t('analytics.timeline.inputted_by') }}
              <span class="font-bold text-text/60">{{ currentPoint.user_name || 'System' }}</span>
            </div>
          </div>
        </div>

        <!-- Timeline Slider Control -->
        <div class="bg-surface rounded-2xl p-6 sm:p-8 border border-border shadow-sm">
          <!-- Movement Type Filter -->
          <div
            v-if="availableMovementTypes.length > 1"
            class="flex flex-wrap items-center gap-2 mb-8 pb-6 border-b border-border/70"
          >
            <span class="text-xs font-bold text-text/40 uppercase tracking-wider mr-2">{{
              t('analytics.timeline.filter_trx_type')
            }}</span>
            <button
              v-for="type in availableMovementTypes"
              :key="type"
              type="button"
              :aria-pressed="!hiddenMovementTypes.has(type)"
              @click="toggleMovementTypeFilter(type)"
              class="px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase transition-all border shadow-sm cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              :class="
                !hiddenMovementTypes.has(type)
                  ? 'bg-primary/10 text-primary border-primary/20 hover:bg-primary/20'
                  : 'bg-transparent text-text/40 border-secondary/20 hover:bg-secondary/10'
              "
            >
              <font-awesome-icon
                :icon="!hiddenMovementTypes.has(type) ? 'fa-solid fa-check-square' : 'fa-solid fa-square'"
                class="mr-1.5 opacity-70"
              />
              {{ type.replace('_', ' ') }}
            </button>
          </div>

          <div v-if="reversedData.length > 0">
            <div class="flex items-center justify-between mb-6">
              <div class="flex flex-col">
                <span class="text-xs font-bold text-text/40 uppercase tracking-wider mb-1">{{
                  t('analytics.timeline.history_old')
                }}</span>
                <span class="text-[10px] text-text/30 font-mono">{{ formatDate(reversedData[0]?.created_at) }}</span>
              </div>

              <div class="flex flex-col items-end">
                <span class="text-xs font-bold text-text/40 uppercase tracking-wider mb-1">{{
                  t('analytics.timeline.history_new')
                }}</span>
                <span class="text-[10px] text-text/30 font-mono">{{
                  formatDate(reversedData[reversedData.length - 1]?.created_at)
                }}</span>
              </div>
            </div>

            <div class="relative pt-2 pb-4 space-y-3">
              <!-- Sparkline Legend + Clickable Anomalies -->
              <div data-help-tour="timeline-sparkline" class="space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-2 text-[10px] text-text/55">
                  <div class="flex flex-wrap items-center gap-3">
                    <span class="inline-flex items-center gap-1.5">
                      <span class="h-2.5 w-2.5 rounded-full bg-success" aria-hidden="true"></span>
                      {{ t('analytics.timeline.legend_surge') }}
                    </span>
                    <span class="inline-flex items-center gap-1.5">
                      <span class="h-2.5 w-2.5 rounded-full bg-danger" aria-hidden="true"></span>
                      {{ t('analytics.timeline.legend_drop') }}
                    </span>
                    <span class="inline-flex items-center gap-1.5">
                      <span class="h-2.5 w-0.5 bg-primary" aria-hidden="true"></span>
                      {{ t('analytics.timeline.legend_current') }}
                    </span>
                    <span v-if="compareIndex !== null" class="inline-flex items-center gap-1.5">
                      <span class="h-2.5 w-0.5 bg-warning" aria-hidden="true"></span>
                      {{ t('analytics.timeline.legend_anchor') }}
                    </span>
                  </div>

                  <span
                    v-if="hoveredAnomaly"
                    class="font-mono font-bold"
                    :class="hoveredAnomaly.type === 'up' ? 'text-success' : 'text-danger'"
                  >
                    {{ hoveredAnomaly.netChange > 0 ? '+' : '' }}{{ hoveredAnomaly.netChange }} ·
                    {{ formatDate(hoveredAnomaly.createdAt) }}
                  </span>
                  <span v-else-if="anomalies.length > 0" class="text-text/45 font-medium">
                    {{ t('analytics.timeline.anomalies_count', { count: anomalies.length }) }}
                  </span>
                </div>

                <!-- Mini Sparkline Background -->
                <div class="w-full h-12 relative">
                  <svg
                    viewBox="0 0 100 40"
                    class="w-full h-full overflow-visible pointer-events-none opacity-60"
                    preserveAspectRatio="none"
                  >
                    <polyline
                      v-if="sparklinePoints"
                      :points="sparklinePoints"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                      class="text-primary/50"
                      vector-effect="non-scaling-stroke"
                    />
                  </svg>
                  <!-- Clickable Anomaly Highlights -->
                  <button
                    v-for="point in anomalies"
                    :key="'ano-' + point.index"
                    type="button"
                    data-testid="timeline-anomaly-dot"
                    class="absolute z-30 w-3.5 h-3.5 rounded-full -translate-x-1/2 -translate-y-1/2 cursor-pointer transition-transform hover:scale-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                    :class="[
                      point.type === 'up' ? 'bg-success' : 'bg-danger',
                      sliderIndex === point.index ? 'ring-2 ring-background scale-125 shadow-md' : 'opacity-85 hover:opacity-100'
                    ]"
                    :style="{ left: `${point.x}%`, top: `${(point.y / 40) * 100}%` }"
                    :aria-label="
                      t('analytics.timeline.anomaly_jump_aria', {
                        change: `${point.netChange > 0 ? '+' : ''}${point.netChange}`,
                        time: formatDate(point.createdAt)
                      })
                    "
                    @click="jumpToAnomaly(point)"
                    @mouseenter="hoveredAnomaly = point"
                    @mouseleave="hoveredAnomaly = null"
                    @focus="hoveredAnomaly = point"
                    @blur="hoveredAnomaly = null"
                  />
                  <!-- Compare Point Indicator Line -->
                  <div
                    v-if="compareSparklineX !== null"
                    class="absolute top-0 bottom-0 w-[2px] bg-warning/80 transition-all duration-100 z-10 pointer-events-none"
                    :style="`left: ${compareSparklineX}%`"
                  ></div>
                  <!-- Current Point Indicator Line -->
                  <div
                    v-if="reversedData.length > 0"
                    class="absolute top-0 bottom-0 w-[2px] bg-primary/80 transition-all duration-100 z-20 pointer-events-none"
                    :style="`left: ${currentSparklineX}%`"
                  ></div>
                </div>
              </div>

              <!-- Timeline Range Scrubber -->
              <div data-help-tour="timeline-scrubber" class="relative pt-1">
                <input
                  type="range"
                  :min="0"
                  :max="reversedData.length - 1"
                  v-model.number="sliderIndex"
                  class="relative z-20 w-full h-3 bg-secondary/10 rounded-full appearance-none cursor-ew-resize accent-primary hover:bg-secondary/20 transition-colors"
                />
                <div class="mt-2 flex justify-center">
                  <ContextualHelpBanner
                    hint-id="analytics.timeline.slider_hint"
                    data-testid="timeline-slider-hint"
                    icon="fa-solid fa-arrows-left-right"
                    icon-class="text-[10px] opacity-60 text-primary"
                    tone="info"
                    rounded="full"
                    :inline="true"
                    class="font-bold text-primary bg-primary/10 border-primary/20"
                  >
                    {{ t('analytics.timeline.slider_hint') }}
                  </ContextualHelpBanner>
                </div>

                <!-- Quick Jump Controls -->
                <div class="flex items-center justify-between mt-3 px-2">
                  <button
                    type="button"
                    @click="sliderIndex = 0"
                    class="text-[10px] uppercase font-bold text-text/40 hover:text-primary transition-colors flex items-center gap-1 group rounded px-1 py-0.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  >
                    <font-awesome-icon
                      icon="fa-solid fa-backward-step"
                      class="group-hover:-translate-x-1 transition-transform"
                    />
                    {{ t('analytics.timeline.first_page') }}
                  </button>
                  <button
                    type="button"
                    @click="sliderIndex = reversedData.length - 1"
                    class="text-[10px] uppercase font-bold text-text/40 hover:text-primary transition-colors flex items-center gap-1 group rounded px-1 py-0.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  >
                    {{ t('analytics.timeline.last_page') }}
                    <font-awesome-icon
                      icon="fa-solid fa-forward-step"
                      class="group-hover:translate-x-1 transition-transform"
                    />
                  </button>
                </div>
              </div>
            </div>
          </div>
          <!-- Close v-if="reversedData.length > 0" -->

          <div
            v-else
            class="py-10 text-center text-sm font-bold text-muted bg-secondary/15 rounded-xl border border-border border-dashed"
          >
            {{ t('analytics.timeline.all_hidden_filter') }}
          </div>

          <!-- Pagination Controls -->
          <div class="flex justify-between items-center mt-8 pt-6 border-t border-border/70">
            <BaseButton
              size="sm"
              variant="outline"
              tone="neutral"
              icon="fa-solid fa-arrow-left"
              :disabled="page === actualTotalPages"
              @click="prevPage"
            >
              {{ t('analytics.timeline.prev_time') }}
            </BaseButton>

            <div class="flex flex-col items-center">
              <span class="text-xs font-bold text-text/40 uppercase tracking-wider mb-1">{{
                t('analytics.timeline.timeline_page')
              }}</span>
              <span class="text-sm text-text/80 font-mono bg-secondary/5 px-3 py-1 rounded-lg"
                >{{ page }} / {{ actualTotalPages }}</span
              >
            </div>

            <BaseButton
              size="sm"
              variant="outline"
              tone="neutral"
              trailing-icon="fa-solid fa-arrow-right"
              :disabled="page === 1"
              @click="nextPage"
            >
              {{ t('analytics.timeline.next_time') }}
            </BaseButton>
          </div>
        </div>
      </div>
      <div
        v-else
        class="py-20 flex flex-col items-center justify-center text-muted gap-4 bg-surface rounded-2xl border border-border shadow-sm"
      >
        <div class="w-16 h-16 rounded-full bg-secondary/10 flex items-center justify-center text-2xl mb-2">
          <font-awesome-icon icon="fa-solid fa-box-open" />
        </div>
        <p class="font-medium text-lg text-text/60">{{ t('analytics.timeline.empty_history_title') }}</p>
        <p class="text-sm">{{ t('analytics.timeline.empty_history_desc') }}</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
input[type='range'] {
  -webkit-appearance: none;
  appearance: none;
}

input[type='range']::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  height: 24px;
  width: 24px;
  border-radius: 50%;
  background: hsl(var(--color-primary));
  cursor: ew-resize;
  border: 4px solid hsl(var(--color-background));
  box-shadow:
    0 0 0 2px hsl(var(--color-primary) / 0.2),
    0 4px 6px -1px rgb(0 0 0 / 0.1);
  transition: transform 0.1s;
}

input[type='range']::-webkit-slider-thumb:hover {
  transform: scale(1.1);
}

input[type='range']::-webkit-slider-thumb:active {
  transform: scale(0.95);
  box-shadow: 0 0 0 4px hsl(var(--color-primary) / 0.3);
}
</style>
