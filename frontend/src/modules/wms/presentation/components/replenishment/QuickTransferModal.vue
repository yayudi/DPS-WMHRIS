<script setup lang="ts">
import { ref, computed, watch, onUnmounted } from 'vue'
import BaseSelect from '@/core/presentation/components/ui/BaseSelect.vue'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { calculateDeadlineSla } from '../../../application/useReplenishment'
import type {
  ReplenishmentLocationOption,
  ReplenishmentSKUItem,
  ReplenishmentTransferPayload,
  WarehouseLocationOption
} from '../../../domain/replenishment.entity'

const { t, n } = useI18n()

interface Props {
  show: boolean
  item: ReplenishmentSKUItem | null
  initialSource?: ReplenishmentLocationOption | null
  locations: WarehouseLocationOption[]
  loading?: boolean
}

interface SourceSelectOption {
  location_id: number
  location_code: string
  building: string
  floor: number | null
  purpose: string
  available_quantity: number
  primary_coordinate: string
  displayLabel: string
}

interface DestSelectOption {
  location_id: number
  location_code: string
  building: string
  purpose: string
  available_quantity: number
  primary_coordinate: string
  displayLabel: string
}

const props = withDefaults(defineProps<Props>(), {
  initialSource: null,
  loading: false
})

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'confirm', payload: ReplenishmentTransferPayload): void
}>()

const fromLocationId = ref<number | null>(null)
const toLocationId = ref<number | null>(null)
const quantity = ref<number>(1)
const notes = ref<string>('')
const scannedBarcode = ref<string>('')
const errorMessage = ref<string>('')

const sourceOptions = computed<SourceSelectOption[]>(() => {
  if (!props.item) return []
  return props.item.storage_sources.map(src => ({
    location_id: src.location_id,
    location_code: src.location_code,
    building: src.building,
    floor: src.floor,
    purpose: src.purpose,
    available_quantity: src.available_quantity,
    primary_coordinate: src.primary_coordinate ?? '',
    displayLabel: `${src.location_code} (${n(src.available_quantity)} pcs)`
  }))
})

const destOptions = computed<DestSelectOption[]>(() => {
  if (!props.item) return []
  if (props.item.display_targets && props.item.display_targets.length > 0) {
    return props.item.display_targets.map(tgt => ({
      location_id: tgt.location_id,
      location_code: tgt.location_code,
      building: tgt.building,
      purpose: tgt.purpose,
      available_quantity: tgt.available_quantity,
      primary_coordinate: tgt.primary_coordinate ?? '',
      displayLabel: `${tgt.location_code} (${tgt.building || 'DISPLAY'})`
    }))
  }

  return props.locations
    .filter(loc => loc.is_fulfillment_source || loc.purpose === 'DISPLAY')
    .map(loc => ({
      location_id: loc.id,
      location_code: loc.code,
      building: loc.building,
      purpose: loc.purpose || 'DISPLAY',
      available_quantity: 0,
      primary_coordinate: '',
      displayLabel: `${loc.code} (${loc.building || 'DISPLAY'})`
    }))
})

const selectedSourceOption = computed<SourceSelectOption | null>(() => {
  if (fromLocationId.value === null) return null
  return sourceOptions.value.find(opt => opt.location_id === fromLocationId.value) ?? null
})

const selectedDestOption = computed<DestSelectOption | null>(() => {
  if (toLocationId.value === null) return null
  return destOptions.value.find(opt => opt.location_id === toLocationId.value) ?? null
})

const maxAvailableFromSource = computed<number>(
  () => selectedSourceOption.value?.available_quantity ?? 0
)

const isBufferTransfer = computed<boolean>(() => {
  if (!props.item) return false
  return quantity.value > props.item.deficit_qty && maxAvailableFromSource.value >= quantity.value
})

const slaPreview = computed(() => {
  if (!props.item) return null
  return calculateDeadlineSla(props.item.earliest_deadline || props.item.earliest_created_at)
})

