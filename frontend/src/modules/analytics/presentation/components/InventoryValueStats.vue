<script setup lang="ts">
import { ref, onMounted, computed, defineAsyncComponent } from 'vue'
import { useI18n } from '@/core/infrastructure/localization'
import BaseSelect from '@/core/presentation/components/ui/BaseSelect.vue'
import BaseTabs from '@/core/presentation/components/ui/BaseTabs.vue'
import { useTheme } from '@/core/presentation/composables/useTheme'
import { analyticsApi } from '@/modules/analytics/infrastructure/analytics.api'
import { serializeFilterParams } from '@/core/utils/filterParams'
import { dayjs } from '@/core/utils/time'
import StockTimelineModal from '@/modules/analytics/presentation/components/StockTimelineModal.vue'
const VueApexCharts = defineAsyncComponent(() => import('vue3-apexcharts'))
import { formatCurrency, formatNumber } from '@/core/utils/formatters'
import { useStatsTable } from '@/modules/analytics/presentation/composables/useStatsTable'
import { useMasterDataStore } from '@/modules/master_data/application/masterData.store'
import StatsChartCard from './shared/StatsChartCard.vue'
import ContextualHelpTip from '@/core/presentation/components/ui/ContextualHelpTip.vue'
import FilterBar from '@/core/presentation/components/ui/FilterBar.vue'
import FilterToggle from '@/core/presentation/components/ui/FilterToggle.vue'
import BasePagination from '@/core/presentation/components/ui/BasePagination.vue'
import { usePagination } from '@/core/presentation/composables/usePagination'

const { t } = useI18n()
const masterData = useMasterDataStore()
const isDataLoading = ref(false)
const statisticsList = ref<any[]>([])
const viewMode = ref('table')
const chartMaxCap = ref(10)
const showFilters = ref(false)
const showTimelineModal = ref(false)
const selectedProductId = ref<string | number | null>(null)
const expandedRow = ref<string | null>(null)
const breakdownData = ref<Record<string | number, any[]>>({})
const breakdownLoading = ref<Record<string | number, boolean>>({})

const openTimelineInvestigation = (productId: string | number) => {
  selectedProductId.value = productId
  showTimelineModal.value = true
}

const toggleRowExpand = async (sku: string, productId: string | number) => {
  if (expandedRow.value === sku) {
    expandedRow.value = null
    return
  }
  expandedRow.value = sku
  if (!breakdownData.value[productId]) {
    breakdownLoading.value[productId] = true
    try {
      const startDate = dayjs().startOf('month').format('YYYY-MM-DD')
      const endDate = dayjs().format('YYYY-MM-DD')
      const response = await analyticsApi.getStockBuildingBreakdown(productId, startDate, endDate)
      breakdownData.value[productId] = response?.data || response || []
    } catch (err) {
      console.error('Failed to fetch breakdown:', err)
      breakdownData.value[productId] = []
    } finally {
      breakdownLoading.value[productId] = false
    }
  }
}

const { displayedData, sortBy, getSortIcon } = useStatsTable(statisticsList, {
  initialSortKey: 'total_value'
})

const {
  paginatedData,
  meta: pagination,
  changePage: handleChangePage,
  changePageSize: handleUpdateLimit
} = usePagination({
  totalItems: displayedData,
  storageKey: 'inventoryValuePageSize',
  initialLimit: 50
})

const fetchStatistics = async () => {
  isDataLoading.value = true
  expandedRow.value = null
  breakdownData.value = {}
  breakdownLoading.value = {}
  try {
    const data = await analyticsApi.getInventoryValueStatistics(serializeFilterParams(filterValues.value))
    statisticsList.value = data.data || []
  } catch (error) {
    console.error(error) // Auto-added to prevent unused var
  } finally {
    isDataLoading.value = false
  }
}

const applyFilters = () => {
  fetchStatistics()
}

const resetFilters = (): void => {
  filterValues.value = {
    searchQuery: '',
    stockStatus: { include: [], exclude: [] },
    building: { include: [], exclude: [] },
    purpose: { include: [], exclude: [] },
    isPackage: '',
    categoryId: { include: [], exclude: [] }
  }
  applyFilters()
}

