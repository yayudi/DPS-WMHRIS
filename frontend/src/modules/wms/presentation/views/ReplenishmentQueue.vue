<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useMagicKeys } from '@vueuse/core'
import { useReplenishment } from '../../application/useReplenishment'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useFirebaseSync } from '@/core/presentation/composables/useFirebaseSync'
import QuickTransferModal from '../components/replenishment/QuickTransferModal.vue'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import BasePagination from '@/core/presentation/components/ui/BasePagination.vue'
import SearchInput from '@/core/presentation/components/ui/SearchInput.vue'
import BaseSelect from '@/core/presentation/components/ui/BaseSelect.vue'
import type { ReplenishmentTab } from '../../domain/replenishment.entity'

const { t, d, n } = useI18n()

const {
  queueItems,
  paginatedItems,
  pagination,
  queueCounts,
  targetBuildings,
  sourceFloors,
  allLocations,
  loading,
  transferring,
  reconciling,
  errorMessage,
  activeTab,
  searchQuery,
  selectedTargetBuilding,
  selectedSourceFloor,
  hasActiveFilters,
  soundEnabled,
  selectedKeys,
  allVisibleSelected,
  expandedRowKeys,
  isTransferDrawerOpen,
  activeTransferItem,
  activeTransferSource,
  loadQueue,
  loadLocations,
  setTab,
  setPage,
  setPageSize,
  resetFilters,
  openTransferDrawer,
  closeTransferDrawer,
  submitTransfer,
  reconcileAnomalies,
  toggleExpandRow,
  isRowExpanded,
  toggleSelectRow,
  isRowSelected,
  toggleSelectAll,
  printBulkPickList,
  calculateDeadlineSla
} = useReplenishment()

const tabsConfig = computed<Array<{ id: ReplenishmentTab; label: string; count: number }>>(() => [
  { id: 'ready', label: t('wms.replenishment.tab_ready'), count: queueCounts.value.ready },
  { id: 'shortage', label: t('wms.replenishment.tab_shortage'), count: queueCounts.value.shortage },
  { id: 'anomaly', label: t('wms.replenishment.tab_anomaly'), count: queueCounts.value.anomaly },
  { id: 'blocked', label: t('wms.replenishment.tab_blocked'), count: queueCounts.value.blocked ?? 0 }
])

const targetBuildingOptions = computed(() => [
  { value: '', label: t('wms.replenishment.filter_all_targets') },
  ...targetBuildings.value.map(bld => ({
    value: bld,
    label: bld === 'GLOBAL' ? t('wms.replenishment.warehouse_global') : bld
  }))
])

const sourceFloorOptions = computed(() => [
  { value: '', label: t('wms.replenishment.filter_all_source_floors') },
  ...sourceFloors.value.map(f => ({
    value: f.key,
    label: f.label
  }))
])

const isReconcileConfirmOpen = ref(false)

const showSelectionColumn = computed(() => activeTab.value === 'ready')

const activeTabSkuCount = computed(() => queueItems.value.length)
const activeTabOrderCount = computed(() => {
  const uniqueTxIds = new Set<number>()
  let fallbackCount = 0
  for (const item of queueItems.value) {
    if (Array.isArray(item.affected_orders) && item.affected_orders.length > 0) {
      for (const ord of item.affected_orders) {
        uniqueTxIds.add(ord.transaction_id)
      }
    } else {
      fallbackCount += item.affected_order_count
    }
  }
  return uniqueTxIds.size + fallbackCount
})

const activeTabTotalCount = computed(() => {
  if (activeTab.value === 'ready') return queueCounts.value.ready
  if (activeTab.value === 'shortage') return queueCounts.value.shortage
  if (activeTab.value === 'anomaly') return queueCounts.value.anomaly
  return queueCounts.value.blocked ?? 0
})

const isSourceFloorDisabled = computed(() => {
  if (loading.value || selectedSourceFloor.value) return false
  if (queueItems.value.length > 0) {
    return queueItems.value.every(item => item.storage_sources.length === 0)
  }
  return activeTabTotalCount.value === 0 || activeTab.value === 'shortage'
})