function initializeDrawerState(): void {
  errorMessage.value = ''
  scannedBarcode.value = ''

  if (!props.item) {
    fromLocationId.value = null
    toLocationId.value = null
    quantity.value = 1
    notes.value = ''
    return
  }

  const preferredSourceId =
    props.initialSource?.location_id ?? sourceOptions.value[0]?.location_id ?? null
  fromLocationId.value = preferredSourceId

  const preferredDestId = destOptions.value[0]?.location_id ?? null
  toLocationId.value = preferredDestId

  const initialSourceQty =
    sourceOptions.value.find(s => s.location_id === preferredSourceId)?.available_quantity ?? 0
  const deficit = Math.max(1, props.item.deficit_qty)
  quantity.value = initialSourceQty > 0 && deficit > initialSourceQty ? initialSourceQty : deficit

  const whLabel =
    !props.item.target_warehouse || props.item.target_warehouse === 'GLOBAL'
      ? t('wms.replenishment.warehouse_global')
      : props.item.target_warehouse
  const orderCountLabel = t(
    props.item.affected_order_count === 1
      ? 'wms.replenishment.order_count_singular'
      : 'wms.replenishment.orders_count_label',
    { count: n(props.item.affected_order_count) }
  )
  notes.value = `Replenishment ${props.item.sku} -> ${whLabel} (${orderCountLabel})`
}

watch(
  () => [props.show, props.item, props.initialSource] as const,
  ([visible]) => {
    if (visible) {
      initializeDrawerState()
    }
  },
  { immediate: true }
)

function handleEscapeKey(event: KeyboardEvent): void {
  if (event.key === 'Escape' && props.show && !props.loading) {
    emit('close')
  }
}

watch(
  () => props.show,
  visible => {
    if (visible) {
      window.addEventListener('keydown', handleEscapeKey)
    } else {
      window.removeEventListener('keydown', handleEscapeKey)
    }
  },
  { immediate: true }
)

onUnmounted(() => {
  window.removeEventListener('keydown', handleEscapeKey)
})

function applyQuickQuantity(targetQty: number): void {
  const cap = maxAvailableFromSource.value
  const safeVal = Math.max(1, targetQty)
  quantity.value = cap > 0 ? Math.min(safeVal, cap) : safeVal
  errorMessage.value = ''
}

function handleBarcodeScan(): void {
  const code = scannedBarcode.value.trim().toUpperCase()
  if (!code) return

  const matchedSource = sourceOptions.value.find(s => s.location_code.toUpperCase() === code)
  if (matchedSource) {
    fromLocationId.value = matchedSource.location_id
    scannedBarcode.value = ''
    errorMessage.value = ''
    return
  }

  const matchedDest = destOptions.value.find(d => d.location_code.toUpperCase() === code)
  if (matchedDest) {
    toLocationId.value = matchedDest.location_id
    scannedBarcode.value = ''
    errorMessage.value = ''
    return
  }

  const matchedEmptyStorage = props.locations.find(
    loc => loc.code.toUpperCase() === code && !loc.is_fulfillment_source && loc.purpose !== 'DISPLAY'
  )
  if (matchedEmptyStorage) {
    errorMessage.value = t('wms.replenishment.error_source_empty_scanned', { code })
    return
  }

  errorMessage.value = t('wms.replenishment.error_barcode_not_found', { code })
}

