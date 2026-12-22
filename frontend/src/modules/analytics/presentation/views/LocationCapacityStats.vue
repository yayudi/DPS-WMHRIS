<script setup>
import { ref, onMounted, computed, watch } from 'vue'
import { useI18n } from '@/core/infrastructure/localization'
import { useToast } from '@/core/presentation/composables/useToast'
import { analyticsApi } from '../../infrastructure/analytics.api'
import TriStateSelect from '@/core/presentation/components/ui/TriStateSelect.vue'
import { formatNumber, getLocationPurposeColorClass, getLocationBuildingColorClass } from '@/core/utils/formatters'
import { useMasterDataStore } from '@/modules/master_data/application/masterData.store'
import ProductSearchSelector from '@/modules/wms/presentation/components/transfer/ProductSearchSelector.vue'
import ExportDropdown from '@/core/presentation/components/ui/ExportDropdown.vue'
import { useDownloadStore } from '@/core/presentation/stores/downloadStore'
import { useLocationHierarchyFilter } from '../composables/useLocationHierarchyFilter'
import ContextualHelpTip from '@/core/presentation/components/ui/ContextualHelpTip.vue'
import { useContextualHelp } from '@/core/presentation/composables/useContextualHelp'

const { t } = useI18n()
const { activeTourId, shouldShowTourPrompt, dismissPrompt, startTour } = useContextualHelp()
const showTourPrompt = computed(() => shouldShowTourPrompt('location_capacity') && !activeTourId.value)
const masterDataStore = useMasterDataStore()
const downloadStore = useDownloadStore()
const { toast } = useToast()
const loading = ref(false)
const locationLoads = ref([])
const expandedRows = ref([])
const detailData = ref({})
const loadingDetails = ref({})
const detailSortState = ref({})

const filters = ref({
  purpose: { include: [], exclude: [] },
  building: { include: [], exclude: [] },
  floor: { include: [], exclude: [] },
  categoryId: { include: [], exclude: [] },
  searchQuery: '',
  hideEmpty: true
})

const {
  purposeOptions,
  buildingOptions,
  floorOptions,
  hydrateFromLocations
} = useLocationHierarchyFilter(filters, { prefixFloorLabel: false })

const selectedProduct = ref(null)

watch(selectedProduct, newVal => {
  if (newVal) {
    filters.value.searchQuery = newVal.sku
  } else {
    filters.value.searchQuery = ''
  }
  fetchData()
})

const categoryOptions = computed(() => {
  return masterDataStore.categories.map(c => ({
    label: c.name,
    value: c.id
  }))
})

// Metrics
const totalWeight = computed(() => {
  return locationLoads.value.reduce((sum, loc) => sum + (loc.total_weight || 0), 0)
})

const totalCBM = computed(() => {
  return locationLoads.value.reduce((sum, loc) => sum + (loc.total_cbm || 0), 0)
})

const avgWeightPerLocation = computed(() => {
  if (locationLoads.value.length === 0) return 0
  return totalWeight.value / 1000 / locationLoads.value.length
})

const maxProductsInList = computed(() => {
  if (locationLoads.value.length === 0) return 0
  return Math.max(...locationLoads.value.map(l => l.total_products || 0))
})

const maxQuantityInList = computed(() => {
  if (locationLoads.value.length === 0) return 0
  return Math.max(...locationLoads.value.map(l => l.total_quantity || 0))
})

const maxWeightInList = computed(() => {
  if (locationLoads.value.length === 0) return 0
  return Math.max(...locationLoads.value.map(l => l.total_weight || 0))
})

const maxCbmInList = computed(() => {
  if (locationLoads.value.length === 0) return 0
  return Math.max(...locationLoads.value.map(l => l.total_cbm || 0))
})

const getHeatmapColor = (val, max) => {
  if (!max || max === 0) return 'bg-transparent'
  const ratio = val / max
  if (ratio >= 0.8) return 'bg-danger/20'
  if (ratio >= 0.5) return 'bg-warning/20'
  if (ratio > 0) return 'bg-success/20'
  return 'bg-transparent'
}

const sortState = ref({
  field: 'building',
  direction: 'asc'
})

