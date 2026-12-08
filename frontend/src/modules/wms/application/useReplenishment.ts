import { ref, computed } from 'vue'
import { useToast } from '@/core/presentation/composables/useToast'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { wmsApi } from '../infrastructure/wms.api'
import { stockApi } from '../infrastructure/stock.api'
import type {
  PickListSourceGroup,
  ReplenishmentLocationOption,
  ReplenishmentQueueResponse,
  ReplenishmentReconcilePayload,
  ReplenishmentSKUItem,
  ReplenishmentSourceFacet,
  ReplenishmentTab,
  ReplenishmentTabCounts,
  ReplenishmentTransferPayload,
  WarehouseLocationOption
} from '../domain/replenishment.entity'

export type SlaUrgencyLevel = 'CRITICAL' | 'WARNING' | 'NORMAL'

export type ReplenishmentSortKey =
  | 'sku'
  | 'target'
  | 'orders'
  | 'sla'
  | 'demand'
  | 'status_metric'
  | 'storage'

export type ReplenishmentSortDirection = 'asc' | 'desc'

export interface BlockerJumpResult {
  found: boolean
  targetTab?: ReplenishmentTab
  matchedKey?: string
}

const MINUTES_PER_HOUR = 60
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR

function parseDeadlineMinutes(
  deadlineStr: string,
  nowMs: number
): { remainingMinutes: number; targetMs: number } | null {
  if (!deadlineStr) return null
  const targetMs = new Date(deadlineStr).getTime()
  if (Number.isNaN(targetMs)) return null
  return {
    remainingMinutes: Math.floor((targetMs - nowMs) / (60 * 1000)),
    targetMs
  }
}

function getSlaSortRank(deadlineStr: string, nowMs: number): { rank: number; targetMs: number } {
  const parsed = parseDeadlineMinutes(deadlineStr, nowMs)
  if (!parsed) {
    return { rank: Number.MAX_SAFE_INTEGER, targetMs: Number.MAX_SAFE_INTEGER }
  }
  const { remainingMinutes, targetMs } = parsed
  if (remainingMinutes < 0) {
    const overdueMins = Math.abs(remainingMinutes)
    const overdueHours = Math.floor(overdueMins / MINUTES_PER_HOUR)
    if (overdueHours >= 24) {
      return { rank: -Math.floor(overdueHours / 24) * MINUTES_PER_DAY, targetMs }
    }
    if (overdueHours >= 1) {
      return { rank: -overdueHours * MINUTES_PER_HOUR, targetMs }
    }
    return { rank: -Math.max(1, overdueMins), targetMs }
  }
  if (remainingMinutes < 120) {
    return { rank: remainingMinutes, targetMs }
  }
  const hours = Math.floor(remainingMinutes / MINUTES_PER_HOUR)
  if (hours < 24) {
    return { rank: hours * MINUTES_PER_HOUR, targetMs }
  }
  return { rank: Math.floor(hours / 24) * MINUTES_PER_DAY, targetMs }
}

/**
 * Deterministically orders replenishment SKU items by SLA urgency ASC,
 * primary demand DESC (total_held_qty for zero-deficit anomaly/blocked tabs, deficit_qty otherwise),
 * and sku ASC as the final tie-breaker.
 */
export function sortReplenishmentItems(
  items: ReplenishmentSKUItem[],
  nowMs: number = Date.now()
): ReplenishmentSKUItem[] {
  return [...items].sort((a, b) => {
    const slaA = getSlaSortRank(a.earliest_deadline || a.earliest_created_at, nowMs)
    const slaB = getSlaSortRank(b.earliest_deadline || b.earliest_created_at, nowMs)
    if (slaA.rank !== slaB.rank) {
      return slaA.rank - slaB.rank
    }

    const demandA = a.status === 'anomaly' || a.status === 'blocked' ? a.total_held_qty : a.deficit_qty
    const demandB = b.status === 'anomaly' || b.status === 'blocked' ? b.total_held_qty : b.deficit_qty
    if (demandA !== demandB) {
      return demandB - demandA
    }

    if (a.sku !== b.sku) {
      return a.sku < b.sku ? -1 : 1
    }
    if (a.target_warehouse !== b.target_warehouse) {
      return a.target_warehouse < b.target_warehouse ? -1 : 1
    }
    return slaA.targetMs - slaB.targetMs
  })
}

