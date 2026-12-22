<script setup lang="ts">
import { ref, watch, computed } from 'vue'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import BaseContextMenu, { type ContextMenuOption } from '@/core/presentation/components/ui/BaseContextMenu.vue'
import { useContextMenu } from '@/core/presentation/composables/useContextMenu'
import { useSlotting } from '@/modules/wms/application/useSlotting'
import type { ProductLocationSlot, ProductLocationSlotLog } from '@/modules/wms/domain/slot.entity'
import { useClipboard } from '@/core/presentation/composables/useClipboard'
import { useToast } from '@/core/presentation/composables/useToast'
import { useI18n } from '@/core/presentation/composables/useI18n'
import ContextualHelpTip from '@/core/presentation/components/ui/ContextualHelpTip.vue'

interface SlottingStockLocation {
  id?: number | string
  location_id?: number | string
  code?: string
  location_code?: string
  quantity?: number
  purpose?: string
}

interface SlottingProduct {
  id: number | string
  sku?: string
  name?: string
  category_name?: string
  stock_locations?: SlottingStockLocation[]
}

interface SlottingLocationOption {
  id: number
  code: string
  quantity: number
  purpose: string
}

type SlottingMenuTarget =
  | { kind: 'slot'; slot: ProductLocationSlot }
  | { kind: 'log'; log: ProductLocationSlotLog }

const props = withDefaults(
  defineProps<{
    show?: boolean
    product?: SlottingProduct | null
    locations?: SlottingStockLocation[]
    initialLocationId?: number | null
  }>(),
  {
    show: false,
    product: null,
    locations: () => [],
    initialLocationId: null
  }
)

const emit = defineEmits<{
  close: []
  saved: [payload: { productId: number; locationId: number }]
}>()
const { toast } = useToast()
const { t, dt } = useI18n()
const { copyToClipboard } = useClipboard()

const activeTab = ref<'config' | 'history'>('config')
const selectedLocationId = ref<number | null>(null)
const { contextMenu, openContextMenu, closeContextMenu } = useContextMenu<SlottingMenuTarget>()

const {
  slots,
  logs,
  form,
  loading,
  loadingLogs,
  submitting,
  previewCoordinate,
  resetForm,
  fetchSlots,
  fetchLogs,
  addSlot,
  removeSlot,
  setPrimary
} = useSlotting()

// Filter atau susun opsi lokasi (Dukung loc.location_id dari stock_locations & loc.id dari master locations)
const availableLocations = computed<SlottingLocationOption[]>(() => {
  const result: SlottingLocationOption[] = []
  const seenIds = new Set<number>()

  // 1. Prioritaskan lokasi yang memiliki stok produk ini
  const productLocs = props.product?.stock_locations || []
  for (const loc of productLocs) {
    const locId = Number(loc.location_id || loc.id)
    if (locId && !seenIds.has(locId)) {
      seenIds.add(locId)
      result.push({
        id: locId,
        code: loc.location_code || loc.code || `Loc #${locId}`,
        quantity: loc.quantity ?? 0,
        purpose: loc.purpose || 'WAREHOUSE'
      })
    }
  }

  // 2. Sertakan juga master locations lain jika belum ada dalam list
  const masterLocs = props.locations || []
  for (const loc of masterLocs) {
    const locId = Number(loc.id || loc.location_id)
    if (locId && !seenIds.has(locId)) {
      seenIds.add(locId)
      result.push({
        id: locId,
        code: loc.code || loc.location_code || `Loc #${locId}`,
        quantity: 0,
        purpose: loc.purpose || 'WAREHOUSE'
      })
    }
  }

  return result
})

const selectedLocationCode = computed<string>(() => {
  const match = availableLocations.value.find(loc => loc.id === selectedLocationId.value)
  return match?.code || ''
})

// Auto select lokasi pertama saat modal dibuka atau saat product berubah
watch(
  [() => props.show, () => props.product, () => props.initialLocationId],
  ([isOpen, product, initialLocId]) => {
    closeContextMenu()
    if (isOpen && product) {
      activeTab.value = 'config'
      if (initialLocId) {
        selectedLocationId.value = Number(initialLocId)
      } else if (availableLocations.value.length > 0) {
        selectedLocationId.value = Number(availableLocations.value[0].id)
      } else {
        selectedLocationId.value = null
      }
      loadDataForSelectedLocation()
    } else if (!isOpen) {
      resetForm()
      selectedLocationId.value = null
    }
  },
  { immediate: true }
)