function handleConfirm(): void {
  errorMessage.value = ''
  if (!props.item) return

  if (fromLocationId.value === null) {
    errorMessage.value = t('wms.replenishment.error_select_source')
    return
  }
  if (toLocationId.value === null) {
    errorMessage.value = t('wms.replenishment.error_select_dest')
    return
  }
  if (fromLocationId.value === toLocationId.value) {
    errorMessage.value = t('wms.replenishment.error_same_location')
    return
  }
  if (!Number.isFinite(quantity.value) || !Number.isInteger(quantity.value) || quantity.value < 1) {
    errorMessage.value = t('wms.replenishment.error_min_qty')
    return
  }
  if (quantity.value > maxAvailableFromSource.value) {
    errorMessage.value = t('wms.replenishment.error_exceed_source_stock', {
      max: maxAvailableFromSource.value
    })
    return
  }

  emit('confirm', {
    product_id: props.item.product_id,
    from_location_id: fromLocationId.value,
    to_location_id: toLocationId.value,
    quantity: Math.floor(quantity.value),
    target_warehouse: props.item.target_warehouse,
    notes: notes.value.trim() || undefined
  })
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="show && item"
      class="fixed inset-0 z-[1000] flex justify-end"
      role="dialog"
      aria-modal="true"
      :aria-label="t('wms.replenishment.drawer_title')"
    >
      <!-- Backdrop -->
      <div
        class="fixed inset-0 bg-black/45 backdrop-blur-[1px] transition-opacity"
        @click="!loading && emit('close')"
      />

      <!-- Right Slide-Over Drawer -->
      <aside
        class="relative z-10 w-full max-w-md h-full bg-background border-l border-secondary/30 shadow-2xl flex flex-col text-sm text-text"
      >
        <!-- Header -->
        <header class="px-5 py-3.5 border-b border-secondary/20 bg-surface flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <h2 class="text-sm font-bold text-text">
                {{ t('wms.replenishment.drawer_title') }}
              </h2>
              <span class="px-2 py-0.5 text-[11px] font-mono font-bold rounded border border-secondary/30 bg-background tabular-nums">
                {{
                  item.target_warehouse === 'GLOBAL'
                    ? t('wms.replenishment.warehouse_global')
                    : item.target_warehouse
                }}
              </span>
            </div>
            <div class="mt-1 flex items-center gap-2">
              <span class="font-mono font-bold text-xs text-primary tabular-nums">
                {{ item.sku }}
              </span>
              <span class="text-xs text-text/65 truncate" :title="item.product_name">
                {{ item.product_name }}
              </span>
            </div>
          </div>
          <button
            type="button"
            :disabled="loading"
            class="p-1.5 rounded-md text-text/60 hover:text-text hover:bg-secondary/15 transition-colors disabled:opacity-40"
            :aria-label="t('common.btn.close')"
            @click="emit('close')"
          >
            <font-awesome-icon icon="fa-solid fa-xmark" />
          </button>
        </header>

        <!-- Body -->
        <div class="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <!-- SKU Demand Comparison Strip -->
          <div class="grid grid-cols-3 gap-2 p-2.5 rounded-lg border border-secondary/25 bg-surface tabular-nums">
            <div class="px-2 py-1">
              <div class="text-[11px] text-text/60">{{ t('wms.replenishment.col_display_short') }}</div>
              <div class="text-sm font-bold text-text">{{ n(item.display_available_qty) }} pcs</div>
            </div>
            <div class="px-2 py-1 border-x border-secondary/20">
              <div class="text-[11px] text-text/60">{{ t('wms.replenishment.col_demand_short') }}</div>
              <div class="text-sm font-bold text-text">{{ n(item.total_held_qty) }} pcs</div>
            </div>
            <div class="px-2 py-1">
              <div class="text-[11px] text-danger font-medium">{{ t('wms.replenishment.col_deficit_short') }}</div>
              <div class="text-sm font-bold text-danger">{{ n(item.deficit_qty) }} pcs</div>
            </div>
          </div>

          <div class="flex items-center justify-between text-xs px-3 py-2 rounded-lg border border-secondary/20 bg-secondary/5">
            <span class="text-text/75 tabular-nums">
              {{
                t(
                  item.affected_order_count === 1
                    ? 'wms.replenishment.order_count_singular'
                    : 'wms.replenishment.orders_count_label',
                  { count: n(item.affected_order_count) }
                )
              }}
            </span>
            <span
              v-if="slaPreview"
              class="font-semibold px-2 py-0.5 rounded border text-[11px]"
              :class="
                slaPreview.level === 'CRITICAL'
                  ? 'border-danger/30 bg-danger/10 text-danger'
                  : slaPreview.level === 'WARNING'
                    ? 'border-warning/30 bg-warning/10 text-warning'
                    : 'border-secondary/30 bg-background text-text/75'
              "
            >
              {{ slaPreview.formattedText }}
            </span>
          </div>

          <!-- Barcode Quick Scan -->
          <div>
            <label class="block text-xs font-semibold text-text/80 mb-1">
              {{ t('wms.replenishment.scan_label') }}
            </label>
            <div class="flex gap-2">
              <input
                v-model="scannedBarcode"
                type="text"
                :placeholder="t('wms.replenishment.scan_placeholder')"
                class="flex-1 px-3 py-1.5 bg-background border border-secondary/35 text-text rounded-lg text-xs font-mono focus:outline-none focus:border-primary"
                @keyup.enter="handleBarcodeScan"
              />
              <button
                type="button"
                class="px-3 py-1.5 border border-secondary/35 bg-surface hover:bg-secondary/15 rounded-lg text-xs font-medium transition-colors"
                @click="handleBarcodeScan"
              >
                {{ t('common.btn.verify') }}
              </button>
            </div>
          </div>

          <!-- Source Storage Location -->
          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="text-xs font-semibold text-text/90">
                {{ t('wms.replenishment.from_storage_label') }}
              </label>
              <span
                v-if="selectedSourceOption"
                class="text-[11px] font-semibold tabular-nums text-success"
              >
                {{ t('wms.replenishment.available_pcs', { count: n(selectedSourceOption.available_quantity) }) }}
              </span>
            </div>
            <BaseSelect
              v-model="fromLocationId"
              :options="sourceOptions"
              :placeholder="t('wms.replenishment.select_from_storage')"
              label="displayLabel"
              track-by="location_id"
              emit-value
            >
              <template #option="{ option }">
                <div class="flex items-center justify-between gap-2 w-full py-0.5 text-xs">
                  <div class="min-w-0">
                    <span class="font-mono font-bold text-text">{{ option.location_code }}</span>
                    <span v-if="option.primary_coordinate" class="ml-1.5 text-[11px] text-text/60 font-mono">
                      • {{ option.primary_coordinate }}
                    </span>
                  </div>
                  <span class="font-semibold tabular-nums text-success shrink-0">
                    {{ n(option.available_quantity) }} pcs
                  </span>
                </div>
              </template>
            </BaseSelect>
            <div
              v-if="selectedSourceOption?.primary_coordinate"
              class="mt-1 text-[11px] text-text/65 font-mono"
            >
              {{ t('wms.replenishment.print_col_coord') }}: {{ selectedSourceOption.primary_coordinate }}
            </div>
          </div>

          <!-- Target Display Location -->
          <div>
            <label class="block text-xs font-semibold text-text/90 mb-1">
              {{ t('wms.replenishment.to_display_label') }}
            </label>
            <BaseSelect
              v-model="toLocationId"
              :options="destOptions"
              :placeholder="t('wms.replenishment.select_to_display')"
              label="displayLabel"
              track-by="location_id"
              emit-value
            >
              <template #option="{ option }">
                <div class="flex items-center justify-between gap-2 w-full py-0.5 text-xs">
                  <span class="font-mono font-bold text-text">{{ option.location_code }}</span>
                  <span class="text-[11px] text-text/70 tabular-nums">
                    {{ option.building || 'DISPLAY' }} • {{ n(option.available_quantity) }} pcs
                  </span>
                </div>
              </template>
            </BaseSelect>
          </div>

          <!-- Transfer Quantity (supports >= deficit buffer up to source available qty) -->
          <div>
            <div class="flex items-center justify-between gap-2 mb-1">
              <label class="text-xs font-semibold text-text/90">
                {{ t('wms.replenishment.qty_to_move') }}
              </label>
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  class="text-[11px] px-2 py-0.5 rounded border border-secondary/30 bg-surface hover:bg-secondary/15 font-medium tabular-nums"
                  @click="applyQuickQuantity(item.deficit_qty)"
                >
                  {{ t('wms.replenishment.btn_deficit', { count: n(item.deficit_qty) }) }}
                </button>
                <button
                  v-if="maxAvailableFromSource > 0"
                  type="button"
                  class="text-[11px] px-2 py-0.5 rounded border border-secondary/30 bg-surface hover:bg-secondary/15 font-medium tabular-nums"
                  @click="applyQuickQuantity(maxAvailableFromSource)"
                >
                  {{ t('wms.replenishment.btn_max_floor', { count: n(maxAvailableFromSource) }) }}
                </button>
              </div>
            </div>

            <div class="flex items-center gap-2">
              <button
                type="button"
                class="w-9 h-9 flex items-center justify-center rounded-lg border border-secondary/30 bg-surface hover:bg-secondary/15 font-bold text-base"
                @click="applyQuickQuantity(quantity - 1)"
              >
                -
              </button>
              <input
                v-model.number="quantity"
                type="number"
                min="1"
                :max="maxAvailableFromSource > 0 ? maxAvailableFromSource : undefined"
                data-testid="transfer-qty-input"
                class="flex-1 px-3 py-1.5 bg-background border border-secondary/40 text-text text-center rounded-lg font-bold text-base tabular-nums focus:outline-none focus:border-primary"
              />
              <button
                type="button"
                class="w-9 h-9 flex items-center justify-center rounded-lg border border-secondary/30 bg-surface hover:bg-secondary/15 font-bold text-base"
                @click="applyQuickQuantity(quantity + 1)"
              >
                +
              </button>
            </div>

            <div class="mt-1.5 flex items-center justify-between text-[11px]">
              <span v-if="isBufferTransfer" class="text-primary font-medium tabular-nums">
                {{
                  t('wms.replenishment.buffer_hint', {
                    buffer: n(quantity - item.deficit_qty)
                  })
                }}
              </span>
              <span v-else-if="quantity < item.deficit_qty" class="text-warning font-medium">
                {{ t('wms.replenishment.partial_release_hint') }}
              </span>
              <span v-else class="text-text/65">
                {{ t('wms.replenishment.auto_release_hint', { count: item.affected_order_count }) }}
              </span>
            </div>
          </div>

          <!-- Notes -->
          <div>
            <label class="block text-xs font-semibold text-text/90 mb-1">
              {{ t('wms.replenishment.transfer_notes_label') }}
            </label>
            <input
              v-model="notes"
              type="text"
              :placeholder="t('wms.replenishment.transfer_notes_placeholder')"
              class="w-full px-3 py-1.5 bg-background border border-secondary/35 text-text rounded-lg text-xs focus:outline-none focus:border-primary"
            />
          </div>

          <!-- Inline Validation Error -->
          <div
            v-if="errorMessage"
            class="p-2.5 bg-danger/10 border border-danger/30 text-danger rounded-lg text-xs font-medium"
          >
            {{ errorMessage }}
          </div>
        </div>

        <!-- Footer -->
        <footer class="px-5 py-3.5 border-t border-secondary/20 bg-surface flex items-center justify-end gap-2">
          <button
            type="button"
            :disabled="loading"
            class="px-3.5 py-2 rounded-lg border border-secondary/30 bg-background hover:bg-secondary/15 text-xs font-medium transition-colors disabled:opacity-50"
            @click="emit('close')"
          >
            {{ t('common.btn.cancel') }}
          </button>
          <button
            type="button"
            :disabled="loading || maxAvailableFromSource <= 0"
            data-testid="confirm-transfer-btn"
            class="px-4 py-2 rounded-lg bg-primary hover:bg-primary/90 text-white text-xs font-semibold flex items-center gap-2 transition-colors disabled:opacity-50"
            @click="handleConfirm"
          >
            <span v-if="loading" class="animate-spin text-sm">⟳</span>
            <span>{{ t('wms.replenishment.confirm_move_stock') }}</span>
          </button>
        </footer>
      </aside>
    </div>
  </Teleport>
</template>
