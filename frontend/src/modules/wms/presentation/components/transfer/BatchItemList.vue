<script setup lang="ts">
import { computed, inject, watch } from 'vue'
import BaseContextMenu, {
  type ContextMenuBoundary,
  type ContextMenuOption
} from '@/core/presentation/components/ui/BaseContextMenu.vue'
import { MODAL_CONTEXT } from '@/core/presentation/components/ui/modalContext'
import { useContextMenu } from '@/core/presentation/composables/useContextMenu'
import { useClipboard } from '@/core/presentation/composables/useClipboard'
import { useToast } from '@/core/presentation/composables/useToast'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useMobile } from '@/core/presentation/composables/useMobile'

export type BatchActiveTab = 'TRANSFER' | 'ADJUSTMENT' | 'INBOUND' | 'RETURN' | 'STOCK_OPNAME' | (string & {})

export interface BatchItemRow {
  _id?: number | string
  productId?: number
  sku: string
  name: string
  current_stock?: number
  price?: number
  quantity: number
}

const props = withDefaults(
  defineProps<{
    items: BatchItemRow[]
    activeTab: BatchActiveTab
    allowPrintSticker?: boolean
  }>(),
  {
    allowPrintSticker: false
  }
)

const emit = defineEmits<{
  'remove-item': [index: number]
  'duplicate-item': [index: number]
  'print-sticker': [item: BatchItemRow]
}>()

const { toast } = useToast()
const { t } = useI18n()
const { isMobile } = useMobile()
const { copyToClipboard } = useClipboard()
const parentModal = inject(MODAL_CONTEXT, null)
const { contextMenu, openContextMenu, closeContextMenu } = useContextMenu<BatchItemRow>()

const menuBoundary = computed<ContextMenuBoundary>(() => (parentModal ? 'modal' : 'viewport'))
const showStockColumn = computed<boolean>(
  () => props.activeTab === 'TRANSFER' || props.activeTab === 'ADJUSTMENT'
)

watch([() => props.items.length, () => props.activeTab], () => {
  closeContextMenu()
})

const hasFiniteStock = (item: BatchItemRow): item is BatchItemRow & { current_stock: number } =>
  typeof item.current_stock === 'number' && Number.isFinite(item.current_stock)

function emitRemove(index: number): void {
  emit('remove-item', index)
}

function emitDuplicate(index: number): void {
  emit('duplicate-item', index)
}

function validateQuantity(item: BatchItemRow): void {
  if (props.activeTab === 'TRANSFER') {
    if (hasFiniteStock(item) && item.quantity > item.current_stock) {
      item.quantity = item.current_stock
      toast(t('wms.batch_item.qty_exceed_stock', { stock: item.current_stock }), 'warning')
    }
    if (item.quantity < 1 || Number.isNaN(item.quantity)) {
      item.quantity = 1
    }
  } else if (props.activeTab === 'ADJUSTMENT') {
    if (Number.isNaN(item.quantity)) {
      item.quantity = 0
    }
    if (hasFiniteStock(item) && item.quantity < -item.current_stock) {
      item.quantity = -item.current_stock
      toast(t('wms.batch_item.reduction_exceed_stock', { stock: item.current_stock }), 'warning')
    }
  } else if (
    props.activeTab === 'INBOUND' ||
    props.activeTab === 'RETURN' ||
    props.activeTab === 'STOCK_OPNAME'
  ) {
    if (item.quantity < 1 || Number.isNaN(item.quantity)) {
      item.quantity = 1
    }
  }
}

const resolveRowIndex = (target: BatchItemRow): number => {
  const refIdx = props.items.indexOf(target)
  if (refIdx !== -1) return refIdx
  if (target._id !== undefined) {
    return props.items.findIndex(item => item._id === target._id)
  }
  return -1
}

const openItemMenu = (event: MouseEvent, item: BatchItemRow): void => {
  openContextMenu(event, item)
}