watch(selectedLocationId, newLocId => {
  closeContextMenu()
  if (props.show && props.product && newLocId) {
    loadDataForSelectedLocation()
  }
})

async function loadDataForSelectedLocation() {
  if (!props.product?.id || !selectedLocationId.value) return
  await Promise.all([
    fetchSlots(Number(props.product.id), Number(selectedLocationId.value)),
    fetchLogs(Number(props.product.id), Number(selectedLocationId.value), 1)
  ])
}

async function handleAddSlot() {
  if (!props.product?.id) {
    toast(t('wms.slotting.product_not_found'), 'warning')
    return
  }
  if (!selectedLocationId.value) {
    toast(t('wms.slotting.select_location_first'), 'warning')
    return
  }
  if (!form.room.trim() || !form.rack.trim()) {
    toast(t('wms.slotting.room_rack_required'), 'warning')
    return
  }
  const success = await addSlot(Number(props.product.id), Number(selectedLocationId.value))
  if (success) {
    emit('saved', {
      productId: Number(props.product.id),
      locationId: Number(selectedLocationId.value)
    })
  }
}

async function handleDeleteSlot(slotId: number) {
  if (!props.product?.id || !selectedLocationId.value) return
  const success = await removeSlot(Number(props.product.id), Number(selectedLocationId.value), Number(slotId))
  if (success) {
    emit('saved', {
      productId: Number(props.product.id),
      locationId: Number(selectedLocationId.value)
    })
  }
}

async function handleSetPrimary(slotId: number) {
  if (!props.product?.id || !selectedLocationId.value) return
  const success = await setPrimary(Number(props.product.id), Number(selectedLocationId.value), Number(slotId))
  if (success) {
    emit('saved', {
      productId: Number(props.product.id),
      locationId: Number(selectedLocationId.value)
    })
  }
}

function handleTabChange(tab: 'config' | 'history') {
  closeContextMenu()
  activeTab.value = tab
  if (tab === 'history' && props.product?.id && selectedLocationId.value) {
    fetchLogs(Number(props.product.id), Number(selectedLocationId.value), 1)
  }
}

