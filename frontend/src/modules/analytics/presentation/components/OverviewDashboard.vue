<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useTheme } from '@/core/presentation/composables/useTheme'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import { useReplenishment } from '@/modules/wms/application/useReplenishment'
import { formatNumber, formatCurrency } from '@/core/utils/formatters'
import ContextualHelpBanner from '@/core/presentation/components/ui/ContextualHelpBanner.vue'
import ContextualHelpTip from '@/core/presentation/components/ui/ContextualHelpTip.vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'
import type { KpiSummary, OperationalPulse, StockHealthSummary } from '../../domain/analytics.entity'

const VueApexCharts = defineAsyncComponent(() => import('vue3-apexcharts'))

const props = withDefaults(
  defineProps<{
    kpiData: KpiSummary
    isRefreshing?: boolean
  }>(),
  {
    isRefreshing: false
  }
)

const emit = defineEmits<{
  refresh: []
}>()

const { t, d } = useI18n()
const { themeColors, isDarkTheme, isThemeChanging } = useTheme()
const auth = useAuthStore()
const { onHoldCount, loadOnHoldFulfillments } = useReplenishment()

onMounted(() => {
  void loadOnHoldFulfillments()
})

const canViewFinance = computed(() => auth.hasPermission('statistic.finance.view'))

const pulse = computed<OperationalPulse>(() => {
  const raw = props.kpiData.pulse
  return {
    outboundToday: raw?.outboundToday ?? props.kpiData.itemsPickedToday ?? 0,
    outboundYesterday: raw?.outboundYesterday ?? 0,
    inboundToday: raw?.inboundToday ?? 0,
    inboundYesterday: raw?.inboundYesterday ?? 0,
    transferToday: raw?.transferToday ?? 0,
    listsCompletedToday: raw?.listsCompletedToday ?? props.kpiData.listsCompletedToday ?? 0,
    listsCompletedYesterday: raw?.listsCompletedYesterday ?? 0,
    usersActiveToday: raw?.usersActiveToday ?? props.kpiData.usersActiveToday ?? 0,
    pendingStockRequests: raw?.pendingStockRequests ?? 0,
    totalActiveSkus: raw?.totalActiveSkus ?? 0,
    totalInventoryValue: raw?.totalInventoryValue ?? props.kpiData.totalInventoryValue ?? 0
  }
})

const stockHealth = computed<StockHealthSummary>(() => ({
  criticalCount: props.kpiData.stockHealth?.criticalCount ?? 0,
  warningCount: props.kpiData.stockHealth?.warningCount ?? 0,
  safeCount: props.kpiData.stockHealth?.safeCount ?? 0,
  deadOverstockCount: props.kpiData.stockHealth?.deadOverstockCount ?? 0,
  emptyCount: props.kpiData.stockHealth?.emptyCount ?? 0,
  negativeCount: props.kpiData.stockHealth?.negativeCount ?? 0
}))

const urgentHealthCount = computed(
  () => stockHealth.value.criticalCount + stockHealth.value.warningCount + stockHealth.value.negativeCount
)

const criticalSkus = computed(() => props.kpiData.watchlist?.criticalSkus ?? [])
const duplicateLocations = computed(() => props.kpiData.watchlist?.duplicateLocations ?? [])
const topLoadedLocations = computed(() => props.kpiData.watchlist?.topLoadedLocations ?? [])
const movementTrend = computed(() => props.kpiData.movementTrend ?? [])
const buildingDistribution = computed(() => props.kpiData.buildingDistribution ?? [])

const todayDateString = computed(() =>
  d(new Date(), {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  })
)

interface DeltaMeta {
  text: string
  badgeClass: string
}

function formatDelta(today: number, yesterday: number): DeltaMeta {
  if (yesterday <= 0) {
    if (today > 0) {
      return {
        text: t('analytics.overview.delta_new'),
        badgeClass: 'bg-success/10 text-success-ink border-success/20'
      }
    }
    return {
      text: t('analytics.overview.delta_flat'),
      badgeClass: 'bg-secondary/20 text-muted border-border/80'
    }
  }

  const pct = Math.round(((today - yesterday) / yesterday) * 100)
  if (pct > 0) {
    return {
      text: `+${pct}%`,
      badgeClass: 'bg-success/10 text-success-ink border-success/20'
    }
  }
  if (pct < 0) {
    return {
      text: `${pct}%`,
      badgeClass: 'bg-danger/10 text-danger-ink border-danger/25'
    }
  }
  return {
    text: '0%',
    badgeClass: 'bg-secondary/20 text-muted border-border/80'
  }
}

