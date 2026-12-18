<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import BaseContextMenu, { type ContextMenuOption } from '@/core/presentation/components/ui/BaseContextMenu.vue'
import { useContextMenu } from '@/core/presentation/composables/useContextMenu'
import BasePagination from '@/core/presentation/components/ui/BasePagination.vue'
import { stockApi } from '@/modules/wms/infrastructure/stock.api'
import { useMasterDataStore } from '@/modules/master_data/application/masterData.store'
import { useClipboard } from '@/core/presentation/composables/useClipboard'
import { useMobile } from '@/core/presentation/composables/useMobile'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { usePagination } from '@/core/presentation/composables/usePagination'
import DateRangeFilter from '@/core/presentation/components/ui/DateRangeFilter.vue'

interface HistoryProduct {
  id: number | string
  name?: string
}

interface HistoryLocation {
  id: number | string
  code?: string
  name?: string
}

interface StockHistoryRow {
  id: number | string
  created_at?: string
  movement_type?: string
  quantity?: number
  from_location?: string | null
  to_location?: string | null
  user?: string | null
  notes?: string | null
}

type HistoryMenuTarget = {
  kind: 'movement'
  movement: StockHistoryRow
}

const { isMobile } = useMobile()
const { t, dt } = useI18n()
const { copyToClipboard } = useClipboard()
const { contextMenu, openContextMenu, closeContextMenu } = useContextMenu<HistoryMenuTarget>()

const props = withDefaults(
  defineProps<{
    show?: boolean
    product?: HistoryProduct | null
  }>(),
  {
    show: false,
    product: null
  }
)

const emit = defineEmits<{
  close: []
}>()

const history = ref<StockHistoryRow[]>([])
const totalHistory = ref(0)
const {
  currentPage,
  meta: paginationData,
  changePage
} = usePagination({
  totalItems: totalHistory,
  initialLimit: 10,
  onPageChange: () => loadHistory(currentPage.value)
})

const loading = ref(false)
const error = ref<string | null>(null)
const movementType = ref('all')
const startDate = ref('')
const endDate = ref('')
const locationId = ref<string | number>('all')
const userFilter = ref('')
const locations = ref<HistoryLocation[]>([])

onMounted(async () => {
  try {
    const masterData = useMasterDataStore()
    const loadedLocations = await masterData.getLocations()
    locations.value = Array.isArray(loadedLocations) ? (loadedLocations as HistoryLocation[]) : []
  } catch (err) {
    console.error('Gagal memuat lokasi:', err)
  }
})

const movementTypes = computed(() => [
  { label: t('common.filter.all_types'), value: 'all' },
  { label: t('common.label.inbound'), value: 'INBOUND' },
  { label: t('common.label.transfer'), value: 'TRANSFER' },
  { label: t('wms.history.type_transfer_multi'), value: 'TRANSFER_MULTI' },
  { label: t('wms.history.type_adjustment'), value: 'ADJUSTMENT' },
  { label: t('wms.history.type_opname'), value: 'OPNAME' },
  { label: t('wms.history.type_sales'), value: 'SALES' },
  { label: t('wms.history.type_return'), value: 'RETURN' }
])

async function loadHistory(page: number) {
  if (!props.product) return
  closeContextMenu()
  loading.value = true
  error.value = null
  try {
    const response = await stockApi.fetchStockHistory(
      props.product.id,
      page,
      movementType.value,
      startDate.value,
      endDate.value,
      locationId.value,
      userFilter.value
    )
    history.value = Array.isArray(response?.data) ? (response.data as StockHistoryRow[]) : []
    if (response?.pagination) {
      totalHistory.value = response.pagination.total
      currentPage.value = response.pagination.page
    }
  } catch {
    error.value = t('wms.history.load_error')
  } finally {
    loading.value = false
  }
}

let userDebounceTimer: ReturnType<typeof setTimeout> | null = null
watch(userFilter, () => {
  if (userDebounceTimer) clearTimeout(userDebounceTimer)
  userDebounceTimer = setTimeout(() => {
    loadHistory(1)
  }, 500)
})

onUnmounted(() => {
  if (userDebounceTimer) clearTimeout(userDebounceTimer)
})

watch([movementType, startDate, endDate, locationId], () => {
  loadHistory(1)
})

watch(
  () => props.show,
  newValue => {
    closeContextMenu()
    if (newValue) {
      loadHistory(1)
    }
  }
)