const contextMenuOptions = computed<ContextMenuOption[]>(() => {
  const row = contextMenu.value.row
  if (!row) return []

  const options: ContextMenuOption[] = [
    {
      action: 'copy_sku',
      label: t('common.a11y.copy_value', { value: t('common.label.sku') }),
      icon: 'fa-solid fa-barcode'
    },
    {
      action: 'copy_name',
      label: t('common.a11y.copy_value', { value: t('common.label.product_name') }),
      icon: 'fa-solid fa-tag'
    }
  ]

  if (props.allowPrintSticker) {
    options.push({
      action: 'print_sticker',
      label: t('common.btn.print_sticker'),
      icon: 'fa-solid fa-print'
    })
  }

  const qtyActions: ContextMenuOption[] = []
  if (
    props.activeTab === 'TRANSFER' &&
    hasFiniteStock(row) &&
    row.current_stock > 0 &&
    row.quantity !== row.current_stock
  ) {
    qtyActions.push({
      action: 'set_max_stock',
      label: t('wms.batch_item.set_max_stock', { stock: row.current_stock }),
      icon: 'fa-solid fa-arrow-up-right-dots'
    })
  } else if (props.activeTab === 'ADJUSTMENT') {
    if (hasFiniteStock(row) && row.current_stock > 0 && row.quantity !== -row.current_stock) {
      qtyActions.push({
        action: 'zero_out_stock',
        label: t('wms.batch_item.zero_out_stock', { stock: row.current_stock }),
        icon: 'fa-solid fa-ban'
      })
    }
    if (Number.isFinite(row.quantity) && row.quantity !== 0) {
      qtyActions.push({
        action: 'flip_sign',
        label: t('wms.batch_item.flip_sign'),
        icon: 'fa-solid fa-arrows-up-down'
      })
    }
  }

  if (qtyActions.length > 0) {
    options.push({ divider: true }, ...qtyActions)
  }

  options.push(
    { divider: true },
    {
      action: 'duplicate',
      label: t('wms.batch_item.duplicate'),
      icon: 'fa-solid fa-copy'
    },
    {
      action: 'remove',
      label: t('wms.batch_item.delete_item'),
      icon: 'fa-solid fa-trash',
      danger: true
    }
  )

  return options
})

const handleContextMenuAction = (action: string | undefined): void => {
  const row = contextMenu.value.row
  if (!row || !action) return

  if (action === 'copy_sku') {
    copyToClipboard(row.sku, t('common.label.sku'))
  } else if (action === 'copy_name') {
    copyToClipboard(row.name, t('common.label.product_name'))
  } else if (action === 'print_sticker') {
    emit('print-sticker', row)
  } else if (action === 'set_max_stock' && hasFiniteStock(row)) {
    row.quantity = row.current_stock
  } else if (action === 'zero_out_stock' && hasFiniteStock(row)) {
    row.quantity = -row.current_stock
  } else if (action === 'flip_sign' && Number.isFinite(row.quantity)) {
    row.quantity = -row.quantity
    validateQuantity(row)
  } else if (action === 'duplicate') {
    const idx = resolveRowIndex(row)
    if (idx !== -1) emitDuplicate(idx)
  } else if (action === 'remove') {
    const idx = resolveRowIndex(row)
    if (idx !== -1) emitRemove(idx)
  }
}
</script>