const outboundDelta = computed(() => formatDelta(pulse.value.outboundToday, pulse.value.outboundYesterday))
const inboundDelta = computed(() => formatDelta(pulse.value.inboundToday, pulse.value.inboundYesterday))

const totalHealthSkus = computed(() => {
  const h = stockHealth.value
  return h.criticalCount + h.warningCount + h.safeCount + h.deadOverstockCount + h.emptyCount + h.negativeCount
})

const healthSegments = computed(() => {
  const total = totalHealthSkus.value || 1
  const h = stockHealth.value
  return [
    {
      key: 'critical',
      label: t('analytics.overview.health_critical'),
      count: h.criticalCount,
      pct: (h.criticalCount / total) * 100,
      barClass: 'bg-danger',
      pillClass: 'bg-danger/10 text-danger-ink border-danger/25'
    },
    {
      key: 'warning',
      label: t('analytics.overview.health_warning'),
      count: h.warningCount,
      pct: (h.warningCount / total) * 100,
      barClass: 'bg-warning',
      pillClass: 'bg-warning/10 text-warning-ink border-warning/25'
    },
    {
      key: 'dead',
      label: t('analytics.overview.health_dead'),
      count: h.deadOverstockCount,
      pct: (h.deadOverstockCount / total) * 100,
      barClass: 'bg-accent',
      pillClass: 'bg-accent/10 text-accent-ink border-accent/25'
    },
    {
      key: 'empty',
      label: t('analytics.overview.health_empty'),
      count: h.emptyCount,
      pct: (h.emptyCount / total) * 100,
      barClass: 'bg-muted/50',
      pillClass: 'bg-secondary/20 text-muted border-border/80'
    },
    {
      key: 'negative',
      label: t('analytics.overview.health_negative'),
      count: h.negativeCount,
      pct: (h.negativeCount / total) * 100,
      barClass: 'bg-danger/60',
      pillClass: 'bg-danger/15 text-danger-ink border-danger/30'
    },
    {
      key: 'safe',
      label: t('analytics.overview.health_safe'),
      count: h.safeCount,
      pct: (h.safeCount / total) * 100,
      barClass: 'bg-success',
      pillClass: 'bg-success/10 text-success-ink border-success/25'
    }
  ]
})

const maxBuildingQty = computed(() =>
  Math.max(...buildingDistribution.value.map(b => b.total_quantity), 1)
)

const trendSeries = computed(() => [
  {
    name: t('analytics.overview.series_inbound'),
    data: movementTrend.value.map(item => item.total_inbound)
  },
  {
    name: t('analytics.overview.series_outbound'),
    data: movementTrend.value.map(item => item.total_outbound)
  },
  {
    name: t('common.label.transfer'),
    data: movementTrend.value.map(item => item.total_transfer)
  }
])

const trendChartOptions = computed(() => ({
  chart: {
    type: 'area',
    height: 290,
    toolbar: { show: false },
    background: 'transparent',
    fontFamily: 'inherit'
  },
  theme: { mode: isDarkTheme.value ? 'dark' : 'light' },
  colors: [themeColors.value.success, themeColors.value.primary, themeColors.value.warning],
  stroke: { curve: 'smooth', width: 2.5 },
  fill: {
    type: 'gradient',
    gradient: { opacityFrom: 0.35, opacityTo: 0.04 }
  },
  dataLabels: { enabled: false },
  xaxis: {
    categories: movementTrend.value.map(item => item.date.slice(5)),
    labels: { style: { colors: themeColors.value.muted, fontSize: '11px' } },
    axisBorder: { color: themeColors.value.border },
    axisTicks: { color: themeColors.value.border }
  },
  yaxis: {
    labels: {
      style: { colors: themeColors.value.muted, fontSize: '11px' },
      formatter: (val: number) => formatNumber(Math.round(val))
    }
  },
  legend: {
    position: 'top',
    horizontalAlign: 'right',
    fontSize: '12px',
    labels: { colors: themeColors.value.text }
  },
  tooltip: {
    theme: isDarkTheme.value ? 'dark' : 'light'
  },
  grid: { borderColor: themeColors.value.border, strokeDashArray: 4 }
}))
</script>

