<script setup>
import { onMounted, ref, computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useMagicKeys } from '@vueuse/core'
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import BaseSelect from '@/core/presentation/components/ui/BaseSelect.vue'
import FilterBar from '@/core/presentation/components/ui/FilterBar.vue'
import FilterToggle from '@/core/presentation/components/ui/FilterToggle.vue'
import BasePagination from '@/core/presentation/components/ui/BasePagination.vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'
import { useReturnManager } from '@/modules/wms/application/useReturnManager'
import { useI18n } from '@/core/presentation/composables/useI18n'

const router = useRouter()
const { t, dt } = useI18n()

// Logic dari Composable
const {
  activeTab,
  locations,
  isLoading,
  searchQuery,
  filterState,
  pagination,
  items,
  showProcessModal,
  processForm,
  fetchData,
  openProcessModal,
  submitProcess,
  changePage,
  changeLimit
} = useReturnManager()

const showFilters = ref(false)

// --- WATCHER: SET DEFAULT LOCATIONS ---
watch(showProcessModal, isOpen => {
  if (isOpen && locations.value.length > 0) {
    // Default Good Condition -> 'A12 - 1'
    const defaultGood = locations.value.find(l => l.code === 'A12 - 1')
    if (defaultGood) {
      processForm.value.good.locationId = defaultGood.id
    }

    // Fixed Bad Condition -> 'SAKRUK' (Set ID secara background)
    const defaultBad = locations.value.find(l => l.code === 'SAKRUK')
    if (defaultBad) {
      processForm.value.bad.locationId = defaultBad.id
    }
  }
})

// --- COMPUTED HELPERS UNTUK VALIDASI UI ---
const remainingQty = computed(() => {
  if (!processForm.value.itemData) return 0
  const total = processForm.value.itemData.quantity
  const used = (parseInt(processForm.value.good.qty) || 0) + (parseInt(processForm.value.bad.qty) || 0)
  return total - used
})

const isOverLimit = computed(() => remainingQty.value < 0)

const tabList = computed(() => [
  { label: t('wms.return.tab_pending'), value: 'pending' },
  { label: t('wms.return.tab_history'), value: 'history' }
])

const sourceOptions = [
  { id: 'tokopedia', label: 'Tokopedia' },
  { id: 'shopee', label: 'Shopee' },
  { id: 'manual', label: 'Manual' }
]

const returnFilters = computed(() => {
  const baseFilters = [
    {
      type: 'daterange',
      keyStart: 'startDate',
      keyEnd: 'endDate',
      label: t('common.label.date')
    },
    {
      type: 'triselect',
      key: 'source',
      label: t('wms.return.source'),
      placeholder: t('common.filter.all_sources'),
      options: sourceOptions,
      trackBy: 'id',
      optionLabel: 'label'
    },
    {
      type: 'segmented',
      key: 'sortOrder',
      label: t('common.filter.order'),
      options: [
        { value: 'desc', label: t('common.filter.newest'), icon: 'fa-solid fa-arrow-down-9-1' },
        { value: 'asc', label: t('common.filter.oldest'), icon: 'fa-solid fa-arrow-down-1-9' }
      ]
    }
  ]

  if (activeTab.value === 'history') {
    baseFilters.push({
      type: 'segmented',
      key: 'condition',
      label: t('common.filter.condition'),
      options: [
        { value: '', label: t('common.filter.all'), icon: 'fa-solid fa-list' },
        { value: 'GOOD', label: t('wms.manual_return.condition_good'), icon: 'fa-solid fa-thumbs-up' },
        { value: 'BAD', label: t('wms.manual_return.condition_bad'), icon: 'fa-solid fa-thumbs-down' }
      ]
    })

    baseFilters.push({
      type: 'select',
      key: 'locationId',
      label: t('wms.return.location_info'),
      placeholder: t('common.label.all_locations'),
      options: [{ value: '', label: t('common.label.all_locations') }, ...locations.value.map(l => ({ value: l.id, label: l.code }))],
      searchable: true,
      clearValue: ''
    })
  }

  return baseFilters
})

function handleClearFilters() {
  filterState.startDate = ''
  filterState.endDate = ''
  filterState.source = { include: [], exclude: [] }
  filterState.condition = ''
  filterState.locationId = ''
  filterState.sortOrder = 'desc'
}

function goToManualPage() {
  router.push({ name: 'ManualReturn' })
}