const findMatchingLocation = (item: StockHistoryRow): HistoryLocation | null => {
  const candidates = [item.to_location, item.from_location]
    .map(value => (value ? value.trim().toLowerCase() : ''))
    .filter(Boolean)
  if (candidates.length === 0) return null

  for (const candidate of candidates) {
    const found = locations.value.find(loc => {
      const code = loc.code?.trim().toLowerCase()
      const name = loc.name?.trim().toLowerCase()
      return code === candidate || name === candidate
    })
    if (found) return found
  }
  return null
}

const openMovementMenu = (event: MouseEvent, movement: StockHistoryRow): void => {
  openContextMenu(event, { kind: 'movement', movement })
}

const contextMenuTitle = computed<string>(() => {
  const movement = contextMenu.value.row?.movement
  if (!movement) return ''
  return `${movement.movement_type || '-'} (${movement.quantity ?? 0})`
})

const contextMenuOptions = computed<ContextMenuOption[]>(() => {
  const movement = contextMenu.value.row?.movement
  if (!movement) return []

  const options: ContextMenuOption[] = []
  if (movement.movement_type) {
    options.push({
      action: 'filter_type',
      label: t('wms.history.filter_by_type', { type: movement.movement_type }),
      icon: 'fa-solid fa-filter'
    })
  }

  const matchedLoc = findMatchingLocation(movement)
  if (matchedLoc) {
    options.push({
      action: 'filter_location',
      label: t('wms.history.filter_by_location', { location: matchedLoc.code || matchedLoc.name || String(matchedLoc.id) }),
      icon: 'fa-solid fa-location-dot'
    })
  }

  if (movement.user) {
    options.push({
      action: 'filter_user',
      label: t('wms.history.filter_by_user', { user: movement.user }),
      icon: 'fa-solid fa-user-tag'
    })
  }

  if ((movement.notes || movement.user) && options.length > 0) {
    options.push({ divider: true })
  }
  if (movement.notes) {
    options.push({
      action: 'copy_notes',
      label: t('common.a11y.copy_value', { value: t('common.label.notes') }),
      icon: 'fa-solid fa-copy'
    })
  }

  if (movement.user) {
    options.push({
      action: 'copy_user',
      label: t('common.a11y.copy_value', { value: movement.user }),
      icon: 'fa-solid fa-user'
    })
  }

  return options
})