function getBlockedSKUCount(item: ReplenishmentSKUItem): number {
  if (item.blocking_sku_details && item.blocking_sku_details.length > 0) {
    return item.blocking_sku_details.length
  }
  return item.blocking_skus?.length ?? 0
}

function getReadyBlockerCount(item: ReplenishmentSKUItem): number {
  if (!item.blocking_sku_details) return 0
  return item.blocking_sku_details.filter(detail => detail.status === 'ready').length
}

function getStatusSortMetric(item: ReplenishmentSKUItem): number {
  if (item.status === 'anomaly') {
    if (typeof item.releasable_order_count === 'number') {
      return Math.max(0, item.releasable_order_count)
    }
    return Math.max(0, item.affected_order_count - (item.blocked_order_count ?? 0))
  }
  if (item.status === 'blocked' || item.is_blocked_only) {
    return getBlockedSKUCount(item)
  }
  return item.deficit_qty
}

/**
 * Sorts replenishment queue items by the selected column header and direction
 * with deterministic SKU + target warehouse tie-breakers.
 */
export function sortReplenishmentByColumn(
  items: ReplenishmentSKUItem[],
  key: ReplenishmentSortKey,
  direction: ReplenishmentSortDirection,
  nowMs: number = Date.now()
): ReplenishmentSKUItem[] {
  const factor = direction === 'asc' ? 1 : -1

  return [...items].sort((a, b) => {
    let diff = 0
    switch (key) {
      case 'sku':
        diff = a.sku.localeCompare(b.sku, undefined, { numeric: true, sensitivity: 'base' })
        break
      case 'target':
        diff = a.target_warehouse.localeCompare(b.target_warehouse)
        break
      case 'orders':
        diff = a.affected_order_count - b.affected_order_count
        break
      case 'sla':
        diff =
          getSlaSortRank(a.earliest_deadline || a.earliest_created_at, nowMs).targetMs -
          getSlaSortRank(b.earliest_deadline || b.earliest_created_at, nowMs).targetMs
        break
      case 'demand':
        diff = a.total_held_qty - b.total_held_qty
        if (diff === 0) {
          diff = a.display_available_qty - b.display_available_qty
        }
        break
      case 'status_metric':
        diff = getStatusSortMetric(a) - getStatusSortMetric(b)
        if (diff === 0 && (a.status === 'blocked' || a.is_blocked_only) && (b.status === 'blocked' || b.is_blocked_only)) {
          diff = getReadyBlockerCount(a) - getReadyBlockerCount(b)
        }
        break
      case 'storage':
        diff = a.total_storage_qty - b.total_storage_qty
        break
    }

    if (diff !== 0) {
      return diff * factor
    }

    const skuTie = a.sku.localeCompare(b.sku)
    if (skuTie !== 0) return skuTie
    return a.target_warehouse.localeCompare(b.target_warehouse)
  })
}

export interface SlaInfo {
  remainingMinutes: number
  level: SlaUrgencyLevel
  formattedText: string
  isOverdue: boolean
}

interface RawLocationRecord {
  id: number
  code?: string
  location_code?: string
  name?: string
  building?: string
  floor?: number | string | null
  purpose?: string
  is_active?: boolean
  is_fulfillment_source?: boolean
}

interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: typeof AudioContext
}

// Module-level singleton state so sidebar badge & operational view share counts reactively
const queueItems = ref<ReplenishmentSKUItem[]>([])
const queueCounts = ref<ReplenishmentTabCounts>({
  ready: 0,
  shortage: 0,
  anomaly: 0,
  blocked: 0,
  actionable_skus: 0,
  actionable_orders: 0
})
const globalActionableCount = ref<number>(0)
const targetBuildings = ref<string[]>([])
const sourceFloors = ref<ReplenishmentSourceFacet[]>([])
const allLocations = ref<WarehouseLocationOption[]>([])

const loading = ref(false)
const transferring = ref(false)
const reconciling = ref(false)
const errorMessage = ref<string | null>(null)
const hasLoadedOnce = ref(false)

const activeTab = ref<ReplenishmentTab>('ready')
const searchQuery = ref('')
const selectedTargetBuilding = ref('')
const selectedSourceFloor = ref('')
const sortKey = ref<ReplenishmentSortKey | null>(null)
const sortDirection = ref<ReplenishmentSortDirection | null>(null)
const soundEnabled = ref(false)