function formatSkuCountLabel(count: number): string {
  return t(
    count === 1 ? 'wms.replenishment.sku_count_singular' : 'wms.replenishment.sku_count_plural',
    { count: n(count) }
  )
}

function formatOrderCountLabel(count: number): string {
  return t(
    count === 1 ? 'wms.replenishment.order_count_singular' : 'wms.replenishment.orders_count_label',
    { count: n(count) }
  )
}

const hasNonBuildingFilters = computed(
  () => Boolean(searchQuery.value.trim()) || Boolean(selectedSourceFloor.value)
)

const reconcileConfirmDescription = computed(() => {
  if (!hasNonBuildingFilters.value) {
    return t('wms.replenishment.reconcile_confirm_message', {
      skus: formatSkuCountLabel(activeTabSkuCount.value),
      orders: formatOrderCountLabel(activeTabOrderCount.value)
    })
  }
  return t('wms.replenishment.reconcile_confirm_filtered_message', {
    skus: formatSkuCountLabel(queueCounts.value.anomaly)
  })
})

function openReconcileConfirm(): void {
  if (reconciling.value || queueCounts.value.anomaly === 0) return
  isReconcileConfirmOpen.value = true
}

function closeReconcileConfirm(): void {
  if (reconciling.value) return
  isReconcileConfirmOpen.value = false
}

async function confirmReconcileAll(): Promise<void> {
  if (reconciling.value) return
  const payload = selectedTargetBuilding.value
    ? { target_warehouse: selectedTargetBuilding.value }
    : undefined
  await reconcileAnomalies(payload)
  isReconcileConfirmOpen.value = false
}

let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null

watch(searchQuery, () => {
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer)
  searchDebounceTimer = setTimeout(() => {
    void loadQueue()
  }, 220)
})

watch([selectedTargetBuilding, selectedSourceFloor], () => {
  void loadQueue()
})

useFirebaseSync(['WMS_REPLENISHMENT', 'WMS_DASHBOARD'], ['REFRESH_REPLENISHMENT', 'NEW_HOLD', 'REFRESH_STOCK'], () => {
  void loadQueue({ silent: true })
})

const { Slash } = useMagicKeys()

watch(Slash, pressed => {
  if (!pressed || isTransferDrawerOpen.value) return
  const active = document.activeElement as HTMLElement | null
  if (
    active &&
    (active.tagName === 'INPUT' ||
      active.tagName === 'TEXTAREA' ||
      active.tagName === 'SELECT' ||
      active.isContentEditable)
  ) {
    return
  }
  setTimeout(() => {
    const el = document.getElementById('global-search-input')
    if (el) el.focus()
  }, 10)
})

onMounted(async () => {
  await Promise.all([loadQueue(), loadLocations()])
})

onUnmounted(() => {
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer)
  selectedKeys.value = []
  expandedRowKeys.value = []
  closeTransferDrawer()
  isReconcileConfirmOpen.value = false
})

function handleResetFilters(): void {
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer)
  resetFilters()
  void loadQueue()
}

function formatDateTime(dtStr: string): string {
  if (!dtStr) return '-'
  try {
    return d(dtStr, { dateStyle: 'short', timeStyle: 'short' })
  } catch {
    return dtStr
  }
}

function slaBadgeClass(level: 'CRITICAL' | 'WARNING' | 'NORMAL'): string {
  if (level === 'CRITICAL') {
    return 'border-danger/30 bg-danger/10 text-danger font-semibold'
  }
  if (level === 'WARNING') {
    return 'border-warning/30 bg-warning/10 text-warning font-semibold'
  }
  return 'border-secondary/25 bg-background text-text/75'
}
</script>