const handleSort = field => {
  if (sortState.value.field === field) {
    sortState.value.direction = sortState.value.direction === 'asc' ? 'desc' : 'asc'
  } else {
    sortState.value.field = field
    sortState.value.direction = 'desc'
    if (['code', 'building', 'purpose'].includes(field)) {
      sortState.value.direction = 'asc'
    }
  }
}

const sortedLocationLoads = computed(() => {
  let data = [...locationLoads.value]

  if (filters.value.hideEmpty) {
    data = data.filter(loc => (loc.total_quantity || 0) > 0)
  }

  const field = sortState.value.field
  const dir = sortState.value.direction === 'asc' ? 1 : -1

  return data.sort((a, b) => {
    let valA = a[field]
    let valB = b[field]

    // Handle nulls
    if (valA === null || valA === undefined) valA = ''
    if (valB === null || valB === undefined) valB = ''

    if (typeof valA === 'string') {
      return valA.localeCompare(valB) * dir
    }

    return (valA > valB ? 1 : valA < valB ? -1 : 0) * dir
  })
})

const handleDetailSort = (locId, field) => {
  if (!detailSortState.value[locId]) {
    detailSortState.value[locId] = { field: 'sku', direction: 'asc' }
  }

  const state = detailSortState.value[locId]
  if (state.field === field) {
    state.direction = state.direction === 'asc' ? 'desc' : 'asc'
  } else {
    state.field = field
    state.direction = 'desc' // default desc for metrics
    if (['sku', 'name'].includes(field)) {
      state.direction = 'asc'
    }
  }
}

const getSortedDetailData = locId => {
  const data = detailData.value[locId]
  if (!data) return []

  const state = detailSortState.value[locId]
  if (!state) return data

  const field = state.field
  const dir = state.direction === 'asc' ? 1 : -1

  return [...data].sort((a, b) => {
    let valA = a[field]
    let valB = b[field]

    if (valA === null || valA === undefined) valA = ''
    if (valB === null || valB === undefined) valB = ''

    if (typeof valA === 'string') {
      return valA.localeCompare(valB) * dir
    }

    return (valA > valB ? 1 : valA < valB ? -1 : 0) * dir
  })
}

const fetchData = async () => {
  loading.value = true
  expandedRows.value = []
  try {
    const params = {}
    if (filters.value.purpose.include.length || filters.value.purpose.exclude.length) {
      params.purpose = JSON.stringify(filters.value.purpose)
    }
    if (filters.value.building.include.length || filters.value.building.exclude.length) {
      params.building = JSON.stringify(filters.value.building)
    }
    if (filters.value.floor.include.length || filters.value.floor.exclude.length) {
      params.floor = JSON.stringify(filters.value.floor)
    }
    if (filters.value.categoryId.include.length || filters.value.categoryId.exclude.length) {
      params.categoryId = JSON.stringify(filters.value.categoryId)
    }
    if (filters.value.searchQuery) {
      params.searchQuery = filters.value.searchQuery || ''
    }

    const response = await analyticsApi.fetchLocationAnalysis(params)
    if (response?.success) {
      locationLoads.value = response.data?.locationLoads || []
      hydrateFromLocations(locationLoads.value)
    }
  } catch (error) {
    console.error('Failed to fetch location capacity analysis:', error)
    toast(error.response?.data?.message || t('analytics.capacity.error_load_stats'), 'error')
  } finally {
    loading.value = false
  }
}

const toggleExpand = async loc => {
  const locId = loc.location_id
  const index = expandedRows.value.indexOf(locId)
  if (index > -1) {
    expandedRows.value.splice(index, 1)
  } else {
    expandedRows.value.push(locId)
    if (!detailData.value[locId]) {
      await fetchDetails(locId)
    }
  }
}

const fetchDetails = async locId => {
  loadingDetails.value[locId] = true
  try {
    const params = {}
    if (filters.value.categoryId.include.length || filters.value.categoryId.exclude.length) {
      params.categoryId = JSON.stringify(filters.value.categoryId)
    }
    if (filters.value.searchQuery) {
      params.searchQuery = filters.value.searchQuery
    }
    const response = await analyticsApi.fetchLocationAnalysisDetails(locId, params)
    if (response?.success) {
      detailData.value[locId] = response.data
    }
  } catch (error) {
    console.error('Failed to fetch details:', error)
    toast(error.response?.data?.message || t('analytics.capacity.error_load_details'), 'error')
  } finally {
    loadingDetails.value[locId] = false
  }
}