const currentPage = ref(1)
const pageSize = ref(15)
const selectedKeys = ref<string[]>([])
const expandedRowKeys = ref<string[]>([])

const isTransferDrawerOpen = ref(false)
const activeTransferItem = ref<ReplenishmentSKUItem | null>(null)
const activeTransferSource = ref<ReplenishmentLocationOption | null>(null)

let latestQueueRequestSeq = 0

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) {
    return err.message
  }
  return fallback
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/**
 * Formats an ISO deadline into humanized SLA badges (`Terlewat 34h`, `< 2j`, `Sisa 5j`).
 */
export function calculateDeadlineSla(deadlineStr: string): SlaInfo {
  let translate = (
    _key: string,
    _params?: Record<string, string | number>,
    fallback?: string
  ): string => fallback ?? _key

  try {
    const i18n = useI18n()
    translate = i18n.t
  } catch {
    // Allow isolated non-Pinia calls to use fallback copy cleanly
  }

  if (!deadlineStr) {
    return {
      remainingMinutes: 24 * 60,
      level: 'NORMAL',
      formattedText: translate('wms.replenishment.sla_more_than_six_hours', undefined, '> 6 Jam'),
      isOverdue: false
    }
  }

  const deadlineMs = new Date(deadlineStr).getTime()
  if (Number.isNaN(deadlineMs)) {
    return {
      remainingMinutes: 24 * 60,
      level: 'NORMAL',
      formattedText: translate('wms.replenishment.sla_more_than_six_hours', undefined, '> 6 Jam'),
      isOverdue: false
    }
  }

  const remainingMinutes = Math.floor((deadlineMs - Date.now()) / (60 * 1000))
  const isOverdue = remainingMinutes < 0

  if (isOverdue) {
    const overdueMins = Math.abs(remainingMinutes)
    const overdueHours = Math.floor(overdueMins / 60)
    if (overdueHours >= 24) {
      const days = Math.floor(overdueHours / 24)
      return {
        remainingMinutes,
        level: 'CRITICAL',
        formattedText: translate('wms.replenishment.sla_overdue_days', { d: days }, `Terlewat ${days}h`),
        isOverdue: true
      }
    }
    if (overdueHours >= 1) {
      return {
        remainingMinutes,
        level: 'CRITICAL',
        formattedText: translate(
          'wms.replenishment.sla_overdue_hours',
          { h: overdueHours },
          `Terlewat ${overdueHours}j`
        ),
        isOverdue: true
      }
    }
    const mins = Math.max(1, overdueMins)
    return {
      remainingMinutes,
      level: 'CRITICAL',
      formattedText: translate('wms.replenishment.sla_overdue_mins', { m: mins }, `Terlewat ${mins}m`),
      isOverdue: true
    }
  }

  if (remainingMinutes < 120) {
    return {
      remainingMinutes,
      level: 'CRITICAL',
      formattedText: translate('wms.replenishment.sla_under_2h', undefined, '< 2j'),
      isOverdue: false
    }
  }

  const hours = Math.floor(remainingMinutes / 60)
  if (remainingMinutes <= 360) {
    return {
      remainingMinutes,
      level: 'WARNING',
      formattedText: translate('wms.replenishment.sla_remaining_hours', { h: hours }, `Sisa ${hours}j`),
      isOverdue: false
    }
  }

  if (hours < 24) {
    return {
      remainingMinutes,
      level: 'NORMAL',
      formattedText: translate('wms.replenishment.sla_remaining_hours', { h: hours }, `Sisa ${hours}j`),
      isOverdue: false
    }
  }

  const days = Math.floor(hours / 24)
  return {
    remainingMinutes,
    level: 'NORMAL',
    formattedText: translate('wms.replenishment.sla_remaining_days', { d: days }, `Sisa ${days}h`),
    isOverdue: false
  }
}