<template>
  <div class="space-y-6 animate-fade-in">
    <!-- Header Section -->
    <div class="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-border/80 pb-5">
      <div>
        <h2 class="text-2xl font-black text-primary-ink tracking-tight">{{ t('analytics.overview.title') }}</h2>
        <p class="text-sm text-muted mt-0.5">{{ t('analytics.overview.subtitle') }}</p>
      </div>
      <div class="flex flex-wrap items-center gap-2.5">
        <div class="bg-surface border border-border px-3.5 py-2 rounded-full shadow-sm flex items-center gap-2">
          <font-awesome-icon icon="fa-solid fa-calendar-day" class="text-primary-ink text-xs" />
          <span class="text-xs font-bold text-text uppercase tracking-wider">{{ todayDateString }}</span>
        </div>
        <BaseButton
          size="sm"
          variant="outline"
          tone="neutral"
          shape="pill"
          icon="fa-solid fa-rotate"
          :icon-class="isRefreshing ? 'animate-spin' : ''"
          :disabled="isRefreshing"
          @click="emit('refresh')"
        >
          {{ t('common.btn.refresh') }}
        </BaseButton>
      </div>
    </div>

    <!-- Block 1: Operational Pulse Cards -->
    <div
      class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      :class="canViewFinance ? 'xl:grid-cols-5' : 'xl:grid-cols-4'"
    >
      <!-- Card 1: Outbound Today -->
      <router-link
        to="/analytics/stock-movement"
        class="group relative overflow-hidden bg-surface border border-border rounded-xl p-4 shadow-sm hover:border-primary/50 hover:shadow-md transition-all"
      >
        <div class="flex justify-between items-start gap-2 mb-2">
          <span class="text-[11px] font-extrabold text-muted uppercase tracking-wider leading-tight">
            {{ t('analytics.overview.pulse_outbound_today') }}
          </span>
          <span class="px-2 py-0.5 text-[10px] font-bold rounded-full border shrink-0" :class="outboundDelta.badgeClass">
            {{ outboundDelta.text }}
          </span>
        </div>
        <p class="text-2xl font-black text-text truncate tabular-nums">{{ formatNumber(pulse.outboundToday) }}</p>
        <p class="text-xs text-muted mt-1">
          {{ t('analytics.overview.lists_completed_sub', { count: formatNumber(pulse.listsCompletedToday) }) }}
        </p>
      </router-link>

      <!-- Card 2: Inbound & Transfer Today -->
      <router-link
        to="/wms/batch-log"
        class="group relative overflow-hidden bg-surface border border-border rounded-xl p-4 shadow-sm hover:border-success/50 hover:shadow-md transition-all"
      >
        <div class="flex justify-between items-start gap-2 mb-2">
          <span class="text-[11px] font-extrabold text-muted uppercase tracking-wider leading-tight">
            {{ t('analytics.overview.pulse_inbound_today') }}
          </span>
          <span class="px-2 py-0.5 text-[10px] font-bold rounded-full border shrink-0" :class="inboundDelta.badgeClass">
            {{ inboundDelta.text }}
          </span>
        </div>
        <p class="text-2xl font-black text-text truncate tabular-nums">{{ formatNumber(pulse.inboundToday) }}</p>
        <p class="text-xs text-muted mt-1">
          {{ t('analytics.overview.transfer_sub', { count: formatNumber(pulse.transferToday) }) }}
        </p>
      </router-link>

      <!-- Card 3: Operational Queue (Action Required) -->
      <SurfaceCard padding="sm" class="min-w-0 flex flex-col justify-between">
        <div class="flex justify-between items-center mb-2">
          <span class="text-[11px] font-extrabold text-muted uppercase tracking-wider leading-tight">
            {{ t('analytics.overview.pulse_operational_queue') }}
          </span>
          <font-awesome-icon icon="fa-solid fa-bell" class="text-warning text-sm" />
        </div>
        <div class="space-y-1.5">
          <router-link
            to="/wms/replenishment"
            class="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-secondary/15 border border-border/70 hover:bg-primary/10 hover:border-primary/40 hover:text-primary-ink transition-colors"
          >
            <span class="font-medium">{{ t('analytics.overview.queue_replenishment') }}</span>
            <span
              class="px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums"
              :class="onHoldCount > 0 ? 'bg-warning text-on-warning' : 'bg-secondary/40 text-muted'"
            >
              {{ formatNumber(onHoldCount) }}
            </span>
          </router-link>
          <router-link
            to="/wms/stock-requests"
            class="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-secondary/15 border border-border/70 hover:bg-primary/10 hover:border-primary/40 hover:text-primary-ink transition-colors"
          >
            <span class="font-medium">{{ t('analytics.overview.queue_stock_requests') }}</span>
            <span
              class="px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums"
              :class="pulse.pendingStockRequests > 0 ? 'bg-primary text-on-primary' : 'bg-secondary/40 text-muted'"
            >
              {{ formatNumber(pulse.pendingStockRequests) }}
            </span>
          </router-link>
        </div>
      </SurfaceCard>

      <!-- Card 4: Warehouse Activity & SKU Coverage -->
      <SurfaceCard padding="sm" class="min-w-0">
        <div class="flex justify-between items-start gap-2 mb-2">
          <span class="text-[11px] font-extrabold text-muted uppercase tracking-wider leading-tight">
            {{ t('analytics.overview.active_users_today') }}
          </span>
          <div class="w-8 h-8 rounded-lg bg-primary/10 text-primary-ink border border-primary/20 flex items-center justify-center shrink-0">
            <font-awesome-icon icon="fa-solid fa-users" class="text-sm" />
          </div>
        </div>
        <p class="text-2xl font-black text-text truncate tabular-nums">{{ formatNumber(pulse.usersActiveToday) }}</p>
        <p class="text-xs text-muted mt-1">
          {{ t('analytics.overview.active_skus_sub', { count: formatNumber(pulse.totalActiveSkus) }) }}
        </p>
      </SurfaceCard>

      <!-- Card 5: Inventory Value (Permission-gated) -->
      <router-link
        v-if="canViewFinance"
        to="/analytics/inventory-value"
        class="group min-w-0 bg-surface border border-border rounded-xl p-4 shadow-sm hover:border-accent/50 hover:shadow-md transition-all"
      >
        <div class="flex justify-between items-start gap-2 mb-2">
          <span class="text-[11px] font-extrabold text-muted uppercase tracking-wider leading-tight">
            {{ t('analytics.overview.total_inventory_value') }}
          </span>
          <div class="w-8 h-8 rounded-lg bg-accent/10 text-accent-ink border border-accent/20 flex items-center justify-center shrink-0">
            <font-awesome-icon icon="fa-solid fa-vault" class="text-sm" />
          </div>
        </div>
        <p class="text-xl font-black text-text truncate tabular-nums" :title="formatCurrency(pulse.totalInventoryValue)">
          {{ formatCurrency(pulse.totalInventoryValue) }}
        </p>
        <p class="text-xs text-accent-ink font-medium mt-1">{{ t('analytics.overview.view_valuation') }} →</p>
      </router-link>
    </div>

    <!-- Block 2: Macro Visualizations -->
    <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <!-- Left 2/3: 14-Day Movement Trend -->
      <SurfaceCard padding="md" class="lg:col-span-2">
        <div class="flex items-center justify-between gap-2 mb-4">
          <div>
            <h3 class="font-bold text-base text-text">{{ t('analytics.overview.trend_title') }}</h3>
            <p class="text-xs text-muted">{{ t('analytics.overview.trend_subtitle') }}</p>
          </div>
          <router-link to="/analytics/stock-timeline" class="text-xs font-semibold text-primary-ink hover:underline shrink-0">
            {{ t('analytics.overview.view_all') }} →
          </router-link>
        </div>

        <VueApexCharts
          v-if="movementTrend.length > 0 && !isThemeChanging"
          type="area"
          height="290"
          :options="trendChartOptions"
          :series="trendSeries"
        />
        <div v-else-if="movementTrend.length === 0" class="h-64 flex items-center justify-center text-sm text-muted">
          {{ t('analytics.overview.empty_trend') }}
        </div>
      </SurfaceCard>

      <!-- Right 1/3: 30-Day Stock Health & Building Distribution -->
      <SurfaceCard padding="md" class="flex flex-col justify-between gap-5">
        <div>
          <div class="flex items-center justify-between gap-2 mb-2">
            <div class="flex items-center gap-1.5">
              <h3 class="font-bold text-base text-text">{{ t('analytics.overview.health_title') }}</h3>
              <ContextualHelpTip metric-id="overview_stock_health" />
            </div>
            <router-link to="/analytics/stock-movement" class="text-xs font-semibold text-primary-ink hover:underline">
              {{ t('analytics.overview.view_all') }} →
            </router-link>
          </div>

          <ContextualHelpBanner
            hint-id="analytics.overview.health_insight"
            data-testid="overview-health-insight"
            icon="fa-solid fa-lightbulb"
            icon-class="text-warning"
            tone="muted"
            size="xs"
            align="start"
            class="mb-3 text-text/85"
          >
            {{
              t('analytics.overview.insight_health', {
                urgent: formatNumber(urgentHealthCount),
                critical: formatNumber(stockHealth.criticalCount),
                negative: formatNumber(stockHealth.negativeCount)
              })
            }}
          </ContextualHelpBanner>

          <!-- Stacked Bar -->
          <div
            role="img"
            :aria-label="healthSegments.map(seg => `${seg.label}: ${formatNumber(seg.count)}`).join(', ')"
            class="w-full h-3 rounded-full overflow-hidden flex bg-secondary/30 mb-4"
          >
            <div
              v-for="seg in healthSegments"
              :key="seg.key"
              :style="{ width: `${seg.pct}%` }"
              :class="seg.barClass"
              aria-hidden="true"
            ></div>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <router-link
              v-for="seg in healthSegments"
              :key="seg.key"
              to="/analytics/stock-movement"
              class="flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-xs transition-opacity hover:opacity-85"
              :class="seg.pillClass"
            >
              <span class="font-medium truncate">{{ seg.label }}</span>
              <span class="font-black ml-1 tabular-nums">{{ formatNumber(seg.count) }}</span>
            </router-link>
          </div>
        </div>

        <div class="border-t border-border/70 pt-4">
          <div class="flex items-center justify-between gap-2 mb-3">
            <h4 class="font-bold text-sm text-text">{{ t('analytics.overview.building_dist_title') }}</h4>
            <router-link to="/analytics/stock-distribution" class="text-xs font-semibold text-primary-ink hover:underline">
              {{ t('analytics.overview.view_all') }} →
            </router-link>
          </div>
          <div v-if="buildingDistribution.length > 0" class="space-y-2.5">
            <div v-for="b in buildingDistribution.slice(0, 4)" :key="b.building" class="space-y-1">
              <div class="flex justify-between text-xs">
                <span class="font-semibold text-text">{{ b.building }}</span>
                <span class="text-muted tabular-nums">{{ formatNumber(b.total_quantity) }} pcs · {{ b.total_skus }} SKU</span>
              </div>
              <div class="w-full h-1.5 rounded-full bg-secondary/35 overflow-hidden">
                <div
                  class="h-full bg-primary rounded-full"
                  :style="{ width: `${Math.max((b.total_quantity / maxBuildingQty) * 100, 4)}%` }"
                ></div>
              </div>
            </div>
          </div>
          <p v-else class="text-xs text-muted">{{ t('analytics.overview.empty_watchlist') }}</p>
        </div>
      </SurfaceCard>
    </div>

    <!-- Block 3: Actionable Top-5 Watchlists -->
    <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <!-- Watchlist 1: Critical SKUs (DOI <= 7 Days) -->
      <SurfaceCard padding="md" class="flex flex-col">
        <div class="flex items-center justify-between gap-2 mb-3">
          <h3 class="font-bold text-sm text-text flex items-center gap-2">
            <font-awesome-icon icon="fa-solid fa-fire" class="text-danger-ink" />
            <span>{{ t('analytics.overview.watchlist_critical_title') }}</span>
          </h3>
          <router-link to="/analytics/stock-movement" class="text-xs font-semibold text-primary-ink hover:underline shrink-0">
            {{ t('analytics.overview.view_all') }} →
          </router-link>
        </div>
        <div v-if="criticalSkus.length > 0" class="divide-y divide-border/60 text-xs">
          <div v-for="item in criticalSkus" :key="item.product_id" class="py-2.5 flex items-center justify-between gap-2">
            <div class="min-w-0">
              <p class="font-bold text-text truncate">{{ item.sku }}</p>
              <p class="text-muted truncate">{{ item.name }}</p>
            </div>
            <div class="text-right shrink-0">
              <span class="inline-block px-2 py-0.5 rounded-full bg-danger/10 text-danger-ink border border-danger/25 font-bold">
                {{ item.days_of_inventory }} {{ t('analytics.overview.days_short') }}
              </span>
              <p class="text-[11px] text-muted mt-0.5 tabular-nums">{{ formatNumber(item.current_stock) }} pcs</p>
            </div>
          </div>
        </div>
        <p v-else class="text-xs text-muted py-6 text-center">{{ t('analytics.overview.empty_watchlist') }}</p>
      </SurfaceCard>

      <!-- Watchlist 2: Scattered / Duplicate Locations -->
      <SurfaceCard padding="md" class="flex flex-col">
        <div class="flex items-center justify-between gap-2 mb-3">
          <h3 class="font-bold text-sm text-text flex items-center gap-2">
            <font-awesome-icon icon="fa-solid fa-clone" class="text-warning" />
            <span>{{ t('analytics.overview.watchlist_duplicate_title') }}</span>
            <ContextualHelpTip metric-id="overview_duplicate_locations" />
          </h3>
          <router-link to="/analytics/location-capacity" class="text-xs font-semibold text-primary-ink hover:underline shrink-0">
            {{ t('analytics.overview.view_all') }} →
          </router-link>
        </div>
        <div v-if="duplicateLocations.length > 0" class="divide-y divide-border/60 text-xs">
          <div
            v-for="item in duplicateLocations"
            :key="`${item.product_id}-${item.purpose}`"
            class="py-2.5 flex items-center justify-between gap-2"
          >
            <div class="min-w-0">
              <p class="font-bold text-text truncate">{{ item.sku }} · {{ item.name }}</p>
              <p class="text-muted truncate" :title="item.locations">{{ item.locations }}</p>
            </div>
            <div class="text-right shrink-0">
              <span class="inline-block px-2 py-0.5 rounded-full bg-warning/15 text-warning-ink border border-warning/25 font-bold">
                {{ item.location_count }} {{ t('analytics.overview.locations_unit') }}
              </span>
              <p class="text-[11px] text-muted mt-0.5">{{ item.purpose || '-' }}</p>
            </div>
          </div>
        </div>
        <p v-else class="text-xs text-muted py-6 text-center">{{ t('analytics.overview.empty_watchlist') }}</p>
      </SurfaceCard>

      <!-- Watchlist 3: Top Loaded Locations -->
      <SurfaceCard padding="md" class="flex flex-col">
        <div class="flex items-center justify-between gap-2 mb-3">
          <h3 class="font-bold text-sm text-text flex items-center gap-2">
            <font-awesome-icon icon="fa-solid fa-boxes-stacked" class="text-primary-ink" />
            <span>{{ t('analytics.overview.watchlist_loaded_title') }}</span>
          </h3>
          <router-link to="/analytics/location-capacity" class="text-xs font-semibold text-primary-ink hover:underline shrink-0">
            {{ t('analytics.overview.view_all') }} →
          </router-link>
        </div>
        <div v-if="topLoadedLocations.length > 0" class="divide-y divide-border/60 text-xs">
          <div v-for="loc in topLoadedLocations" :key="loc.location_id" class="py-2.5 flex items-center justify-between gap-2">
            <div class="min-w-0">
              <p class="font-bold text-text truncate">{{ loc.code }}</p>
              <p class="text-muted truncate">{{ loc.building }} · {{ loc.purpose || '-' }}</p>
            </div>
            <div class="text-right shrink-0">
              <p class="font-bold text-primary-ink tabular-nums">{{ formatNumber(loc.total_quantity) }} pcs</p>
              <p class="text-[11px] text-muted tabular-nums">{{ loc.total_products }} SKU · {{ formatNumber(loc.total_weight_kg, 1) }} kg</p>
            </div>
          </div>
        </div>
        <p v-else class="text-xs text-muted py-6 text-center">{{ t('analytics.overview.empty_watchlist') }}</p>
      </SurfaceCard>
    </div>
  </div>
</template>
