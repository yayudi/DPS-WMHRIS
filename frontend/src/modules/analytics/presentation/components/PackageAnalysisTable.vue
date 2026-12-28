<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { dayjs } from '@/core/utils/time'
import { useI18n } from '@/core/infrastructure/localization'
import FilterBar from '@/core/presentation/components/ui/FilterBar.vue'
import FilterToggle from '@/core/presentation/components/ui/FilterToggle.vue'
import BasePagination from '@/core/presentation/components/ui/BasePagination.vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import PageContainer from '@/core/presentation/components/ui/PageContainer.vue'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'
import { usePagination } from '@/core/presentation/composables/usePagination'
import { analyticsApi } from '@/modules/analytics/infrastructure/analytics.api'
import { serializeFilterParams } from '@/core/utils/filterParams'
import { formatNumber } from '@/core/utils/formatters'
import { useMasterDataStore } from '@/modules/master_data/application/masterData.store'
import ContextualHelpBanner from '@/core/presentation/components/ui/ContextualHelpBanner.vue'
import ContextualHelpTip from '@/core/presentation/components/ui/ContextualHelpTip.vue'

const { t, getMonthOptions } = useI18n()
const masterStore = useMasterDataStore()
const isDataLoading = ref(false)
const analysisData = ref<any[]>([])
const expandedRows = ref<(string | number)[]>([])
const showFilters = ref(false)

const filterValues = ref({
  reportType: 'monthly',
  year: new Date().getFullYear(),
  selectedMonth: ('0' + (new Date().getMonth() + 1)).slice(-2),
  startDate: dayjs().startOf('month').format('YYYY-MM-DD'),
  endDate: dayjs().endOf('month').format('YYYY-MM-DD'),
  searchQuery: '',
  packageCategoryId: { include: [] as string[], exclude: [] as string[] },
  componentCategoryId: { include: [] as string[], exclude: [] as string[] },
  stockStatus: { include: [] as string[], exclude: [] as string[] }
})


const reportTypeOptions = computed(() => [
  { value: 'monthly', label: t('common.label.month'), icon: 'fa-solid fa-calendar' },
  { value: 'annual', label: t('analytics.reports.year'), icon: 'fa-solid fa-calendar-days' },
  { value: 'custom', label: t('analytics.shop.opt_custom'), icon: 'fa-solid fa-calendar-plus' }
])

const availableMonths = computed(() => getMonthOptions('long'))

const availableYears = computed(() => {
  const current = new Date().getFullYear()
  return Array.from({ length: 7 }, (_, i) => current - 5 + i)
})

const getApiPayload = () => {
  let startDate, endDate
  if (filterValues.value.reportType === 'annual') {
    startDate = `${filterValues.value.year}-01-01`
    endDate = `${filterValues.value.year}-12-31`
  } else if (filterValues.value.reportType === 'monthly') {
    const d = new Date(`${filterValues.value.year}-${filterValues.value.selectedMonth}-02`)
    startDate = dayjs(d).startOf('month').format('YYYY-MM-DD')
    endDate = dayjs(d).endOf('month').format('YYYY-MM-DD')
  } else {
    startDate = filterValues.value.startDate
    endDate = filterValues.value.endDate
  }
  return serializeFilterParams({
    startDate,
    endDate,
    categoryId: filterValues.value.componentCategoryId,
    packageCategoryId: filterValues.value.packageCategoryId,
    stockStatus: filterValues.value.stockStatus,
    searchQuery: filterValues.value.searchQuery,
    limit: 1000 // Get a large amount of data for client-side pagination
  })
}

