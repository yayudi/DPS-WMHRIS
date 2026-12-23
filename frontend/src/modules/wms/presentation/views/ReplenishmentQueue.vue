<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useMagicKeys } from '@vueuse/core'
import { useReplenishment, type ReplenishmentSortKey } from '../../application/useReplenishment'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useClipboard } from '@/core/presentation/composables/useClipboard'
import { useFirebaseSync } from '@/core/presentation/composables/useFirebaseSync'
import { useMobile } from '@/core/presentation/composables/useMobile'
import QuickTransferModal from '../components/replenishment/QuickTransferModal.vue'
import AffectedOrdersPanel from '../components/replenishment/AffectedOrdersPanel.vue'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import BasePagination from '@/core/presentation/components/ui/BasePagination.vue'
import BaseTabs, { type BaseTabItem } from '@/core/presentation/components/ui/BaseTabs.vue'
import SearchInput from '@/core/presentation/components/ui/SearchInput.vue'
import BaseSelect from '@/core/presentation/components/ui/BaseSelect.vue'
import ContextualHelpTip from '@/core/presentation/components/ui/ContextualHelpTip.vue'
import { useContextualHelp } from '@/core/presentation/composables/useContextualHelp'
import type {
  BlockingSKUDetail,
  ReplenishmentLocationOption,
  ReplenishmentSKUItem,
  ReplenishmentTab
} from '../../domain/replenishment.entity'

const { t, tp, d, n } = useI18n()
const { activeTourId, shouldShowTourPrompt, dismissPrompt, startTour } = useContextualHelp()
const showTourPrompt = computed(() => shouldShowTourPrompt('replenishment_queue') && !activeTourId.value)
const { copyToClipboard } = useClipboard()
const { isMobile } = useMobile(1024)

const copiedToken = ref<string | null>(null)
let copiedResetTimer: ReturnType<typeof setTimeout> | null = null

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
  sortKey,
  sortDirection,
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
  jumpToBlockerSKU,
  toggleSort,
  resetSort,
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

const tabsConfig = computed<Array<BaseTabItem & { value: ReplenishmentTab }>>(() => [
  { value: 'ready', label: t('wms.replenishment.tab_ready'), badge: n(queueCounts.value.ready), testId: 'tab-ready' },
  {
    value: 'shortage',
    label: t('wms.replenishment.tab_shortage'),
    badge: n(queueCounts.value.shortage),
    testId: 'tab-shortage'
  },
  {
    value: 'anomaly',
    label: t('wms.replenishment.tab_anomaly'),
    badge: n(queueCounts.value.anomaly),
    testId: 'tab-anomaly'
  },
  {
    value: 'blocked',
    label: t('wms.replenishment.tab_blocked'),
    badge: n(queueCounts.value.blocked ?? 0),
    testId: 'tab-blocked'
  }
])

function formatTargetWarehouseLabel(wh: string): string {
  if (wh === 'UNASSIGNED') return t('wms.replenishment.warehouse_unassigned')
  if (wh === 'GLOBAL') return t('wms.replenishment.warehouse_global')
  return wh
}

function getRecommendedDisplayOption(item: ReplenishmentSKUItem): ReplenishmentLocationOption | null {
  if (item.home_display_confidence === 'UNASSIGNED' || item.target_warehouse === 'UNASSIGNED') {
    return null
  }
  if (typeof item.recommended_display_location_id === 'number' && item.recommended_display_location_id > 0) {
    return item.display_targets.find(tgt => tgt.location_id === item.recommended_display_location_id) ?? null
  }
  if (item.home_display_confidence === 'SLOTTED' || item.home_display_confidence === 'INFERRED') {
    return item.display_targets[0] ?? null
  }
  return null
}

function getHomeDisplayConfidenceLabel(item: ReplenishmentSKUItem): string | null {
  if (item.home_display_confidence === 'SLOTTED') return t('wms.replenishment.confidence_slotted')
  if (item.home_display_confidence === 'INFERRED') return t('wms.replenishment.confidence_inferred')
  if (item.home_display_confidence === 'ZONE_DEFAULT') return t('wms.replenishment.confidence_zone_default')
  return null
}

function getTargetBadgeClass(item: ReplenishmentSKUItem): string {
  if (item.home_display_confidence === 'UNASSIGNED' || item.target_warehouse === 'UNASSIGNED') {
    return 'border-dashed border-warning/50 bg-warning/10 text-warning'
  }
  return 'border-secondary/30 bg-background text-text'
}