const exportOptions = computed(() => [
  { key: 'summary', label: t('analytics.capacity.export_summary'), icon: 'fa-file-excel', iconClass: 'text-success' },
  { key: 'detailed', label: t('analytics.capacity.export_detailed'), icon: 'fa-file-excel', iconClass: 'text-success' }
])

const handleExport = async format => {
  try {
    const payload = {
      searchQuery: filters.value.searchQuery || '',
      exportFormat: format
    }

    if (filters.value.categoryId.include.length || filters.value.categoryId.exclude.length) {
      payload.categoryId = JSON.stringify(filters.value.categoryId)
    }
    if (filters.value.purpose.include.length || filters.value.purpose.exclude.length) {
      payload.purpose = JSON.stringify(filters.value.purpose)
    }
    if (filters.value.building.include.length || filters.value.building.exclude.length) {
      payload.building = JSON.stringify(filters.value.building)
    }
    if (filters.value.floor.include.length || filters.value.floor.exclude.length) {
      payload.floor = JSON.stringify(filters.value.floor)
    }

    await analyticsApi.exportLocationAnalysis(payload)
    downloadStore.notifyNewJob()
    toast(t('analytics.capacity.export_success'), 'success')
  } catch (err) {
    toast(err.response?.data?.message || t('analytics.capacity.error_load_stats'), 'error')
  }
}

