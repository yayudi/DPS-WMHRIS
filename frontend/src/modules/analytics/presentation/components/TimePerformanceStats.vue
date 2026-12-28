<script setup lang="ts">
import { ref, onMounted, computed, defineAsyncComponent } from 'vue'
import { dayjs } from '@/core/utils/time'
import { useTheme } from '@/core/presentation/composables/useTheme'
import { useI18n } from '@/core/presentation/composables/useI18n'
import DateRangeFilter from '@/core/presentation/components/ui/DateRangeFilter.vue'
import SearchInput from '@/core/presentation/components/ui/SearchInput.vue'
import BaseSelect from '@/core/presentation/components/ui/BaseSelect.vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import PageContainer from '@/core/presentation/components/ui/PageContainer.vue'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'
import { analyticsApi } from '@/modules/analytics/infrastructure/analytics.api'
import { serializeFilterParams } from '@/core/utils/filterParams'
import { useMasterDataStore } from '@/modules/master_data/application/masterData.store'
import ContextualHelpBanner from '@/core/presentation/components/ui/ContextualHelpBanner.vue'
import ContextualHelpTip from '@/core/presentation/components/ui/ContextualHelpTip.vue'

const { t, getMonthName, getMonthOptions } = useI18n()
const masterData = useMasterDataStore()
const VueApexCharts = defineAsyncComponent(() => import('vue3-apexcharts'))

const isDataLoading = ref(false)
const timelineList = ref<any[]>([])

const filterValues = ref({
  reportType: 'monthly',
  year: new Date().getFullYear(),
  selectedMonth: ('0' + (new Date().getMonth() + 1)).slice(-2),
  startDate: dayjs().startOf('month').format('YYYY-MM-DD'),
  endDate: dayjs().endOf('month').format('YYYY-MM-DD'),
  searchQuery: '',
  buildings: [] as string[]
})

const reportFilters = ref<{
  allBuildings: any[]
}>({
  allBuildings: []
})

const { themeColors, isDarkTheme, isThemeChanging } = useTheme()

onMounted(async () => {
  try {
    const res = await masterData.getReportFilters()
    if (res && res.allBuildings) {
      reportFilters.value.allBuildings = res.allBuildings
    }
  } catch (error) {
    console.error('Gagal memuat filter laporan lokasi', error)
  }
  fetchStatistics()
})

const activeResolution = ref('daily')

const reportTypeOptions = computed(() => [
  { id: 'monthly', label: t('analytics.time_perf.opt_monthly') },
  { id: 'annual', label: t('analytics.time_perf.opt_annual') },
  { id: 'custom', label: t('analytics.time_perf.opt_custom') }
])

const availableMonths = computed(() => getMonthOptions('long'))

const availableYears = computed(() => {
  const current = new Date().getFullYear()
  const years = []
  for (let i = current - 5; i <= current + 1; i++) {
    years.push(i)
  }
  return years
})

const getApiPayload = () => {
  let startDate, endDate, timeResolution
  if (filterValues.value.reportType === 'annual') {
    startDate = `${filterValues.value.year}-01-01`
    endDate = `${filterValues.value.year}-12-31`
    timeResolution = 'monthly'
  } else if (filterValues.value.reportType === 'monthly') {
    const d = new Date(`${filterValues.value.year}-${filterValues.value.selectedMonth}-02`)
    startDate = dayjs(d).startOf('month').format('YYYY-MM-DD')
    endDate = dayjs(d).endOf('month').format('YYYY-MM-DD')
    timeResolution = 'daily'
  } else {
    startDate = filterValues.value.startDate
    endDate = filterValues.value.endDate
    timeResolution = 'daily'
  }
  return {
    startDate,
    endDate,
    searchQuery: filterValues.value.searchQuery,
    buildings: filterValues.value.buildings,
    timeResolution
  }
}