const handleContextMenuSelect = (action: string | undefined): void => {
  const movement = contextMenu.value.row?.movement
  if (!movement || !action) return

  if (action === 'filter_type' && movement.movement_type) {
    movementType.value = movement.movement_type
  } else if (action === 'filter_location') {
    const matchedLoc = findMatchingLocation(movement)
    if (matchedLoc) {
      locationId.value = matchedLoc.id
    }
  } else if (action === 'filter_user' && movement.user) {
    userFilter.value = movement.user
  } else if (action === 'copy_notes' && movement.notes) {
    copyToClipboard(movement.notes, t('common.label.notes'))
  } else if (action === 'copy_user' && movement.user) {
    copyToClipboard(movement.user, t('wms.history.th_by'))
  }
}
</script>
<template>
  <BaseModal :show="show" @close="emit('close')" :title="t('wms.history.title', { name: product?.name })" maxWidth="max-w-4xl">
    <div
      class="px-4 py-3 grid gap-2 items-center border-b border-secondary/20 bg-background/50"
      :class="isMobile ? 'grid-cols-2' : 'grid-cols-4'"
    >
      <select
        v-model="movementType"
        class="w-full bg-background border border-secondary rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 transition-shadow"
      >
        <option v-for="type in movementTypes" :key="type.value" :value="type.value">
          {{ type.label }}
        </option>
      </select>
      <select
        v-model="locationId"
        class="w-full bg-background border border-secondary rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 transition-shadow"
      >
        <option value="all">{{ t('common.label.all_locations') }}</option>
        <option v-for="loc in locations" :key="loc.id" :value="loc.id">
          {{ loc.code || loc.name }}
        </option>
      </select>
      <input
        type="text"
        v-model="userFilter"
        :placeholder="t('common.placeholder.search_user')"
        class="w-full bg-background border border-secondary rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 transition-shadow"
      />
      <DateRangeFilter
        v-model:startDate="startDate"
        v-model:endDate="endDate"
        class="w-full"
        :align="isMobile ? 'left' : 'right'"
      />
    </div>
    <div class="max-h-[70vh] overflow-y-auto">
      <div v-if="loading" class="text-center p-8">{{ t('wms.history.loading') }}</div>
      <div v-else-if="error" class="text-center p-8 text-accent">{{ error }}</div>
      <div v-else-if="history.length === 0" class="text-center p-8 text-text/60">{{ t('wms.history.empty') }}</div>
      <table v-else class="text-sm" :class="isMobile ? 'w-full block' : 'min-w-full'">
        <thead class="bg-secondary/10 text-xs uppercase text-text/70" :class="isMobile ? 'hidden' : ''">
          <tr>
            <th class="p-2 text-left">{{ t('common.label.date') }}</th>
            <th class="p-2 text-left">{{ t('common.label.type') }}</th>
            <th class="p-2 text-center">{{ t('common.label.qty') }}</th>
            <th class="p-2 text-left">{{ t('common.time.from') }}</th>
            <th class="p-2 text-left">{{ t('wms.history.th_to') }}</th>
            <th class="p-2 text-left">{{ t('wms.history.th_by') }}</th>
            <th class="p-2 text-left">{{ t('common.label.notes') }}</th>
            <th class="p-2 w-10 text-right"><span class="sr-only">{{ t('common.label.actions') }}</span></th>
          </tr>
        </thead>
        <tbody :class="isMobile ? 'block' : 'divide-y divide-secondary/20'">
          <tr
            v-for="item in history"
            :key="item.id"
            data-testid="history-movement-row"
            @contextmenu.prevent.stop="openMovementMenu($event, item)"
            class="transition-colors"
            :class="
              isMobile
                ? 'block mb-3 p-3 bg-background/50 rounded-xl border border-secondary/20 shadow-sm'
                : 'hover:bg-primary/5'
            "
          >
            <td
              :class="
                isMobile
                  ? 'flex justify-between items-center py-1.5 border-b border-secondary/10'
                  : 'p-2 whitespace-nowrap'
              "
            >
              <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{ t('common.label.date') }}</span>
              <span>{{ dt(item.created_at) || '-' }}</span>
            </td>
            <td :class="isMobile ? 'flex justify-between items-center py-1.5 border-b border-secondary/10' : 'p-2'">
              <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{ t('common.label.type') }}</span>
              <span>{{ item.movement_type }}</span>
            </td>
            <td
              :class="
                isMobile
                  ? 'flex justify-between items-center py-1.5 border-b border-secondary/10'
                  : 'p-2 text-center font-bold'
              "
            >
              <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{ t('common.label.qty') }}</span>
              <span class="font-bold">{{ item.quantity }}</span>
            </td>
            <td
              :class="
                isMobile ? 'flex justify-between items-center py-1.5 border-b border-secondary/10' : 'p-2 font-mono'
              "
            >
              <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{ t('common.time.from') }}</span>
              <span class="font-mono">{{ item.from_location || '-' }}</span>
            </td>
            <td
              :class="
                isMobile ? 'flex justify-between items-center py-1.5 border-b border-secondary/10' : 'p-2 font-mono'
              "
            >
              <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{ t('wms.history.th_to') }}</span>
              <span class="font-mono">{{ item.to_location || '-' }}</span>
            </td>
            <td :class="isMobile ? 'flex justify-between items-center py-1.5 border-b border-secondary/10' : 'p-2'">
              <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{ t('wms.history.th_by') }}</span>
              <span>{{ item.user }}</span>
            </td>
            <td :class="isMobile ? 'flex justify-between items-center py-1.5 border-b border-secondary/10' : 'p-2 text-xs text-text/80'">
              <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{ t('common.label.notes') }}</span>
              <span class="text-xs text-text/80">{{ item.notes }}</span>
            </td>
            <td :class="isMobile ? 'flex justify-end pt-2' : 'p-2 text-right'">
              <button
                type="button"
                data-testid="history-row-menu-btn"
                @click.stop="openMovementMenu($event, item)"
                :aria-label="t('common.label.actions')"
                class="w-7 h-7 rounded hover:bg-secondary/30 text-text/50 hover:text-text transition-colors inline-flex items-center justify-center text-xs"
              >
                <font-awesome-icon icon="fa-solid fa-ellipsis-vertical" />
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <template v-if="paginationData.totalPages > 1 || totalHistory > 10" #footer>
      <div class="w-full">
        <BasePagination :pagination="paginationData" :show-limit-picker="false" @changePage="changePage" />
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
        <div v-if="contextMenu.row?.movement" class="min-w-0">
          <div class="flex items-center gap-2 text-xs font-bold text-text">
            <span class="truncate">{{ contextMenu.row.movement.movement_type || '-' }}</span>
            <span class="font-mono text-primary shrink-0">{{ contextMenu.row.movement.quantity ?? 0 }}</span>
          </div>
          <div class="text-[11px] text-text/60 truncate">
            {{ dt(contextMenu.row.movement.created_at) || '-' }}
            <template v-if="contextMenu.row.movement.user"> • {{ contextMenu.row.movement.user }}</template>
          </div>
        </div>
      </template>
    </BaseContextMenu>
  </BaseModal>
</template>