const hasActiveFilters = computed(() => {
  const f = filterValues.value
  return (
    f.searchQuery.trim() !== '' ||
    f.isPackage !== '' ||
    f.stockStatus.include.length > 0 ||
    f.stockStatus.exclude.length > 0 ||
    f.building.include.length > 0 ||
    f.building.exclude.length > 0 ||
    f.purpose.include.length > 0 ||
    f.purpose.exclude.length > 0 ||
    f.categoryId.include.length > 0 ||
    f.categoryId.exclude.length > 0
  )
})

const totalInventoryGrossValue = computed(() =>
  statisticsList.value.reduce((acc, curr) => acc + (Number(curr.total_value) || 0), 0)
)

const top5AssetTakeaway = computed(() => {
  const total = totalInventoryGrossValue.value
  if (total <= 0 || statisticsList.value.length === 0) {
    return t('analytics.inventory.insight_top5_zero')
  }
  const top5 = [...statisticsList.value]
    .sort((a, b) => (Number(b.total_value) || 0) - (Number(a.total_value) || 0))
    .slice(0, 5)
  const topSum = top5.reduce((acc, curr) => acc + (Number(curr.total_value) || 0), 0)
  const pct = ((topSum / total) * 100).toFixed(1)
  return t('analytics.inventory.insight_top5_share', {
    count: top5.length,
    pct,
    value: formatCurrency(topSum)
  })
})

const topAssetsCountTakeaway = computed(() =>
  t('analytics.inventory.insight_top_assets_count', {
    shown: Math.min(chartMaxCap.value, statisticsList.value.length),
    total: formatNumber(statisticsList.value.length)
  })
)

const filterValues = ref({
  searchQuery: '',
  stockStatus: { include: [] as string[], exclude: [] as string[] },
  building: { include: [] as string[], exclude: [] as string[] },
  purpose: { include: [] as string[], exclude: [] as string[] },
  isPackage: '',
  categoryId: { include: [] as string[], exclude: [] as string[] }
})

const reportFilters = ref<{
  allBuildings: any[]
  purposes: string[]
  allCategories: any[]
}>({
  allBuildings: [],
  purposes: [],
  allCategories: []
})

const purposeOptions = computed(() => {
  return (reportFilters.value.purposes || []).map(p => ({ id: p, label: p }))
})

const stockStatusOptions = computed(() => [
  { id: 'positive', label: t('analytics.inventory.opt_positive') },
  { id: 'negative', label: t('analytics.inventory.opt_negative') },
  { id: 'zero', label: t('analytics.inventory.opt_zero') }
])

const isPackageOptions = computed(() => [
  { value: '', label: t('common.filter.all'), icon: 'fa-solid fa-list' },
  { value: '0', label: t('wms.type.single'), icon: 'fa-solid fa-box' },
  { value: '1', label: t('common.label.package'), icon: 'fa-solid fa-boxes-stacked' }
])

const chartMaxCapOptions = computed(() => [
  { id: 10, label: t('analytics.inventory.opt_top_contributors', { count: 10 }) },
  { id: 20, label: t('analytics.inventory.opt_top_contributors', { count: 20 }) },
  { id: 50, label: t('analytics.inventory.opt_top_contributors', { count: 50 }) }
])

const mainFilters = computed(() => [
  {
    type: 'text',
    key: 'searchQuery',
    label: t('analytics.inventory.search_product'),
    placeholder: t('common.placeholder.search_sku'),
    class: 'md:col-span-3'
  },
  {
    type: 'triselect',
    key: 'categoryId',
    label: t('common.label.product_category'),
    options: reportFilters.value.allCategories,
    optionLabel: 'label',
    trackBy: 'id',
    placeholder: t('common.filter.all_categories'),
    searchable: true,
    class: 'md:col-span-1'
  },
  {
    type: 'triselect',
    key: 'building',
    label: t('common.label.building'),
    options: reportFilters.value.allBuildings,
    placeholder: t('common.filter.all_buildings'),
    searchable: true
  },
  {
    type: 'triselect',
    key: 'purpose',
    label: t('analytics.inventory.purpose_label'),
    options: purposeOptions.value,
    optionLabel: 'label',
    trackBy: 'id',
    placeholder: t('analytics.inventory.purpose_placeholder')
  },
  {
    type: 'triselect',
    key: 'stockStatus',
    label: t('common.label.stock_status'),
    options: stockStatusOptions.value,
    optionLabel: 'label',
    trackBy: 'id',
    placeholder: t('common.filter.all_statuses')
  },
  {
    type: 'segmented',
    key: 'isPackage',
    label: t('analytics.inventory.type_label'),
    options: isPackageOptions.value
  }
])