export function playAudioAlert(type: 'critical' | 'success' = 'critical'): void {
  try {
    const win = window as WindowWithWebkitAudio
    const AudioContextClass = window.AudioContext || win.webkitAudioContext
    if (!AudioContextClass) return
    const ctx = new AudioContextClass()

    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.connect(gain)
    gain.connect(ctx.destination)

    if (type === 'critical') {
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(587.33, ctx.currentTime)
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.1)
      gain.gain.setValueAtTime(0.15, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35)
      osc.start(ctx.currentTime)
      osc.stop(ctx.currentTime + 0.35)
    } else {
      osc.type = 'sine'
      osc.frequency.setValueAtTime(523.25, ctx.currentTime)
      osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.1)
      gain.gain.setValueAtTime(0.12, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3)
      osc.start(ctx.currentTime)
      osc.stop(ctx.currentTime + 0.3)
    }
  } catch {
    // Ignore browser audio autoplay restrictions
  }
}

/**
 * Groups selected SKU replenishment rows by their primary storage source location for pick-list printing.
 */
export function buildGroupedPickList(items: ReplenishmentSKUItem[]): PickListSourceGroup[] {
  const groupsMap = new Map<string, PickListSourceGroup>()

  for (const item of items) {
    const primarySource = item.storage_sources[0]
    const sourceCode = primarySource?.location_code || 'NO-STORAGE'
    const building = primarySource?.building || item.target_warehouse || '-'
    const floor = primarySource?.floor ?? null
    const groupKey = primarySource ? `${primarySource.location_id}` : 'NO-STORAGE'

    let group = groupsMap.get(groupKey)
    if (!group) {
      group = {
        groupKey,
        sourceCode,
        building,
        floor,
        items: []
      }
      groupsMap.set(groupKey, group)
    }

    const hasKnownHome =
      item.home_display_confidence === 'SLOTTED' ||
      item.home_display_confidence === 'INFERRED' ||
      (typeof item.recommended_display_location_id === 'number' && item.recommended_display_location_id > 0)
    const recommendedDisplay = hasKnownHome
      ? item.display_targets.find(tgt => tgt.location_id === item.recommended_display_location_id) ??
        item.display_targets[0]
      : undefined

    group.items.push({
      sku: item.sku,
      productName: item.product_name,
      coordinate: primarySource?.primary_coordinate || '-',
      targetWarehouse: item.target_warehouse,
      targetDisplayCode: recommendedDisplay?.location_code || '',
      targetDisplayCoordinate: recommendedDisplay?.primary_coordinate || '',
      deficitQty: item.deficit_qty,
      sourceAvailableQty: primarySource?.available_quantity ?? 0
    })
  }

  return Array.from(groupsMap.values()).sort((a, b) => {
    if (a.building !== b.building) return a.building.localeCompare(b.building)
    const fa = a.floor ?? 999
    const fb = b.floor ?? 999
    if (fa !== fb) return fa - fb
    return a.sourceCode.localeCompare(b.sourceCode)
  })
}