const mainFilters = computed(() => {
  const filters = [{ type: 'segmented', key: 'reportType', label: t('analytics.shop.report_type'), options: reportTypeOptions.value }]

  if (filterValues.value.reportType === 'annual') {
    filters.push({
      type: 'select',
      key: 'year',
      label: t('analytics.reports.year'),
      options: availableYears.value.map(y => ({ value: y, label: y.toString() })),
      clearable: false,
      searchable: false
    })
  } else if (filterValues.value.reportType === 'monthly') {
    filters.push({
      type: 'select',
      key: 'selectedMonth',
      label: t('common.label.month'),
      options: availableMonths.value,
      clearable: false,
      searchable: false,
      placeholder: t('analytics.reports.select_month')
    })
    filters.push({
      type: 'select',
      key: 'year',
      label: t('analytics.reports.year'),
      options: availableYears.value.map(y => ({ value: y, label: y.toString() })),
      clearable: false,
      searchable: false
    })
  } else {
    filters.push({ type: 'daterange', keyStart: 'startDate', keyEnd: 'endDate', label: t('analytics.reports.date_range') })
  }

  // Stock Status Filter (Local Frontend TriState)
  filters.push({
    type: 'triselect',
    key: 'stockStatus',
    label: t('common.label.status'),
    options: [
      { id: 'SAFE', label: t('analytics.movement.status_safe') },
      { id: 'WARNING', label: t('analytics.package.status_warning') },
      { id: 'DEFICIT', label: t('analytics.package.status_deficit') }
    ],
    placeholder: t('common.filter.all_statuses')
  })

  // Category Filters (TriState)
  if (masterStore.categories && masterStore.categories.length > 0) {
    const catOptions = masterStore.categories.map(c => ({ id: c.id, label: c.name }))
    filters.push({
      type: 'triselect',
      key: 'componentCategoryId',
      label: t('analytics.package.category_component'),
      options: catOptions,
      placeholder: t('analytics.package.all_components'),
      searchable: true
    })
    // Note: If you want to filter package category locally or server side later, it's ready as triselect too
    filters.push({
      type: 'triselect',
      key: 'packageCategoryId',
      label: t('analytics.package.category_package'),
      options: catOptions,
      placeholder: t('analytics.package.all_packages'),
      searchable: true
    })
  }

  return filters
})

const fetchStatistics = async () => {
  const payload = getApiPayload()
  if (!payload.startDate || !payload.endDate) return
  isDataLoading.value = true
  try {
    const data = await analyticsApi.fetchPackageAnalysis(payload)
    analysisData.value = data || []
    expandedRows.value = []
  } catch (error) {
    console.error(error)
  } finally {
    isDataLoading.value = false
  }
}

onMounted(async () => {
  await masterStore.getCategories()
  fetchStatistics()
})

const applyFilters = () => {
  pagination.page = 1
  fetchStatistics()
}

const toggleRow = (id: string | number) => {
  const index = expandedRows.value.indexOf(id)
  if (index === -1) {
    expandedRows.value.push(id)
  } else {
    expandedRows.value.splice(index, 1)
  }
}

const filteredAnalysisData = computed(() => {
  let result = analysisData.value || []

  // Filter 1: Kategori Paket (Frontend TriState)
  if (
    filterValues.value.packageCategoryId.include.length > 0 ||
    filterValues.value.packageCategoryId.exclude.length > 0
  ) {
    result = result.filter(item => {
      let isIncluded = true
      let isExcluded = false

      if (filterValues.value.packageCategoryId.include.length > 0) {
        // Must belong to at least one package in the included categories
        isIncluded = item.packages.some(pkg =>
          filterValues.value.packageCategoryId.include.includes(pkg.package_category_id)
        )
      }

      if (filterValues.value.packageCategoryId.exclude.length > 0) {
        isExcluded = item.packages.some(pkg =>
          filterValues.value.packageCategoryId.exclude.includes(pkg.package_category_id)
        )
      }

      return isIncluded && !isExcluded
    })
  }

  // Filter 2: Status Stok (Frontend TriState)
  if (filterValues.value.stockStatus.include.length > 0) {
    result = result.filter(item => filterValues.value.stockStatus.include.includes(item.status))
  }
  if (filterValues.value.stockStatus.exclude.length > 0) {
    result = result.filter(item => !filterValues.value.stockStatus.exclude.includes(item.status))
  }

  return result
})

// Pagination is handled automatically by usePagination
const {
  paginatedData,
  meta: pagination,
  changePage: handleChangePage,
  changePageSize: handleUpdateLimit
} = usePagination({
  totalItems: filteredAnalysisData,
  storageKey: 'packageAnalysisPageSize',
  initialLimit: 25
})
const getStatusBadge = status => {
  if (status === 'SAFE') return 'bg-success/10 text-success-ink border-success/20'
  if (status === 'WARNING') return 'bg-warning/10 text-warning-ink border-warning/20'
  if (status === 'DEFICIT') return 'bg-danger/10 text-danger border-danger/20'
  return 'bg-secondary/10 text-text/50 border-secondary/20'
}

const getStatusText = (status: string) => {
  if (status === 'SAFE') return t('analytics.movement.status_safe')
  if (status === 'WARNING') return t('analytics.package.status_warning')
  if (status === 'DEFICIT') return t('analytics.package.status_deficit')
  return status
}

const resetFilters = (): void => {
  filterValues.value = {
    reportType: 'monthly',
    year: new Date().getFullYear(),
    selectedMonth: ('0' + (new Date().getMonth() + 1)).slice(-2),
    startDate: dayjs().startOf('month').format('YYYY-MM-DD'),
    endDate: dayjs().endOf('month').format('YYYY-MM-DD'),
    searchQuery: '',
    packageCategoryId: { include: [], exclude: [] },
    componentCategoryId: { include: [], exclude: [] },
    stockStatus: { include: [], exclude: [] }
  }
  applyFilters()
}