const targetBuildingOptions = computed(() => [
  { value: '', label: t('wms.replenishment.filter_all_targets') },
  ...targetBuildings.value.map(bld => ({
    value: bld,
    label: formatTargetWarehouseLabel(bld)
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

const showActionsColumn = computed(() => {
  if (activeTab.value === 'blocked') return false
  if (activeTab.value === 'shortage') {
    return queueItems.value.some(item => item.total_storage_qty > 0)
  }
  return true
})

const tableColumnCount = computed(() => 7 + (showSelectionColumn.value ? 1 : 0) + (showActionsColumn.value ? 1 : 0))

const statusColumnHeaderLabel = computed(() => {
  if (activeTab.value === 'anomaly') return t('common.label.status')
  if (activeTab.value === 'blocked') return t('wms.replenishment.th_blocking_skus')
  return t('common.label.deficit')
})

const sortableColumns = computed<
  Array<{
    key: ReplenishmentSortKey
    label: string
    thTestId: string
    thClass: string
  }>
>(() => [
  {
    key: 'sku',
    label: t('wms.replenishment.th_product_sku'),
    thTestId: 'th-sku',
    thClass: 'py-2 px-3'
  },
  {
    key: 'target',
    label: t('wms.replenishment.th_target'),
    thTestId: 'th-target',
    thClass: 'py-2 px-2.5 w-36'
  },
  {
    key: 'orders',
    label: t('wms.replenishment.th_orders'),
    thTestId: 'th-orders',
    thClass: 'py-2 px-3 whitespace-nowrap'
  },
  {
    key: 'sla',
    label: t('wms.replenishment.th_nearest_sla'),
    thTestId: 'th-nearest-sla',
    thClass: 'py-2 px-3 whitespace-nowrap'
  },
  {
    key: 'demand',
    label: t('wms.replenishment.th_display_demand'),
    thTestId: 'th-display-demand',
    thClass: 'py-2 px-3 whitespace-nowrap'
  },
  {
    key: 'status_metric',
    label: statusColumnHeaderLabel.value,
    thTestId: 'th-deficit-status',
    thClass: 'py-2 px-3 whitespace-nowrap'
  },
  {
    key: 'storage',
    label: t('wms.replenishment.th_source_storage'),
    thTestId: 'th-source-storage',
    thClass: 'py-2 px-3'
  }
])

function getAriaSort(key: ReplenishmentSortKey): 'ascending' | 'descending' | 'none' {
  if (sortKey.value !== key) return 'none'
  return sortDirection.value === 'asc' ? 'ascending' : 'descending'
}

function getSortIcon(key: ReplenishmentSortKey): string {
  if (sortKey.value !== key) return 'fa-solid fa-sort'
  return sortDirection.value === 'asc' ? 'fa-solid fa-sort-up' : 'fa-solid fa-sort-down'
}

const mobileSortOptions = computed(() => [
  { value: '', label: t('wms.replenishment.sort_default') },
  ...sortableColumns.value.map(col => ({
    value: col.key,
    label: col.label
  }))
])

const mobileSortValue = computed<string>({
  get: () => sortKey.value ?? '',
  set: (val: string) => {
    if (!val) {
      resetSort()
      return
    }
    if (val !== sortKey.value) {
      toggleSort(val as ReplenishmentSortKey)
    }
  }
})

function toggleMobileSortDirection(): void {
  if (!sortKey.value) return
  sortDirection.value = sortDirection.value === 'asc' ? 'desc' : 'asc'
}

function isBlockedOnlyRow(item: ReplenishmentSKUItem): boolean {
  return item.status === 'blocked' || Boolean(item.is_blocked_only)
}

function hasRowAction(item: ReplenishmentSKUItem): boolean {
  if (isBlockedOnlyRow(item)) {
    return false
  }
  return item.status === 'anomaly' || item.total_storage_qty > 0
}

function getReleasableOrderCount(item: ReplenishmentSKUItem): number {
  if (typeof item.releasable_order_count === 'number') {
    return Math.max(0, item.releasable_order_count)
  }
  return Math.max(0, item.affected_order_count - (item.blocked_order_count ?? 0))
}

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
  return tp('wms.replenishment.sku_count_plural', count, { count: n(count) })
}

function formatOrderCountLabel(count: number): string {
  return tp('wms.replenishment.orders_count_label', count, { count: n(count) })
}

const hasNonBuildingFilters = computed(() => Boolean(searchQuery.value.trim()) || Boolean(selectedSourceFloor.value))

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
  const payload = selectedTargetBuilding.value ? { target_warehouse: selectedTargetBuilding.value } : undefined
  await reconcileAnomalies(payload)
  isReconcileConfirmOpen.value = false
}

interface BlockerJumpContext {
  fromTab: ReplenishmentTab
  fromSku: string
  targetSku: string
  previousSearch: string
  previousBuilding: string
  previousSourceFloor: string
}

const MAX_INLINE_BLOCKER_CHIPS = 3
const blockerJumpContext = ref<BlockerJumpContext | null>(null)
const jumpingToSku = ref<string | null>(null)
const highlightedSkuKey = ref<string | null>(null)
let highlightResetTimer: ReturnType<typeof setTimeout> | null = null
let suppressFilterWatchers = false

let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null

watch(searchQuery, () => {
  if (suppressFilterWatchers) return
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer)
  searchDebounceTimer = setTimeout(() => {
    void loadQueue()
  }, 220)
})

watch([selectedTargetBuilding, selectedSourceFloor], () => {
  if (suppressFilterWatchers) return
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
  if (copiedResetTimer) clearTimeout(copiedResetTimer)
  if (highlightResetTimer) clearTimeout(highlightResetTimer)
  blockerJumpContext.value = null
  highlightedSkuKey.value = null
  selectedKeys.value = []
  expandedRowKeys.value = []
  closeTransferDrawer()
  isReconcileConfirmOpen.value = false
})

function handleCopyText(token: string, text: string, fieldName: string): void {
  if (!text) return
  copyToClipboard(text, fieldName)
  copiedToken.value = token
  if (copiedResetTimer) clearTimeout(copiedResetTimer)
  copiedResetTimer = setTimeout(() => {
    if (copiedToken.value === token) {
      copiedToken.value = null
    }
  }, 1500)
}

function handleSelectTab(tab: ReplenishmentTab): void {
  blockerJumpContext.value = null
  highlightedSkuKey.value = null
  setTab(tab)
}

function handleResetFilters(): void {
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer)
  blockerJumpContext.value = null
  highlightedSkuKey.value = null
  resetFilters()
  void loadQueue()
}

function highlightRowTemporarily(key: string): void {
  highlightedSkuKey.value = key
  if (highlightResetTimer) clearTimeout(highlightResetTimer)
  highlightResetTimer = setTimeout(() => {
    if (highlightedSkuKey.value === key) {
      highlightedSkuKey.value = null
    }
  }, 3500)
}

function getTabLabel(tab: ReplenishmentTab): string {
  return tabsConfig.value.find(entry => entry.value === tab)?.label ?? tab
}

function getBlockingSKUDetails(item: ReplenishmentSKUItem): BlockingSKUDetail[] {
  if (item.blocking_sku_details && item.blocking_sku_details.length > 0) {
    return item.blocking_sku_details
  }
  return (item.blocking_skus ?? []).map(sku => ({
    sku,
    status: 'shortage',
    deficit_qty: 0,
    total_storage_qty: 0
  }))
}

function getOrderBlockingSKUDetails(item: ReplenishmentSKUItem, orderSkus?: string[]): BlockingSKUDetail[] {
  if (!orderSkus || orderSkus.length === 0) return []
  const bySku = new Map(getBlockingSKUDetails(item).map(detail => [detail.sku, detail]))
  return orderSkus.map(
    sku =>
      bySku.get(sku) ?? {
        sku,
        status: 'shortage',
        deficit_qty: 0,
        total_storage_qty: 0
      }
  )
}

function blockerChipClass(detail: BlockingSKUDetail): string {
  if (detail.status === 'ready') {
    return 'border-primary/35 bg-primary/10 text-primary hover:bg-primary/20'
  }
  if (detail.status === 'shortage') {
    if (detail.total_storage_qty > 0) {
      return 'border-warning/40 bg-warning/10 text-warning hover:bg-warning/20'
    }
    return 'border-danger/30 bg-danger/5 text-danger hover:bg-danger/15'
  }
  if (detail.status === 'anomaly') {
    return 'border-success/35 bg-success/10 text-success hover:bg-success/20'
  }
  return 'border-secondary/35 bg-background text-text/75 hover:bg-secondary/15'
}

function blockerDotClass(detail: BlockingSKUDetail): string {
  if (detail.status === 'ready') return 'bg-primary'
  if (detail.status === 'shortage') {
    return detail.total_storage_qty > 0 ? 'bg-warning' : 'bg-danger'
  }
  if (detail.status === 'anomaly') return 'bg-success'
  return 'bg-secondary'
}

function blockerChipTooltip(detail: BlockingSKUDetail): string {
  if (detail.deficit_qty > 0 || detail.total_storage_qty > 0) {
    return t('wms.replenishment.blocker_chip_tooltip', {
      sku: detail.sku,
      deficit: n(detail.deficit_qty),
      storage: n(detail.total_storage_qty)
    })
  }
  return t('wms.replenishment.blocker_chip_tooltip_simple', { sku: detail.sku })
}

async function handleJumpToBlocker(blockerSku: string, sourceItem: ReplenishmentSKUItem): Promise<void> {
  if (!blockerSku || jumpingToSku.value) return
  jumpingToSku.value = blockerSku
  const snapshot: BlockerJumpContext = {
    fromTab: activeTab.value,
    fromSku: sourceItem.sku,
    targetSku: blockerSku,
    previousSearch: searchQuery.value,
    previousBuilding: selectedTargetBuilding.value,
    previousSourceFloor: selectedSourceFloor.value
  }
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer)
  suppressFilterWatchers = true
  try {
    const res = await jumpToBlockerSKU(blockerSku, sourceItem.target_warehouse)
    await nextTick()
    if (res.found && res.matchedKey) {
      blockerJumpContext.value = snapshot
      highlightRowTemporarily(res.matchedKey)
    }
  } finally {
    suppressFilterWatchers = false
    jumpingToSku.value = null
  }
}