export function useReplenishment() {
  const { toast } = useToast()
  const { t } = useI18n()

  const hasActiveFilters = computed(
    () =>
      Boolean(searchQuery.value.trim()) ||
      Boolean(selectedTargetBuilding.value) ||
      Boolean(selectedSourceFloor.value)
  )

  function applyQueuePayload(res: ReplenishmentQueueResponse, isUnfiltered: boolean): void {
    const prevActionable = globalActionableCount.value
    queueItems.value = sortReplenishmentItems(Array.isArray(res.items) ? res.items : [])
    queueCounts.value = res.counts ?? {
      ready: 0,
      shortage: 0,
      anomaly: 0,
      blocked: 0,
      actionable_skus: 0,
      actionable_orders: 0
    }
    targetBuildings.value = Array.isArray(res.target_buildings) ? res.target_buildings : []
    sourceFloors.value = Array.isArray(res.source_floors) ? res.source_floors : []

    if (isUnfiltered) {
      globalActionableCount.value = queueCounts.value.actionable_skus
    }

    if (soundEnabled.value && hasLoadedOnce.value && queueCounts.value.actionable_skus > prevActionable) {
      playAudioAlert('critical')
    }
    hasLoadedOnce.value = true

    const validKeys = new Set(queueItems.value.map(i => i.key))
    selectedKeys.value = selectedKeys.value.filter(k => validKeys.has(k))
    expandedRowKeys.value = expandedRowKeys.value.filter(k => validKeys.has(k))

    const maxPage = Math.max(1, Math.ceil(queueItems.value.length / pageSize.value))
    if (currentPage.value > maxPage) {
      currentPage.value = 1
    }
  }

  async function loadQueue(options?: { silent?: boolean }): Promise<void> {
    const seq = ++latestQueueRequestSeq
    if (!options?.silent) {
      loading.value = true
    }
    errorMessage.value = null

    try {
      const building = selectedTargetBuilding.value || undefined
      const sourceFloor = selectedSourceFloor.value || undefined
      const search = searchQuery.value.trim() || undefined
      const isUnfiltered = !building && !sourceFloor && !search

      const res = await wmsApi.fetchReplenishmentQueue({
        tab: activeTab.value,
        building,
        source_floor: sourceFloor,
        search
      })
      if (seq !== latestQueueRequestSeq) return

      applyQueuePayload(res, isUnfiltered)
    } catch (err: unknown) {
      if (seq !== latestQueueRequestSeq) return
      const msg = extractErrorMessage(err, t('wms.replenishment.load_failed'))
      errorMessage.value = msg
      if (!options?.silent) {
        toast(msg, 'error')
      }
    } finally {
      if (seq === latestQueueRequestSeq) {
        loading.value = false
      }
    }
  }

  /**
   * Preserved contract consumed by GlobalSidebar.vue and OverviewDashboard.vue for live badge counts.
   */
  async function loadOnHoldFulfillments(): Promise<void> {
    try {
      const res = await wmsApi.fetchReplenishmentQueue({ tab: 'all' })
      globalActionableCount.value = res.counts?.actionable_skus ?? 0
      if (!hasLoadedOnce.value && !hasActiveFilters.value) {
        queueCounts.value = res.counts ?? queueCounts.value
        targetBuildings.value = Array.isArray(res.target_buildings) ? res.target_buildings : []
        sourceFloors.value = Array.isArray(res.source_floors) ? res.source_floors : []
      }
    } catch {
      // Do not disturb unrelated navigation views if badge poll fails silently
    }
  }

  async function loadLocations(): Promise<void> {
    try {
      const raw = (await stockApi.fetchAllLocations()) as unknown as RawLocationRecord[]
      allLocations.value = (Array.isArray(raw) ? raw : []).map(loc => ({
        id: loc.id,
        code: loc.code ?? loc.location_code ?? '',
        name: loc.name ?? '',
        building: loc.building ?? '',
        floor: loc.floor ?? null,
        purpose: loc.purpose ?? '',
        is_active: loc.is_active,
        is_fulfillment_source: loc.is_fulfillment_source
      }))
    } catch (err: unknown) {
      console.error('Failed to load locations for replenishment:', err)
    }
  }

  function resetSort(): void {
    sortKey.value = null
    sortDirection.value = null
  }

  function getDefaultSortDirection(key: ReplenishmentSortKey): ReplenishmentSortDirection {
    if (key === 'orders' || key === 'demand' || key === 'status_metric' || key === 'storage') {
      return 'desc'
    }
    return 'asc'
  }

  function toggleSort(key: ReplenishmentSortKey): void {
    const initialDir = getDefaultSortDirection(key)
    if (sortKey.value !== key) {
      sortKey.value = key
      sortDirection.value = initialDir
    } else if (sortDirection.value === initialDir) {
      sortDirection.value = initialDir === 'asc' ? 'desc' : 'asc'
    } else {
      resetSort()
    }
    currentPage.value = 1
  }

  function setTab(tab: ReplenishmentTab): void {
    if (activeTab.value === tab) return
    activeTab.value = tab
    if (tab === 'shortage' && selectedSourceFloor.value) {
      selectedSourceFloor.value = ''
    }
    resetSort()
    currentPage.value = 1
    selectedKeys.value = []
    expandedRowKeys.value = []
    void loadQueue()
  }

  function jumpTargetPriority(item: ReplenishmentSKUItem): number {
    if (item.status === 'ready') return 0
    if (item.status === 'shortage') return item.total_storage_qty > 0 ? 1 : 2
    if (item.status === 'anomaly') return 3
    return 4
  }

  async function jumpToBlockerSKU(
    blockerSku: string,
    targetWarehouse?: string
  ): Promise<BlockerJumpResult> {
    const trimmedSku = blockerSku.trim()
    if (!trimmedSku) {
      return { found: false }
    }

    const seq = ++latestQueueRequestSeq
    loading.value = true
    errorMessage.value = null

    try {
      const normalizedBuilding = targetWarehouse?.trim()
      const building =
        normalizedBuilding && normalizedBuilding !== 'UNASSIGNED' ? normalizedBuilding : undefined
      let res = await wmsApi.fetchReplenishmentQueue({
        tab: 'all',
        search: trimmedSku,
        building
      })
      if (seq !== latestQueueRequestSeq) {
        return { found: false }
      }

      const skuLower = trimmedSku.toLowerCase()
      let exactMatches = (res.items ?? []).filter(item => item.sku.toLowerCase() === skuLower)
      let usedCrossBuildingFallback = false
      if (exactMatches.length === 0 && building) {
        res = await wmsApi.fetchReplenishmentQueue({
          tab: 'all',
          search: trimmedSku
        })
        if (seq !== latestQueueRequestSeq) {
          return { found: false }
        }
        exactMatches = (res.items ?? []).filter(item => item.sku.toLowerCase() === skuLower)
        usedCrossBuildingFallback = true
      }

      if (exactMatches.length === 0) {
        toast(t('wms.replenishment.blocker_resolved_toast', { sku: trimmedSku }), 'info')
        await loadQueue()
        return { found: false }
      }

      const sortedMatches = [...exactMatches].sort((a, b) => {
        if (building && !usedCrossBuildingFallback) {
          const aExactWh = a.target_warehouse === building ? 0 : 1
          const bExactWh = b.target_warehouse === building ? 0 : 1
          if (aExactWh !== bExactWh) return aExactWh - bExactWh
        }
        return jumpTargetPriority(a) - jumpTargetPriority(b)
      })
      const matched = sortedMatches[0]

      activeTab.value = matched.status
      searchQuery.value = trimmedSku
      selectedTargetBuilding.value = usedCrossBuildingFallback ? '' : (building ?? '')
      selectedSourceFloor.value = ''
      resetSort()
      currentPage.value = 1
      selectedKeys.value = []
      expandedRowKeys.value = []

      applyQueuePayload(
        {
          ...res,
          items: (res.items ?? []).filter(i => i.status === matched.status)
        },
        false
      )

      return {
        found: true,
        targetTab: matched.status,
        matchedKey: matched.key
      }
    } catch (err: unknown) {
      if (seq === latestQueueRequestSeq) {
        const msg = extractErrorMessage(err, t('wms.replenishment.load_failed'))
        errorMessage.value = msg
        toast(msg, 'error')
      }
      return { found: false }
    } finally {
      if (seq === latestQueueRequestSeq) {
        loading.value = false
      }
    }
  }

  function resetFilters(): void {
    searchQuery.value = ''
    selectedTargetBuilding.value = ''
    selectedSourceFloor.value = ''
    resetSort()
    currentPage.value = 1
    selectedKeys.value = []
    expandedRowKeys.value = []
  }

  function openTransferDrawer(
    item: ReplenishmentSKUItem,
    source?: ReplenishmentLocationOption | null
  ): void {
    activeTransferItem.value = item
    activeTransferSource.value = source ?? item.storage_sources[0] ?? null
    isTransferDrawerOpen.value = true
  }

  function closeTransferDrawer(): void {
    isTransferDrawerOpen.value = false
    activeTransferItem.value = null
    activeTransferSource.value = null
  }

  async function submitTransfer(payload: ReplenishmentTransferPayload): Promise<boolean> {
    const activeKey = activeTransferItem.value?.key
    transferring.value = true
    try {
      const res = await wmsApi.executeReplenishmentTransfer(payload)
      const targetLabel =
        res.target_warehouse === 'UNASSIGNED'
          ? t('wms.replenishment.warehouse_unassigned')
          : !res.target_warehouse || res.target_warehouse === 'GLOBAL'
            ? t('wms.replenishment.warehouse_global')
            : res.target_warehouse

      const skippedBlocked = res.skipped_blocked_order_count ?? 0
      const blockersText = (res.blocking_skus ?? []).join(', ')
      if (skippedBlocked > 0) {
        toast(
          t('wms.replenishment.transfer_blocked_toast', {
            qty: res.moved_qty,
            sku: res.sku,
            target: targetLabel,
            count: res.released_order_count,
            skipped: skippedBlocked,
            skus: blockersText || '-'
          }),
          'warning'
        )
      } else {
        toast(
          t('wms.replenishment.transfer_released_toast', {
            qty: res.moved_qty,
            sku: res.sku,
            target: targetLabel,
            count: res.released_order_count
          }),
          'success'
        )
      }

      if (soundEnabled.value) {
        playAudioAlert('success')
      }

      const transferredKey = activeKey || String(payload.product_id)
      closeTransferDrawer()

      if (res.remaining_held_count === 0) {
        queueItems.value = queueItems.value.filter(i => i.key !== transferredKey)
        selectedKeys.value = selectedKeys.value.filter(k => k !== transferredKey)
      }

      if (hasActiveFilters.value) {
        await Promise.all([loadQueue({ silent: true }), loadOnHoldFulfillments()])
      } else {
        await loadQueue({ silent: true })
      }
      return true
    } catch (err: unknown) {
      toast(extractErrorMessage(err, t('wms.replenishment.transfer_failed')), 'error')
      return false
    } finally {
      transferring.value = false
    }
  }

  async function reconcileAnomalies(payload?: ReplenishmentReconcilePayload): Promise<boolean> {
    reconciling.value = true
    try {
      const res = await wmsApi.reconcileReplenishmentAnomalies(payload)
      const released = res.released_order_count ?? 0
      const skipped = res.skipped_blocked_order_count ?? 0
      const blockersText = (res.blocking_skus ?? []).join(', ')

      if (released > 0 && skipped > 0) {
        toast(
          t('wms.replenishment.reconcile_partial_toast', {
            released,
            skipped,
            skus: blockersText || '-'
          }),
          'warning'
        )
        if (soundEnabled.value) {
          playAudioAlert('success')
        }
      } else if (released > 0) {
        toast(
          t('wms.replenishment.reconcile_released_toast', { count: released }),
          'success'
        )
        if (soundEnabled.value) {
          playAudioAlert('success')
        }
      } else if (skipped > 0) {
        toast(
          t('wms.replenishment.reconcile_blocked_only_toast', {
            skipped,
            skus: blockersText || '-'
          }),
          'warning'
        )
      } else {
        toast(t('wms.replenishment.reconcile_none_toast'), 'info')
      }

      if (hasActiveFilters.value) {
        await Promise.all([loadQueue({ silent: true }), loadOnHoldFulfillments()])
      } else {
        await loadQueue({ silent: true })
      }
      return true
    } catch (err: unknown) {
      toast(extractErrorMessage(err, t('wms.replenishment.reconcile_failed')), 'error')
      return false
    } finally {
      reconciling.value = false
    }
  }

  function toggleExpandRow(key: string): void {
    const idx = expandedRowKeys.value.indexOf(key)
    if (idx === -1) {
      expandedRowKeys.value = [...expandedRowKeys.value, key]
    } else {
      expandedRowKeys.value = expandedRowKeys.value.filter(k => k !== key)
    }
  }

  function isRowExpanded(key: string): boolean {
    return expandedRowKeys.value.includes(key)
  }

  function toggleSelectRow(key: string): void {
    const idx = selectedKeys.value.indexOf(key)
    if (idx === -1) {
      selectedKeys.value = [...selectedKeys.value, key]
    } else {
      selectedKeys.value = selectedKeys.value.filter(k => k !== key)
    }
  }

  function isRowSelected(key: string): boolean {
    return selectedKeys.value.includes(key)
  }

  function toggleSelectAll(): void {
    if (queueItems.value.length === 0) return
    if (allVisibleSelected.value) {
      selectedKeys.value = []
      return
    }
    selectedKeys.value = queueItems.value.map(i => i.key)
  }

  const allVisibleSelected = computed(
    () =>
      queueItems.value.length > 0 &&
      queueItems.value.every(item => selectedKeys.value.includes(item.key))
  )

  const selectedItems = computed(() =>
    queueItems.value.filter(item => selectedKeys.value.includes(item.key))
  )

  const pagination = computed(() => {
    const total = queueItems.value.length
    const totalPages = Math.max(1, Math.ceil(total / pageSize.value))
    return {
      page: currentPage.value,
      limit: pageSize.value,
      total,
      totalPages
    }
  })

  const sortedItems = computed(() => {
    if (!sortKey.value || !sortDirection.value) {
      return queueItems.value
    }
    return sortReplenishmentByColumn(queueItems.value, sortKey.value, sortDirection.value)
  })

  const paginatedItems = computed(() => {
    const start = (currentPage.value - 1) * pageSize.value
    return sortedItems.value.slice(start, start + pageSize.value)
  })

  function setPage(page: number): void {
    currentPage.value = page
  }

  function setPageSize(size: number): void {
    pageSize.value = size
    currentPage.value = 1
  }

  function printBulkPickList(): PickListSourceGroup[] {
    const chosen = selectedItems.value
    if (chosen.length === 0) {
      toast(t('wms.replenishment.select_min_one_print'), 'warning')
      return []
    }

    const grouped = buildGroupedPickList(chosen)
    const printWin = window.open('', '_blank', 'width=960,height=720')
    if (!printWin) {
      toast(t('wms.replenishment.print_popup_blocked'), 'warning')
      return grouped
    }

    const nowText = new Date().toLocaleString('id-ID')
    const sectionsHtml = grouped
      .map(grp => {
        const rowsHtml = grp.items
          .map(row => {
            const targetBase =
              row.targetDisplayCode ||
              (row.targetWarehouse === 'UNASSIGNED'
                ? t('wms.replenishment.warehouse_unassigned')
                : row.targetWarehouse === 'GLOBAL'
                  ? t('wms.replenishment.warehouse_global')
                  : row.targetWarehouse)
            const targetFull = row.targetDisplayCoordinate
              ? `${targetBase} • ${row.targetDisplayCoordinate}`
              : targetBase
            return `
            <tr>
              <td style="font-family: monospace; font-weight: 700;">${escapeHtml(row.sku)}</td>
              <td>${escapeHtml(row.productName || '-')}</td>
              <td>${escapeHtml(row.coordinate)}</td>
              <td>${escapeHtml(targetFull)}</td>
              <td style="text-align: right; font-weight: 700;">${row.deficitQty} pcs</td>
              <td style="text-align: right;">${row.sourceAvailableQty} pcs</td>
            </tr>
          `
          })
          .join('')

        const floorBadge = grp.floor !== null ? ` • Lt. ${grp.floor}` : ''
        return `
          <div style="margin-bottom: 18px; page-break-inside: avoid;">
            <h3 style="margin: 0 0 6px 0; font-size: 13px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px;">
              ${escapeHtml(t('wms.replenishment.print_group_header'))}: <strong>${escapeHtml(grp.sourceCode)}</strong> (${escapeHtml(grp.building)}${escapeHtml(floorBadge)})
            </h3>
            <table>
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>${escapeHtml(t('common.label.product_name'))}</th>
                  <th>${escapeHtml(t('wms.replenishment.print_col_coord'))}</th>
                  <th>${escapeHtml(t('wms.replenishment.th_target'))}</th>
                  <th style="text-align: right;">${escapeHtml(t('wms.replenishment.print_col_pick'))}</th>
                  <th style="text-align: right;">${escapeHtml(t('wms.replenishment.print_col_avail'))}</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        `
      })
      .join('')

    printWin.document.open()
    printWin.document.write(`
      <!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>${escapeHtml(t('wms.replenishment.print_title'))}</title>
          <style>
            body { font-family: ui-sans-serif, system-ui, sans-serif; color: #0f172a; margin: 20px; font-size: 12px; }
            h2 { margin: 0 0 4px 0; font-size: 16px; }
            .meta { color: #475569; font-size: 11px; margin-bottom: 16px; }
            table { width: 100%; border-collapse: collapse; }
            th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
            th { background: #f1f5f9; font-size: 11px; text-transform: uppercase; }
          </style>
        </head>
        <body>
          <h2>${escapeHtml(t('wms.replenishment.print_title'))}</h2>
          <div class="meta">${escapeHtml(nowText)} • ${chosen.length} SKU</div>
          ${sectionsHtml}
        </body>
      </html>
    `)
    printWin.document.close()
    printWin.focus()
    printWin.print()

    return grouped
  }

  const onHoldCount = computed(() => globalActionableCount.value)

  return {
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
    selectedItems,
    allVisibleSelected,
    expandedRowKeys,
    isTransferDrawerOpen,
    activeTransferItem,
    activeTransferSource,
    onHoldCount,
    loadQueue,
    loadOnHoldFulfillments,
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
  }
}