const hasActiveFilters = computed(() => {
  const f = filterValues.value
  const currentYear = new Date().getFullYear()
  const currentMonth = ('0' + (new Date().getMonth() + 1)).slice(-2)
  return (
    f.reportType !== 'monthly' ||
    f.year !== currentYear ||
    f.selectedMonth !== currentMonth ||
    f.searchQuery.trim() !== '' ||
    f.packageCategoryId.include.length > 0 ||
    f.packageCategoryId.exclude.length > 0 ||
    f.componentCategoryId.include.length > 0 ||
    f.componentCategoryId.exclude.length > 0 ||
    f.stockStatus.include.length > 0 ||
    f.stockStatus.exclude.length > 0
  )
})

const packageStatusSummary = computed(() => {
  let deficit = 0
  let warning = 0
  for (const item of filteredAnalysisData.value) {
    if (item.status === 'DEFICIT') deficit++
    else if (item.status === 'WARNING') warning++
  }
  return { deficit, warning, total: filteredAnalysisData.value.length }
})
</script>

<template>
  <PageContainer class="gap-5">
    <div class="border-b border-border/80 pb-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
      <div>
        <h3 class="text-lg font-bold text-text">{{ t('analytics.package.page_title') }}</h3>
        <p class="text-sm text-muted mt-1">{{ t('analytics.package.page_subtitle') }}</p>
      </div>
      <div class="flex items-center w-full md:w-auto">
        <FilterToggle v-model="showFilters" />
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

    <!-- Loading -->
    <SurfaceCard
      v-if="isDataLoading"
      as="main"
      padding="lg"
      class="py-16 flex flex-col items-center justify-center text-center"
    >
      <font-awesome-icon icon="fa-solid fa-circle-notch" spin class="text-4xl mb-4 text-primary" />
      <p class="font-medium text-muted">{{ t('analytics.package.loading') }}</p>
    </SurfaceCard>

    <!-- Empty State -->
    <SurfaceCard
      v-else-if="analysisData.length === 0"
      as="main"
      padding="lg"
      class="py-16 flex flex-col items-center justify-center text-center"
    >
      <font-awesome-icon icon="fa-solid fa-box-open" class="text-4xl mb-4 text-muted/40" />
      <h4 class="font-bold text-text text-lg">{{ t('analytics.package.empty_title') }}</h4>
      <p class="text-muted mt-2 text-sm max-w-sm">
        {{ t('analytics.package.empty_desc') }}
      </p>
      <BaseButton
        v-if="hasActiveFilters"
        data-testid="package-reset-filters"
        size="sm"
        variant="soft"
        tone="primary"
        icon="fa-solid fa-rotate-left"
        class="mt-4"
        @click="resetFilters"
      >
        {{ t('analytics.movement.reset_filters') }}
      </BaseButton>
    </SurfaceCard>

    <!-- Data Table -->
    <template v-else>
      <ContextualHelpBanner
        hint-id="analytics.package.status_insight"
        data-testid="package-status-insight"
        icon="fa-solid fa-lightbulb"
        icon-class="text-warning"
        tone="muted"
        rounded="xl"
        align="start"
        class="text-text/80"
      >
        {{
          t('analytics.package.insight_summary', {
            deficit: packageStatusSummary.deficit,
            warning: packageStatusSummary.warning,
            total: packageStatusSummary.total
          })
        }}
      </ContextualHelpBanner>

      <SurfaceCard variant="table" class="animate-fade-in">
        <div class="overflow-x-auto custom-scrollbar bg-surface">
          <table class="w-full text-left text-sm whitespace-nowrap border-collapse">
            <thead class="bg-surface border-b border-border sticky top-0 z-10 text-[11px] uppercase tracking-wider text-muted">
              <tr>
                <th class="px-4 py-3 w-10"></th>
                <th class="px-4 py-3 font-semibold text-text/80">{{ t('analytics.package.col_component_sku') }}</th>
                <th class="px-4 py-3 font-semibold text-text/80">{{ t('analytics.package.col_component_name') }}</th>
                <th class="px-4 py-3 font-semibold text-text/80 text-right">{{ t('common.label.current_stock') }}</th>
                <th class="px-4 py-3 font-semibold text-text/80 text-right">
                  <div class="inline-flex items-center justify-end gap-1.5">
                    <span>{{ t('analytics.package.col_total_needed') }}</span>
                    <ContextualHelpTip metric-id="package_total_needed" />
                  </div>
                </th>
                <th class="px-4 py-3 font-semibold text-text/80 text-right">
                  <div class="inline-flex items-center justify-end gap-1.5">
                    <span>{{ t('common.label.deficit') }}</span>
                    <ContextualHelpTip metric-id="package_deficit" />
                  </div>
                </th>
                <th class="px-4 py-3 font-semibold text-text/80 text-center">
                  <div class="inline-flex items-center justify-center gap-1.5">
                    <span>{{ t('common.label.status') }}</span>
                    <ContextualHelpTip metric-id="package_status" placement="left" />
                  </div>
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-secondary/20">
              <template v-for="item in paginatedData" :key="item.component_product_id">
                <tr
                  class="hover:bg-secondary/5 transition-colors cursor-pointer group"
                  @click="toggleRow(item.component_product_id)"
                >
                  <td class="px-4 py-3 text-center text-text/40 group-hover:text-primary transition-colors">
                    <font-awesome-icon
                      :icon="
                        expandedRows.includes(item.component_product_id)
                          ? 'fa-solid fa-chevron-down'
                          : 'fa-solid fa-chevron-right'
                      "
                      class="transition-transform duration-200"
                    />
                  </td>
                  <td class="px-4 py-3 font-mono text-xs text-text/70">{{ item.sku }}</td>
                  <td class="px-4 py-3 font-medium text-text">{{ item.name }}</td>
                  <td class="px-4 py-3 text-right font-mono">{{ formatNumber(item.current_stock) }}</td>
                  <td class="px-4 py-3 text-right font-mono font-bold">{{ formatNumber(item.total_needed) }}</td>
                  <td
                    class="px-4 py-3 text-right font-mono font-bold"
                    :class="item.deficit > 0 ? 'text-danger' : 'text-text/30'"
                  >
                    {{ item.deficit > 0 ? '-' + formatNumber(item.deficit) : '0' }}
                  </td>
                  <td class="px-4 py-3 text-center">
                    <span
                      class="px-2 py-1 border rounded-md text-xs font-bold inline-block min-w-[80px]"
                      :class="getStatusBadge(item.status)"
                    >
                      {{ getStatusText(item.status) }}
                    </span>
                  </td>
                </tr>

                <!-- Expanded Row for Package Details -->
                <tr v-if="expandedRows.includes(item.component_product_id)" class="bg-secondary/15 border-t-0">
                  <td colspan="7" class="p-0">
                    <div class="px-10 py-4 border-l-4 border-primary/40">
                      <p class="text-xs font-bold text-muted uppercase tracking-wider mb-3">
                        {{ t('analytics.package.expanded_section_title') }}
                      </p>
                      <table
                        class="w-full text-left text-xs bg-surface rounded-lg overflow-hidden border border-border/80"
                      >
                        <thead class="bg-secondary/15 text-muted border-b border-border/70">
                          <tr>
                            <th class="px-3 py-2 font-semibold">{{ t('master_data.package.sku') }}</th>
                            <th class="px-3 py-2 font-semibold">{{ t('common.label.package_name') }}</th>
                            <th class="px-3 py-2 font-semibold text-right">{{ t('analytics.package.col_sold') }}</th>
                            <th class="px-3 py-2 font-semibold text-right">{{ t('analytics.package.col_qty_per_package') }}</th>
                            <th class="px-3 py-2 font-semibold text-right">
                              <div class="inline-flex items-center justify-end gap-1.5">
                                <span>{{ t('analytics.package.col_subtotal_needed') }}</span>
                                <ContextualHelpTip metric-id="package_subtotal_needed" placement="left" />
                              </div>
                            </th>
                          </tr>
                        </thead>
                        <tbody class="divide-y divide-secondary/10">
                          <tr v-for="(pkg, idx) in item.packages" :key="idx" class="hover:bg-secondary/5">
                            <td class="px-3 py-2 font-mono text-text/70">{{ pkg.package_sku }}</td>
                            <td class="px-3 py-2">{{ pkg.package_name }}</td>
                            <td class="px-3 py-2 text-right font-mono">{{ formatNumber(pkg.sold) }}</td>
                            <td class="px-3 py-2 text-right font-mono">{{ formatNumber(pkg.qty_per_package) }}</td>
                            <td class="px-3 py-2 text-right font-mono font-bold">
                              {{ formatNumber(pkg.subtotal_needed) }}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>
        <template v-if="pagination.total > 0" #footer>
          <BasePagination
            :pagination="pagination"
            :docked="true"
            @changePage="handleChangePage"
            @update:limit="handleUpdateLimit"
          />
        </template>
      </SurfaceCard>
    </template>
  </PageContainer>
</template>

<style scoped>
.animate-fade-in {
  animation: fadeIn 0.4s ease-out forwards;
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(5px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
