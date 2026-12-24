<script setup>
import { ref, computed } from 'vue'
import { onClickOutside } from '@vueuse/core'
import { useFloating, offset, flip, shift, autoUpdate } from '@floating-ui/vue'
import BaseFilterPanel from '@/core/presentation/components/ui/BaseFilterPanel.vue'
import BaseSelect from '@/core/presentation/components/ui/BaseSelect.vue'
import SearchInput from '@/core/presentation/components/ui/SearchInput.vue'
import TriStateSelect from '@/core/presentation/components/ui/TriStateSelect.vue'
import SegmentedControl from '@/core/presentation/components/ui/SegmentedControl.vue'
import { useMobile } from '@/core/presentation/composables/useMobile'
import { useI18n } from '@/core/presentation/composables/useI18n'
import ContextualHelpTip from '@/core/presentation/components/ui/ContextualHelpTip.vue'

const { t } = useI18n()

defineProps({
  searchPlaceholder: { type: String, default: '' },
  searchTabs: { type: Array, default: () => [] },
  warehouseViews: { type: Array, default: () => [] },
  buildingFilterOptions: { type: Array, default: () => [] },
  floorFilterOptions: { type: Array, default: () => [] },
  categoryFilterOptions: { type: Array, default: () => [] },
  isAutoRefetching: Boolean,
  searchBy: String,
  searchValue: String,
  activeView: String,
  productTypeFilter: { type: String, default: 'all' },
  stockStatusFilter: { type: String, default: 'all' },
  slottingStatusFilter: { type: String, default: 'all' },
  selectedBuilding: { type: Object, default: () => ({ include: [], exclude: [] }) },
  selectedFloor: { type: Object, default: () => ({ include: [], exclude: [] }) },
  selectedCategory: { type: Object, default: () => ({ include: [], exclude: [] }) },
  mobileLayout: { type: String, default: 'card' },
  availableColumns: { type: Array, default: () => [] },
  visibleColumns: { type: Object, default: () => new Set() },
  viewMode: { type: String, default: 'infinite' }
})

const emit = defineEmits([
  'update:searchBy',
  'update:searchValue',
  'update:activeView',
  'update:stockStatusFilter',
  'update:slottingStatusFilter',
  'update:productTypeFilter',
  'update:selectedBuilding',
  'update:selectedFloor',
  'update:selectedCategory',
  'update:categoryFilterOptions',
  'update:mobileLayout',
  'update:viewMode',
  'search',
  'toggle-column',
  'toggle-refetch'
])

const { isMobile } = useMobile(1024)

const typeOptions = computed(() => [
  { value: 'all', label: t('common.filter.all_types'), icon: 'fa-solid fa-list' },
  { value: 'unit', label: t('wms.type.single'), icon: 'fa-solid fa-box' },
  { value: 'package', label: t('common.label.package'), icon: 'fa-solid fa-boxes-stacked' }
])

const stockOptions = computed(() => [
  { value: 'all', label: t('common.filter.all'), icon: 'fa-solid fa-list' },
  { value: 'nonzero', label: t('wms.stock.nonzero'), icon: 'fa-solid fa-boxes-stacked' },
  { value: 'positive', label: t('wms.stock.positive'), icon: 'fa-solid fa-arrow-trend-up' },
  { value: 'zero', label: t('wms.stock.zero'), icon: 'fa-solid fa-box-open' },
  { value: 'negative', label: t('wms.stock.negative'), icon: 'fa-solid fa-arrow-trend-down' }
])

const slottingOptions = computed(() => [
  { value: 'all', label: t('common.filter.all'), icon: 'fa-solid fa-list' },
  { value: 'unslotted', label: t('wms.stock.unslotted'), icon: 'fa-solid fa-exclamation-triangle' },
  { value: 'slotted', label: t('wms.stock.slotted'), icon: 'fa-solid fa-check' }
])

const viewModeOptions = computed(() => [
  { value: 'infinite', label: t('wms.control.scroll'), icon: 'fa-solid fa-angles-down' },
  { value: 'pagination', label: t('wms.control.page'), icon: 'fa-solid fa-pager' }
])

// Column Menu State
const isColumnMenuOpen = ref(false)

