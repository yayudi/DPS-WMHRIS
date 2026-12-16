<script setup lang="ts">
import { useI18n } from '@/core/presentation/composables/useI18n'
import type { SlaInfo } from '../../../application/useReplenishment'
import type {
  AffectedOrderSummary,
  BlockingSKUDetail,
  ReplenishmentSKUItem
} from '../../../domain/replenishment.entity'

const props = defineProps<{
  item: ReplenishmentSKUItem
  copiedToken: string | null
  jumpingToSku: string | null
  calculateDeadlineSla: (deadline: string) => SlaInfo
  formatDateTime: (dtStr: string) => string
  formatOrderCountLabel: (count: number) => string
  getOrderBlockingSKUDetails: (item: ReplenishmentSKUItem, orderSkus?: string[]) => BlockingSKUDetail[]
  blockerChipClass: (detail: BlockingSKUDetail) => string
  blockerDotClass: (detail: BlockingSKUDetail) => string
  blockerChipTooltip: (detail: BlockingSKUDetail) => string
}>()

const emit = defineEmits<{
  copy: [token: string, text: string, fieldName: string]
  jumpToBlocker: [blockerSku: string, sourceItem: ReplenishmentSKUItem]
}>()

const { t, n } = useI18n()

type OrderCardState = 'releasable' | 'blocked' | 'waiting_sku'

const ORDER_STATE_RANK: Record<OrderCardState, number> = {
  releasable: 0,
  waiting_sku: 1,
  blocked: 2
}

function getOrderCardState(item: ReplenishmentSKUItem, ord: AffectedOrderSummary): OrderCardState {
  if (ord.is_blocked_by_other_sku && (ord.blocking_skus?.length ?? 0) > 0) {
    return 'blocked'
  }
  if (ord.is_releasable === true || (ord.is_releasable === undefined && item.status === 'anomaly' && item.deficit_qty === 0)) {
    return 'releasable'
  }
  return 'waiting_sku'
}

function parseOrderDeadlineMs(deadline: string): number {
  if (!deadline) return Number.MAX_SAFE_INTEGER
  const ms = Date.parse(deadline)
  return Number.isNaN(ms) ? Number.MAX_SAFE_INTEGER : ms
}

function getSortedAffectedOrders(item: ReplenishmentSKUItem): AffectedOrderSummary[] {
  return [...item.affected_orders].sort((a, b) => {
    const rankDiff = ORDER_STATE_RANK[getOrderCardState(item, a)] - ORDER_STATE_RANK[getOrderCardState(item, b)]
    if (rankDiff !== 0) return rankDiff

    const deadlineDiff = parseOrderDeadlineMs(a.deadline) - parseOrderDeadlineMs(b.deadline)
    if (deadlineDiff !== 0) return deadlineDiff

    return a.transaction_id - b.transaction_id
  })
}

function getExpandedOrdersSummary(item: ReplenishmentSKUItem): {
  totalOrders: number
  totalQty: number
  releasableCount: number
  blockedCount: number
} {
  let totalQty = 0
  let releasableCount = 0
  let blockedCount = 0

  for (const ord of item.affected_orders) {
    totalQty += ord.qty
    const state = getOrderCardState(item, ord)
    if (state === 'releasable') releasableCount++
    else if (state === 'blocked') blockedCount++
  }

  return {
    totalOrders: item.affected_orders.length,
    totalQty,
    releasableCount,
    blockedCount
  }
}

function orderCardAccentClass(item: ReplenishmentSKUItem, ord: AffectedOrderSummary): string {
  const state = getOrderCardState(item, ord)
  if (state === 'releasable') return 'border-l-success/75'
  if (state === 'blocked') return 'border-l-amber-500/80 dark:border-l-warning/80'
  return 'border-l-text/20'
}

function orderSlaClass(level: 'CRITICAL' | 'WARNING' | 'NORMAL'): string {
  if (level === 'CRITICAL') return 'text-danger font-semibold'
  if (level === 'WARNING') return 'text-amber-700 dark:text-warning font-semibold'
  return 'text-text/60'
}

function hasDistinctTransactionNo(ord: AffectedOrderSummary): boolean {
  return Boolean(ord.reference_id && ord.transaction_no && ord.reference_id !== ord.transaction_no)
}
</script>