const { themeColors, isDarkTheme, isThemeChanging } = useTheme()

onMounted(async () => {
  try {
    const res = await masterData.getReportFilters()
    if (res) {
      reportFilters.value.allBuildings = res.allBuildings || []
      reportFilters.value.purposes = res.purposes || []
    }

    const categories = await masterData.getCategories()
    reportFilters.value.allCategories = categories.map(c => ({ id: c.id, label: c.name }))
  } catch (error) {
    console.error('Gagal memuat filter laporan', error)
  }

  fetchStatistics()
})

// Formatters removed (using utility)

const labelColor = computed(() => themeColors.value.text)

const chartTopAssetsSeries = computed(() => {
  const sorted = [...statisticsList.value].sort((a, b) => b.total_value - a.total_value).slice(0, chartMaxCap.value)
  return [{ name: t('analytics.inventory.series_total_value'), data: sorted.map(i => i.total_value) }]
})
const chartTopAssetsOptions = computed(() => {
  const sorted = [...statisticsList.value].sort((a, b) => b.total_value - a.total_value).slice(0, chartMaxCap.value)
  return {
    chart: { type: 'bar', background: 'transparent', toolbar: { show: false } },
    plotOptions: { bar: { horizontal: true, borderRadius: 4 } },
    xaxis: {
      categories: sorted.map(i => i.sku),
      labels: {
        style: { colors: labelColor.value },
        formatter: function (val) {
          return 'Rp ' + val / 1000000 + 'M' // Simplification for ticks
        }
      }
    },
    yaxis: { labels: { style: { colors: labelColor.value, cssClass: 'text-[10px]' } } },
    colors: [themeColors.value.primary],
    theme: { mode: isDarkTheme.value ? 'dark' : 'light' },
    dataLabels: { enabled: false },
    tooltip: {
      theme: isDarkTheme.value ? 'dark' : 'light',
      y: {
        formatter: function (val) {
          return formatCurrency(val)
        }
      },
      x: {
        formatter: function (val) {
          const product = statisticsList.value.find(p => p.sku === val)
          return product ? product.name : val
        }
      }
    }
  }
})

const chartTopAssetProportionSeries = computed(() => {
  const sorted = [...statisticsList.value].sort((a, b) => b.total_value - a.total_value).slice(0, 5) // Hanya Top 5 untuk Pie Chart
  return sorted.map(i => i.total_value)
})
const chartTopAssetProportionOptions = computed(() => {
  const sorted = [...statisticsList.value].sort((a, b) => b.total_value - a.total_value).slice(0, 5)
  return {
    chart: { type: 'donut', background: 'transparent' },
    labels: sorted.map(i => i.sku),
    colors: [
      themeColors.value.primary,
      themeColors.value.accent,
      themeColors.value.warning,
      themeColors.value.success,
      themeColors.value.danger
    ],
    theme: { mode: isDarkTheme.value ? 'dark' : 'light' },
    plotOptions: { pie: { donut: { size: '65%' }, expandOnClick: false } },
    dataLabels: { enabled: false },
    legend: { position: 'bottom', labels: { colors: labelColor.value } },
    stroke: { show: false },
    tooltip: {
      theme: isDarkTheme.value ? 'dark' : 'light',
      y: {
        formatter: function (val) {
          return formatCurrency(val)
        }
      },
      x: {
        formatter: function (val) {
          const product = statisticsList.value.find(p => p.sku === val)
          return product ? product.name : val
        }
      }
    }
  }
})
</script>