function toggleColumnMenu() {
  isColumnMenuOpen.value = !isColumnMenuOpen.value
}

function handleToggleColumn(colId) {
  emit('toggle-column', colId)
}

const buttonRef = ref(null)
const dropdownRef = ref(null)

const { floatingStyles, isPositioned: isColumnMenuPositioned } = useFloating(buttonRef, dropdownRef, {
  open: isColumnMenuOpen,
  placement: 'bottom-end',
  strategy: 'fixed',
  transform: false,
  middleware: [offset(8), flip(), shift({ padding: 10 })],
  whileElementsMounted: autoUpdate
})

onClickOutside(
  dropdownRef,
  event => {
    // Prevent closing if clicking the button itself
    if (buttonRef.value && buttonRef.value.contains(event.target)) return
    // Prevent closing if clicking inside teleported BaseSelect dropdown
    if (
      event.target &&
      event.target.closest &&
      (event.target.closest('.select-option') || event.target.closest('.custom-scrollbar'))
    )
      return
    isColumnMenuOpen.value = false
  },
  { ignore: [buttonRef] }
)
</script>

<template>
  <BaseFilterPanel class="z-30" :collapse-breakpoint="1024">
    <!-- Search Row -->
    <template #search>
      <SearchInput
        :model-value="searchValue"
        @update:modelValue="emit('update:searchValue', $event)"
        @search="emit('search', $event)"
        :search-by="searchBy"
        @update:searchBy="emit('update:searchBy', $event)"
        :search-by-options="searchTabs"
        :placeholder="searchPlaceholder || t('common.filter.search')"
        input-id="global-search-input"
        auto-focus
        class="flex-grow xl:w-[1vw]"
      />
    </template>

    <!-- Tabs Row -->
    <template #tabs>
      <div class="flex flex-col md:flex-row gap-2 w-full lg:w-auto items-center">
        <!-- View Tabs -->
        <SegmentedControl
          :model-value="activeView"
          @update:modelValue="emit('update:activeView', $event)"
          :options="warehouseViews.map(v => ({ value: v.value, label: v.label }))"
          class="w-full lg:w-[260px] shrink-0"
        />
      </div>
    </template>

    <!-- Actions & Filters (Inline Right) -->
    <template #actions>
      <div class="flex flex-wrap items-center justify-start lg:justify-end gap-2 w-full lg:w-auto">
        <!-- Filter Warehouse (Hanya tampil jika view gudang atau pajangan) -->
        <div v-if="['gudang', 'pajangan'].includes(activeView)" class="flex gap-2 w-full lg:w-auto shrink-0">
          <div v-if="activeView === 'gudang'" class="w-1/2 lg:w-auto lg:max-w-[160px]">
            <TriStateSelect
              :model-value="selectedBuilding"
              @update:modelValue="emit('update:selectedBuilding', $event)"
              :options="buildingFilterOptions"
              :placeholder="t('common.label.building')"
              :label-prefix="t('common.label.building')"
              label="label"
              track-by="value"
              class="w-full"
            />
          </div>

          <div class="lg:w-auto lg:max-w-[140px]" :class="activeView === 'gudang' ? 'w-1/2' : 'w-full'">
            <TriStateSelect
              :model-value="selectedFloor"
              @update:modelValue="emit('update:selectedFloor', $event)"
              :options="floorFilterOptions"
              :placeholder="t('common.label.floor')"
              :label-prefix="t('common.label.floor_abbr')"
              label="label"
              track-by="value"
              class="w-full"
            />
          </div>
        </div>

        <!-- Type Filter -->
        <div class="w-full lg:w-auto lg:max-w-[170px] shrink-0">
          <BaseSelect
            :model-value="productTypeFilter"
            @update:modelValue="emit('update:productTypeFilter', $event)"
            :options="typeOptions"
            class="h-[42px] w-full"
            :placeholder="t('wms.control.product_type')"
            :label-prefix="t('common.label.type')"
            prefer-placeholder
            label="label"
            track-by="value"
            :searchable="false"
            emit-value
          />
        </div>

        <!-- Status Stock -->
        <div class="w-full lg:w-auto lg:max-w-[190px] shrink-0">
          <BaseSelect
            :model-value="stockStatusFilter"
            @update:modelValue="emit('update:stockStatusFilter', $event)"
            :options="stockOptions"
            class="w-full h-[42px]"
            :class="[stockStatusFilter !== 'all' ? 'ring-1 ring-primary/50 rounded-lg' : '']"
            :placeholder="t('common.label.stock_status')"
            :label-prefix="t('common.label.stock')"
            prefer-placeholder
            label="label"
            track-by="value"
            :searchable="false"
            emit-value
          />
        </div>

        <!-- Category Filter -->
        <div class="w-full lg:w-auto lg:max-w-[200px] shrink-0">
          <TriStateSelect
            :model-value="selectedCategory"
            @update:modelValue="emit('update:selectedCategory', $event)"
            :options="categoryFilterOptions"
            :placeholder="t('common.label.category')"
            :label-prefix="t('common.label.category')"
            label="label"
            track-by="id"
            :searchable="true"
            class="w-full h-[42px]"
            :class="[
              selectedCategory?.include?.length > 0 || selectedCategory?.exclude?.length > 0
                ? 'bg-accent/5 border-accent text-accent'
                : 'bg-background border-secondary text-text/60 hover:text-text'
            ]"
          />
        </div>

        <div class="flex flex-wrap items-center justify-center lg:justify-start gap-2 w-full lg:w-auto">
          <!-- Mode Tampilan Group -->
          <div v-if="isMobile" class="flex flex-col gap-1 shrink-0 mt-auto mb-0.5 w-full lg:w-auto">
            <label class="block text-xs font-semibold text-text/60 text-center mb-1">{{ t('wms.control.display_mode') }}</label>
            <div class="flex items-center justify-center lg:justify-start gap-2 h-[36px] w-full">
              <!-- View Mode (Scroll / Page) -->
              <SegmentedControl
                :model-value="viewMode"
                @update:modelValue="emit('update:viewMode', $event)"
                :options="viewModeOptions"
                class="flex-1 !w-auto min-w-0"
              />

              <!-- Mobile Layout Switcher -->
              <SegmentedControl
                :model-value="mobileLayout"
                @update:modelValue="emit('update:mobileLayout', $event)"
                :options="[
                  { value: 'card', icon: 'fa-solid fa-grip-vertical' },
                  { value: 'compact', icon: 'fa-solid fa-list' }
                ]"
                class="shrink-0 !w-auto md:hidden"
              />
            </div>
          </div>

          <!-- Status Rak / Slotting Filter -->
          <div v-if="isMobile" class="flex flex-col gap-1 shrink-0 mt-auto mb-0.5 w-full">
            <label class="flex items-center justify-center gap-1 text-xs font-semibold text-text/60 mb-1">
              <span>{{ t('wms.control.slotting_status') }}</span>
              <ContextualHelpTip metric-id="wms_slotting_status" />
            </label>
            <SegmentedControl
              :model-value="slottingStatusFilter"
              @update:modelValue="emit('update:slottingStatusFilter', $event)"
              :options="slottingOptions"
              class="w-full"
              :class="[slottingStatusFilter !== 'all' ? 'ring-1 ring-primary/50 rounded-lg' : '']"
            />
          </div>

          <div class="flex flex-col gap-1 shrink-0 mt-auto mb-0.5 lg:my-0 mx-auto lg:mx-0">
            <!-- Column Visibility Selector -->
            <button
              ref="buttonRef"
              type="button"
              @click.stop="toggleColumnMenu"
              class="w-[36px] h-[36px] lg:w-[42px] lg:h-[42px] flex items-center justify-center rounded-lg border border-secondary/20 bg-background text-text/60 hover:text-primary transition-all shadow-sm shrink-0 relative cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              :class="{
                'bg-primary/10 text-primary border-primary': isColumnMenuOpen,
                'border-primary/50 text-primary': slottingStatusFilter !== 'all' && !isColumnMenuOpen
              }"
              :aria-label="t('wms.control.column_visibility')"
              :aria-expanded="isColumnMenuOpen"
              :title="t('wms.control.column_visibility')"
            >
              <font-awesome-icon v-if="!isMobile" icon="fa-solid fa-sliders" />
              <font-awesome-icon v-else icon="fa-solid fa-table-columns" />
              <span
                v-if="slottingStatusFilter !== 'all'"
                class="absolute -top-1 -right-1 w-2.5 h-2.5 bg-primary rounded-full ring-2 ring-background"
              />
            </button>
          </div>
        </div>
        <!-- Dropdown Menu -->
        <Teleport to="body">
          <div
            v-if="isColumnMenuOpen"
            ref="dropdownRef"
            class="fixed z-[9999] column-selector-group w-[220px]"
            :class="{ 'invisible pointer-events-none': !isColumnMenuPositioned }"
            :style="floatingStyles"
          >
            <div
              class="bg-background border border-secondary/20 rounded-lg shadow-xl p-2 w-full"
              :class="isColumnMenuPositioned ? 'animate-fade-in-down' : 'opacity-0'"
            >
              <div v-if="!isMobile" class="flex flex-col gap-1 mb-4">
                <span class="text-[10px] font-bold text-text/50 uppercase tracking-wide px-1 mb-1">{{ t('wms.control.display_mode') }}</span>
                <div class="flex items-center justify-center lg:justify-start gap-2 h-[36px]">
                  <!-- View Mode (Scroll / Page) -->
                  <SegmentedControl
                    :model-value="viewMode"
                    @update:modelValue="emit('update:viewMode', $event)"
                    :options="viewModeOptions"
                    class="shrink-0 min-w-[200px] !w-[200px]"
                  />
                </div>
              </div>

              <!-- Status Rak / Slotting (Desktop: BaseSelect) -->
              <div v-if="!isMobile" class="flex flex-col gap-1 mb-4">
                <span class="flex items-center gap-1 text-[10px] font-bold text-text/50 uppercase tracking-wide px-1 mb-1">
                  <span>{{ t('wms.control.slotting_status') }}</span>
                  <ContextualHelpTip metric-id="wms_slotting_status" />
                </span>
                <BaseSelect
                  :model-value="slottingStatusFilter"
                  @update:modelValue="emit('update:slottingStatusFilter', $event)"
                  :options="slottingOptions"
                  class="w-full h-[42px]"
                  :class="[slottingStatusFilter !== 'all' ? 'ring-1 ring-primary/50 rounded-lg' : '']"
                  :placeholder="t('wms.control.slotting_status')"
                  label="label"
                  track-by="value"
                  :searchable="false"
                  emit-value
                />
              </div>

              <div class="flex flex-col gap-1">
                <span class="text-[10px] font-bold text-text/50 uppercase tracking-wide px-1 mb-1">
                  {{ t('wms.control.column_visibility') }}
                </span>
                <button
                  v-for="col in availableColumns"
                  :key="col.id"
                  type="button"
                  role="menuitemcheckbox"
                  :aria-checked="visibleColumns.has(col.id)"
                  class="w-full flex items-center gap-2 px-2 py-1.5 text-left cursor-pointer hover:bg-secondary/10 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  @click.stop="handleToggleColumn(col.id)"
                >
                  <span
                    class="w-4 h-4 rounded border border-secondary flex items-center justify-center shrink-0"
                    :class="visibleColumns.has(col.id) ? 'bg-primary border-primary' : 'bg-transparent'"
                  >
                    <font-awesome-icon
                      v-if="visibleColumns.has(col.id)"
                      icon="fa-solid fa-check"
                      class="text-on-primary text-[10px]"
                    />
                  </span>
                  <span class="text-sm font-semibold text-text/80">{{ col.label }}</span>
                </button>
              </div>
            </div>
          </div>
        </Teleport>
      </div>
    </template>
  </BaseFilterPanel>
</template>

<style scoped>
.no-scrollbar::-webkit-scrollbar {
  display: none;
}

.no-scrollbar {
  -ms-overflow-style: none;
  scrollbar-width: none;
}

.animate-fade-in {
  animation: fadeIn 0.3s ease-out;
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateX(-5px);
  }

  to {
    opacity: 1;
    transform: translateX(0);
  }
}

.animate-fade-in-down {
  animation: fadeInDown 0.2s ease-out;
}

@keyframes fadeInDown {
  from {
    opacity: 0;
    transform: translateY(-10px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