<template>
  <div class="border-t border-secondary/20 pt-4">
    <h3 class="text-lg font-semibold text-text mb-3">{{ t('wms.batch_item.item_list') }} ({{ items.length }})</h3>
    <div
      v-if="items.length === 0"
      class="text-center text-text/60 py-5 border-2 border-dashed border-secondary/20 rounded-lg"
    >
      {{ t('wms.batch_item.empty_items') }}
    </div>
    <div v-else class="max-h-96 overflow-y-auto">
      <table class="text-sm" :class="isMobile ? 'w-full block' : 'min-w-full'">
        <thead :class="isMobile ? 'hidden' : 'bg-secondary/10'">
          <tr>
            <th class="p-2 text-left w-24">{{ t('common.label.sku') }}</th>
            <th class="p-2 text-left w-[40%] min-w-[200px]">{{ t('common.label.product_name') }}</th>
            <th class="p-2 text-center" v-if="activeTab === 'TRANSFER' || activeTab === 'ADJUSTMENT'">{{ t('common.label.current_stock') }}</th>
            <th class="p-2 text-center w-40">{{ t('common.label.quantity') }}</th>
            <th class="p-2 text-center w-28">{{ t('common.label.action') }}</th>
          </tr>
        </thead>
        <tbody :class="isMobile ? 'block' : 'divide-y divide-secondary/20'">
          <tr
            v-for="(item, index) in items"
            :key="item._id || item.sku + index"
            data-testid="batch-item-row"
            @contextmenu.prevent.stop="openItemMenu($event, item)"
            class="transition-colors relative"
            :class="
              isMobile
                ? 'block mb-3 p-3 bg-background/50 rounded-xl border border-secondary/20 shadow-sm'
                : 'hover:bg-primary/5'
            "
          >
            <td
              :class="
                isMobile ? 'flex justify-between items-center py-1.5 border-b border-secondary/10' : 'p-2 font-mono'
              "
            >
              <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{ t('common.label.sku') }}</span>
              <span class="font-mono">{{ item.sku }}</span>
            </td>
            <td :class="isMobile ? 'flex justify-between items-center py-1.5 border-b border-secondary/10' : 'p-2'">
              <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{ t('common.label.product_name') }}</span>
              <span>{{ item.name }}</span>
            </td>
            <td
              :class="
                isMobile ? 'flex justify-between items-center py-1.5 border-b border-secondary/10' : 'p-2 text-center'
              "
              v-if="activeTab === 'TRANSFER' || activeTab === 'ADJUSTMENT'"
            >
              <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{ t('common.label.current_stock') }}</span>
              <span>{{ hasFiniteStock(item) ? item.current_stock : '-' }}</span>
            </td>
            <td
              :class="
                isMobile ? 'flex justify-between items-center py-1.5 border-b border-secondary/10' : 'p-2 text-center'
              "
            >
              <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{ t('common.label.quantity') }}</span>
              <div class="flex items-center" :class="isMobile ? 'justify-end gap-2' : 'justify-center gap-2'">
                <input
                  v-model.number="item.quantity"
                  @blur="validateQuantity(item)"
                  type="number"
                  :min="activeTab === 'ADJUSTMENT' ? undefined : 1"
                  :max="activeTab === 'TRANSFER' && hasFiniteStock(item) ? item.current_stock : undefined"
                  class="w-20 p-1 border border-secondary/50 rounded bg-background text-center font-bold"
                  :class="{
                    'text-success': item.quantity > 0 && activeTab === 'ADJUSTMENT',
                    'text-danger': item.quantity < 0
                  }"
                />
              </div>
            </td>
            <td :class="isMobile ? 'pt-3 mt-2 border-t border-secondary/10 block' : 'p-2 text-center'">
              <div class="flex items-center justify-center gap-2">
                <button
                  type="button"
                  @click="emitDuplicate(index)"
                  v-if="!isMobile"
                  class="text-primary hover:text-primary/80 px-2"
                  :title="t('wms.batch_item.duplicate')"
                  :aria-label="t('wms.batch_item.duplicate')"
                >
                  <font-awesome-icon icon="fa-solid fa-copy" />
                </button>
                <button
                  type="button"
                  @click="emitRemove(index)"
                  :title="t('wms.batch_item.delete_item')"
                  :aria-label="t('wms.batch_item.delete_item')"
                  :class="
                    isMobile
                      ? 'text-danger hover:bg-danger/10 flex items-center justify-center gap-2 flex-1 py-2 bg-danger/5 rounded-lg transition-colors'
                      : 'text-danger hover:text-danger/80 px-2'
                  "
                >
                  <font-awesome-icon icon="fa-solid fa-trash" />
                  <span v-if="isMobile" class="text-sm font-semibold">{{ t('wms.batch_item.delete_item') }}</span>
                </button>
                <button
                  type="button"
                  data-testid="batch-item-menu-btn"
                  @click.stop="openItemMenu($event, item)"
                  :title="t('common.label.actions')"
                  :aria-label="t('common.label.actions')"
                  :class="
                    isMobile
                      ? 'w-10 h-10 shrink-0 rounded-lg bg-secondary/15 hover:bg-secondary/30 text-text/70 hover:text-text flex items-center justify-center transition-colors'
                      : 'w-7 h-7 rounded hover:bg-secondary/30 text-text/50 hover:text-text inline-flex items-center justify-center transition-colors text-xs'
                  "
                >
                  <font-awesome-icon icon="fa-solid fa-ellipsis-vertical" />
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <BaseContextMenu
      :visible="contextMenu.visible"
      :x="contextMenu.x"
      :y="contextMenu.y"
      :title="contextMenu.row?.name || ''"
      :options="contextMenuOptions"
      :boundary="menuBoundary"
      @action="handleContextMenuAction"
      @close="closeContextMenu"
    >
      <template #header>
        <div v-if="contextMenu.row" class="min-w-0">
          <div class="text-xs font-bold text-text truncate">{{ contextMenu.row.name }}</div>
          <div class="flex items-center gap-2 mt-0.5">
            <span class="font-mono text-[11px] text-text/60 truncate">{{ contextMenu.row.sku }}</span>
            <span
              v-if="showStockColumn && hasFiniteStock(contextMenu.row)"
              class="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-secondary/25 text-text/70 shrink-0"
            >
              {{ t('common.label.stock') }}: {{ contextMenu.row.current_stock }}
            </span>
          </div>
        </div>
      </template>
    </BaseContextMenu>
  </div>
</template>