const fetchStatistics = async () => {
  const payloadReq = getApiPayload()
  if (!payloadReq.startDate || !payloadReq.endDate) return

  isDataLoading.value = true
  activeResolution.value = payloadReq.timeResolution

  try {
    const response = await analyticsApi.getStockMovementStatistics(serializeFilterParams(payloadReq))
    const payload = response?.data || response

    if (payload && !Array.isArray(payload) && payload.timeline) {
      timelineList.value = payload.timeline || []
    } else {
      timelineList.value = []
    }
  } catch (error) {
    console.error(error) // Auto-added to prevent unused var
  } finally {
    isDataLoading.value = false
  }
}

const applyFilters = () => {
  fetchStatistics()
}

const labelColor = computed(() => themeColors.value.text)

const chartTimelineSeries = computed(() => {
  return [
    { name: t('analytics.overview.series_inbound'), data: timelineList.value.map(t => t.total_in) },
    { name: t('analytics.time_perf.series_out'), data: timelineList.value.map(t => t.total_out * -1) }
  ]
})

const chartTimelineOptions = computed(() => {
  const shortMonths = getMonthOptions('short')
  return {
    chart: { type: 'bar', stacked: true, background: 'transparent', toolbar: { show: false } },
    colors: [themeColors.value.success, themeColors.value.danger],
    plotOptions: { bar: { borderRadius: 4, columnWidth: '40%' } },
    xaxis: {
      categories: timelineList.value.map(t => t.date),
      labels: {
        style: { colors: labelColor.value, cssClass: 'text-xs' },
        formatter: (val: string) => {
          if (!val) return val
          const parts = val.split('-')
          if (activeResolution.value === 'monthly') {
            // Format YYYY-MM
            const m = parseInt(parts[1], 10)
            return shortMonths[m - 1]?.label || val
          }
          return parts.length >= 3 ? `${parts[2]}/${parts[1]}` : val
        }
      }
    },
    yaxis: {
      labels: {
        style: { colors: labelColor.value },
        formatter: (val: number) => Math.abs(Math.round(val))
      }
    },
    theme: { mode: isDarkTheme.value ? 'dark' : 'light' },
    dataLabels: { enabled: false },
    legend: { position: 'top', labels: { colors: labelColor.value } },
    tooltip: {
      theme: isDarkTheme.value ? 'dark' : 'light',
      y: {
        formatter: (val: number) => Math.abs(val) + ' Pcs'
      }
    }
  }
})

// Table sorting
const sortDesc = ref(true)

const displayedData = computed(() => {
  return [...timelineList.value].sort((a, b) => {
    if (a.date < b.date) return sortDesc.value ? 1 : -1
    if (a.date > b.date) return sortDesc.value ? -1 : 1
    return 0
  })
})

const toggleSort = () => {
  sortDesc.value = !sortDesc.value
}

const periodTotals = computed(() => {
  let totalIn = 0
  let totalOut = 0
  for (const row of timelineList.value) {
    totalIn += Number(row.total_in) || 0
    totalOut += Number(row.total_out) || 0
  }
  return { totalIn, totalOut, net: totalIn - totalOut }
})

const hasActiveFilters = computed(() => {
  const f = filterValues.value
  const currentYear = new Date().getFullYear()
  const currentMonth = ('0' + (new Date().getMonth() + 1)).slice(-2)
  return (
    f.reportType !== 'monthly' ||
    f.year !== currentYear ||
    f.selectedMonth !== currentMonth ||
    f.searchQuery.trim() !== '' ||
    f.buildings.length > 0
  )
})

const resetFilters = (): void => {
  filterValues.value = {
    reportType: 'monthly',
    year: new Date().getFullYear(),
    selectedMonth: ('0' + (new Date().getMonth() + 1)).slice(-2),
    startDate: dayjs().startOf('month').format('YYYY-MM-DD'),
    endDate: dayjs().endOf('month').format('YYYY-MM-DD'),
    searchQuery: '',
    buildings: []
  }
  fetchStatistics()
}
</script>