<template>
  <div class="border-l-2 border-primary/35 pl-2.5 sm:pl-3.5">
    <div
      :data-testid="`expanded-orders-summary-${props.item.sku}`"
      class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-2"
    >
      <div class="text-[11px] font-semibold text-text/70 uppercase tracking-wide">
        {{ t('wms.replenishment.affected_orders_heading', { sku: props.item.sku }) }}
      </div>
      <div class="flex items-center flex-wrap gap-1.5 text-[11px] text-text/65 tabular-nums">
        <span>{{ props.formatOrderCountLabel(getExpandedOrdersSummary(props.item).totalOrders) }}</span>
        <span aria-hidden="true">·</span>
        <span class="font-semibold text-text/80">{{ n(getExpandedOrdersSummary(props.item).totalQty) }} pcs</span>
        <span
          v-if="getExpandedOrdersSummary(props.item).releasableCount > 0"
          class="px-1.5 py-0.5 rounded bg-success/10 text-emerald-700 dark:text-success font-semibold text-[10px]"
        >
          {{
            t('wms.replenishment.releasable_count_label', {
              count: n(getExpandedOrdersSummary(props.item).releasableCount)
            })
          }}
        </span>
        <span
          v-if="getExpandedOrdersSummary(props.item).blockedCount > 0"
          class="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-800 dark:text-warning font-semibold text-[10px]"
        >
          {{
            t('wms.replenishment.blocked_count_badge', {
              count: n(getExpandedOrdersSummary(props.item).blockedCount)
            })
          }}
        </span>
      </div>
    </div>
    <div
      class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2 max-h-[55vh] sm:max-h-[300px] overflow-y-auto pr-1 py-0.5 custom-scrollbar"
    >
      <div
        v-for="ord in getSortedAffectedOrders(props.item)"
        :key="ord.transaction_id"
        :data-testid="`expanded-order-card-${ord.transaction_id}`"
        class="group/order flex flex-col justify-between gap-1.5 px-2.5 py-2 sm:px-3 rounded-md border border-text/10 border-l-2 bg-background shadow-[0_1px_2px_rgba(0,0,0,0.03)] text-xs tabular-nums transition-colors hover:border-text/20"
        :class="orderCardAccentClass(props.item, ord)"
      >
        <!-- Row 1: Invoice + Copy | Qty + De-boxed SLA -->
        <div class="flex items-center justify-between gap-2 min-w-0">
          <div class="flex items-center gap-1 min-w-0">
            <span
              class="text-[11px] sm:text-xs font-mono font-semibold text-text truncate"
              :title="ord.reference_id || ord.transaction_no"
            >
              {{ ord.reference_id || ord.transaction_no }}
            </span>
            <button
              type="button"
              :data-testid="`copy-invoice-${ord.transaction_id}`"
              :aria-label="t('common.a11y.copy_value', { value: ord.reference_id || ord.transaction_no })"
              :title="ord.reference_id || ord.transaction_no"
              class="shrink-0 p-1 -m-0.5 rounded transition-[opacity,color] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 focus-visible:opacity-100"
              :class="
                props.copiedToken === `inv:${ord.transaction_id}`
                  ? 'text-success opacity-100'
                  : 'text-text/45 opacity-100 sm:opacity-0 sm:group-hover/order:opacity-100 focus-visible:opacity-100 hover:text-primary'
              "
              @click.stop="
                emit(
                  'copy',
                  `inv:${ord.transaction_id}`,
                  ord.reference_id || ord.transaction_no,
                  ord.reference_id || ord.transaction_no
                )
              "
            >
              <font-awesome-icon
                :icon="props.copiedToken === `inv:${ord.transaction_id}` ? 'fa-solid fa-check' : 'fa-solid fa-copy'"
                class="text-[11px]"
              />
            </button>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <span class="text-[11px] sm:text-xs font-bold text-text whitespace-nowrap">{{ n(ord.qty) }} pcs</span>
            <span class="text-text/25" aria-hidden="true">·</span>
            <span
              class="inline-flex items-center gap-1 text-[10px] sm:text-[11px] whitespace-nowrap"
              :class="orderSlaClass(props.calculateDeadlineSla(ord.deadline).level)"
              :title="props.formatDateTime(ord.deadline)"
            >
              <font-awesome-icon icon="fa-solid fa-clock" class="text-[9px] opacity-75" aria-hidden="true" />
              <span>{{ props.calculateDeadlineSla(ord.deadline).formattedText }}</span>
            </span>
          </div>
        </div>

        <!-- Row 2: Muted TRX | Operational State or Blocker Chips -->
        <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 min-w-0 pt-1 border-t border-secondary/35">
          <div class="min-w-0 flex-1">
            <span
              v-if="hasDistinctTransactionNo(ord)"
              class="block text-[10px] sm:text-[11px] text-text/50 font-mono truncate"
              :title="ord.transaction_no"
            >
              {{ ord.transaction_no }}
            </span>
            <span v-else class="block text-[10px] sm:text-[11px] text-text/40 font-mono truncate" aria-hidden="true">
              —
            </span>
          </div>
          <div class="flex items-center justify-end gap-1 flex-wrap max-w-full sm:max-w-[65%]">
            <template v-if="getOrderCardState(props.item, ord) === 'blocked'">
              <span class="text-[10px] font-medium text-text/60">
                {{ t('wms.replenishment.blocking_skus_label') }}
              </span>
              <button
                v-for="blocker in props.getOrderBlockingSKUDetails(props.item, ord.blocking_skus)"
                :key="blocker.sku"
                type="button"
                :disabled="props.jumpingToSku === blocker.sku"
                :data-testid="`order-blocker-chip-${ord.transaction_id}-${blocker.sku}`"
                :title="props.blockerChipTooltip(blocker)"
                class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 disabled:opacity-60"
                :class="props.blockerChipClass(blocker)"
                @click.stop="emit('jumpToBlocker', blocker.sku, props.item)"
              >
                <span class="w-1.5 h-1.5 rounded-full shrink-0" :class="props.blockerDotClass(blocker)" />
                <span>{{ blocker.sku }}</span>
                <font-awesome-icon
                  icon="fa-solid fa-arrow-up-right-from-square"
                  class="text-[8px] opacity-65 shrink-0"
                  aria-hidden="true"
                />
              </button>
            </template>
            <span
              v-else-if="getOrderCardState(props.item, ord) === 'releasable'"
              :data-testid="`order-status-releasable-${ord.transaction_id}`"
              class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-success/10 text-emerald-700 dark:text-success text-[10px] font-semibold whitespace-nowrap"
            >
              <span class="w-1.5 h-1.5 rounded-full bg-success shrink-0" />
              <span>{{ t('wms.replenishment.order_status_releasable') }}</span>
            </span>
            <span
              v-else
              :data-testid="`order-status-waiting-${ord.transaction_id}`"
              class="text-[10px] font-medium text-text/55 whitespace-nowrap"
            >
              {{ t('wms.replenishment.order_status_waiting_sku') }}
            </span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
