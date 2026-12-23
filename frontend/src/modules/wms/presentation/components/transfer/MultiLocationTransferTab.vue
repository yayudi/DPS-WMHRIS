<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import BaseContextMenu, {
  type ContextMenuOption
} from '@/core/presentation/components/ui/BaseContextMenu.vue'
import { useContextMenu } from '@/core/presentation/composables/useContextMenu'
import { useClipboard } from '@/core/presentation/composables/useClipboard'
import { useToast } from '@/core/presentation/composables/useToast'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { cue } from '@/core/presentation/composables/useCue'
import { productApi } from '@/modules/master_data/infrastructure/product.api'
import { stockApi } from '@/modules/wms/infrastructure/stock.api'
import BaseSelect from '@/core/presentation/components/ui/BaseSelect.vue'
import { useMobile } from '@/core/presentation/composables/useMobile'
import { useBatchClipboard } from '@/modules/wms/presentation/composables/useBatchClipboard'
import ProductSearchSelector from '@/modules/wms/presentation/components/transfer/ProductSearchSelector.vue'

export interface TransferLocationOption {
  id: number
  code: string
  name?: string
}

export interface ProductStockDetail {
  location_id: number
  location_code: string
  quantity: number
}

export interface SelectedTransferProduct {
  id: number
  sku: string
  name: string
  price?: number
}

export interface DetailedTransferRow {
  id: string
  productId: number
  sku: string
  name: string
  price?: number
  fromLocationId: number
  fromLocationCode: string
  toLocationId: number
  toLocationCode: string
  quantity: number
  maxQuantity: number
  availableStocks: ProductStockDetail[]
}

const props = withDefaults(
  defineProps<{
    allLocations: TransferLocationOption[]
    isLoadingLocations?: boolean
  }>(),
  {
    isLoadingLocations: false
  }
)

const emit = defineEmits<{
  'print-sticker': [item: { sku: string; name: string; price?: number; quantity: number }]
}>()

const { isMobile } = useMobile()
const { copyBatchToClipboard } = useBatchClipboard()
const { copyToClipboard } = useClipboard()
const { toast } = useToast()
const { t } = useI18n()
const { contextMenu, openContextMenu, closeContextMenu } = useContextMenu<DetailedTransferRow>()

const batchList = useLocalStorage<DetailedTransferRow[]>('draft-ml-batch', [])
const notes = useLocalStorage<string>('draft-ml-notes', '')
const isSubmitting = ref(false)

// --- STATE FORM PENAMBAHAN ---
const selectedProduct = ref<SelectedTransferProduct | null>(null)
const isLocationLocked = ref(true)
const productSearchRef = ref<{ focusInput: () => void } | null>(null)

const stockDetails = ref<ProductStockDetail[]>([]) // Stok untuk produk yang dipilih
const isLoadingDetails = ref(false)

function createObjectSerializer<T>() {
  return {
    read: (v: string): T | null => {
      try {
        return v === 'null' || !v ? null : (JSON.parse(v) as T)
      } catch {
        return null
      }
    },
    write: (v: T | null): string => JSON.stringify(v)
  }
}

const fromLocation = useLocalStorage<ProductStockDetail | null>('draft-ml-from', null, {
  serializer: createObjectSerializer<ProductStockDetail>()
})
const toLocation = useLocalStorage<TransferLocationOption | null>('draft-ml-to', null, {
  serializer: createObjectSerializer<TransferLocationOption>()
})
const quantity = useLocalStorage<number>('draft-ml-qty', 1)