function getActionBadge(action: string) {
  switch (action) {
    case 'INITIAL_ASSIGN':
      return { label: t('wms.slotting.action.initial_assign'), bg: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' }
    case 'ADDED':
      return { label: t('wms.slotting.action.added'), bg: 'bg-teal-500/10 text-teal-400 border-teal-500/20' }
    case 'MOVED':
      return { label: t('wms.slotting.action.moved'), bg: 'bg-sky-500/10 text-sky-400 border-sky-500/20' }
    case 'REMOVED':
      return { label: t('wms.slotting.action.removed'), bg: 'bg-rose-500/10 text-rose-400 border-rose-500/20' }
    case 'CLEARED':
      return { label: t('wms.slotting.action.cleared'), bg: 'bg-rose-500/10 text-rose-400 border-rose-500/20' }
    default:
      return { label: action, bg: 'bg-secondary/20 text-text/70 border-secondary/40' }
  }
}

const openSlotMenu = (event: MouseEvent, slot: ProductLocationSlot): void => {
  openContextMenu(event, { kind: 'slot', slot })
}

const openLogMenu = (event: MouseEvent, log: ProductLocationSlotLog): void => {
  openContextMenu(event, { kind: 'log', log })
}

const contextMenuTitle = computed<string>(() => {
  const row = contextMenu.value.row
  if (!row) return ''
  if (row.kind === 'slot') return row.slot.formatted_coordinate
  return getActionBadge(row.log.action).label
})

const contextMenuOptions = computed<ContextMenuOption[]>(() => {
  const row = contextMenu.value.row
  if (!row) return []

  if (row.kind === 'slot') {
    const options: ContextMenuOption[] = [
      {
        action: 'copy_slot_coordinate',
        label: t('common.a11y.copy_value', { value: row.slot.formatted_coordinate }),
        icon: 'fa-solid fa-copy'
      }
    ]
    if (!row.slot.is_primary) {
      options.push({
        action: 'set_primary',
        label: t('wms.slotting.set_primary'),
        icon: 'fa-solid fa-star'
      })
    }
    options.push({ divider: true })
    options.push({
      action: 'delete_slot',
      label: t('wms.slotting.delete_rack_title'),
      icon: 'fa-solid fa-trash',
      danger: true
    })
    return options
  }

  const options: ContextMenuOption[] = []
  const coord = row.log.to_coordinate || row.log.from_coordinate
  if (coord) {
    options.push({
      action: 'copy_log_coordinate',
      label: t('common.a11y.copy_value', { value: coord }),
      icon: 'fa-solid fa-copy'
    })
  }
  if (row.log.user_name) {
    options.push({
      action: 'copy_log_actor',
      label: t('common.a11y.copy_value', { value: row.log.user_name }),
      icon: 'fa-solid fa-user'
    })
  }
  if (row.log.notes) {
    options.push({
      action: 'copy_log_notes',
      label: t('common.a11y.copy_value', { value: t('common.label.notes') }),
      icon: 'fa-solid fa-note-sticky'
    })
  }
  return options
})

const handleContextMenuSelect = (action: string | undefined): void => {
  const row = contextMenu.value.row
  if (!row || !action) return

  if (row.kind === 'slot') {
    if (action === 'copy_slot_coordinate') {
      copyToClipboard(row.slot.formatted_coordinate, t('wms.slotting.rack'))
    } else if (action === 'set_primary') {
      handleSetPrimary(row.slot.id)
    } else if (action === 'delete_slot') {
      handleDeleteSlot(row.slot.id)
    }
    return
  }

  if (action === 'copy_log_coordinate') {
    const coord = row.log.to_coordinate || row.log.from_coordinate
    if (coord) copyToClipboard(coord, t('wms.slotting.rack'))
  } else if (action === 'copy_log_actor' && row.log.user_name) {
    copyToClipboard(row.log.user_name, t('wms.history.th_by'))
  } else if (action === 'copy_log_notes' && row.log.notes) {
    copyToClipboard(row.log.notes, t('common.label.notes'))
  }
}
</script>

<template>
  <BaseModal :show="show" @close="emit('close')" max-width="max-w-2xl" :title="t('wms.slotting.modal_title')">
    <div v-if="product" class="space-y-4">
      <!-- Product Header Bar -->
      <div class="flex items-start justify-between gap-4 p-3 bg-secondary/10 rounded-xl border border-secondary/20">
        <div class="space-y-1 min-w-0">
          <div class="flex items-center gap-2">
            <span class="font-mono text-xs px-2 py-0.5 rounded bg-primary/10 text-primary font-semibold border border-primary/20">
              {{ product.sku }}
            </span>
            <span v-if="product.category_name" class="text-xs text-text/50">
              {{ product.category_name }}
            </span>
          </div>
          <h4 class="font-bold text-text text-base leading-snug truncate" :title="product.name">
            {{ product.name }}
          </h4>
        </div>

        <!-- Location Dropdown Selector -->
        <div class="shrink-0 text-right">
          <label class="block text-[11px] font-semibold text-text/60 uppercase tracking-wider mb-1">
            {{ t('common.label.select_location') }}
          </label>
          <select
            v-model.number="selectedLocationId"
            class="px-3 py-1.5 bg-background border border-secondary/40 rounded-lg text-xs font-mono font-medium text-text focus:outline-none focus:border-primary transition-colors cursor-pointer"
          >
            <option v-if="availableLocations.length === 0" :value="null" disabled>
              {{ t('common.placeholder.select_location') }}
            </option>
            <option v-for="loc in availableLocations" :key="loc.id" :value="loc.id">
              {{ loc.code }} ({{ t('common.label.stock') }}: {{ loc.quantity ?? 0 }})
            </option>
          </select>
        </div>
      </div>

      <!-- Navigation Tabs -->
      <div class="flex border-b border-secondary/20 gap-2">
        <button
          type="button"
          @click="handleTabChange('config')"
          class="pb-2.5 px-3 text-sm font-semibold transition-all relative flex items-center gap-2"
          :class="activeTab === 'config' ? 'text-primary border-b-2 border-primary' : 'text-text/60 hover:text-text'"
        >
          <font-awesome-icon icon="fa-solid fa-boxes-stacked" />
          <span>{{ t('wms.slotting.tabs.racks') }} ({{ slots.length }})</span>
        </button>

        <button
          type="button"
          @click="handleTabChange('history')"
          class="pb-2.5 px-3 text-sm font-semibold transition-all relative flex items-center gap-2"
          :class="activeTab === 'history' ? 'text-primary border-b-2 border-primary' : 'text-text/60 hover:text-text'"
        >
          <font-awesome-icon icon="fa-solid fa-clock-rotate-left" />
          <span>{{ t('wms.slotting.tabs.history') }}</span>
          <span
            v-if="logs.length > 0"
            class="ml-1 text-[10px] px-1.5 py-0.2 rounded-full bg-secondary/30 text-text/70 font-mono"
          >
            {{ logs.length }}
          </span>
        </button>
      </div>

      <!-- TAB 1: DAFTAR RAK & FORM TAMBAH -->
      <div v-if="activeTab === 'config'" class="space-y-4">
        <!-- Active Racks List -->
        <div class="space-y-2">
          <div class="flex items-center justify-between text-xs font-semibold text-text/70">
            <span>{{ t('wms.slotting.registered_racks') }}</span>
            <span class="text-[11px] text-text/50 font-normal">{{ t('wms.slotting.priority_hint') }}</span>
          </div>

          <div v-if="loading" class="p-4 text-center text-xs text-text/50 italic bg-secondary/5 rounded-xl border border-secondary/15">
            {{ t('wms.slotting.loading_racks') }}
          </div>

          <div v-else-if="slots.length === 0" class="p-4 text-center text-xs text-text/50 italic bg-secondary/5 rounded-xl border border-secondary/15">
            {{ t('wms.slotting.empty_racks') }}
          </div>

          <div v-else class="space-y-2 max-h-[180px] overflow-y-auto pr-1 custom-scrollbar">
            <div
              v-for="s in slots"
              :key="s.id"
              data-testid="slotting-slot-row"
              @contextmenu.prevent.stop="openSlotMenu($event, s)"
              class="p-2.5 rounded-xl border flex items-center justify-between transition-colors"
              :class="s.is_primary ? 'bg-primary/5 border-primary/30' : 'bg-secondary/10 border-secondary/20'"
            >
              <div class="flex items-center gap-2.5 min-w-0">
                <div
                  class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-xs"
                  :class="s.is_primary ? 'bg-primary/20 text-primary' : 'bg-secondary/20 text-text/50'"
                >
                  <font-awesome-icon :icon="s.is_primary ? 'fa-solid fa-star' : 'fa-solid fa-layer-group'" />
                </div>
                <div class="truncate">
                  <div class="font-mono font-bold text-xs text-text flex items-center gap-2">
                    <span>{{ s.formatted_coordinate }}</span>
                    <span
                      class="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase tracking-wider border"
                      :class="s.is_primary ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-secondary/30 text-text/60 border-secondary/40'"
                    >
                      {{ s.is_primary ? t('common.label.primary') : t('wms.slotting.buffer') }}
                    </span>
                  </div>
                </div>
              </div>

              <!-- Actions per slot -->
              <div class="flex items-center gap-2 shrink-0">
                <button
                  v-if="!s.is_primary"
                  type="button"
                  @click="handleSetPrimary(s.id)"
                  class="px-2 py-1 text-[11px] rounded bg-secondary/20 hover:bg-primary/10 text-text/70 hover:text-primary transition-colors flex items-center gap-1 font-medium"
                  :title="t('wms.slotting.set_primary_title')"
                >
                  <font-awesome-icon icon="fa-solid fa-star" class="text-[10px]" />
                  <span>{{ t('wms.slotting.set_primary') }}</span>
                </button>

                <button
                  type="button"
                  @click="handleDeleteSlot(s.id)"
                  class="w-7 h-7 rounded hover:bg-rose-500/10 text-text/40 hover:text-rose-400 transition-colors flex items-center justify-center text-xs"
                  :title="t('wms.slotting.delete_rack_title')"
                >
                  <font-awesome-icon icon="fa-solid fa-trash" />
                </button>

                <button
                  type="button"
                  data-testid="slotting-slot-menu-btn"
                  @click.stop="openSlotMenu($event, s)"
                  :aria-label="t('common.label.actions')"
                  class="w-7 h-7 rounded hover:bg-secondary/30 text-text/50 hover:text-text transition-colors flex items-center justify-center text-xs"
                >
                  <font-awesome-icon icon="fa-solid fa-ellipsis-vertical" />
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Add Rack Form Card -->
        <div class="p-3.5 bg-secondary/10 rounded-xl border border-secondary/25 space-y-3">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold text-text uppercase tracking-wider flex items-center gap-1.5">
              <font-awesome-icon icon="fa-solid fa-plus" class="text-primary text-[10px]" />
              <span>{{ t('wms.slotting.add_new_rack') }}</span>
              <ContextualHelpTip metric-id="slotting_coordinate_rule" />
            </span>
            <!-- Live Preview -->
            <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-primary/10 text-primary border border-primary/20 rounded font-mono font-bold text-[11px]">
              <font-awesome-icon icon="fa-solid fa-layer-group" class="text-[10px]" />
              <span>{{ previewCoordinate }}</span>
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <!-- Ruang -->
            <div>
              <label class="block text-[11px] font-semibold text-text/80 mb-1">
                {{ t('wms.slotting.room') }} <span class="text-rose-500">*</span>
              </label>
              <input
                v-model="form.room"
                type="text"
                :placeholder="t('wms.slotting.room_placeholder')"
                @keydown.enter="handleAddSlot"
                class="w-full px-2.5 py-1.5 bg-background border border-secondary/40 rounded-lg text-xs text-text font-mono uppercase focus:outline-none focus:border-primary transition-colors"
              />
            </div>

            <!-- Rak -->
            <div>
              <label class="block text-[11px] font-semibold text-text/80 mb-1">
                {{ t('wms.slotting.rack') }} <span class="text-rose-500">*</span>
              </label>
              <input
                v-model="form.rack"
                type="text"
                :placeholder="t('wms.slotting.rack_placeholder')"
                @keydown.enter="handleAddSlot"
                class="w-full px-2.5 py-1.5 bg-background border border-secondary/40 rounded-lg text-xs text-text font-mono uppercase focus:outline-none focus:border-primary transition-colors"
              />
            </div>

            <!-- Tingkat / Ambalan -->
            <div>
              <label class="block text-[11px] font-semibold text-text/80 mb-1">
                {{ t('wms.slotting.tier') }} <span class="text-text/40 text-[10px]">({{ t('common.optional') }})</span>
              </label>
              <input
                v-model="form.tier"
                type="text"
                :placeholder="t('wms.slotting.tier_placeholder')"
                @keydown.enter="handleAddSlot"
                class="w-full px-2.5 py-1.5 bg-background border border-secondary/40 rounded-lg text-xs text-text font-mono uppercase focus:outline-none focus:border-primary transition-colors"
              />
            </div>
          </div>

          <!-- Notes & Primary Checkbox -->
          <div class="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-2 items-center">
            <input
              v-model="form.notes"
              type="text"
              :placeholder="t('wms.slotting.notes_placeholder')"
              @keydown.enter="handleAddSlot"
              class="w-full px-2.5 py-1.5 bg-background border border-secondary/40 rounded-lg text-xs text-text focus:outline-none focus:border-primary transition-colors"
            />

            <label class="flex items-center gap-2 cursor-pointer text-xs text-text/80 font-medium select-none">
              <input
                v-model="form.is_primary"
                type="checkbox"
                class="rounded border-secondary/40 text-primary focus:ring-primary w-4 h-4 cursor-pointer"
              />
              <span>{{ t('wms.slotting.set_as_primary') }}</span>
            </label>
          </div>

          <div class="flex justify-end pt-1">
            <button
              type="button"
              @click="handleAddSlot"
              :disabled="submitting"
              class="px-3.5 py-1.5 bg-primary hover:bg-primary-dark disabled:opacity-50 text-secondary rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all shadow"
            >
              <font-awesome-icon v-if="submitting" icon="fa-solid fa-spinner" spin />
              <span>{{ submitting ? t('common.status.saving') : t('wms.slotting.btn_add_rack') }}</span>
            </button>
          </div>
        </div>
      </div>

      <!-- TAB 2: RIWAYAT PERPINDAHAN LOGS -->
      <div v-else-if="activeTab === 'history'" class="space-y-3 min-h-[200px]">
        <div v-if="loadingLogs" class="py-12 text-center text-text/50 space-y-2">
          <font-awesome-icon icon="fa-solid fa-spinner" spin class="text-2xl text-primary" />
          <p class="text-xs">{{ t('wms.slotting.loading_history') }}</p>
        </div>

        <div v-else-if="logs.length === 0" class="py-12 text-center text-text/50 space-y-2">
          <font-awesome-icon icon="fa-solid fa-clock-rotate-left" class="text-3xl text-secondary/40" />
          <p class="text-xs">{{ t('wms.slotting.empty_history') }}</p>
        </div>

        <div v-else class="space-y-2 max-h-[350px] overflow-y-auto pr-1 custom-scrollbar">
          <div
            v-for="log in logs"
            :key="log.id"
            data-testid="slotting-log-row"
            @contextmenu.prevent.stop="openLogMenu($event, log)"
            class="p-3 bg-secondary/10 rounded-xl border border-secondary/20 hover:border-secondary/40 transition-colors space-y-2"
          >
            <!-- Log Header: Badge & Date -->
            <div class="flex items-center justify-between gap-2 text-xs">
              <span
                class="px-2 py-0.5 rounded text-[11px] font-bold border"
                :class="getActionBadge(log.action).bg"
              >
                {{ getActionBadge(log.action).label }}
              </span>
              <div class="flex items-center gap-2">
                <span class="text-[11px] text-text/50 font-mono">
                  {{ dt(log.created_at) || '-' }}
                </span>
                <button
                  type="button"
                  data-testid="slotting-log-menu-btn"
                  @click.stop="openLogMenu($event, log)"
                  :aria-label="t('common.label.actions')"
                  class="w-6 h-6 rounded hover:bg-secondary/30 text-text/50 hover:text-text transition-colors flex items-center justify-center text-xs"
                >
                  <font-awesome-icon icon="fa-solid fa-ellipsis-vertical" />
                </button>
              </div>
            </div>

            <!-- Coordinate Transition -->
            <div class="flex items-center gap-2 text-xs font-mono">
              <span
                v-if="log.from_coordinate"
                class="px-2 py-0.5 rounded bg-secondary/20 text-text/70 line-through"
              >
                {{ log.from_coordinate }}
              </span>
              <span v-else class="text-text/40 italic text-[11px]">({{ t('wms.slotting.no_prior_rack') }})</span>

              <font-awesome-icon icon="fa-solid fa-arrow-right" class="text-[10px] text-text/40" />

              <span
                v-if="log.to_coordinate"
                class="px-2 py-0.5 rounded bg-primary/10 text-primary font-bold border border-primary/20"
              >
                {{ log.to_coordinate }}
              </span>
              <span v-else class="text-rose-400 italic text-[11px]">({{ t('wms.slotting.cleared_rack') }})</span>
            </div>

            <!-- Operator & Notes -->
            <div class="flex items-center justify-between text-[11px] text-text/50 pt-1 border-t border-secondary/10">
              <span class="flex items-center gap-1.5">
                <font-awesome-icon icon="fa-solid fa-user" class="text-[10px]" />
                <span>{{ log.user_name || `User #${log.user_id || 'System'}` }}</span>
              </span>
              <span v-if="log.notes" class="italic truncate max-w-[280px]" :title="log.notes">
                "{{ log.notes }}"
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal Footer -->
    <template #footer>
      <div class="flex items-center justify-end gap-2 w-full">
        <button
          type="button"
          @click="emit('close')"
          class="px-4 py-2 bg-secondary/20 hover:bg-secondary/30 text-text/80 rounded-lg text-sm font-medium transition-colors"
        >
          {{ t('common.btn.done') }}
        </button>
      </div>
    </template>

    <BaseContextMenu
      :visible="contextMenu.visible"
      :x="contextMenu.x"
      :y="contextMenu.y"
      :title="contextMenuTitle"
      :options="contextMenuOptions"
      boundary="modal"
      @action="handleContextMenuSelect"
      @close="closeContextMenu"
    >
      <template #header>
        <div v-if="contextMenu.row?.kind === 'slot'" class="flex items-center gap-2.5 min-w-0">
          <div
            class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-xs"
            :class="contextMenu.row.slot.is_primary ? 'bg-primary/20 text-primary' : 'bg-secondary/30 text-text/60'"
          >
            <font-awesome-icon :icon="contextMenu.row.slot.is_primary ? 'fa-solid fa-star' : 'fa-solid fa-layer-group'" />
          </div>
          <div class="min-w-0 flex-1">
            <div class="font-mono font-bold text-xs text-text truncate">
              {{ contextMenu.row.slot.formatted_coordinate }}
            </div>
            <div class="text-[11px] text-text/60 truncate">
              {{ selectedLocationCode || (contextMenu.row.slot.is_primary ? t('common.label.primary') : t('wms.slotting.buffer')) }}
            </div>
          </div>
        </div>
        <div v-else-if="contextMenu.row?.kind === 'log'" class="min-w-0">
          <div class="text-xs font-bold text-text truncate">
            {{ getActionBadge(contextMenu.row.log.action).label }}
          </div>
          <div class="text-[11px] font-mono text-text/60 truncate">
            {{ contextMenu.row.log.to_coordinate || contextMenu.row.log.from_coordinate || dt(contextMenu.row.log.created_at) || '-' }}
          </div>
        </div>
      </template>
    </BaseContextMenu>
  </BaseModal>
</template>