onMounted(async () => {
  if (masterDataStore.categories.length === 0) {
    await masterDataStore.getCategories()
  }
  fetchData()
})
</script>
<template>
  <div class="space-y-6">
    <div class="flex items-center justify-between">
      <h2 class="text-2xl font-bold leading-7 text-text sm:truncate sm:text-3xl sm:tracking-tight">
        {{ t('analytics.capacity.title') }}
      </h2>
      <div class="flex space-x-3">
        <!-- Export Dropdown -->
        <ExportDropdown
          @select="handleExport"
          :options="exportOptions"
        />

        <button
          @click="fetchData"
          type="button"
          class="inline-flex items-center rounded-md bg-background px-3 py-2 text-sm font-semibold text-text shadow-sm border border-secondary/30 hover:bg-secondary/5"
          :disabled="loading"
        >
          <font-awesome-icon v-if="loading" icon="fa-solid fa-spinner" class="animate-spin -ml-1 mr-2 text-text/50" />
          <font-awesome-icon v-else icon="fa-solid fa-rotate" class="-ml-0.5 mr-1.5 text-text/40" />
          {{ t('common.btn.refresh') }}
        </button>
      </div>
    </div>

    <!-- Dismissible First-Visit Tour Prompt -->
    <div
      v-if="showTourPrompt"
      data-testid="capacity-tour-prompt"
      class="flex items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/5 px-4 py-2.5 text-xs text-text/80"
    >
      <button
        type="button"
        class="inline-flex items-center gap-2 font-semibold text-primary hover:underline text-left"
        @click="startTour('location_capacity')"
      >
        <font-awesome-icon icon="fa-solid fa-play-circle" class="text-sm shrink-0" aria-hidden="true" />
        <span>{{ t('analytics.capacity.tour_prompt') }}</span>
      </button>
      <button
        type="button"
        class="shrink-0 rounded-lg p-1 text-text/45 hover:bg-secondary/20 hover:text-text transition-colors"
        :aria-label="t('common.btn.close')"
        @click="dismissPrompt('location_capacity')"
      >
        <font-awesome-icon icon="fa-solid fa-xmark" class="text-xs" aria-hidden="true" />
      </button>
    </div>

    <!-- Filters -->
    <div data-help-tour="capacity-filters" class="bg-background p-4 rounded-lg shadow-sm border border-secondary/20">
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label class="block text-sm font-medium leading-6 text-text mb-1">{{ t('common.label.purpose') }}</label>
          <TriStateSelect
            v-model="filters.purpose"
            :options="purposeOptions"
            label="label"
            track-by="value"
            :placeholder="t('common.filter.all_purposes')"
            @update:model-value="fetchData"
          />
        </div>
        <div>
          <label class="block text-sm font-medium leading-6 text-text mb-1">{{ t('common.label.building') }}</label>
          <TriStateSelect
            v-model="filters.building"
            :options="buildingOptions"
            label="label"
            track-by="value"
            :placeholder="t('common.filter.all_buildings')"
            @update:model-value="fetchData"
          />
        </div>
        <div>
          <label class="block text-sm font-medium leading-6 text-text mb-1">{{ t('common.label.floor') }}</label>
          <TriStateSelect
            v-model="filters.floor"
            :options="floorOptions"
            label="label"
            track-by="value"
            :placeholder="t('common.filter.all_floors')"
            @update:model-value="fetchData"
          />
        </div>
        <div>
          <label class="block text-sm font-medium leading-6 text-text mb-1">{{ t('common.label.product_category') }}</label>
          <TriStateSelect
            v-model="filters.categoryId"
            :options="categoryOptions"
            label="label"
            track-by="value"
            :placeholder="t('common.filter.all_categories')"
            @update:model-value="fetchData"
          />
        </div>
        <div>
          <label class="block text-sm font-medium leading-6 text-text mb-1">{{ t('common.filter.search_product') }}</label>
          <ProductSearchSelector v-model="selectedProduct" :placeholder="t('analytics.capacity.search_placeholder')" />
        </div>
        <div class="flex items-center gap-3 ml-2 pt-4">
          <label class="relative inline-flex items-center cursor-pointer">
            <input type="checkbox" v-model="filters.hideEmpty" class="sr-only peer" />
            <div
              class="w-9 h-5 bg-secondary/30 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary"
            ></div>
            <span class="ml-3 text-sm font-medium text-text/80">{{ t('analytics.capacity.hide_empty') }}</span>
          </label>
        </div>
      </div>
    </div>

    <!-- KPIs -->
    <div class="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
      <div class="overflow-hidden rounded-lg bg-background px-4 py-5 shadow-sm border border-secondary/20 sm:p-6">
        <dt class="truncate text-sm font-medium text-text/60">{{ t('analytics.capacity.kpi_active_locations') }}</dt>
        <dd class="mt-1 text-3xl font-semibold tracking-tight text-text">{{ locationLoads.length }}</dd>
      </div>
      <div class="overflow-hidden rounded-lg bg-background px-4 py-5 shadow-sm border border-secondary/20 sm:p-6">
        <dt class="truncate text-sm font-medium text-text/60">{{ t('analytics.capacity.kpi_total_weight') }}</dt>
        <dd class="mt-1 text-3xl font-semibold tracking-tight text-text">
          {{ formatNumber(totalWeight / 1000) }} <span class="text-lg font-normal text-text/50">kg</span>
        </dd>
      </div>
      <div class="overflow-hidden rounded-lg bg-background px-4 py-5 shadow-sm border border-secondary/20 sm:p-6">
        <dt class="truncate text-sm font-medium text-text/60">{{ t('analytics.capacity.kpi_total_cbm') }}</dt>
        <dd class="mt-1 text-3xl font-semibold tracking-tight text-text">
          {{ formatNumber(totalCBM, 2) }} <span class="text-lg font-normal text-text/50">m³</span>
        </dd>
      </div>
      <div class="overflow-hidden rounded-lg bg-background px-4 py-5 shadow-sm border border-secondary/20 sm:p-6">
        <dt class="truncate text-sm font-medium text-text/60">{{ t('analytics.capacity.kpi_avg_weight') }}</dt>
        <dd class="mt-1 text-3xl font-semibold tracking-tight text-text">
          {{ formatNumber(avgWeightPerLocation, 2) }} <span class="text-lg font-normal text-text/50">kg</span>
        </dd>
      </div>
    </div>

    <div class="grid grid-cols-1 gap-6">
      <!-- Data Table: Beban Lokasi -->
      <div class="bg-background rounded-lg shadow-sm border border-secondary/20 overflow-hidden flex flex-col">
        <div
          class="px-4 py-5 sm:px-6 border-b border-secondary/20 flex flex-col lg:flex-row lg:justify-between lg:items-center gap-3"
        >
          <div>
            <h3 class="text-base font-semibold leading-6 text-text">{{ t('analytics.capacity.table_title') }}</h3>
            <p class="mt-1 text-sm text-text/60">{{ t('analytics.capacity.table_sub') }}</p>
          </div>
          <div
            data-help-tour="capacity-heatmap"
            class="flex flex-wrap items-center gap-3 rounded-lg border border-secondary/25 bg-secondary/10 px-3 py-1.5 text-[11px] text-text/75"
          >
            <span class="font-bold text-text/60 uppercase tracking-wider">{{ t('analytics.capacity.heatmap_legend_label') }}</span>
            <span class="inline-flex items-center gap-1.5">
              <span class="h-2.5 w-2.5 rounded-sm bg-danger/40 border border-danger/40" aria-hidden="true"></span>
              {{ t('analytics.capacity.heatmap_high') }}
            </span>
            <span class="inline-flex items-center gap-1.5">
              <span class="h-2.5 w-2.5 rounded-sm bg-warning/40 border border-warning/40" aria-hidden="true"></span>
              {{ t('analytics.capacity.heatmap_medium') }}
            </span>
            <span class="inline-flex items-center gap-1.5">
              <span class="h-2.5 w-2.5 rounded-sm bg-success/40 border border-success/40" aria-hidden="true"></span>
              {{ t('analytics.capacity.heatmap_low') }}
            </span>
          </div>
        </div>
        <div data-help-tour="capacity-table" class="overflow-x-auto flex-1 max-h-[800px] custom-scrollbar">
          <table class="min-w-full divide-y divide-secondary/20">
            <thead class="bg-background divide-y-2 divide-secondary sticky top-0 z-20">
              <tr>
                <th scope="col" class="py-3.5 pl-4 pr-3 text-left w-8"></th>
                <th
                  scope="col"
                  class="py-3.5 px-3 text-left text-sm font-semibold text-text cursor-pointer hover:bg-secondary/10 transition-colors group select-none"
                  @click="handleSort('code')"
                >
                  {{ t('analytics.capacity.col_location_code') }}
                  <font-awesome-icon
                    v-if="sortState.field === 'code'"
                    :icon="sortState.direction === 'asc' ? 'fa-solid fa-sort-up' : 'fa-solid fa-sort-down'"
                    class="ml-1 text-primary"
                  />
                  <font-awesome-icon
                    v-else
                    icon="fa-solid fa-sort"
                    class="ml-1 text-text/30 group-hover:text-text/50"
                  />
                </th>
                <th
                  scope="col"
                  class="px-3 py-3.5 text-left text-sm font-semibold text-text cursor-pointer hover:bg-secondary/10 transition-colors group select-none"
                  @click="handleSort('building')"
                >
                  {{ t('analytics.capacity.col_building_floor') }}
                  <font-awesome-icon
                    v-if="sortState.field === 'building'"
                    :icon="sortState.direction === 'asc' ? 'fa-solid fa-sort-up' : 'fa-solid fa-sort-down'"
                    class="ml-1 text-primary"
                  />
                  <font-awesome-icon
                    v-else
                    icon="fa-solid fa-sort"
                    class="ml-1 text-text/30 group-hover:text-text/50"
                  />
                </th>
                <th
                  scope="col"
                  class="px-3 py-3.5 text-left text-sm font-semibold text-text cursor-pointer hover:bg-secondary/10 transition-colors group select-none"
                  @click="handleSort('purpose')"
                >
                  <div class="inline-flex items-center gap-1.5">
                    <span>{{ t('common.label.purpose') }}</span>
                    <ContextualHelpTip metric-id="capacity_purpose" />
                    <font-awesome-icon
                      v-if="sortState.field === 'purpose'"
                      :icon="sortState.direction === 'asc' ? 'fa-solid fa-sort-up' : 'fa-solid fa-sort-down'"
                      class="text-primary"
                    />
                    <font-awesome-icon
                      v-else
                      icon="fa-solid fa-sort"
                      class="text-text/30 group-hover:text-text/50"
                    />
                  </div>
                </th>
                <th
                  scope="col"
                  class="px-3 py-3.5 text-right text-sm font-semibold text-text cursor-pointer hover:bg-secondary/10 transition-colors group select-none"
                  @click="handleSort('total_products')"
                >
                  <font-awesome-icon
                    v-if="sortState.field === 'total_products'"
                    :icon="sortState.direction === 'asc' ? 'fa-solid fa-sort-up' : 'fa-solid fa-sort-down'"
                    class="mr-1 text-primary"
                  />
                  <font-awesome-icon
                    v-else
                    icon="fa-solid fa-sort"
                    class="mr-1 text-text/30 group-hover:text-text/50"
                  />
                  {{ t('analytics.capacity.col_sku_count') }}
                </th>
                <th
                  scope="col"
                  class="px-3 py-3.5 text-right text-sm font-semibold text-text cursor-pointer hover:bg-secondary/10 transition-colors group select-none"
                  @click="handleSort('total_quantity')"
                >
                  <font-awesome-icon
                    v-if="sortState.field === 'total_quantity'"
                    :icon="sortState.direction === 'asc' ? 'fa-solid fa-sort-up' : 'fa-solid fa-sort-down'"
                    class="mr-1 text-primary"
                  />
                  <font-awesome-icon
                    v-else
                    icon="fa-solid fa-sort"
                    class="mr-1 text-text/30 group-hover:text-text/50"
                  />
                  {{ t('analytics.capacity.col_quantity') }}
                </th>
                <th
                  scope="col"
                  class="px-3 py-3.5 text-right text-sm font-semibold text-text cursor-pointer hover:bg-secondary/10 transition-colors group select-none"
                  @click="handleSort('total_weight')"
                >
                  <div class="inline-flex items-center justify-end gap-1.5">
                    <font-awesome-icon
                      v-if="sortState.field === 'total_weight'"
                      :icon="sortState.direction === 'asc' ? 'fa-solid fa-sort-up' : 'fa-solid fa-sort-down'"
                      class="text-primary"
                    />
                    <font-awesome-icon
                      v-else
                      icon="fa-solid fa-sort"
                      class="text-text/30 group-hover:text-text/50"
                    />
                    <span>{{ t('analytics.capacity.col_weight') }}</span>
                    <ContextualHelpTip metric-id="capacity_weight" />
                  </div>
                </th>
                <th
                  scope="col"
                  class="px-3 py-3.5 text-right text-sm font-semibold text-text cursor-pointer hover:bg-secondary/10 transition-colors group select-none"
                  @click="handleSort('total_cbm')"
                >
                  <div class="inline-flex items-center justify-end gap-1.5">
                    <font-awesome-icon
                      v-if="sortState.field === 'total_cbm'"
                      :icon="sortState.direction === 'asc' ? 'fa-solid fa-sort-up' : 'fa-solid fa-sort-down'"
                      class="text-primary"
                    />
                    <font-awesome-icon
                      v-else
                      icon="fa-solid fa-sort"
                      class="text-text/30 group-hover:text-text/50"
                    />
                    <span>{{ t('analytics.capacity.col_cbm') }}</span>
                    <ContextualHelpTip metric-id="capacity_cbm" placement="left" />
                  </div>
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-secondary bg-background">
              <template v-for="loc in sortedLocationLoads" :key="loc.location_id">
                <tr class="hover:bg-secondary/5 cursor-pointer" @click="toggleExpand(loc)">
                  <td class="whitespace-nowrap p-4 text-center text-text/50">
                    <font-awesome-icon
                      :icon="
                        expandedRows.includes(loc.location_id)
                          ? 'fa-solid fa-chevron-down'
                          : 'fa-solid fa-chevron-right'
                      "
                    />
                  </td>
                  <td class="whitespace-nowrap py-4 px-3 text-sm font-medium text-text">{{ loc.code }}</td>
                  <td class="whitespace-nowrap px-3 py-4 text-sm text-text/60">
                    <span
                      class="inline-flex items-center rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset"
                      :class="getLocationBuildingColorClass(loc.building)"
                    >
                      {{ loc.building }} <span v-if="loc.floor" class="ml-1 opacity-75"> - {{ t('common.label.floor_abbr') }} {{ loc.floor }}</span>
                    </span>
                  </td>
                  <td class="whitespace-nowrap px-3 py-4 text-sm text-text/60">
                    <span
                      class="inline-flex items-center rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset"
                      :class="getLocationPurposeColorClass(loc.purpose)"
                      >{{ loc.purpose || 'N/A' }}</span
                    >
                  </td>
                  <td class="whitespace-nowrap px-3 py-4 text-sm text-text/60 text-right relative">
                    <div
                      class="absolute inset-y-0 right-0 transition-all duration-500 rounded-l-md"
                      :class="getHeatmapColor(loc.total_products, maxProductsInList)"
                      :style="{
                        width: maxProductsInList > 0 ? `${(loc.total_products / maxProductsInList) * 100}%` : '0%'
                      }"
                    ></div>
                    <span class="relative z-10">{{ formatNumber(loc.total_products) }}</span>
                  </td>
                  <td class="whitespace-nowrap px-3 py-4 text-sm text-text/60 text-right relative">
                    <div
                      class="absolute inset-y-0 right-0 transition-all duration-500 rounded-l-md"
                      :class="getHeatmapColor(loc.total_quantity, maxQuantityInList)"
                      :style="{
                        width: maxQuantityInList > 0 ? `${(loc.total_quantity / maxQuantityInList) * 100}%` : '0%'
                      }"
                    ></div>
                    <span class="relative z-10">{{ formatNumber(loc.total_quantity) }}</span>
                  </td>
                  <td class="whitespace-nowrap px-3 py-4 text-sm font-medium text-text text-right relative">
                    <div
                      class="absolute inset-y-0 right-0 transition-all duration-500 rounded-l-md"
                      :class="getHeatmapColor(loc.total_weight, maxWeightInList)"
                      :style="{ width: maxWeightInList > 0 ? `${(loc.total_weight / maxWeightInList) * 100}%` : '0%' }"
                    ></div>
                    <span class="relative z-10">{{ formatNumber(loc.total_weight / 1000, 2) }}</span>
                  </td>
                  <td class="whitespace-nowrap px-3 py-4 text-sm font-medium text-text text-right relative">
                    <div
                      class="absolute inset-y-0 right-0 transition-all duration-500 rounded-l-md"
                      :class="getHeatmapColor(loc.total_cbm, maxCbmInList)"
                      :style="{ width: maxCbmInList > 0 ? `${(loc.total_cbm / maxCbmInList) * 100}%` : '0%' }"
                    ></div>
                    <span class="relative z-10">{{ formatNumber(loc.total_cbm, 4) }}</span>
                  </td>
                </tr>
                <tr v-if="expandedRows.includes(loc.location_id)" class="bg-secondary/40">
                  <td colspan="8" class="p-0 border-b border-secondary/20">
                    <div class="p-4">
                      <div v-if="loadingDetails[loc.location_id]" class="text-sm text-text/50 py-2">
                        <font-awesome-icon icon="fa-solid fa-spinner" class="animate-spin mr-2" /> {{ t('analytics.capacity.loading_details') }}
                      </div>
                      <table
                        v-else-if="detailData[loc.location_id] && detailData[loc.location_id].length"
                        class="min-w-full divide-y divide-secondary/20 bg-background rounded-lg shadow-sm overflow-hidden border border-secondary/20"
                      >
                        <thead class="bg-secondary/10">
                          <tr>
                            <th
                              class="px-4 py-2 text-left text-xs font-semibold text-text cursor-pointer hover:bg-secondary/20 transition-colors select-none"
                              @click="handleDetailSort(loc.location_id, 'sku')"
                            >
                              SKU
                              <font-awesome-icon
                                v-if="detailSortState[loc.location_id]?.field === 'sku'"
                                :icon="
                                  detailSortState[loc.location_id]?.direction === 'asc'
                                    ? 'fa-solid fa-sort-up'
                                    : 'fa-solid fa-sort-down'
                                "
                                class="ml-1 text-primary"
                              />
                              <font-awesome-icon v-else icon="fa-solid fa-sort" class="ml-1 text-text/30" />
                            </th>
                            <th
                              class="px-4 py-2 text-left text-xs font-semibold text-text cursor-pointer hover:bg-secondary/20 transition-colors select-none"
                              @click="handleDetailSort(loc.location_id, 'name')"
                            >
                              {{ t('common.label.product_name') }}
                              <font-awesome-icon
                                v-if="detailSortState[loc.location_id]?.field === 'name'"
                                :icon="
                                  detailSortState[loc.location_id]?.direction === 'asc'
                                    ? 'fa-solid fa-sort-up'
                                    : 'fa-solid fa-sort-down'
                                "
                                class="ml-1 text-primary"
                              />
                              <font-awesome-icon v-else icon="fa-solid fa-sort" class="ml-1 text-text/30" />
                            </th>
                            <th
                              class="px-4 py-2 text-right text-xs font-semibold text-text cursor-pointer hover:bg-secondary/20 transition-colors select-none"
                              @click="handleDetailSort(loc.location_id, 'quantity')"
                            >
                              <font-awesome-icon
                                v-if="detailSortState[loc.location_id]?.field === 'quantity'"
                                :icon="
                                  detailSortState[loc.location_id]?.direction === 'asc'
                                    ? 'fa-solid fa-sort-up'
                                    : 'fa-solid fa-sort-down'
                                "
                                class="mr-1 text-primary"
                              />
                              <font-awesome-icon v-else icon="fa-solid fa-sort" class="mr-1 text-text/30" />
                              {{ t('common.label.qty') }}
                            </th>
                            <th
                              class="px-4 py-2 text-right text-xs font-semibold text-text cursor-pointer hover:bg-secondary/20 transition-colors select-none"
                              @click="handleDetailSort(loc.location_id, 'total_weight')"
                            >
                              <font-awesome-icon
                                v-if="detailSortState[loc.location_id]?.field === 'total_weight'"
                                :icon="
                                  detailSortState[loc.location_id]?.direction === 'asc'
                                    ? 'fa-solid fa-sort-up'
                                    : 'fa-solid fa-sort-down'
                                "
                                class="mr-1 text-primary"
                              />
                              <font-awesome-icon v-else icon="fa-solid fa-sort" class="mr-1 text-text/30" />
                              {{ t('analytics.capacity.col_weight') }}
                            </th>
                            <th
                              class="px-4 py-2 text-right text-xs font-semibold text-text cursor-pointer hover:bg-secondary/20 transition-colors select-none"
                              @click="handleDetailSort(loc.location_id, 'total_cbm')"
                            >
                              <font-awesome-icon
                                v-if="detailSortState[loc.location_id]?.field === 'total_cbm'"
                                :icon="
                                  detailSortState[loc.location_id]?.direction === 'asc'
                                    ? 'fa-solid fa-sort-up'
                                    : 'fa-solid fa-sort-down'
                                "
                                class="mr-1 text-primary"
                              />
                              <font-awesome-icon v-else icon="fa-solid fa-sort" class="mr-1 text-text/30" />
                              {{ t('analytics.capacity.col_cbm') }}
                            </th>
                          </tr>
                        </thead>
                        <tbody class="divide-y divide-secondary/10">
                          <tr v-for="item in getSortedDetailData(loc.location_id)" :key="item.product_id">
                            <td class="px-4 py-2 text-xs text-text">{{ item.sku }}</td>
                            <td class="px-4 py-2 text-xs text-text">{{ item.name }}</td>
                            <td class="px-4 py-2 text-xs text-text text-right font-medium">
                              {{ formatNumber(item.quantity) }}
                            </td>
                            <td class="px-4 py-2 text-xs text-text text-right">
                              {{ formatNumber(item.total_weight, 2) }}
                            </td>
                            <td class="px-4 py-2 text-xs text-text text-right">
                              {{ formatNumber(item.total_cbm, 4) }}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                      <div v-else class="text-sm text-text/50 py-2">{{ t('analytics.capacity.no_details') }}</div>
                    </div>
                  </td>
                </tr>
              </template>
              <tr v-if="locationLoads.length === 0">
                <td colspan="8" class="px-3 py-8 text-sm text-text/50 text-center">
                  {{ t('analytics.capacity.no_data') }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>