<template>
  <PageContainer class="gap-5">
    <div class="border-b border-border/80 pb-4">
      <h3 class="text-lg font-bold text-text">{{ t('nav.time_performance') }}</h3>
      <p class="text-sm text-muted mt-1">
        {{ t('analytics.time_perf.subtitle') }}
      </p>
    </div>

    <!-- Filter Controls -->
    <SurfaceCard padding="sm" class="flex flex-col gap-4">
      <div class="grid grid-cols-1 md:grid-cols-3 gap-4 mb-2">
        <!-- Tipe Laporan -->
        <div>
          <label class="block text-xs font-semibold text-muted mb-2">{{
            t('analytics.shop.report_type')
          }}</label>
          <BaseSelect v-model="filterValues.reportType" :options="reportTypeOptions" emitValue :searchable="false" />
        </div>

        <!-- Rentang Tanggal / Bulan / Tahun -->
        <div>
          <label class="block text-xs font-semibold text-muted mb-2">{{
            t('analytics.time_perf.specific_time')
          }}</label>

          <div v-if="filterValues.reportType === 'annual'">
            <BaseSelect v-model="filterValues.year" :options="availableYears" emitValue :searchable="false" />
          </div>

          <div v-else-if="filterValues.reportType === 'monthly'" class="flex gap-2">
            <BaseSelect
              v-model="filterValues.selectedMonth"
              :options="availableMonths"
              track-by="value"
              emitValue
              :searchable="false"
              class="w-1/2"
            />
            <BaseSelect
              v-model="filterValues.year"
              :options="availableYears"
              emitValue
              :searchable="false"
              class="w-1/2"
            />
          </div>

          <div v-else>
            <DateRangeFilter
              v-model:startDate="filterValues.startDate"
              v-model:endDate="filterValues.endDate"
              align="left"
            />
          </div>
        </div>

        <!-- Filter Nama / SKU -->
        <div>
          <label class="block text-xs font-semibold text-muted mb-2">{{
            t('analytics.time_perf.search_label')
          }}</label>
          <SearchInput v-model="filterValues.searchQuery" :placeholder="t('common.placeholder.search_sku')" />
        </div>
      </div>

      <!-- Advanced Filters Row -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-border/70 pt-4">
        <!-- Gedung -->
        <div>
          <label class="block text-xs font-semibold text-muted mb-2">{{
            t('analytics.time_perf.building_label')
          }}</label>
          <BaseSelect
            v-model="filterValues.buildings"
            :options="reportFilters.allBuildings"
            :multiple="true"
            :placeholder="t('common.filter.all_buildings')"
          />
        </div>

        <div class="flex items-start pt-6">
          <BaseButton
            size="md"
            variant="solid"
            tone="primary"
            block
            :loading="isDataLoading"
            @click="applyFilters"
          >
            {{ t('analytics.time_perf.btn_apply') }}
          </BaseButton>
        </div>
      </div>
    </SurfaceCard>

    <!-- Main Chart Section -->
    <SurfaceCard
      v-if="isDataLoading"
      as="main"
      padding="lg"
      class="py-16 flex flex-col items-center justify-center text-center"
    >
      <font-awesome-icon icon="fa-solid fa-circle-notch" spin class="text-4xl mb-4 text-primary" />
      <p class="font-medium text-muted">{{ t('analytics.time_perf.loading') }}</p>
    </SurfaceCard>

    <template v-else-if="timelineList.length > 0">
      <SurfaceCard padding="lg" class="animate-fade-in w-full">
        <h4 class="font-bold text-text text-lg mb-2">{{ t('analytics.time_perf.chart_title') }}</h4>
        <p class="text-xs md:text-sm text-muted mb-3">
          {{ t('analytics.time_perf.chart_desc') }}
        </p>

        <ContextualHelpBanner
          hint-id="analytics.time_perf.insight"
          data-testid="time-perf-insight"
          icon="fa-solid fa-lightbulb"
          icon-class="text-warning"
          tone="muted"
          align="start"
          class="mb-5 text-text/85"
        >
          {{
            t('analytics.time_perf.insight_totals', {
              totalIn: periodTotals.totalIn,
              totalOut: periodTotals.totalOut,
              net: `${periodTotals.net > 0 ? '+' : ''}${periodTotals.net}`
            })
          }}
        </ContextualHelpBanner>

        <div class="w-full block">
          <VueApexCharts
            v-if="!isThemeChanging"
            width="100%"
            height="450"
            type="bar"
            :options="chartTimelineOptions"
            :series="chartTimelineSeries"
          />
        </div>
      </SurfaceCard>

      <!-- Data Table -->
      <SurfaceCard variant="table" class="animate-fade-in">
        <template #header>
          <h4 class="font-bold text-text text-sm uppercase">{{ t('analytics.time_perf.table_title') }}</h4>
        </template>
        <div class="overflow-auto max-h-[500px] custom-scrollbar bg-surface">
          <table class="w-full text-left text-sm whitespace-nowrap border-collapse">
            <thead class="bg-surface border-b border-border sticky top-0 z-10 text-[11px] uppercase tracking-wider text-muted">
              <tr>
                <th
                  @click="toggleSort"
                  class="px-6 py-3.5 font-bold cursor-pointer hover:bg-secondary/20 w-[200px]"
                >
                  <div class="flex items-center gap-2">
                    {{ t('analytics.time_perf.col_period') }}
                    <font-awesome-icon
                      :icon="sortDesc ? 'fa-solid fa-sort-down' : 'fa-solid fa-sort-up'"
                      class="text-xs opacity-50"
                    />
                  </div>
                </th>
                <th class="px-6 py-3.5 font-bold text-center">
                  <div class="inline-flex items-center justify-center gap-1.5">
                    <span>{{ t('analytics.time_perf.col_inbound') }}</span>
                    <ContextualHelpTip metric-id="time_perf_inbound" />
                  </div>
                </th>
                <th class="px-6 py-3.5 font-bold text-center">
                  <div class="inline-flex items-center justify-center gap-1.5">
                    <span>{{ t('analytics.time_perf.col_outbound') }}</span>
                    <ContextualHelpTip metric-id="time_perf_outbound" />
                  </div>
                </th>
                <th class="px-6 py-3.5 font-bold text-right">
                  <div class="inline-flex items-center justify-end gap-1.5">
                    <span>{{ t('analytics.time_perf.col_net') }}</span>
                    <ContextualHelpTip metric-id="time_perf_net" placement="left" />
                  </div>
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-border/50 bg-surface">
              <tr v-for="item in displayedData" :key="item.date" class="hover:bg-primary/5 transition-colors">
                <td class="px-6 py-3 font-medium text-text font-mono border-r border-border/50">
                  {{
                    filterValues.reportType === 'annual' && item.date.length >= 7
                      ? `${getMonthName(parseInt(item.date.split('-')[1], 10), 'short')} ${filterValues.year}`
                      : item.date
                  }}
                </td>
                <td class="px-6 py-3 text-success-ink font-medium text-center bg-success/5">
                  <span v-if="item.total_in > 0">+ {{ item.total_in }}</span>
                  <span v-else class="text-muted/50">-</span>
                </td>
                <td class="px-6 py-3 text-danger-ink font-medium text-center bg-danger/5">
                  <span v-if="item.total_out > 0">{{ item.total_out }}</span>
                  <span v-else class="text-muted/50">-</span>
                </td>
                <td
                  class="px-6 py-3 text-right font-bold"
                  :class="
                    item.total_in - item.total_out > 0
                      ? 'text-success-ink'
                      : item.total_in - item.total_out < 0
                        ? 'text-danger-ink'
                        : 'text-muted'
                  "
                >
                  {{ item.total_in - item.total_out > 0 ? '+' : '' }}{{ item.total_in - item.total_out }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </SurfaceCard>
    </template>

    <SurfaceCard
      v-else
      as="main"
      padding="lg"
      class="py-16 flex flex-col items-center justify-center text-center"
    >
      <font-awesome-icon icon="fa-solid fa-calendar-xmark" class="text-4xl mb-4 text-muted/40" />
      <h4 class="font-bold text-text text-lg">{{ t('analytics.time_perf.empty_title') }}</h4>
      <p class="text-muted mt-2 text-sm max-w-sm">
        {{ t('analytics.time_perf.empty_desc') }}
      </p>
      <BaseButton
        v-if="hasActiveFilters"
        data-testid="time-perf-reset-filters"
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