<template>
  <div class="space-y-6 animate-fade-in">
    <div
      class="mb-6 border-b border-secondary/20 pb-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4"
    >
      <div>
        <h3 class="text-lg font-bold text-text">{{ t('analytics.inventory.page_title') }}</h3>
        <p class="text-sm text-text/50 mt-1">{{ t('analytics.inventory.page_subtitle') }}</p>
      </div>

      <div class="flex items-center gap-3 w-full md:w-auto">
        <FilterToggle v-model="showFilters" />
        <BaseTabs
          v-model="viewMode"
          :tabs="[
            { label: t('analytics.inventory.tab_table'), value: 'table' },
            { label: t('analytics.inventory.tab_chart'), value: 'chart' }
          ]"
        />
      </div>
    </div>

    <!-- Filter Controls -->
    <div v-show="showFilters" class="animate-fade-in-down">
      <FilterBar
        v-model="filterValues"
        :filters="mainFilters"
        @change="applyFilters"
        @clear="resetFilters"
      />
    </div>

    <!-- Main Content Layout -->
    <div class="flex flex-col lg:flex-row gap-6 items-start">
      <!-- Table Section -->
      <main
        class="flex-1 w-full min-w-0 bg-background border border-secondary rounded-xl overflow-hidden shadow-sm"
        v-if="viewMode === 'table'"
      >
        <!-- Stat Summary Bars -->
        <div
          class="grid grid-cols-2 md:grid-cols-4 border-b border-secondary/20 divide-x divide-y md:divide-y-0 divide-secondary/20"
        >
          <div class="p-4 bg-secondary/5">
            <span class="text-xs font-bold text-text/50 uppercase block mb-1">{{ t('analytics.inventory.total_displayed_sku') }}</span>
            <span class="text-2xl font-black">{{ formatNumber(statisticsList.length) }}</span>
          </div>
          <div class="p-4 bg-secondary/5">
            <span class="text-xs font-bold text-text/50 uppercase block mb-1">{{ t('analytics.inventory.total_units') }}</span>
            <span class="text-2xl font-black text-warning">{{
              formatNumber(statisticsList.reduce((acc, curr) => acc + curr.total_quantity, 0))
            }}</span>
          </div>
          <div class="p-4 bg-primary/5 col-span-2 md:col-span-2 items-center flex justify-between">
            <div>
              <span class="text-xs font-bold text-primary/70 uppercase block mb-1">{{ t('analytics.inventory.total_overall_value') }}</span>
              <span class="text-2xl font-black text-text">{{
                formatCurrency(statisticsList.reduce((acc, curr) => acc + curr.total_value, 0))
              }}</span>
            </div>
            <div class="text-4xl text-primary/80">
              <font-awesome-icon icon="fa-solid fa-vault" />
            </div>
          </div>
        </div>

        <div class="overflow-auto max-h-[600px] custom-scrollbar">
          <table class="w-full text-left text-sm whitespace-nowrap">
            <thead
              class="bg-background border-b border-secondary sticky top-0 z-10 after:absolute after:inset-0 after:bg-secondary/20 after:-z-10"
            >
              <tr>
                <th
                  @click="sortBy('sku')"
                  class="px-4 py-4 font-semibold text-text/80 cursor-pointer hover:bg-secondary/40 relative"
                >
                  <div class="flex items-center gap-2">
                    SKU <font-awesome-icon :icon="getSortIcon('sku')" class="text-xs opacity-50" />
                  </div>
                </th>
                <th
                  @click="sortBy('name')"
                  class="px-4 py-4 font-semibold text-text/80 cursor-pointer hover:bg-secondary/40 w-full min-w-[250px]"
                >
                  <div class="flex items-center gap-2">
                    {{ t('common.label.product_name') }}
                    <font-awesome-icon :icon="getSortIcon('name')" class="text-xs opacity-50" />
                  </div>
                </th>
                <th
                  @click="sortBy('price')"
                  class="px-4 py-4 font-semibold text-text/80 cursor-pointer hover:bg-secondary/40 text-right"
                >
                  <div class="flex items-center justify-end gap-1.5">
                    <span>{{ t('analytics.inventory.col_price_hpp') }}</span>
                    <ContextualHelpTip metric-id="inventory_value_hpp" />
                    <font-awesome-icon :icon="getSortIcon('price')" class="text-xs opacity-50" />
                  </div>
                </th>
                <th
                  @click="sortBy('total_quantity')"
                  class="px-4 py-4 font-semibold text-text/80 cursor-pointer hover:bg-secondary/40 text-center"
                >
                  <div class="flex items-center justify-center gap-1.5">
                    <span>{{ t('analytics.inventory.col_total_stock') }}</span>
                    <ContextualHelpTip metric-id="inventory_value_total_stock" />
                    <font-awesome-icon :icon="getSortIcon('total_quantity')" class="text-xs opacity-50" />
                  </div>
                </th>
                <th
                  @click="sortBy('total_value')"
                  class="px-4 py-4 font-semibold text-text/80 cursor-pointer hover:bg-secondary/40 text-right"
                >
                  <div class="flex items-center justify-end gap-1.5">
                    <span>{{ t('analytics.inventory.col_gross_value') }}</span>
                    <ContextualHelpTip metric-id="inventory_value_gross_value" />
                    <font-awesome-icon :icon="getSortIcon('total_value')" class="text-xs opacity-50" />
                  </div>
                </th>
                <th
                  @click="sortBy('percentage')"
                  class="px-4 py-4 font-semibold text-text/80 cursor-pointer hover:bg-secondary/40 text-center"
                >
                  <div class="flex justify-center items-center gap-1.5">
                    <span>{{ t('analytics.inventory.col_share') }}</span>
                    <ContextualHelpTip metric-id="inventory_value_share" placement="left" />
                    <font-awesome-icon :icon="getSortIcon('percentage')" class="text-xs opacity-50" />
                  </div>
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-secondary/20">
              <template v-if="isDataLoading">
                <tr>
                  <td colspan="6" class="text-center py-16 text-text/60">
                    <font-awesome-icon icon="fa-solid fa-circle-notch" spin class="text-3xl mb-4 text-primary" />
                    <p class="font-medium">{{ t('analytics.inventory.loading_valuation') }}</p>
                  </td>
                </tr>
              </template>
              <template v-else-if="displayedData.length === 0">
                <tr>
                  <td colspan="6" class="text-center py-16 text-text/60">
                    <font-awesome-icon icon="fa-solid fa-folder-open" class="text-3xl mb-4 opacity-50" />
                    <p class="font-medium">{{ t('common.empty.no_filter_data') }}</p>
                    <button
                      v-if="hasActiveFilters"
                      type="button"
                      data-testid="inventory-reset-filters"
                      class="mt-4 inline-flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-4 py-2 text-xs font-bold text-primary hover:bg-primary/20 transition-colors"
                      @click="resetFilters"
                    >
                      <font-awesome-icon icon="fa-solid fa-rotate-left" aria-hidden="true" />
                      {{ t('analytics.movement.reset_filters') }}
                    </button>
                  </td>
                </tr>
              </template>
              <template v-else>
                <template v-for="item in paginatedData" :key="item.sku">
                  <tr
                    @click="toggleRowExpand(item.sku, item.product_id)"
                    class="hover:bg-secondary/10 transition-colors cursor-pointer group"
                    :class="{ 'bg-primary/5': expandedRow === item.sku }"
                  >
                    <td class="px-4 py-3 font-medium text-text bg-background/50 border-r border-secondary/10 w-auto">
                      {{ item.sku }}
                    </td>
                    <td class="px-4 py-3 w-full">
                      <div class="whitespace-normal leading-tight font-medium text-text/90" :title="item.name">
                        {{ item.name }}
                      </div>
                      <div class="text-[10px] text-text/40 font-bold uppercase tracking-wider mt-1">
                        {{ item.category || 'NO-CATEGORY' }}
                      </div>
                    </td>
                    <td class="px-4 py-3 font-mono text-sm text-right whitespace-nowrap opacity-80">
                      {{ formatCurrency(item.price) }}
                    </td>
                    <td
                      class="px-4 py-3 font-black text-center text-base"
                      :class="
                        item.total_quantity < 0
                          ? 'text-danger'
                          : item.total_quantity === 0
                            ? 'text-text/30'
                            : 'text-primary'
                      "
                    >
                      {{ formatNumber(item.total_quantity) }}
                    </td>
                    <td
                      class="px-4 py-3 font-mono text-sm text-right whitespace-nowrap font-bold"
                      :class="item.total_value > 10000000 ? 'text-text' : 'text-text/70'"
                    >
                      {{ formatCurrency(item.total_value) }}
                    </td>
                    <td class="px-4 py-3 font-bold whitespace-nowrap text-center text-xs">
                      <span class="inline-block w-12 text-right">{{ item.percentage }}%</span>
                      <!-- Mini progress bar -->
                      <div
                        class="w-20 h-1.5 bg-secondary/30 rounded-full inline-block ml-2 align-middle overflow-hidden"
                      >
                        <div
                          class="h-full bg-primary"
                          :style="{
                            width: `${item.percentage}%`,
                            minWidth: item.percentage > 0 ? '2px' : '0'
                          }"
                        ></div>
                      </div>
                    </td>
                  </tr>
                  <!-- Expanded Detail Row -->
                  <tr v-if="expandedRow === item.sku">
                    <td colspan="6" class="p-0">
                      <div class="bg-primary/[0.03] border-t border-b border-primary/10 px-6 py-5 animate-fade-in">
                        <div class="my-2">
                          <div
                            class="flex flex-row items-center justify-between gap-3 my-2 border-t border-secondary/10"
                          >
                            <h5
                              class="text-xs font-semibold text-text/60 uppercase tracking-wider flex items-center gap-2"
                            >
                              <font-awesome-icon icon="fa-solid fa-building" class="text-primary/60" />
                              {{ t('analytics.inventory.building_dist_title') }}
                            </h5>
                            <button
                              @click.stop="openTimelineInvestigation(item.product_id)"
                              class="inline-flex items-center justify-end gap-2 px-4 py-2 rounded-lg bg-primary/10 text-primary text-sm font-semibold hover:bg-primary/20 transition-colors"
                            >
                              <font-awesome-icon icon="fa-solid fa-clock-rotate-left" />
                              {{ t('analytics.inventory.investigate_timeline') }}
                            </button>
                          </div>
                          <div
                            v-if="breakdownLoading[item.product_id]"
                            class="flex items-center gap-2 text-text/50 text-sm py-4"
                          >
                            <font-awesome-icon icon="fa-solid fa-circle-notch" spin class="text-primary" />
                            {{ t('analytics.inventory.loading_building') }}
                          </div>
                          <div
                            v-else-if="breakdownData[item.product_id]?.length > 0"
                            class="bg-background rounded-lg border border-secondary/20 overflow-hidden"
                          >
                            <table class="w-full text-sm">
                              <thead>
                                <tr class="bg-secondary/10 text-text/60">
                                  <th class="px-3 py-2 text-left font-semibold text-xs uppercase tracking-wider">
                                    {{ t('common.label.building') }}
                                  </th>
                                  <th class="px-3 py-2 text-right font-semibold text-xs uppercase tracking-wider">
                                    {{ t('analytics.inventory.col_physical_stock') }}
                                  </th>
                                  <th class="px-3 py-2 text-right font-semibold text-xs uppercase tracking-wider">
                                    {{ t('analytics.inventory.col_gross_value') }}
                                  </th>
                                  <th class="px-3 py-2 text-right font-semibold text-xs uppercase tracking-wider">
                                    {{ t('analytics.inventory.col_dist_pct') }}
                                  </th>
                                </tr>
                              </thead>
                              <tbody class="divide-y divide-secondary/10">
                                <tr
                                  v-for="bld in breakdownData[item.product_id]"
                                  :key="bld.building"
                                  class="hover:bg-secondary/5"
                                >
                                  <td class="px-3 py-2 font-medium text-text">
                                    <div class="flex items-center gap-1.5">
                                      <font-awesome-icon
                                        icon="fa-solid fa-warehouse"
                                        class="text-[10px] text-text/30"
                                      />
                                      {{ bld.building }}
                                    </div>
                                  </td>
                                  <td
                                    class="px-3 py-2 text-right font-medium"
                                    :class="bld.current_stock < 0 ? 'text-danger' : 'text-text'"
                                  >
                                    {{ formatNumber(bld.current_stock) }}
                                  </td>
                                  <td class="px-3 py-2 text-right font-medium text-primary">
                                    {{ formatCurrency(bld.current_stock * item.price) }}
                                  </td>
                                  <td class="px-3 py-2 text-right font-medium text-text/80">
                                    {{
                                      (item.total_quantity > 0
                                        ? (bld.current_stock / item.total_quantity) * 100
                                        : 0
                                      ).toFixed(1)
                                    }}%
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>
                          <div v-else class="text-text/40 text-xs py-3">
                            {{ t('analytics.inventory.no_building_dist') }}
                          </div>
                        </div>
                      </div>
                    </td>
                  </tr>
                </template>
              </template>
            </tbody>
          </table>
        </div>
        <div class="border-t border-secondary/20 bg-secondary/5 flex flex-col sm:flex-row items-center justify-between">
          <BasePagination :pagination="pagination" @changePage="handleChangePage" @update:limit="handleUpdateLimit" />
        </div>
      </main>

      <main class="flex-1 w-full min-w-0" v-else>
        <!-- Chart Controls -->
        <div class="flex justify-end mb-4 animate-fade-in" v-if="statisticsList.length > 0">
          <div class="flex items-center gap-3 w-64">
            <span class="text-sm font-semibold text-text/70 whitespace-nowrap">{{ t('analytics.inventory.display_rank') }}</span>
            <BaseSelect v-model="chartMaxCap" :options="chartMaxCapOptions" emitValue :searchable="false" />
          </div>
        </div>

        <!-- Chart Dashboard -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-6 animate-fade-in md:pb-12" v-if="statisticsList.length > 0">
          <!-- Card: Top Assets Proportion -->
          <StatsChartCard
            :title="t('analytics.inventory.chart_top5_proportion')"
            help-metric-id="inventory_value_share"
          >
            <template #insight>{{ top5AssetTakeaway }}</template>
            <div class="flex-1 flex items-center justify-center -ml-4">
              <VueApexCharts
                v-if="!isThemeChanging"
                width="110%"
                height="320"
                type="donut"
                :options="chartTopAssetProportionOptions"
                :series="chartTopAssetProportionSeries"
              />
            </div>
          </StatsChartCard>

          <!-- Card: Top Assets -->
          <StatsChartCard
            :title="t('analytics.inventory.chart_top_assets', { count: chartMaxCap })"
            help-metric-id="inventory_value_gross_value"
            class="md:col-span-2"
          >
            <template #insight>{{ topAssetsCountTakeaway }}</template>
            <VueApexCharts
              v-if="!isThemeChanging"
              width="100%"
              height="500"
              type="bar"
              :options="chartTopAssetsOptions"
              :series="chartTopAssetsSeries"
            />
          </StatsChartCard>
        </div>

        <div
          v-else
          class="bg-background border border-secondary rounded-xl p-16 flex flex-col items-center justify-center text-center shadow-sm"
        >
          <font-awesome-icon icon="fa-solid fa-chart-pie" class="text-4xl mb-4 text-text/30" />
          <h4 class="font-bold text-text text-lg">{{ t('analytics.inventory.no_visualization') }}</h4>
          <p class="text-text/60 mt-2 text-sm max-w-sm">{{ t('analytics.inventory.no_visualization_desc') }}</p>
          <button
            v-if="hasActiveFilters"
            type="button"
            class="mt-4 inline-flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-4 py-2 text-xs font-bold text-primary hover:bg-primary/20 transition-colors"
            @click="resetFilters"
          >
            <font-awesome-icon icon="fa-solid fa-rotate-left" aria-hidden="true" />
            {{ t('analytics.movement.reset_filters') }}
          </button>
        </div>
      </main>
    </div>

    <StockTimelineModal :show="showTimelineModal" :productId="selectedProductId" @close="showTimelineModal = false" />
  </div>
</template>