const getSourceClass = source => {
  const s = (source || '').toLowerCase()
  if (s.includes('tokopedia')) return 'bg-success/10 text-success-ink border-success/20'
  if (s.includes('shopee')) return 'bg-warning/10 text-warning-ink border-warning/20'
  if (s === 'manual') return 'bg-primary/10 text-primary border-primary/20'
  if (s === 'system') return 'bg-accent/10 text-accent border-accent/20'
  return 'bg-secondary/10 text-text/60 border-secondary/20'
}

onMounted(() => {
  fetchData()
})

// --- LOCAL HOTKEYS ---
const { Alt_S, Slash } = useMagicKeys()
const searchInputRef = ref(null)

watch(Alt_S, pressed => {
  if (pressed && showProcessModal.value) {
    if (!isOverLimit.value && !isLoading.value && (processForm.value.good.qty > 0 || processForm.value.bad.qty > 0)) {
      submitProcess()
    }
  }
})

watch(Slash, pressed => {
  if (pressed) {
    const active = document.activeElement?.tagName
    if (active !== 'INPUT' && active !== 'TEXTAREA') {
      searchInputRef.value?.focus()
    }
  }
})
</script>

<template>
  <div class="flex flex-col flex-1 min-h-0 text-text">
    <SurfaceCard variant="table" fill-height overflow="visible" toolbar-class="space-y-3 z-20" body-class="flex flex-col flex-1 min-h-0">
      <template #toolbar>
        <!-- Top Controls: Tabs, Search, Actions -->
        <div class="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-3">
          <!-- Tabs (Left) -->
          <div role="tablist" class="flex gap-2 w-full xl:w-auto overflow-x-auto pb-1 xl:pb-0 shrink-0 custom-scrollbar">
            <BaseButton
              v-for="tab in tabList"
              :key="tab.value"
              size="md"
              :variant="activeTab === tab.value ? 'solid' : 'soft'"
              :tone="activeTab === tab.value ? 'primary' : 'neutral'"
              role="tab"
              :aria-selected="activeTab === tab.value"
              @click="activeTab = tab.value"
            >
              {{ tab.label }}
            </BaseButton>
          </div>

          <!-- Controls (Right) -->
          <div
            class="flex flex-col sm:flex-row items-center justify-between sm:justify-end gap-3 w-full xl:w-auto flex-wrap sm:flex-nowrap"
          >
            <div class="relative w-full sm:w-64 shrink-0">
              <font-awesome-icon icon="fa-solid fa-search" class="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                ref="searchInputRef"
                v-model="searchQuery"
                type="text"
                :placeholder="t('wms.return.search_placeholder')"
                class="w-full h-[42px] pl-9 pr-4 py-2 bg-surface border border-border rounded-lg text-sm focus:outline-none focus:border-primary transition-colors text-text placeholder:text-muted/75 shadow-sm"
              />
            </div>
            <FilterToggle v-model="showFilters" class="shrink-0" />
            <BaseButton
              size="md"
              variant="solid"
              tone="accent"
              icon="fa-solid fa-plus"
              class="w-full sm:w-auto shrink-0"
              @click="goToManualPage"
            >
              {{ t('wms.return.manual_return') }}
            </BaseButton>
          </div>
        </div>

        <!-- Filter Controls -->
        <div v-show="showFilters" class="animate-fade-in-down border-t border-border/70 pt-3">
          <FilterBar
            :filters="returnFilters"
            :modelValue="filterState"
            @update:modelValue="Object.assign(filterState, $event)"
            @clear="handleClearFilters"
          />
        </div>
      </template>

      <!-- Table Header -->
      <div
        class="hidden md:grid grid-cols-12 gap-4 px-6 py-3 bg-surface border-b border-border text-[11px] font-bold uppercase tracking-wider text-muted shrink-0"
      >
        <div class="md:col-span-3">{{ t('wms.return.invoice_ref') }}</div>
        <div :class="activeTab === 'pending' ? 'md:col-span-4' : 'md:col-span-2'">{{ t('common.label.product') }}</div>
        <div class="md:col-span-2 text-center">{{ t('common.label.qty') }}</div>
        <div class="md:col-span-2 text-center">{{ t('wms.return.source') }}</div>
        <div v-if="activeTab === 'history'" class="md:col-span-2">{{ t('wms.return.location_info') }}</div>
        <div class="md:col-span-1 text-right">
          {{ activeTab === 'pending' ? t('common.label.action') : t('common.label.status') }}
        </div>
      </div>

      <!-- Scrollable List Region -->
      <div class="flex-1 min-h-[260px] overflow-y-auto custom-scrollbar flex flex-col bg-surface">
        <!-- SKELETON LOADING STATE -->
        <div v-if="isLoading" class="divide-y divide-border/50 animate-pulse bg-surface">
          <div v-for="i in 5" :key="i" class="grid grid-cols-12 gap-4 px-6 py-4 items-start">
            <div class="col-span-12 md:col-span-3 space-y-2">
              <div class="h-4 bg-secondary/40 rounded w-24"></div>
              <div class="h-3 bg-secondary/25 rounded w-16"></div>
            </div>
            <div class="col-span-12 md:col-span-4 space-y-2">
              <div class="h-4 bg-secondary/40 rounded w-full"></div>
              <div class="h-3 bg-secondary/25 rounded w-2/3"></div>
            </div>
            <div class="col-span-6 md:col-span-2 flex md:justify-center">
              <div class="h-6 w-8 bg-secondary/40 rounded"></div>
            </div>
            <div class="col-span-6 md:col-span-2 flex md:justify-center">
              <div class="h-5 w-16 bg-secondary/25 rounded"></div>
            </div>
            <div class="col-span-12 md:col-span-1 flex md:justify-end mt-2 md:mt-0">
              <div class="h-6 w-16 bg-secondary/40 rounded"></div>
            </div>
          </div>
        </div>

        <!-- EMPTY STATE -->
        <div v-else-if="items.length === 0" class="flex-1 flex flex-col items-center justify-center p-12 text-muted">
          <div class="w-16 h-16 bg-secondary/25 rounded-full flex items-center justify-center mb-4">
            <font-awesome-icon icon="fa-solid fa-box-open" class="text-2xl opacity-70" />
          </div>
          <h3 class="text-sm font-bold text-text">{{ t('common.empty.no_data') }}</h3>
          <p class="text-xs mt-1 max-w-xs text-center">{{ t('wms.return.empty_hint') }}</p>
        </div>

        <!-- DATA LIST -->
        <div v-else class="divide-y divide-border/50 bg-surface flex-1">
          <transition-group name="list">
            <div
              v-for="(item, index) in items"
              :key="item.id || item.reference || item.original_invoice_id || index"
              class="grid grid-cols-12 gap-4 px-6 py-4 items-start hover:bg-primary/5 transition-colors group"
            >
            <div class="col-span-12 md:col-span-3">
              <div class="flex flex-col items-start gap-1.5">
                <span
                  class="font-mono font-bold text-primary bg-primary/10 px-2 py-0.5 rounded text-xs border border-primary/20 select-all"
                >
                  {{ item.reference || item.original_invoice_id }}
                </span>
                <div class="flex items-center gap-1.5 text-[10px] text-text/50">
                  <font-awesome-icon icon="fa-solid fa-clock" />
                  <span>{{ dt(item.date || item.created_at) || '-' }}</span>
                </div>
                <!-- Note badge (Only for Pending, History has its own column) -->
                <div
                  v-if="item.notes && activeTab === 'pending'"
                  class="text-[10px] text-text/60 italic bg-secondary/20 px-1.5 py-0.5 rounded border border-secondary/30 max-w-full truncate"
                  :title="item.notes"
                >
                  <font-awesome-icon icon="fa-solid fa-sticky-note" class="mr-1 opacity-50" />
                  {{ item.notes }}
                </div>
              </div>
            </div>
            <div :class="activeTab === 'pending' ? 'col-span-12 md:col-span-4' : 'col-span-12 md:col-span-2'">
              <div class="font-bold text-text text-sm mb-0.5">
                {{ item.sku || item.original_sku }}
              </div>
              <div class="text-xs text-text/60 line-clamp-2 leading-relaxed" :title="item.product_name">
                {{ item.product_name }}
              </div>
            </div>
            <div class="col-span-6 md:col-span-2 flex md:justify-center items-center gap-2 md:gap-0">
              <span class="md:hidden text-[10px] font-bold text-text/40 uppercase">Qty:</span>
              <span
                class="font-mono font-bold text-sm bg-secondary/10 text-text border border-secondary/20 px-2.5 py-1 rounded-md h-fit"
              >
                {{ item.quantity }}
              </span>
            </div>
            <div class="col-span-6 md:col-span-2 flex md:justify-center items-center gap-2 md:gap-0">
              <span class="md:hidden text-[10px] font-bold text-text/40 uppercase">Source:</span>
              <span
                :class="[
                  'px-2 py-1 rounded text-[10px] font-bold border capitalize',
                  getSourceClass(item.source || item.type || 'manual')
                ]"
              >
                {{ item.source || (item.type === 'MANUAL' ? 'Manual' : 'Marketplace') }}
              </span>
            </div>
            <div
              v-if="activeTab === 'history'"
              class="col-span-12 md:col-span-2 flex flex-col items-start gap-1 mt-2 md:mt-0"
            >
              <span class="md:hidden text-[10px] font-bold text-text/40 uppercase">{{ t('common.label.location') }}:</span>
              <div
                v-if="item.location_code"
                class="text-[10px] font-bold text-primary bg-primary/10 px-2 py-0.5 rounded border border-primary/20"
              >
                <font-awesome-icon icon="fa-solid fa-location-dot" class="mr-1" /> {{ item.location_code }}
              </div>
              <div v-else class="text-[10px] text-text/40 italic">-</div>

              <div
                v-if="item.notes"
                class="text-[10px] text-text/60 italic bg-secondary/20 px-1.5 py-0.5 rounded border border-secondary/30 max-w-full truncate"
                :title="item.notes"
              >
                <font-awesome-icon icon="fa-solid fa-sticky-note" class="mr-1 opacity-50" />
                {{ item.notes }}
              </div>
            </div>
            <div class="col-span-12 md:col-span-1 flex justify-end items-start mt-2 md:mt-0">
              <BaseButton
                v-if="activeTab === 'pending'"
                size="xs"
                variant="solid"
                tone="primary"
                icon="fa-solid fa-check"
                class="w-full md:w-auto"
                :title="t('wms.return.process_title')"
                @click="openProcessModal(item)"
              >
                {{ t('wms.return.btn_process') }}
              </BaseButton>
              <div v-else class="flex flex-col items-end gap-1 w-full md:w-auto">
                <span
                  v-if="item.condition === 'BAD'"
                  class="w-full md:w-auto justify-center inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border bg-danger/10 text-danger border-danger/20"
                >
                  <font-awesome-icon icon="fa-solid fa-thumbs-down" /> {{ t('wms.manual_return.condition_bad') }}
                </span>
                <span
                  v-else-if="item.condition === 'GOOD'"
                  class="w-full md:w-auto justify-center inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border bg-success/10 text-success-ink border-success/20"
                >
                  <font-awesome-icon icon="fa-solid fa-thumbs-up" /> {{ t('wms.manual_return.condition_good') }}
                </span>
                <span
                  v-else
                  class="w-full md:w-auto justify-center inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border bg-secondary/10 text-text/60 border-secondary/20"
                >
                  <font-awesome-icon icon="fa-solid fa-check-circle" /> {{ t('common.btn.done') }}
                </span>
              </div>
            </div>
          </div>
        </transition-group>
      </div>
      </div>

      <!-- PAGINATION COMPONENT -->
      <template #footer>
        <BasePagination :pagination="pagination" :docked="true" @changePage="changePage" @update:limit="changeLimit" />
      </template>
    </SurfaceCard>

    <!-- Modal Proses Split (Dual Condition) -->
    <Teleport to="body">
      <BaseModal :show="showProcessModal" @close="showProcessModal = false" :title="t('wms.return.modal_title')">
        <div class="space-y-5 text-text">
          <!-- Item Card Info -->
          <div class="bg-secondary/50 p-4 rounded-xl border border-secondary/20 flex gap-4">
            <div class="flex-1 overflow-hidden">
              <h4 class="font-bold text-sm truncate" :title="processForm.itemData?.product_name">
                {{ processForm.itemData?.product_name }}
              </h4>
              <div class="flex items-center justify-between mt-2 text-xs text-text/60">
                <span>
                  {{ processForm.itemData?.original_invoice_id }}
                </span>
                <!-- Indikator Sisa -->
                <div class="flex items-center gap-2">
                  <span
                    >{{ t('common.label.total') }}: <b>{{ processForm.itemData?.quantity }}</b></span
                  >
                  <span
                    class="px-2 py-0.5 rounded-full font-bold text-[10px] border"
                    :class="
                      isOverLimit
                        ? 'bg-danger text-on-danger border-danger'
                        : remainingQty === 0
                          ? 'bg-success text-on-success border-success'
                          : 'bg-warning/10 text-warning-ink border-warning'
                    "
                  >
                    {{ t('wms.return.remaining_label') }}: {{ remainingQty }}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <!-- PANEL KIRI: KONDISI BAGUS -->
            <div class="bg-success/5 border border-success/20 p-4 rounded-xl relative">
              <div
                class="absolute -top-2.5 left-3 px-2 bg-background text-[10px] font-bold text-success border border-success/20 rounded uppercase"
              >
                <font-awesome-icon icon="fa-solid fa-thumbs-up" class="mr-1" /> {{ t('wms.return.good_panel_title') }}
              </div>

              <div class="space-y-3 mt-2">
                <div>
                  <label class="label-input !text-success/70">{{ t('wms.return.good_qty_label') }}</label>
                  <input
                    v-model.number="processForm.good.qty"
                    type="number"
                    min="0"
                    class="input-field text-center font-bold font-mono !border-success/30 focus:!ring-success/20"
                    placeholder="0"
                  />
                </div>
                <div>
                  <label class="label-input !text-success/70">{{ t('wms.return.good_loc_label') }}</label>
                  <div class="relative">
                    <BaseSelect
                      v-model="processForm.good.locationId"
                      :options="locations"
                      label="code"
                      track-by="id"
                      emit-value
                      :placeholder="t('wms.return.select_floor_placeholder')"
                      :searchable="true"
                    />
                  </div>
                </div>
              </div>
            </div>

            <!-- PANEL KANAN: KONDISI RUSAK -->
            <div class="bg-danger/5 border border-danger/20 p-4 rounded-xl relative">
              <div
                class="absolute -top-2.5 left-3 px-2 bg-background text-[10px] font-bold text-danger border border-danger/20 rounded uppercase"
              >
                <font-awesome-icon icon="fa-solid fa-thumbs-down" class="mr-1" /> {{ t('wms.return.bad_panel_title') }}
              </div>

              <div class="space-y-3 mt-2">
                <div>
                  <label class="label-input !text-danger/70">{{ t('wms.return.bad_qty_label') }}</label>
                  <input
                    v-model.number="processForm.bad.qty"
                    type="number"
                    min="0"
                    class="input-field text-center font-bold font-mono !border-danger/30 focus:!ring-danger/20"
                    placeholder="0"
                  />
                </div>
                <div>
                  <label class="label-input !text-danger/70">{{ t('wms.return.bad_loc_label') }}</label>
                  <!-- TAMPILAN FIXED UNTUK SAKRUK -->
                  <div
                    class="input-field !bg-danger/5 !border-danger/30 text-danger font-bold flex items-center justify-between cursor-not-allowed select-none"
                  >
                    <span>SAKRUK</span>
                    <font-awesome-icon icon="fa-solid fa-lock" class="text-xs opacity-50" />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div>
            <label class="label-input">{{ t('wms.return.notes_label') }}</label>
            <textarea
              v-model="processForm.notes"
              rows="2"
              :placeholder="t('wms.return.notes_placeholder')"
              class="input-field resize-none"
            ></textarea>
          </div>

          <BaseButton
            size="lg"
            variant="solid"
            tone="primary"
            :block="true"
            :loading="isLoading"
            :loading-text="t('common.processing')"
            :disabled="isOverLimit || (processForm.good.qty === 0 && processForm.bad.qty === 0)"
            class="mt-2 group"
            @click="submitProcess"
          >
            <font-awesome-icon icon="fa-solid fa-save" aria-hidden="true" />
            <span>{{ t('wms.return.submit_process') }}</span>
            <kbd
              v-if="!isLoading"
              class="hidden md:inline-block ml-1 px-1.5 py-0.5 text-[10px] bg-on-primary/20 text-on-primary border border-on-primary/30 rounded font-mono shadow-sm group-hover:bg-on-primary/30 transition-colors"
              >Alt+S</kbd
            >
          </BaseButton>
        </div>
      </BaseModal>
    </Teleport>
  </div>
</template>

<style lang="postcss" scoped>
/* Utility */
.btn-primary {
  @apply bg-primary text-on-primary px-4 py-2 rounded-lg font-bold hover:bg-primary/90 transition-all;
}

.label-input {
  @apply text-[10px] font-bold uppercase text-text/50 block mb-1.5 tracking-wide;
}

.input-filter {
  @apply w-full px-3 py-2 text-xs rounded-lg bg-surface border border-border focus:bg-surface focus:border-primary/50 focus:ring-1 focus:ring-primary/20 outline-none transition-all text-text placeholder:text-muted/75;
}

.input-field {
  @apply w-full px-3 py-2 bg-surface border border-border rounded-lg outline-none focus:border-primary transition-colors text-sm text-text placeholder:text-muted/75 focus:ring-1 focus:ring-primary/20;
}

/* List Transitions */
.list-enter-active,
.list-leave-active {
  transition: all 0.3s ease;
}

.list-enter-from,
.list-leave-to {
  opacity: 0;
  transform: translateX(-10px);
}

.animate-fade-in {
  animation: fadeIn 0.4s ease-out forwards;
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(10px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>