const generateRowId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `ml-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

const getPoolKey = (productId: number, fromLocationId: number): string => `${productId}:${fromLocationId}`

const originPoolTotals = computed<Map<string, number>>(() => {
  const totals = new Map<string, number>()
  for (const item of batchList.value) {
    const key = getPoolKey(item.productId, item.fromLocationId)
    const qty = Number.isFinite(item.quantity) ? item.quantity : 0
    totals.set(key, (totals.get(key) ?? 0) + qty)
  }
  return totals
})

const getRowPoolTotal = (item: DetailedTransferRow): number =>
  originPoolTotals.value.get(getPoolKey(item.productId, item.fromLocationId)) ?? item.quantity

const isRowPoolExceeded = (item: DetailedTransferRow): boolean =>
  getRowPoolTotal(item) > item.maxQuantity

const getRowRemainingMax = (item: DetailedTransferRow): number => {
  const otherAllocated = getRowPoolTotal(item) - (Number.isFinite(item.quantity) ? item.quantity : 0)
  return Math.max(0, item.maxQuantity - otherAllocated)
}

const findSwappableOriginStock = (item: DetailedTransferRow): ProductStockDetail | null => {
  if (item.fromLocationId === item.toLocationId) return null
  return item.availableStocks.find(loc => loc.location_id === item.toLocationId && loc.quantity > 0) ?? null
}

const swapRowLocations = (item: DetailedTransferRow): void => {
  const nextOrigin = findSwappableOriginStock(item)
  if (!nextOrigin) return

  const prevFromId = item.fromLocationId
  const prevFromCode = item.fromLocationCode
  const nextDest = props.allLocations.find(loc => loc.id === prevFromId)

  item.fromLocationId = nextOrigin.location_id
  item.fromLocationCode = nextOrigin.location_code
  item.maxQuantity = nextOrigin.quantity
  item.toLocationId = prevFromId
  item.toLocationCode = nextDest?.code || prevFromCode

  if (item.quantity > item.maxQuantity) {
    item.quantity = item.maxQuantity
    toast(t('wms.multi_transfer.qty_adjusted', { max: item.maxQuantity }), 'warning')
  }
}

watch(
  () => batchList.value.length,
  () => {
    closeContextMenu()
  }
)

const contextMenuOptions = computed<ContextMenuOption[]>(() => {
  const row = contextMenu.value.row
  if (!row) return []

  const liveRow = batchList.value.find(item => item.id === row.id) ?? row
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
    },
    {
      action: 'print_sticker',
      label: t('common.btn.print_sticker'),
      icon: 'fa-solid fa-print'
    }
  ]

  const routeActions: ContextMenuOption[] = []
  const remainingMax = getRowRemainingMax(liveRow)
  if (remainingMax > 0 && liveRow.quantity !== remainingMax) {
    routeActions.push({
      action: 'set_max_stock',
      label: t('wms.batch_item.set_max_stock', { stock: remainingMax }),
      icon: 'fa-solid fa-arrow-up-right-dots'
    })
  }
  if (findSwappableOriginStock(liveRow)) {
    routeActions.push({
      action: 'swap_locations',
      label: t('wms.multi_transfer.swap_locations'),
      icon: 'fa-solid fa-right-left'
    })
  }

  if (routeActions.length > 0) {
    options.push({ divider: true }, ...routeActions)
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
  const target = contextMenu.value.row
  if (!target || !action) return
  const liveRow = batchList.value.find(item => item.id === target.id)
  if (!liveRow) return

  if (action === 'copy_sku') {
    copyToClipboard(liveRow.sku, t('common.label.sku'))
  } else if (action === 'copy_name') {
    copyToClipboard(liveRow.name, t('common.label.product_name'))
  } else if (action === 'print_sticker') {
    emit('print-sticker', {
      sku: liveRow.sku,
      name: liveRow.name,
      price: liveRow.price,
      quantity: liveRow.quantity
    })
  } else if (action === 'set_max_stock') {
    const remainingMax = getRowRemainingMax(liveRow)
    if (remainingMax > 0) {
      liveRow.quantity = remainingMax
    }
  } else if (action === 'swap_locations') {
    swapRowLocations(liveRow)
  } else if (action === 'duplicate') {
    duplicateBatchItem(liveRow.id)
  } else if (action === 'remove') {
    removeFromBatch(liveRow.id)
  }
}

// --- FUNGSI FORM PENAMBAHAN ---

async function onProductSelect(product: SelectedTransferProduct | null): Promise<void> {
  // Selalu reset lokasi sumber dan stok jika ada perubahan
  fromLocation.value = null
  quantity.value = 1
  stockDetails.value = []

  if (!product) {
    return
  }

  selectedProduct.value = product
  isLoadingDetails.value = true
  try {
    const details = (await productApi.fetchProductStockDetails(product.id)) as ProductStockDetail[]
    const validStock = Array.isArray(details) ? details.filter(item => item.quantity > 0) : []

    if (validStock.length === 0) {
      toast(t('wms.multi_transfer.no_stock_for_transfer'), 'warning')
      selectedProduct.value = null
    } else {
      stockDetails.value = validStock
    }
  } catch (e) {
    console.error(e)
  } finally {
    isLoadingDetails.value = false
  }
}

function validateQuantity(): void {
  if (!fromLocation.value) {
    if (Number.isNaN(quantity.value) || quantity.value < 1) {
      quantity.value = 1
    }
    return
  }
  const maxQty = fromLocation.value.quantity
  if (quantity.value > maxQty) {
    quantity.value = maxQty
    toast(t('wms.multi_transfer.qty_exceed_origin', { max: maxQty }), 'warning')
  }
  if (Number.isNaN(quantity.value) || quantity.value < 1) {
    quantity.value = 1
  }
}

function validateBatchItemQuantity(item: DetailedTransferRow): void {
  if (item.quantity > item.maxQuantity) {
    item.quantity = item.maxQuantity
    toast(t('wms.multi_transfer.qty_exceed_origin', { max: item.maxQuantity }), 'warning')
  }
  if (Number.isNaN(item.quantity) || item.quantity < 1) {
    item.quantity = 1
  }
}

function onBatchItemLocationChange(item: DetailedTransferRow): void {
  const newLocation = item.availableStocks.find(loc => loc.location_id === item.fromLocationId)
  if (newLocation) {
    item.fromLocationCode = newLocation.location_code
    item.maxQuantity = newLocation.quantity

    if (item.quantity > item.maxQuantity) {
      item.quantity = item.maxQuantity
      toast(t('wms.multi_transfer.qty_adjusted', { max: item.maxQuantity }), 'warning')
    }
  }

  if (item.fromLocationId === item.toLocationId) {
    toast(t('wms.multi_transfer.same_loc_warning'), 'warning')
  }
}

function onBatchItemToLocationChange(item: DetailedTransferRow): void {
  const newLocation = props.allLocations.find(loc => loc.id === item.toLocationId)
  if (newLocation) {
    item.toLocationCode = newLocation.code
  }

  if (item.fromLocationId === item.toLocationId) {
    toast(t('wms.multi_transfer.same_loc_warning'), 'warning')
  }
}

// --- FUNGSI BATCH ---

function addItemToBatch(): void {
  if (
    !selectedProduct.value ||
    !fromLocation.value ||
    !toLocation.value ||
    Number.isNaN(quantity.value) ||
    quantity.value < 1
  ) {
    toast(t('wms.multi_transfer.incomplete_fields_warning'), 'warning')
    return
  }
  if (fromLocation.value.location_id === toLocation.value.id) {
    toast(t('wms.multi_transfer.same_loc_error'), 'warning')
    return
  }
  if (quantity.value > fromLocation.value.quantity) {
    return
  }

  // Cek duplikat (SKU, Dari, Ke)
  const existing = batchList.value.find(
    item =>
      item.sku === selectedProduct.value?.sku &&
      item.fromLocationId === fromLocation.value?.location_id &&
      item.toLocationId === toLocation.value?.id
  )

  if (existing) {
    existing.quantity += quantity.value
    if (selectedProduct.value.price !== undefined) {
      existing.price = selectedProduct.value.price
    }
    if (existing.quantity > existing.maxQuantity) {
      existing.quantity = existing.maxQuantity
      toast(t('wms.multi_transfer.max_stock_capped'), 'warning')
    }
  } else {
    batchList.value.push({
      id: generateRowId(),
      productId: selectedProduct.value.id,
      sku: selectedProduct.value.sku,
      name: selectedProduct.value.name,
      price: selectedProduct.value.price,
      fromLocationId: fromLocation.value.location_id,
      fromLocationCode: fromLocation.value.location_code,
      toLocationId: toLocation.value.id,
      toLocationCode: toLocation.value.code,
      quantity: quantity.value,
      maxQuantity: fromLocation.value.quantity,
      availableStocks: stockDetails.value.map(stock => ({ ...stock }))
    })
  }

  // Reset form penambahan
  selectedProduct.value = null
  stockDetails.value = []
  fromLocation.value = null
  if (!isLocationLocked.value) {
    toLocation.value = null
  }
  quantity.value = 1

  // Kembalikan fokus ke pencarian produk
  if (productSearchRef.value) {
    productSearchRef.value.focusInput()
  }
}

async function copyFromSku(): Promise<void> {
  await copyBatchToClipboard(
    batchList.value,
    item => `${item.sku}\t${item.name}\t${item.fromLocationCode}\t${item.toLocationCode}\t${item.quantity}`,
    t('wms.clipboard.copy_success')
  )
}

function duplicateBatchItem(id: string): void {
  const index = batchList.value.findIndex(item => item.id === id)
  if (index === -1) return
  const source = batchList.value[index]
  const remainingHeadroom = Math.max(0, source.maxQuantity - getRowPoolTotal(source))
  const nextQty = remainingHeadroom > 0 ? Math.min(source.quantity, remainingHeadroom) : 1

  batchList.value.splice(index + 1, 0, {
    ...source,
    id: generateRowId(),
    quantity: Math.max(1, nextQty),
    availableStocks: source.availableStocks.map(stock => ({ ...stock }))
  })
}

function removeFromBatch(id: string): void {
  batchList.value = batchList.value.filter(item => item.id !== id)
}

async function handleClearBatch(): Promise<void> {
  if (batchList.value.length === 0 || isSubmitting.value) return
  const confirmed = await cue.confirm(
    t('wms.common.reset_product_list_title'),
    t('wms.multi_transfer.confirm_clear_desc', { count: batchList.value.length }),
    t('common.btn.confirm_reset'),
    t('common.btn.cancel')
  )
  if (confirmed) {
    batchList.value = []
  }
}

async function submitDetailedBatch(): Promise<void> {
  if (batchList.value.length === 0 || isSubmitting.value) {
    return
  }

  const hasInvalidLocations = batchList.value.some(item => item.fromLocationId === item.toLocationId)
  if (hasInvalidLocations) {
    toast(t('wms.multi_transfer.invalid_items_error'), 'error')
    return
  }

  // Validate pooled origin stock across all rows sharing (productId, fromLocationId) in O(n).
  const exceededRow = batchList.value.find(item => isRowPoolExceeded(item))
  if (exceededRow) {
    toast(
      t('wms.multi_transfer.origin_stock_pool_exceeded', {
        sku: exceededRow.sku,
        location: exceededRow.fromLocationCode,
        total: getRowPoolTotal(exceededRow),
        max: exceededRow.maxQuantity
      }),
      'error'
    )
    return
  }

  isSubmitting.value = true
  try {
    const payload = {
      // Kita set type 'TRANSFER', karena ini adalah batch transfer
      type: 'TRANSFER_MULTI',
      notes: notes.value,
      // API /batch-process universal akan menerima ID lokasi di dalam movements
      movements: batchList.value.map(item => ({
        productId: item.productId,
        sku: item.sku,
        quantity: item.quantity,
        fromLocationId: item.fromLocationId,
        toLocationId: item.toLocationId
      }))
    }

    const response = await stockApi.processBatchMovement(payload)
    toast(response.message, 'success')

    // Reset total
    batchList.value = []
    notes.value = ''
  } catch (error) {
    console.error(error)
  } finally {
    isSubmitting.value = false
  }
}

function hasData(): boolean {
  return batchList.value.length > 0 || selectedProduct.value !== null
}

function resetData(): void {
  batchList.value = []
  selectedProduct.value = null
  fromLocation.value = null
  toLocation.value = null
  quantity.value = 1
  stockDetails.value = []
}

defineExpose({ submitDetailedBatch, hasData, resetData })
</script>

<template>
  <div class="space-y-6">
    <!-- Form Penambahan Item Baru -->
    <div
      class="grid grid-cols-1 md:grid-cols-5 gap-4 items-end p-4 my-4 bg-secondary/50 rounded-xl border border-secondary/20 shadow-sm flex-col"
    >
      <!-- Cari Produk -->
      <div class="md:col-span-2">
        <label class="block text-sm font-medium text-text/90 mb-2">{{ t('common.filter.search_product') }}</label>
        <ProductSearchSelector
          ref="productSearchRef"
          v-model="selectedProduct"
          @update:model-value="onProductSelect"
          :placeholder="t('analytics.capacity.search_placeholder')"
          :in-stock-only="true"
        />
      </div>

      <!-- Pindahkan Dari -->
      <div>
        <label class="block text-sm font-medium text-text/90 mb-2">{{ t('wms.batch_move.from_location_label') }}</label>
        <BaseSelect
          v-model="fromLocation"
          :options="stockDetails"
          :loading="isLoadingDetails"
          :disabled="!selectedProduct || isLoadingDetails"
          label="location_code"
          track-by="location_id"
          :placeholder="t('wms.multi_transfer.select_from_placeholder')"
        >
          <template #option="{ option }">
            <div class="flex justify-between w-full">
              <span>{{ option.location_code }}</span>
              <span class="font-bold">{{ t('common.label.stock') }}: {{ option.quantity }}</span>
            </div>
          </template>
          <template #noResult>{{ t('wms.multi_transfer.no_stock_found') }}</template>
        </BaseSelect>
      </div>

      <!-- Ke Lokasi -->
      <div>
        <div class="flex justify-between items-center mb-2">
          <label class="block text-sm font-medium text-text/90">{{ t('common.label.to_location') }}</label>
          <button
            type="button"
            @click="isLocationLocked = !isLocationLocked"
            class="text-[10px] flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors"
            :class="isLocationLocked ? 'bg-primary/10 text-primary font-bold' : 'text-text/40 hover:bg-secondary/20'"
            :title="
              isLocationLocked ? t('wms.multi_transfer.lock_title_locked') : t('wms.multi_transfer.lock_title_unlocked')
            "
            :aria-label="
              isLocationLocked ? t('wms.multi_transfer.lock_title_locked') : t('wms.multi_transfer.lock_title_unlocked')
            "
          >
            <font-awesome-icon :icon="isLocationLocked ? 'fa-solid fa-lock' : 'fa-solid fa-lock-open'" />
            <span>{{ t('wms.multi_transfer.lock_btn') }}</span>
          </button>
        </div>
        <BaseSelect
          v-model="toLocation"
          :options="allLocations"
          :disabled="isLoadingLocations"
          label="code"
          track-by="id"
          :placeholder="t('wms.multi_transfer.select_to_placeholder')"
        />
      </div>

      <!-- Jumlah & Tombol Tambah -->
      <div class="flex items-end gap-3">
        <div class="flex-grow">
          <label class="block text-sm font-medium text-text/90 mb-2">{{ t('common.label.quantity') }}</label>
          <div class="flex items-center gap-2">
            <input
              v-model.number="quantity"
              @blur="validateQuantity"
              type="number"
              min="1"
              :max="fromLocation ? fromLocation.quantity : undefined"
              class="w-full p-2 border border-secondary/50 rounded-lg bg-background"
              :disabled="!fromLocation"
            />
            <span v-if="fromLocation" class="text-sm text-text/60 whitespace-nowrap"
              >/ {{ fromLocation.quantity }}</span
            >
          </div>
        </div>

        <button
          type="button"
          @click="addItemToBatch"
          class="px-4 py-2 bg-primary text-on-primary rounded-lg font-semibold h-[42px] disabled:opacity-50"
          :disabled="!selectedProduct || !fromLocation || !toLocation || quantity < 1"
          :aria-label="t('common.btn.add')"
        >
          <font-awesome-icon icon="fa-solid fa-plus" />
        </button>
      </div>
    </div>

    <!-- Tabel Daftar Batch (Item yang akan ditransfer) -->
    <div class="border-t border-secondary/20 pt-6">
      <h3 class="text-lg font-semibold text-text mb-4">{{ t('wms.multi_transfer.batch_list_title') }} ({{ batchList.length }})</h3>
      <div
        v-if="batchList.length === 0"
        class="text-center text-text/60 py-8 border-2 border-dashed border-secondary/20 rounded-lg"
      >
        {{ t('wms.multi_transfer.empty_items') }}
      </div>
      <div v-else class="max-h-96 overflow-y-auto">
        <table class="text-sm" :class="isMobile ? 'w-full block' : 'min-w-full'">
          <thead :class="isMobile ? 'hidden' : 'bg-secondary/10'">
            <tr>
              <th class="p-2 text-left w-44">{{ t('common.label.sku') }}</th>
              <th class="p-2 text-left w-[50%] min-w-[200px]">{{ t('common.label.product_name') }}</th>
              <th class="p-2 text-left">{{ t('common.time.from') }}</th>
              <th class="p-2 text-left">{{ t('wms.history.th_to') }}</th>
              <th class="p-2 text-center w-44">{{ t('common.label.quantity') }}</th>
              <th class="p-2 text-center w-28">{{ t('common.label.action') }}</th>
            </tr>
          </thead>
          <tbody :class="isMobile ? 'block' : 'divide-y divide-secondary/20'">
            <tr
              v-for="item in batchList"
              :key="item.id"
              data-testid="multi-transfer-row"
              @contextmenu.prevent.stop="openContextMenu($event, item)"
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
              <td :class="isMobile ? 'flex justify-between items-center py-1.5 border-b border-secondary/10' : 'p-2'">
                <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{ t('common.time.from') }}</span>
                <select
                  v-model="item.fromLocationId"
                  @change="onBatchItemLocationChange(item)"
                  class="p-1 border border-secondary/50 rounded bg-background text-sm font-mono max-w-[120px] outline-none focus:border-primary"
                  :class="{ 'border-danger text-danger': item.fromLocationId === item.toLocationId }"
                >
                  <option v-for="loc in item.availableStocks" :key="loc.location_id" :value="loc.location_id">
                    {{ loc.location_code }}
                  </option>
                </select>
              </td>
              <td
                :class="
                  isMobile ? 'flex justify-between items-center py-1.5 border-b border-secondary/10' : 'p-2 font-mono'
                "
              >
                <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{ t('wms.history.th_to') }}</span>
                <select
                  v-model="item.toLocationId"
                  @change="onBatchItemToLocationChange(item)"
                  class="p-1 border border-secondary/50 rounded bg-background text-sm font-mono max-w-[120px] outline-none focus:border-primary"
                  :class="{ 'border-danger text-danger': item.fromLocationId === item.toLocationId }"
                >
                  <option v-for="loc in allLocations" :key="loc.id" :value="loc.id">
                    {{ loc.code }}
                  </option>
                </select>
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
                    @blur="validateBatchItemQuantity(item)"
                    type="number"
                    min="1"
                    :max="item.maxQuantity"
                    class="w-20 p-1 border rounded bg-background text-center font-bold"
                    :class="isRowPoolExceeded(item) ? 'border-danger text-danger ring-1 ring-danger/40' : 'border-secondary/50'"
                  />
                  <span
                    class="text-xs whitespace-nowrap select-none"
                    :class="isRowPoolExceeded(item) ? 'text-danger font-bold' : 'text-text/60'"
                    >/ {{ item.maxQuantity }}</span
                  >
                </div>
              </td>
              <td :class="isMobile ? 'pt-3 mt-2 border-t border-secondary/10 block' : 'p-2 text-center'">
                <div class="flex items-center justify-center gap-2">
                  <button
                    v-if="!isMobile"
                    type="button"
                    data-testid="multi-transfer-duplicate-btn"
                    @click="duplicateBatchItem(item.id)"
                    class="text-primary hover:text-primary/80 px-2"
                    :title="t('wms.batch_item.duplicate')"
                    :aria-label="t('wms.batch_item.duplicate')"
                  >
                    <font-awesome-icon icon="fa-solid fa-copy" />
                  </button>
                  <button
                    type="button"
                    data-testid="multi-transfer-delete-btn"
                    @click="removeFromBatch(item.id)"
                    :title="t('wms.batch_item.delete_item')"
                    :aria-label="t('wms.batch_item.delete_item')"
                    :class="
                      isMobile
                        ? 'text-accent hover:bg-accent/10 flex items-center justify-center gap-2 flex-1 py-2 bg-accent/5 rounded-lg transition-colors'
                        : 'text-accent hover:text-accent/80 px-2'
                    "
                  >
                    <font-awesome-icon icon="fa-solid fa-trash" />
                    <span v-if="isMobile" class="text-sm font-semibold">{{ t('wms.batch_item.delete_item') }}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="multi-transfer-menu-btn"
                    @click.stop="openContextMenu($event, item)"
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
    </div>

    <!-- Catatan & Tombol Aksi Final -->
    <div
      class="pt-6 border-t border-secondary/20 gap-4"
      :class="isMobile ? 'flex flex-col' : 'flex justify-between items-end'"
    >
      <!-- Input Catatan -->
      <div class="flex-grow">
        <label class="block text-sm font-medium text-text/90 mb-2">{{ t('wms.multi_transfer.notes_label') }}</label>
        <input
          v-model="notes"
          type="text"
          :placeholder="t('wms.multi_transfer.notes_placeholder')"
          class="w-full p-2 border border-secondary rounded-lg bg-secondary/20 h-[42px]"
        />
      </div>

      <!-- Tombol Aksi -->
      <div class="flex gap-2">
        <!-- Salin daftar transfer -->
        <button
          type="button"
          @click="copyFromSku()"
          :disabled="isSubmitting || batchList.length === 0"
          class="px-6 py-3 bg-accent text-on-accent rounded-lg font-bold disabled:opacity-50"
        >
          <font-awesome-icon icon="fa-solid fa-copy" />
          {{ t('wms.batch_move_view.btn_copy_list') }}
        </button>
        <button
          type="button"
          data-testid="multi-transfer-clear-btn"
          @click="handleClearBatch"
          :disabled="isSubmitting || batchList.length === 0"
          class="px-6 py-3 bg-danger text-on-danger rounded-lg font-bold disabled:opacity-50"
        >
          <font-awesome-icon icon="fa-solid fa-trash" />
          {{ t('common.btn.cancel') }}
        </button>
        <button
          type="button"
          data-testid="multi-transfer-submit-btn"
          @click="submitDetailedBatch"
          :disabled="isSubmitting || batchList.length === 0"
          class="px-6 py-3 bg-primary text-on-primary rounded-lg font-bold disabled:opacity-50 flex items-center gap-3 group"
        >
          <font-awesome-icon v-if="isSubmitting" icon="fa-solid fa-spinner" class="animate-spin" />
          <span>{{ isSubmitting ? t('common.processing') : t('wms.multi_transfer.btn_submit') }}</span>
          <kbd
            v-if="!isSubmitting"
            class="hidden md:inline-block ml-1 px-1.5 py-0.5 text-[10px] bg-on-primary/20 text-on-primary border border-on-primary/30 rounded font-mono shadow-sm group-hover:bg-on-primary/30 transition-colors"
            >Alt+S</kbd
          >
        </button>
      </div>
    </div>

    <BaseContextMenu
      :visible="contextMenu.visible"
      :x="contextMenu.x"
      :y="contextMenu.y"
      :title="contextMenu.row?.name || ''"
      :options="contextMenuOptions"
      boundary="viewport"
      @action="handleContextMenuAction"
      @close="closeContextMenu"
    >
      <template #header>
        <div v-if="contextMenu.row" class="min-w-0">
          <div class="text-xs font-bold text-text truncate">{{ contextMenu.row.name }}</div>
          <div class="flex items-center gap-2 mt-0.5 flex-wrap">
            <span class="font-mono text-[11px] text-text/60 truncate">{{ contextMenu.row.sku }}</span>
            <span class="font-mono text-[10px] font-semibold px-1.5 py-0.2 rounded bg-secondary/25 text-text/75 shrink-0">
              {{ contextMenu.row.fromLocationCode }} &rarr; {{ contextMenu.row.toLocationCode }}
            </span>
            <span class="text-[10px] font-semibold text-text/60 shrink-0">/ {{ contextMenu.row.maxQuantity }}</span>
          </div>
        </div>
      </template>
    </BaseContextMenu>
  </div>
</template>