<template>
  <div class="p-3 md:p-4 space-y-3">
    <!-- Compact Header Bar -->
    <header class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-secondary/20">
      <div class="flex items-center gap-3 min-w-0">
        <h1 class="text-lg font-bold text-text tracking-tight truncate">
          {{ t('wms.replenishment.title') }}
        </h1>
        <span
          data-testid="header-active-summary"
          class="hidden sm:inline-flex items-center gap-1.5 text-xs text-text/65 tabular-nums border-l border-secondary/25 pl-3"
        >
          <span>{{ formatSkuCountLabel(activeTabSkuCount) }}</span>
          <span>•</span>
          <span>{{ formatOrderCountLabel(activeTabOrderCount) }}</span>
        </span>
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <button
          v-if="showSelectionColumn && selectedKeys.length > 0"
          type="button"
          data-testid="bulk-print-btn"
          class="px-3 py-1.5 rounded-lg border border-primary/40 bg-primary/10 hover:bg-primary/20 text-primary text-xs font-semibold inline-flex items-center gap-1.5 transition-colors tabular-nums"
          @click="printBulkPickList()"
        >
          <font-awesome-icon icon="fa-solid fa-print" />
          <span>{{ t('wms.replenishment.bulk_print_btn', { count: selectedKeys.length }) }}</span>
        </button>

        <button
          type="button"
          :class="
            soundEnabled
              ? 'border-primary/40 bg-primary/10 text-primary'
              : 'border-secondary/30 bg-surface text-text/70 hover:text-text'
          "
          class="px-2.5 py-1.5 border rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
          :title="
            soundEnabled ? t('wms.replenishment.sound_active_title') : t('wms.replenishment.sound_inactive_title')
          "
          @click="soundEnabled = !soundEnabled"
        >
          <font-awesome-icon :icon="soundEnabled ? 'fa-solid fa-volume-high' : 'fa-solid fa-volume-xmark'" />
          <span class="hidden md:inline">
            {{ soundEnabled ? t('wms.replenishment.sound_active') : t('wms.replenishment.sound_inactive') }}
          </span>
        </button>

        <button
          type="button"
          :disabled="loading"
          data-testid="refresh-queue-btn"
          class="px-3 py-1.5 rounded-lg border border-secondary/30 bg-surface hover:bg-secondary/15 text-text text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
          @click="loadQueue()"
        >
          <font-awesome-icon icon="fa-solid fa-rotate" :class="{ 'animate-spin': loading }" />
          <span>{{ t('common.btn.refresh') }}</span>
        </button>
      </div>
    </header>

    <!-- Operational Tabs + Filter Toolbar -->
    <div class="space-y-2.5">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-secondary/20">
        <nav class="flex items-center gap-1 -mb-px" role="tablist">
          <button
            v-for="tab in tabsConfig"
            :key="tab.id"
            type="button"
            role="tab"
            :aria-selected="activeTab === tab.id"
            :data-testid="`tab-${tab.id}`"
            class="px-3 py-2 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            :class="
              activeTab === tab.id
                ? 'border-primary text-primary'
                : 'border-transparent text-text/65 hover:text-text hover:border-secondary/40'
            "
            @click="setTab(tab.id)"
          >
            <span>{{ tab.label }}</span>
            <span
              class="px-1.5 py-0.5 rounded text-[11px] font-bold tabular-nums"
              :class="activeTab === tab.id ? 'bg-primary/15 text-primary' : 'bg-secondary/15 text-text/75'"
            >
              {{ n(tab.count) }}
            </span>
          </button>
        </nav>

        <button
          v-if="activeTab === 'anomaly' && queueCounts.anomaly > 0"
          type="button"
          :disabled="reconciling"
          data-testid="reconcile-all-btn"
          class="mb-1.5 px-3 py-1 rounded-lg border border-warning/40 bg-warning/10 hover:bg-warning/20 text-warning text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
          @click="openReconcileConfirm()"
        >
          <font-awesome-icon icon="fa-solid fa-wand-magic-sparkles" :class="{ 'animate-spin': reconciling }" />
          <span>{{ t('wms.replenishment.reconcile_all_btn') }}</span>
        </button>
      </div>

      <!-- Filter Controls -->
      <div class="flex flex-col sm:flex-row sm:items-center gap-2">
        <div class="w-full sm:flex-1 sm:min-w-[240px] min-w-0">
          <SearchInput
            v-model="searchQuery"
            input-id="global-search-input"
            :placeholder="t('wms.replenishment.search_placeholder')"
          />
        </div>

        <div class="w-full sm:w-[210px] shrink-0" data-testid="target-building-filter">
          <BaseSelect
            v-model="selectedTargetBuilding"
            :options="targetBuildingOptions"
            label="label"
            track-by="value"
            :label-prefix="t('wms.replenishment.th_target')"
            :placeholder="t('wms.replenishment.filter_all_targets')"
            :placeholder-values="[null, '']"
            :searchable="false"
            clearable
            clear-value=""
            emit-value
          />
        </div>

        <div
          class="w-full sm:w-[235px] shrink-0"
          data-testid="source-floor-filter"
          :title="isSourceFloorDisabled ? t('wms.replenishment.no_storage_filter_tooltip') : undefined"
        >
          <BaseSelect
            v-model="selectedSourceFloor"
            :options="sourceFloorOptions"
            label="label"
            track-by="value"
            :label-prefix="t('wms.replenishment.filter_source_prefix')"
            :placeholder="
              isSourceFloorDisabled
                ? t('wms.replenishment.no_storage_filter_placeholder')
                : t('wms.replenishment.filter_all_source_floors')
            "
            :placeholder-values="[null, '']"
            :searchable="true"
            :disabled="isSourceFloorDisabled"
            clearable
            clear-value=""
            emit-value
          />
        </div>

        <button
          v-if="hasActiveFilters"
          type="button"
          data-testid="reset-filters-btn"
          class="px-3 h-[42px] text-xs font-semibold rounded-lg border border-secondary/30 bg-surface text-text/75 hover:text-text hover:bg-secondary/15 transition-colors inline-flex items-center justify-center gap-1.5 shrink-0"
          @click="handleResetFilters"
        >
          <font-awesome-icon icon="fa-solid fa-rotate-left" />
          <span>{{ t('common.btn.reset') }}</span>
        </button>
      </div>
    </div>

    <!-- Error State -->
    <div
      v-if="errorMessage && queueItems.length === 0"
      class="px-4 py-6 rounded-lg border border-danger/30 bg-danger/5 flex items-center justify-between gap-3 text-xs"
    >
      <span class="text-danger font-medium">{{ errorMessage }}</span>
      <button
        type="button"
        class="px-3 py-1.5 rounded-lg border border-danger/40 text-danger hover:bg-danger/10 font-semibold"
        @click="loadQueue()"
      >
        {{ t('common.btn.retry') }}
      </button>
    </div>

    <!-- High-Density SKU Table -->
    <div class="border border-secondary/25 rounded-lg bg-surface overflow-x-auto">
      <table class="w-full text-left border-collapse">
        <thead>
          <tr
            class="border-b border-secondary/25 bg-background/80 text-[11px] font-semibold uppercase tracking-wide text-text/65"
          >
            <th v-if="showSelectionColumn" class="py-2 px-2.5 w-9 text-center">
              <input
                type="checkbox"
                :checked="allVisibleSelected"
                :disabled="queueItems.length === 0"
                class="rounded border-secondary/50 accent-primary cursor-pointer"
                :aria-label="t('common.select.select_all')"
                @change="toggleSelectAll"
              />
            </th>
            <th class="py-2 px-3">{{ t('wms.replenishment.th_product_sku') }}</th>
            <th class="py-2 px-2.5 w-24">{{ t('wms.replenishment.th_target') }}</th>
            <th class="py-2 px-3 whitespace-nowrap">{{ t('wms.replenishment.th_orders_sla') }}</th>
            <th class="py-2 px-3 whitespace-nowrap">{{ t('wms.replenishment.th_balance_deficit') }}</th>
            <th class="py-2 px-3">{{ t('wms.replenishment.th_source_storage') }}</th>
            <th class="py-2 px-3 text-right w-32">{{ t('common.label.actions') }}</th>
          </tr>
        </thead>

        <tbody class="divide-y divide-secondary/15 text-xs">
          <!-- Loading Skeleton -->
          <tr v-if="loading && queueItems.length === 0">
            <td :colspan="showSelectionColumn ? 7 : 6" class="py-12 text-center text-text/65">
              <span class="inline-block animate-spin text-primary mr-2">⟳</span>
              <span>{{ t('wms.replenishment.loading_queue') }}</span>
            </td>
          </tr>

          <!-- Empty State -->
          <tr v-else-if="queueItems.length === 0">
            <td :colspan="showSelectionColumn ? 7 : 6" class="py-12 px-4 text-center">
              <div class="text-sm font-semibold text-text">
                {{
                  hasActiveFilters
                    ? t('common.empty.no_data')
                    : activeTab === 'anomaly'
                      ? t('wms.replenishment.empty_anomaly_title')
                      : t('wms.replenishment.empty_title')
                }}
              </div>
              <div class="text-xs text-text/65 mt-1">
                {{ hasActiveFilters ? t('wms.replenishment.empty_filtered_desc') : t('wms.replenishment.empty_desc') }}
              </div>
            </td>
          </tr>

          <!-- Data Rows -->
          <template v-for="item in paginatedItems" :key="item.key">
            <tr class="hover:bg-secondary/5 transition-colors align-middle" :data-testid="`sku-row-${item.sku}`">
              <!-- Selection Checkbox -->
              <td v-if="showSelectionColumn" class="py-2 px-2.5 text-center">
                <input
                  type="checkbox"
                  :checked="isRowSelected(item.key)"
                  class="rounded border-secondary/50 accent-primary cursor-pointer"
                  :aria-label="item.sku"
                  @change="toggleSelectRow(item.key)"
                />
              </td>

              <!-- Compact 2-Line SKU + Product Name -->
              <td class="py-2 px-3 max-w-[260px]">
                <div class="font-mono font-bold text-text tabular-nums leading-tight truncate">
                  {{ item.sku }}
                </div>
                <div class="text-[11px] text-text/70 leading-tight truncate mt-0.5" :title="item.product_name">
                  {{ item.product_name || '-' }}
                </div>
              </td>

              <!-- Target Warehouse -->
              <td class="py-2 px-2.5">
                <span
                  class="px-1.5 py-0.5 rounded border border-secondary/30 bg-background font-mono font-semibold text-[11px] text-text tabular-nums"
                >
                  {{
                    item.target_warehouse === 'GLOBAL' ? t('wms.replenishment.warehouse_global') : item.target_warehouse
                  }}
                </span>
              </td>

              <!-- Order Count & Humanized SLA Trigger -->
              <td class="py-2 px-3 whitespace-nowrap">
                <button
                  type="button"
                  :data-testid="`expand-orders-${item.sku}`"
                  class="inline-flex items-center gap-1.5 text-left hover:text-primary transition-colors group rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 focus-visible:ring-offset-1"
                  @click="toggleExpandRow(item.key)"
                >
                  <span
                    class="font-semibold text-text group-hover:text-primary tabular-nums underline decoration-secondary/40 underline-offset-2"
                  >
                    {{ formatOrderCountLabel(item.affected_order_count) }}
                  </span>
                  <span
                    class="px-1.5 py-0.5 rounded border text-[11px] tabular-nums"
                    :class="
                      slaBadgeClass(calculateDeadlineSla(item.earliest_deadline || item.earliest_created_at).level)
                    "
                  >
                    {{ calculateDeadlineSla(item.earliest_deadline || item.earliest_created_at).formattedText }}
                  </span>
                  <font-awesome-icon
                    icon="fa-solid fa-chevron-down"
                    class="text-[10px] text-text/45 transition-transform duration-150"
                    :class="{ 'rotate-180': isRowExpanded(item.key) }"
                  />
                </button>
              </td>

              <!-- Display vs Demand vs Deficit -->
              <td class="py-2 px-3 whitespace-nowrap tabular-nums">
                <div class="text-text/80 leading-tight">
                  <span>{{ t('wms.replenishment.col_display_short') }} {{ n(item.display_available_qty) }}</span>
                  <span class="mx-1 text-text/40">•</span>
                  <span>{{ t('wms.replenishment.col_demand_short') }} {{ n(item.total_held_qty) }}</span>
                </div>
                <div class="leading-tight mt-0.5 flex items-center gap-1.5 flex-wrap">
                  <span v-if="item.deficit_qty > 0" class="font-bold text-danger">
                    {{ t('wms.replenishment.shortfall_pcs', { count: n(item.deficit_qty) }) }}
                  </span>
                  <span v-else-if="item.status === 'blocked' || item.is_blocked_only" class="font-semibold text-warning">
                    {{ t('wms.replenishment.blocked_other_sku_label') }}
                  </span>
                  <span v-else class="font-semibold text-success">
                    {{ t('wms.replenishment.ready_to_reconcile_label') }}
                  </span>
                  <span
                    v-if="(item.blocked_order_count ?? 0) > 0 && item.status === 'anomaly'"
                    class="px-1.5 py-0.2 rounded border border-warning/30 bg-warning/10 text-warning text-[10px] font-medium"
                  >
                    +{{ item.blocked_order_count }} blocked
                  </span>
                </div>
                <div
                  v-if="(item.blocking_skus?.length ?? 0) > 0 && item.deficit_qty === 0"
                  class="text-[10px] text-text/65 font-mono truncate max-w-[220px]"
                  :title="item.blocking_skus?.join(', ')"
                >
                  {{ t('wms.replenishment.blocking_skus_prefix', { skus: item.blocking_skus?.join(', ') ?? '' }) }}
                </div>
              </td>

              <!-- Primary Recommended Storage Source -->
              <td class="py-2 px-3">
                <div v-if="item.storage_sources.length > 0" class="space-y-0.5">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="font-mono font-semibold text-text">
                      {{ item.storage_sources[0].location_code }}
                    </span>
                    <span class="text-text/80 font-medium tabular-nums">
                      ({{ n(item.storage_sources[0].available_quantity) }} pcs)
                    </span>
                    <span v-if="item.storage_sources.length > 1" class="text-[11px] text-text/60 tabular-nums">
                      +{{ item.storage_sources.length - 1 }}
                    </span>
                    <span
                      v-if="item.status === 'shortage' && item.is_partial"
                      class="px-1.5 py-0.2 rounded border border-warning/30 bg-warning/10 text-warning text-[10px] font-semibold"
                    >
                      {{ t('common.status.partial') }}
                    </span>
                  </div>
                  <div
                    v-if="item.storage_sources[0].primary_coordinate"
                    class="text-[11px] text-text/60 font-mono truncate max-w-[220px]"
                  >
                    {{ item.storage_sources[0].primary_coordinate }}
                  </div>
                </div>
                <span v-else class="text-text/55 tabular-nums">
                  {{ t('wms.replenishment.storage_zero_label') }}
                </span>
              </td>

              <!-- Single Decisive Action -->
              <td class="py-2 px-3 text-right whitespace-nowrap">
                <button
                  v-if="item.status === 'blocked' || item.is_blocked_only"
                  type="button"
                  disabled
                  :data-testid="`reconcile-disabled-btn-${item.sku}`"
                  :title="t('wms.replenishment.blocking_skus_prefix', { skus: item.blocking_skus?.join(', ') ?? '-' })"
                  class="px-2.5 py-1 rounded-md border border-secondary/30 bg-background text-text/45 font-semibold text-xs cursor-not-allowed opacity-65"
                >
                  {{ t('wms.replenishment.reconcile_btn') }}
                </button>
                <button
                  v-else-if="item.status === 'anomaly'"
                  type="button"
                  :disabled="reconciling"
                  :data-testid="`reconcile-btn-${item.sku}`"
                  class="px-2.5 py-1 rounded-md border border-warning/40 bg-warning/10 hover:bg-warning/20 text-warning font-semibold text-xs transition-colors disabled:opacity-50"
                  @click="
                    reconcileAnomalies({
                      product_id: item.product_id,
                      target_warehouse: item.target_warehouse
                    })
                  "
                >
                  {{ t('wms.replenishment.reconcile_btn') }}
                </button>
                <button
                  v-else-if="item.total_storage_qty > 0"
                  type="button"
                  :data-testid="`move-stock-btn-${item.sku}`"
                  class="px-3 py-1 rounded-md bg-primary hover:bg-primary/90 text-white font-semibold text-xs transition-colors"
                  @click="openTransferDrawer(item)"
                >
                  {{ t('wms.replenishment.move_stock_btn') }}
                </button>
                <button
                  v-else
                  type="button"
                  :data-testid="`detail-btn-${item.sku}`"
                  class="px-2.5 py-1 rounded-md border border-secondary/35 bg-background hover:bg-secondary/15 text-text/75 font-medium text-xs transition-colors"
                  @click="toggleExpandRow(item.key)"
                >
                  {{ t('wms.replenishment.view_detail_btn') }}
                </button>
              </td>
            </tr>

            <!-- Expandable Affected Orders Row -->
            <tr v-if="isRowExpanded(item.key)" :data-testid="`expanded-orders-${item.sku}`" class="bg-background/60">
              <td :colspan="showSelectionColumn ? 7 : 6" class="px-6 py-2.5 border-t border-secondary/15">
                <div class="text-[11px] font-semibold text-text/65 uppercase tracking-wide mb-1.5">
                  {{ t('wms.replenishment.affected_orders_heading', { sku: item.sku }) }}
                </div>
                <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-1.5">
                  <div
                    v-for="ord in item.affected_orders"
                    :key="ord.transaction_id"
                    class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-secondary/20 bg-surface text-xs tabular-nums"
                  >
                    <div class="min-w-0">
                      <span class="font-mono font-semibold text-text">{{ ord.reference_id }}</span>
                      <span class="ml-1.5 text-[11px] text-text/55 font-mono">({{ ord.transaction_no }})</span>
                      <div
                        v-if="ord.is_blocked_by_other_sku && (ord.blocking_skus?.length ?? 0) > 0"
                        class="text-[10px] text-warning font-mono truncate mt-0.5"
                      >
                        {{ t('wms.replenishment.blocking_skus_prefix', { skus: ord.blocking_skus?.join(', ') ?? '' }) }}
                      </div>
                    </div>
                    <div class="flex items-center gap-2 shrink-0">
                      <span class="font-bold text-text">{{ n(ord.qty) }} pcs</span>
                      <span
                        class="px-1.5 py-0.5 rounded border text-[10px]"
                        :class="slaBadgeClass(calculateDeadlineSla(ord.deadline).level)"
                        :title="formatDateTime(ord.deadline)"
                      >
                        {{ calculateDeadlineSla(ord.deadline).formattedText }}
                      </span>
                    </div>
                  </div>
                </div>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>

    <!-- Compact Pagination -->
    <div v-if="queueItems.length > 0" class="pt-1">
      <BasePagination
        :pagination="pagination"
        :limit-options="[15, 30, 50, 100]"
        @change-page="setPage"
        @update:limit="setPageSize"
      />
    </div>

    <!-- Single-Step SKU Replenishment Drawer -->
    <QuickTransferModal
      :show="isTransferDrawerOpen"
      :item="activeTransferItem"
      :initial-source="activeTransferSource"
      :locations="allLocations"
      :loading="transferring"
      @close="closeTransferDrawer"
      @confirm="submitTransfer"
    />

    <!-- Reconcile All Confirmation Modal -->
    <BaseModal
      :show="isReconcileConfirmOpen"
      :title="t('wms.replenishment.reconcile_confirm_title')"
      max-width="max-w-md"
      @close="closeReconcileConfirm"
    >
      <p class="text-sm text-text/85 leading-relaxed" data-testid="reconcile-confirm-message">
        {{ reconcileConfirmDescription }}
      </p>
      <template #footer>
        <button
          type="button"
          :disabled="reconciling"
          data-testid="cancel-reconcile-confirm-btn"
          class="px-3 py-1.5 rounded-lg border border-secondary/35 bg-surface hover:bg-secondary/15 text-text text-xs font-semibold transition-colors disabled:opacity-50"
          @click="closeReconcileConfirm"
        >
          {{ t('common.btn.cancel') }}
        </button>
        <button
          type="button"
          :disabled="reconciling"
          data-testid="confirm-reconcile-all-btn"
          class="px-3.5 py-1.5 rounded-lg bg-warning hover:bg-warning/90 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
          @click="confirmReconcileAll"
        >
          <font-awesome-icon
            v-if="reconciling"
            icon="fa-solid fa-spinner"
            class="animate-spin"
          />
          <span>{{ t('wms.replenishment.reconcile_confirm_submit') }}</span>
        </button>
      </template>
    </BaseModal>
  </div>
</template>