async function handleReturnFromBlockerJump(): Promise<void> {
  const ctx = blockerJumpContext.value
  if (!ctx) return
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer)
  suppressFilterWatchers = true
  try {
    activeTab.value = ctx.fromTab
    searchQuery.value = ctx.previousSearch
    selectedTargetBuilding.value = ctx.previousBuilding
    selectedSourceFloor.value = ctx.previousSourceFloor
    blockerJumpContext.value = null
    highlightedSkuKey.value = null
    selectedKeys.value = []
    expandedRowKeys.value = []
    resetSort()
    setPage(1)
    await nextTick()
  } finally {
    suppressFilterWatchers = false
  }
  await loadQueue()
}

function dismissBlockerJumpBanner(): void {
  blockerJumpContext.value = null
}

function handleRowClick(key: string, event: MouseEvent): void {
  const selection = window.getSelection?.()?.toString().trim()
  if (selection) return

  const target = event.target as HTMLElement | null
  if (target?.closest('button, a, input, label, select, textarea')) return

  toggleExpandRow(key)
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
    <header
      data-help-tour="replenishment-header"
      class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-secondary/20"
    >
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
              : 'border-secondary/30 bg-background text-text/70 hover:text-text'
          "
          class="px-2.5 py-1.5 border rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
          :title="
            soundEnabled ? t('wms.replenishment.sound_active_title') : t('wms.replenishment.sound_inactive_title')
          "
          :aria-label="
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
          class="px-3 py-1.5 rounded-lg border border-secondary/30 bg-background hover:bg-secondary/15 text-text text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
          @click="loadQueue()"
        >
          <font-awesome-icon icon="fa-solid fa-rotate" :class="{ 'animate-spin': loading }" />
          <span>{{ t('common.btn.refresh') }}</span>
        </button>
      </div>
    </header>

    <!-- Dismissible First-Visit Tour Prompt -->
    <div
      v-if="showTourPrompt"
      data-testid="replenishment-tour-prompt"
      class="flex items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/5 px-3.5 py-2 text-xs text-text/80"
    >
      <button
        type="button"
        class="inline-flex items-center gap-2 font-semibold text-primary hover:underline text-left"
        @click="startTour('replenishment_queue')"
      >
        <font-awesome-icon icon="fa-solid fa-play-circle" class="text-sm shrink-0" aria-hidden="true" />
        <span>{{ t('wms.replenishment.tour_prompt') }}</span>
      </button>
      <button
        type="button"
        class="shrink-0 rounded-lg p-1 text-text/45 hover:bg-secondary/20 hover:text-text transition-colors"
        :aria-label="t('common.btn.close')"
        @click="dismissPrompt('replenishment_queue')"
      >
        <font-awesome-icon icon="fa-solid fa-xmark" class="text-xs" aria-hidden="true" />
      </button>
    </div>

    <!-- Operational Tabs + Filter Toolbar -->
    <div class="space-y-2.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div data-help-tour="replenishment-tabs" class="inline-flex items-center gap-1.5 min-w-0">
          <BaseTabs
            :tabs="tabsConfig"
            :model-value="activeTab"
            @update:model-value="val => handleSelectTab(val as ReplenishmentTab)"
          />
          <ContextualHelpTip metric-id="replenishment_tabs" />
        </div>

        <button
          v-if="activeTab === 'anomaly' && queueCounts.anomaly > 0"
          type="button"
          :disabled="reconciling"
          data-testid="reconcile-all-btn"
          class="px-3 py-1.5 rounded-lg border border-warning/40 bg-warning/10 hover:bg-warning/20 text-warning text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
          @click="openReconcileConfirm()"
        >
          <font-awesome-icon icon="fa-solid fa-wand-magic-sparkles" :class="{ 'animate-spin': reconciling }" />
          <span>{{ t('wms.replenishment.reconcile_all_btn') }}</span>
        </button>
      </div>

      <!-- Filter Controls -->
      <div data-help-tour="replenishment-filters" class="flex flex-col sm:flex-row sm:items-center gap-2">
        <div class="w-full sm:flex-1 sm:min-w-[240px] min-w-0">
          <SearchInput
            v-model="searchQuery"
            input-id="global-search-input"
            :placeholder="t('wms.replenishment.search_placeholder')"
          />
        </div>

        <div
          class="w-full sm:w-[210px] shrink-0 flex items-center gap-1.5"
          data-testid="target-building-filter"
        >
          <div class="flex-1 min-w-0">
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
          <ContextualHelpTip
            v-if="isMobile"
            metric-id="replenishment_display_confidence"
            placement="bottom"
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
          class="px-3 h-[42px] text-xs font-semibold rounded-lg border border-secondary/30 bg-background text-text/75 hover:text-text hover:bg-secondary/15 transition-colors inline-flex items-center justify-center gap-1.5 shrink-0"
          @click="handleResetFilters"
        >
          <font-awesome-icon icon="fa-solid fa-rotate-left" />
          <span>{{ t('common.btn.reset') }}</span>
        </button>
      </div>
    </div>

    <!-- Blocker Jump Return Banner -->
    <div
      v-if="blockerJumpContext"
      data-testid="blocker-jump-banner"
      class="px-3 py-2 rounded-lg border border-primary/30 bg-primary/5 flex flex-wrap items-center justify-between gap-2 text-xs"
    >
      <div class="flex items-center gap-2 text-text">
        <button
          type="button"
          data-testid="blocker-jump-back-btn"
          class="px-2.5 py-1 rounded-md border border-primary/35 bg-background hover:bg-primary/10 text-primary font-semibold inline-flex items-center gap-1.5 transition-colors"
          @click="handleReturnFromBlockerJump"
        >
          <font-awesome-icon icon="fa-solid fa-arrow-left" class="text-[11px]" />
          <span>{{ t('wms.replenishment.blocker_jump_back_btn', { sku: blockerJumpContext.fromSku }) }}</span>
        </button>
        <span class="text-text/80">
          {{
            t('wms.replenishment.blocker_jump_banner', {
              blocker: blockerJumpContext.targetSku,
              source: blockerJumpContext.fromSku,
              tab: getTabLabel(blockerJumpContext.fromTab)
            })
          }}
        </span>
      </div>
      <button
        type="button"
        data-testid="blocker-jump-dismiss-btn"
        :aria-label="t('common.btn.close')"
        class="p-1 rounded text-text/55 hover:text-text hover:bg-secondary/15 transition-colors"
        @click="dismissBlockerJumpBanner"
      >
        <font-awesome-icon icon="fa-solid fa-xmark" class="text-xs" />
      </button>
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

    <!-- Mobile Operational Cards (< 1024px) -->
    <div v-if="isMobile" data-help-tour="replenishment-list" data-testid="mobile-sku-list" class="space-y-2.5">
      <!-- Mobile Utility Bar (Select All + Summary + Sort) -->
      <div
        v-if="queueItems.length > 0"
        class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-secondary/25 bg-background"
      >
        <div class="flex items-center gap-2 min-w-0">
          <input
            v-if="showSelectionColumn"
            type="checkbox"
            data-testid="mobile-select-all"
            :checked="allVisibleSelected"
            :disabled="queueItems.length === 0"
            class="rounded border-secondary/50 accent-primary cursor-pointer"
            :aria-label="t('common.select.select_all')"
            @change="toggleSelectAll"
          />
          <span class="text-xs text-text/70 font-medium tabular-nums truncate">
            {{ formatSkuCountLabel(activeTabSkuCount) }} · {{ formatOrderCountLabel(activeTabOrderCount) }}
          </span>
        </div>

        <div class="flex items-center gap-1.5 flex-1 sm:flex-initial justify-end min-w-[180px] sm:max-w-[260px]">
          <div class="flex-1 min-w-0" data-testid="mobile-sort-select">
            <BaseSelect
              v-model="mobileSortValue"
              :options="mobileSortOptions"
              label="label"
              track-by="value"
              :label-prefix="t('wms.replenishment.sort_prefix')"
              :placeholder="t('wms.replenishment.sort_default')"
              :placeholder-values="[null, '']"
              :searchable="false"
              clearable
              clear-value=""
              emit-value
            />
          </div>
          <button
            v-if="sortKey"
            type="button"
            data-testid="mobile-sort-dir-btn"
            :aria-label="sortDirection === 'asc' ? t('common.a11y.sort_asc') : t('common.a11y.sort_desc')"
            class="h-[42px] w-[42px] shrink-0 rounded-lg border border-secondary/30 bg-background hover:bg-secondary/15 text-text/75 hover:text-text inline-flex items-center justify-center transition-colors"
            @click="toggleMobileSortDirection"
          >
            <font-awesome-icon
              :icon="sortDirection === 'asc' ? 'fa-solid fa-arrow-up-wide-short' : 'fa-solid fa-arrow-down-wide-short'"
              class="text-xs"
            />
          </button>
        </div>
      </div>

      <!-- Loading Skeleton -->
      <div
        v-if="loading && queueItems.length === 0"
        class="border border-secondary/25 rounded-lg bg-background py-10 px-4 text-center text-xs text-text/65"
      >
        <span class="inline-block animate-spin text-primary mr-2">⟳</span>
        <span>{{ t('wms.replenishment.loading_queue') }}</span>
      </div>

      <!-- Empty State -->
      <div
        v-else-if="queueItems.length === 0"
        class="border border-secondary/25 rounded-lg bg-background py-10 px-4 text-center"
      >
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
      </div>

      <!-- Parent SKU Cards -->
      <template v-else>
        <article
          v-for="item in paginatedItems"
          :key="item.key"
          :data-testid="`sku-card-${item.sku}`"
          class="rounded-lg border bg-background overflow-hidden transition-colors cursor-pointer"
          :class="[
            isRowExpanded(item.key) ? 'border-primary/40' : 'border-secondary/35',
            highlightedSkuKey === item.key ? 'ring-2 ring-primary/50 bg-primary/[0.04]' : ''
          ]"
          @click="handleRowClick(item.key, $event)"
        >
          <div class="p-3 space-y-2 text-xs">
            <!-- Header Row: Checkbox + SKU + Copy + Target | SLA -->
            <div class="flex items-center justify-between gap-2 min-w-0">
              <div class="flex items-center gap-1.5 min-w-0">
                <input
                  v-if="showSelectionColumn"
                  type="checkbox"
                  :checked="isRowSelected(item.key)"
                  class="rounded border-secondary/50 accent-primary cursor-pointer shrink-0"
                  :aria-label="item.sku"
                  @click.stop
                  @change="toggleSelectRow(item.key)"
                />
                <span class="font-mono font-bold text-sm text-text tabular-nums leading-tight truncate">
                  {{ item.sku }}
                </span>
                <button
                  type="button"
                  :data-testid="`copy-sku-${item.sku}`"
                  :aria-label="t('common.a11y.copy_value', { value: item.sku })"
                  :title="item.sku"
                  class="shrink-0 p-1 -m-0.5 rounded transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                  :class="
                    copiedToken === `sku:${item.key}` ? 'text-success' : 'text-text/65 hover:text-primary'
                  "
                  @click.stop="handleCopyText(`sku:${item.key}`, item.sku, `SKU ${item.sku}`)"
                >
                  <font-awesome-icon
                    :icon="copiedToken === `sku:${item.key}` ? 'fa-solid fa-check' : 'fa-solid fa-copy'"
                    class="text-[11px]"
                  />
                </button>
                <span
                  :data-testid="`target-badge-${item.sku}`"
                  class="px-1.5 py-0.5 rounded border font-mono font-semibold text-[11px] tabular-nums shrink-0"
                  :class="getTargetBadgeClass(item)"
                >
                  {{ formatTargetWarehouseLabel(item.target_warehouse) }}
                </span>
              </div>

              <span
                :data-testid="`sla-badge-${item.sku}`"
                class="inline-block px-1.5 py-0.5 rounded border text-[11px] tabular-nums shrink-0"
                :class="slaBadgeClass(calculateDeadlineSla(item.earliest_deadline || item.earliest_created_at).level)"
                :title="formatDateTime(item.earliest_deadline || item.earliest_created_at)"
              >
                {{ calculateDeadlineSla(item.earliest_deadline || item.earliest_created_at).formattedText }}
              </span>
            </div>

            <!-- Product Name -->
            <div class="text-xs text-text/70 leading-tight truncate" :title="item.product_name">
              {{ item.product_name || '-' }}
            </div>

            <!-- Metrics & Source Section -->
            <div class="pt-2 border-t border-secondary/20 space-y-1.5 tabular-nums">
              <!-- Stock Ratio & Deficit/Status -->
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <div class="flex items-center gap-1.5">
                  <span class="text-[11px] text-text/60">{{ t('wms.replenishment.th_display_demand') }}:</span>
                  <span
                    :data-testid="`stock-ratio-${item.sku}`"
                    class="inline-flex items-baseline"
                    :title="`${t('wms.replenishment.col_display_short')} ${n(item.display_available_qty)} • ${t('wms.replenishment.col_demand_short')} ${n(item.total_held_qty)}`"
                  >
                    <span class="text-text/75">{{ n(item.display_available_qty) }}</span>
                    <span class="mx-1 text-text/35">/</span>
                    <span class="font-semibold text-text">{{ n(item.total_held_qty) }}</span>
                  </span>
                </div>

                <div
                  v-if="!isBlockedOnlyRow(item) || getBlockingSKUDetails(item).length === 0"
                  class="flex items-center gap-1.5 flex-wrap"
                >
                  <span v-if="item.deficit_qty > 0" class="font-bold text-danger">
                    {{ t('wms.replenishment.shortfall_pcs', { count: n(item.deficit_qty) }) }}
                  </span>
                  <span v-else-if="isBlockedOnlyRow(item)" class="font-semibold text-warning">
                    {{ t('wms.replenishment.blocked_other_sku_label') }}
                  </span>
                  <template v-else-if="item.status === 'anomaly' && (item.blocked_order_count ?? 0) > 0">
                    <span :data-testid="`releasable-count-${item.sku}`" class="font-semibold text-success">
                      {{ t('wms.replenishment.releasable_count_label', { count: n(getReleasableOrderCount(item)) }) }}
                    </span>
                    <span class="text-text/40" aria-hidden="true">•</span>
                    <span
                      :data-testid="`blocked-count-${item.sku}`"
                      class="px-1.5 py-0.2 rounded border border-warning/30 bg-warning/10 text-warning text-[10px] font-medium"
                    >
                      {{ t('wms.replenishment.blocked_count_badge', { count: n(item.blocked_order_count ?? 0) }) }}
                    </span>
                  </template>
                  <span v-else class="font-semibold text-success">
                    {{ t('wms.replenishment.ready_to_reconcile_label') }}
                  </span>
                </div>
              </div>

              <!-- Storage Source -->
              <div class="flex items-start justify-between gap-2 text-[11px]">
                <span class="text-text/60 shrink-0">{{ t('wms.replenishment.filter_source_prefix') }}:</span>
                <div v-if="item.storage_sources.length > 0" class="text-right min-w-0">
                  <div class="flex items-center justify-end gap-1.5 flex-wrap">
                    <span class="font-mono font-semibold text-text">
                      {{ item.storage_sources[0].location_code }}
                    </span>
                    <span class="text-text/80 font-medium tabular-nums">
                      ({{ n(item.storage_sources[0].available_quantity) }} pcs)
                    </span>
                    <span v-if="item.storage_sources.length > 1" class="text-text/60 tabular-nums">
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
                    class="text-[11px] text-text/60 font-mono truncate"
                  >
                    {{ item.storage_sources[0].primary_coordinate }}
                  </div>
                </div>
                <span v-else class="text-text/55 tabular-nums">
                  {{ t('wms.replenishment.storage_zero_label') }}
                </span>
              </div>

              <!-- Inline Blocker Chips -->
              <div
                v-if="getBlockingSKUDetails(item).length > 0 && item.deficit_qty === 0"
                class="flex items-center gap-1 flex-wrap pt-0.5"
              >
                <span v-if="!isBlockedOnlyRow(item)" class="text-[10px] text-text/65">
                  {{ t('wms.replenishment.blocking_skus_label') }}
                </span>
                <button
                  v-for="blocker in getBlockingSKUDetails(item).slice(0, MAX_INLINE_BLOCKER_CHIPS)"
                  :key="blocker.sku"
                  type="button"
                  :disabled="jumpingToSku === blocker.sku"
                  :data-testid="`blocker-chip-${item.sku}-${blocker.sku}`"
                  :title="blockerChipTooltip(blocker)"
                  class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 disabled:opacity-60"
                  :class="blockerChipClass(blocker)"
                  @click.stop="handleJumpToBlocker(blocker.sku, item)"
                >
                  <span class="w-1.5 h-1.5 rounded-full shrink-0" :class="blockerDotClass(blocker)" />
                  <span>{{ blocker.sku }}</span>
                </button>
                <span
                  v-if="getBlockingSKUDetails(item).length > MAX_INLINE_BLOCKER_CHIPS"
                  :data-testid="`blocker-overflow-${item.sku}`"
                  class="px-1.5 py-0.5 rounded border border-secondary/25 bg-background text-[10px] font-mono text-text/70"
                  :title="
                    getBlockingSKUDetails(item)
                      .map(b => b.sku)
                      .join(', ')
                  "
                >
                  +{{ getBlockingSKUDetails(item).length - MAX_INLINE_BLOCKER_CHIPS }}
                </span>
              </div>
            </div>

            <!-- Card Footer: Expand Trigger | Decisive Action -->
            <div class="flex items-center justify-between gap-2 pt-2 border-t border-secondary/20">
              <button
                type="button"
                :data-testid="`expand-orders-${item.sku}`"
                :aria-expanded="isRowExpanded(item.key)"
                class="inline-flex items-center gap-1.5 text-left hover:text-primary transition-colors group rounded py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 focus-visible:ring-offset-1"
                @click.stop="toggleExpandRow(item.key)"
              >
                <span
                  class="font-semibold text-text group-hover:text-primary tabular-nums underline decoration-secondary/40 underline-offset-2"
                >
                  {{ formatOrderCountLabel(item.affected_order_count) }}
                </span>
                <font-awesome-icon
                  icon="fa-solid fa-chevron-down"
                  class="text-[10px] text-text/45 transition-transform duration-150"
                  :class="{ 'rotate-180': isRowExpanded(item.key) }"
                />
              </button>

              <div v-if="hasRowAction(item)" class="shrink-0" @click.stop>
                <button
                  v-if="item.status === 'anomaly'"
                  type="button"
                  :disabled="reconciling"
                  :data-testid="`reconcile-btn-${item.sku}`"
                  class="px-3 py-1.5 rounded-md border border-warning/40 bg-warning/10 hover:bg-warning/20 text-warning font-semibold text-xs transition-colors disabled:opacity-50"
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
                  v-else-if="item.status !== 'blocked' && !item.is_blocked_only && item.total_storage_qty > 0"
                  type="button"
                  :data-testid="`move-stock-btn-${item.sku}`"
                  class="px-3 py-1.5 rounded-md bg-primary hover:bg-primary/90 text-on-primary font-semibold text-xs transition-colors"
                  @click="openTransferDrawer(item)"
                >
                  {{ t('wms.replenishment.drawer_title') }}
                </button>
              </div>
            </div>
          </div>

          <!-- Inline Expanded Orders Panel -->
          <div
            v-if="isRowExpanded(item.key)"
            :data-testid="`expanded-orders-${item.sku}`"
            class="border-t border-secondary/30 bg-secondary/25 px-3 py-2.5"
          >
            <AffectedOrdersPanel
              :item="item"
              :copied-token="copiedToken"
              :jumping-to-sku="jumpingToSku"
              :calculate-deadline-sla="calculateDeadlineSla"
              :format-date-time="formatDateTime"
              :format-order-count-label="formatOrderCountLabel"
              :getOrderBlockingSKUDetails="getOrderBlockingSKUDetails"
              :blocker-chip-class="blockerChipClass"
              :blocker-dot-class="blockerDotClass"
              :blocker-chip-tooltip="blockerChipTooltip"
              @copy="handleCopyText"
              @jump-to-blocker="handleJumpToBlocker"
            />
          </div>
        </article>
      </template>
    </div>

    <!-- High-Density SKU Table (>= 1024px) -->
    <div v-else data-help-tour="replenishment-list" class="border border-secondary/25 rounded-lg bg-background overflow-x-auto [container-type:inline-size]">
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
            <th
              v-for="col in sortableColumns"
              :key="col.key"
              :data-testid="col.thTestId"
              :aria-sort="getAriaSort(col.key)"
              :class="col.thClass"
            >
              <div class="inline-flex items-center gap-1">
                <button
                  type="button"
                  :data-testid="`sort-${col.key}`"
                  class="group inline-flex items-center gap-1 uppercase tracking-wide hover:text-text transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 rounded"
                  :class="{ 'text-primary': sortKey === col.key }"
                  @click="toggleSort(col.key)"
                >
                  <span>{{ col.label }}</span>
                  <font-awesome-icon
                    :icon="getSortIcon(col.key)"
                    class="text-[10px] transition-colors"
                    :class="sortKey === col.key ? 'text-primary opacity-100' : 'text-text/30 group-hover:text-text/60'"
                  />
                </button>
                <ContextualHelpTip
                  v-if="col.key === 'target'"
                  metric-id="replenishment_display_confidence"
                  placement="bottom"
                />
              </div>
            </th>
            <th v-if="showActionsColumn" data-testid="th-actions" class="py-2 px-3 text-right w-32">
              {{ t('common.label.actions') }}
            </th>
          </tr>
        </thead>

        <tbody class="divide-y divide-secondary/15 text-xs">
          <!-- Loading Skeleton -->
          <tr v-if="loading && queueItems.length === 0">
            <td :colspan="tableColumnCount" class="py-12 text-center text-text/65">
              <span class="inline-block animate-spin text-primary mr-2">⟳</span>
              <span>{{ t('wms.replenishment.loading_queue') }}</span>
            </td>
          </tr>

          <!-- Empty State -->
          <tr v-else-if="queueItems.length === 0">
            <td :colspan="tableColumnCount" class="py-12 px-4 text-center">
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
            <tr
              class="group/row transition-colors align-middle cursor-pointer"
              :class="[
                isRowExpanded(item.key) ? 'bg-primary/[0.03]' : 'hover:bg-secondary/5',
                highlightedSkuKey === item.key ? 'ring-2 ring-inset ring-primary/50 bg-primary/[0.06]' : ''
              ]"
              :data-testid="`sku-row-${item.sku}`"
              @click="handleRowClick(item.key, $event)"
            >
              <!-- Selection Checkbox -->
              <td v-if="showSelectionColumn" class="py-2 px-2.5 text-center cursor-default" @click.stop>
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
                <div class="flex items-center gap-1 min-w-0">
                  <span class="font-mono font-bold text-text tabular-nums leading-tight truncate">
                    {{ item.sku }}
                  </span>
                  <button
                    type="button"
                    :data-testid="`copy-sku-${item.sku}`"
                    :aria-label="t('common.a11y.copy_value', { value: item.sku })"
                    :title="item.sku"
                    class="shrink-0 p-1 -m-0.5 rounded transition-[opacity,color] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 focus-visible:opacity-100"
                    :class="
                      copiedToken === `sku:${item.key}`
                        ? 'text-success opacity-100'
                        : 'text-text opacity-40 group-hover/row:opacity-75 hover:!opacity-100 hover:text-primary'
                    "
                    @click.stop="handleCopyText(`sku:${item.key}`, item.sku, `SKU ${item.sku}`)"
                  >
                    <font-awesome-icon
                      :icon="copiedToken === `sku:${item.key}` ? 'fa-solid fa-check' : 'fa-solid fa-copy'"
                      class="text-[11px]"
                    />
                  </button>
                </div>
                <div class="text-[11px] text-text/70 leading-tight truncate mt-0.5" :title="item.product_name">
                  {{ item.product_name || '-' }}
                </div>
              </td>

              <!-- Target Display Building + Home Display Slot -->
              <td class="py-2 px-2.5">
                <div class="flex items-center gap-1 flex-wrap">
                  <span
                    :data-testid="`target-badge-${item.sku}`"
                    class="px-1.5 py-0.5 rounded border font-mono font-semibold text-[11px] tabular-nums"
                    :class="getTargetBadgeClass(item)"
                  >
                    {{ formatTargetWarehouseLabel(item.target_warehouse) }}
                  </span>
                  <span
                    v-if="getHomeDisplayConfidenceLabel(item)"
                    :data-testid="`target-confidence-${item.sku}`"
                    class="px-1 py-0.2 rounded text-[10px] font-medium"
                    :class="
                      item.home_display_confidence === 'SLOTTED'
                        ? 'bg-primary/10 text-primary'
                        : 'bg-secondary/15 text-text/70'
                    "
                  >
                    {{ getHomeDisplayConfidenceLabel(item) }}
                  </span>
                </div>
                <div
                  v-if="getRecommendedDisplayOption(item)"
                  :data-testid="`target-display-detail-${item.sku}`"
                  class="text-[10px] text-text/65 font-mono truncate max-w-[160px] mt-0.5"
                  :title="
                    getRecommendedDisplayOption(item)?.primary_coordinate
                      ? `${getRecommendedDisplayOption(item)?.location_code} • ${getRecommendedDisplayOption(item)?.primary_coordinate}`
                      : getRecommendedDisplayOption(item)?.location_code
                  "
                >
                  <span>{{ getRecommendedDisplayOption(item)?.location_code }}</span>
                  <span v-if="getRecommendedDisplayOption(item)?.primary_coordinate">
                    • {{ getRecommendedDisplayOption(item)?.primary_coordinate }}
                  </span>
                </div>
              </td>

              <!-- Order Count Expand Trigger -->
              <td class="py-2 px-3 whitespace-nowrap">
                <button
                  type="button"
                  :data-testid="`expand-orders-${item.sku}`"
                  :aria-expanded="isRowExpanded(item.key)"
                  class="inline-flex items-center gap-1.5 text-left hover:text-primary transition-colors group rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 focus-visible:ring-offset-1"
                  @click.stop="toggleExpandRow(item.key)"
                >
                  <span
                    class="font-semibold text-text group-hover:text-primary tabular-nums underline decoration-secondary/40 underline-offset-2"
                  >
                    {{ formatOrderCountLabel(item.affected_order_count) }}
                  </span>
                  <font-awesome-icon
                    icon="fa-solid fa-chevron-down"
                    class="text-[10px] text-text/45 transition-transform duration-150"
                    :class="{ 'rotate-180': isRowExpanded(item.key) }"
                  />
                </button>
              </td>

              <!-- Nearest SLA -->
              <td class="py-2 px-3 whitespace-nowrap">
                <span
                  :data-testid="`sla-badge-${item.sku}`"
                  class="inline-block px-1.5 py-0.5 rounded border text-[11px] tabular-nums"
                  :class="slaBadgeClass(calculateDeadlineSla(item.earliest_deadline || item.earliest_created_at).level)"
                  :title="formatDateTime(item.earliest_deadline || item.earliest_created_at)"
                >
                  {{ calculateDeadlineSla(item.earliest_deadline || item.earliest_created_at).formattedText }}
                </span>
              </td>

              <!-- Display / Demand Compact Ratio -->
              <td class="py-2 px-3 whitespace-nowrap tabular-nums">
                <span
                  :data-testid="`stock-ratio-${item.sku}`"
                  class="inline-flex items-baseline"
                  :title="`${t('wms.replenishment.col_display_short')} ${n(item.display_available_qty)} • ${t('wms.replenishment.col_demand_short')} ${n(item.total_held_qty)}`"
                >
                  <span class="text-text/75">{{ n(item.display_available_qty) }}</span>
                  <span class="mx-1 text-text/35">/</span>
                  <span class="font-semibold text-text">{{ n(item.total_held_qty) }}</span>
                </span>
              </td>

              <!-- Deficit / Operational Status / Blocking SKUs & Blocker Chips -->
              <td class="py-2 px-3 whitespace-nowrap tabular-nums">
                <div
                  v-if="!isBlockedOnlyRow(item) || getBlockingSKUDetails(item).length === 0"
                  class="leading-tight flex items-center gap-1.5 flex-wrap"
                >
                  <span v-if="item.deficit_qty > 0" class="font-bold text-danger">
                    {{ t('wms.replenishment.shortfall_pcs', { count: n(item.deficit_qty) }) }}
                  </span>
                  <span v-else-if="isBlockedOnlyRow(item)" class="font-semibold text-warning">
                    {{ t('wms.replenishment.blocked_other_sku_label') }}
                  </span>
                  <template v-else-if="item.status === 'anomaly' && (item.blocked_order_count ?? 0) > 0">
                    <span :data-testid="`releasable-count-${item.sku}`" class="font-semibold text-success">
                      {{ t('wms.replenishment.releasable_count_label', { count: n(getReleasableOrderCount(item)) }) }}
                    </span>
                    <span class="text-text/40" aria-hidden="true">•</span>
                    <span
                      :data-testid="`blocked-count-${item.sku}`"
                      class="px-1.5 py-0.2 rounded border border-warning/30 bg-warning/10 text-warning text-[10px] font-medium"
                    >
                      {{ t('wms.replenishment.blocked_count_badge', { count: n(item.blocked_order_count ?? 0) }) }}
                    </span>
                  </template>
                  <span v-else class="font-semibold text-success">
                    {{ t('wms.replenishment.ready_to_reconcile_label') }}
                  </span>
                </div>
                <div
                  v-if="getBlockingSKUDetails(item).length > 0 && item.deficit_qty === 0"
                  class="flex items-center gap-1 flex-wrap max-w-[260px]"
                  :class="{ 'mt-1': !isBlockedOnlyRow(item) }"
                >
                  <span v-if="!isBlockedOnlyRow(item)" class="text-[10px] text-text/65">
                    {{ t('wms.replenishment.blocking_skus_label') }}
                  </span>
                  <button
                    v-for="blocker in getBlockingSKUDetails(item).slice(0, MAX_INLINE_BLOCKER_CHIPS)"
                    :key="blocker.sku"
                    type="button"
                    :disabled="jumpingToSku === blocker.sku"
                    :data-testid="`blocker-chip-${item.sku}-${blocker.sku}`"
                    :title="blockerChipTooltip(blocker)"
                    class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 disabled:opacity-60"
                    :class="blockerChipClass(blocker)"
                    @click.stop="handleJumpToBlocker(blocker.sku, item)"
                  >
                    <span class="w-1.5 h-1.5 rounded-full shrink-0" :class="blockerDotClass(blocker)" />
                    <span>{{ blocker.sku }}</span>
                  </button>
                  <span
                    v-if="getBlockingSKUDetails(item).length > MAX_INLINE_BLOCKER_CHIPS"
                    :data-testid="`blocker-overflow-${item.sku}`"
                    class="px-1.5 py-0.5 rounded border border-secondary/25 bg-background text-[10px] font-mono text-text/70"
                    :title="
                      getBlockingSKUDetails(item)
                        .map(b => b.sku)
                        .join(', ')
                    "
                  >
                    +{{ getBlockingSKUDetails(item).length - MAX_INLINE_BLOCKER_CHIPS }}
                  </span>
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
              <td
                v-if="showActionsColumn"
                class="py-2 px-3 text-right whitespace-nowrap"
                :class="{ 'cursor-default': hasRowAction(item) }"
                @click="hasRowAction(item) ? $event.stopPropagation() : undefined"
              >
                <button
                  v-if="item.status === 'anomaly'"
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
                  v-else-if="item.status !== 'blocked' && !item.is_blocked_only && item.total_storage_qty > 0"
                  type="button"
                  :data-testid="`move-stock-btn-${item.sku}`"
                  class="px-3 py-1 rounded-md bg-primary hover:bg-primary/90 text-on-primary font-semibold text-xs transition-colors"
                  @click="openTransferDrawer(item)"
                >
                  {{ t('wms.replenishment.drawer_title') }}
                </button>
                <span v-else :data-testid="`no-action-${item.sku}`" class="text-text/35 select-none" aria-hidden="true">
                  —
                </span>
              </td>
            </tr>

            <!-- Expandable Affected Orders Row -->
            <tr v-if="isRowExpanded(item.key)" :data-testid="`expanded-orders-${item.sku}`" class="bg-secondary/25">
              <td :colspan="tableColumnCount" class="p-0 border-t border-secondary/30">
                <div
                  :data-testid="`expanded-orders-viewport-${item.sku}`"
                  class="sticky left-0 w-full max-w-[100cqi] px-3 py-2.5 sm:px-5 sm:py-3"
                >
                  <AffectedOrdersPanel
                    :item="item"
                    :copied-token="copiedToken"
                    :jumping-to-sku="jumpingToSku"
                    :calculate-deadline-sla="calculateDeadlineSla"
                    :format-date-time="formatDateTime"
                    :format-order-count-label="formatOrderCountLabel"
                    :getOrderBlockingSKUDetails="getOrderBlockingSKUDetails"
                    :blocker-chip-class="blockerChipClass"
                    :blocker-dot-class="blockerDotClass"
                    :blocker-chip-tooltip="blockerChipTooltip"
                    @copy="handleCopyText"
                    @jump-to-blocker="handleJumpToBlocker"
                  />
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
          class="px-3 py-1.5 rounded-lg border border-secondary/35 bg-background hover:bg-secondary/15 text-text text-xs font-semibold transition-colors disabled:opacity-50"
          @click="closeReconcileConfirm"
        >
          {{ t('common.btn.cancel') }}
        </button>
        <button
          type="button"
          :disabled="reconciling"
          data-testid="confirm-reconcile-all-btn"
          class="px-3.5 py-1.5 rounded-lg bg-warning hover:bg-warning/90 text-on-warning text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
          @click="confirmReconcileAll"
        >
          <font-awesome-icon v-if="reconciling" icon="fa-solid fa-spinner" class="animate-spin" />
          <span>{{ t('wms.replenishment.reconcile_confirm_submit') }}</span>
        </button>
      </template>
    </BaseModal>
  </div>
</template>
