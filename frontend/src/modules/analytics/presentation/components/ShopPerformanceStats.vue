<script setup lang="ts">
import { ref, onMounted, computed, defineAsyncComponent } from 'vue'
import { dayjs } from '@/core/utils/time'
import { useTheme } from '@/core/presentation/composables/useTheme'
import { useI18n } from '@/core/infrastructure/localization'
import FilterBar from '@/core/presentation/components/ui/FilterBar.vue'
import FilterToggle from '@/core/presentation/components/ui/FilterToggle.vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import ContextualHelpTip from '@/core/presentation/components/ui/ContextualHelpTip.vue'
import { analyticsApi } from '@/modules/analytics/infrastructure/analytics.api'
import { salesChannelApi } from '@/modules/master_data/infrastructure/sales_channel.api'
import { serializeFilterParams } from '@/core/utils/filterParams'
const VueApexCharts = defineAsyncComponent(() => import('vue3-apexcharts'))
import { formatNumber, formatCurrency } from '@/core/utils/formatters'

const { themeColors, isDarkTheme, isThemeChanging } = useTheme()
const { t, getMonthOptions } = useI18n()
const isDataLoading = ref(false)
const activeTab = ref('summary')
const showFilters = ref(false)

// Data from API
const summaryData = ref<any[]>([])
const dailyTrendData = ref<any[]>([])
const topProductsData = ref<any[]>([])
const comparisonData = ref<any>({ current: {}, previous: {}, delta: {} })
const shopOptions = ref<Array<{ id: string; label: string }>>([])

const filterValues = ref({
  reportType: 'monthly',
  year: new Date().getFullYear(),
  selectedMonth: ('0' + (new Date().getMonth() + 1)).slice(-2),
  startDate: dayjs().startOf('month').format('YYYY-MM-DD'),
  endDate: dayjs().endOf('month').format('YYYY-MM-DD'),
  source: { include: [] as string[], exclude: [] as string[] },
  shopName: { include: [] as string[], exclude: [] as string[] }
})

const tabs = computed(() => [
  { id: 'summary', label: t('hris.tab.summary'), icon: 'fa-solid fa-chart-pie' },
  { id: 'trend', label: t('analytics.attendance.daily_trend'), icon: 'fa-solid fa-chart-line' },
  { id: 'top-products', label: t('analytics.shop.tab_top_products'), icon: 'fa-solid fa-ranking-star' },
  { id: 'comparison', label: t('analytics.shop.tab_comparison'), icon: 'fa-solid fa-right-left' }
])

const reportTypeOptions = computed(() => [
  { value: 'monthly', label: t('common.label.month'), icon: 'fa-solid fa-calendar' },
  { value: 'annual', label: t('analytics.reports.year'), icon: 'fa-solid fa-calendar-days' },
  { value: 'custom', label: t('analytics.shop.opt_custom'), icon: 'fa-solid fa-calendar-plus' }
])

const sourceOptions = computed(() => [
  { id: 'Tokopedia', label: 'Tokopedia / TikTok' },
  { id: 'Shopee', label: 'Shopee' },
  { id: 'Offline', label: `Offline / ${t('common.label.other')}` }
])

const availableMonths = computed(() => getMonthOptions('long'))

const availableYears = computed(() => {
  const current = new Date().getFullYear()
  return Array.from({ length: 7 }, (_, i) => current - 5 + i)
})

const getApiPayload = () => {
  let startDate, endDate, prevStartDate, prevEndDate
  if (filterValues.value.reportType === 'annual') {
    startDate = `${filterValues.value.year}-01-01`
    endDate = `${filterValues.value.year}-12-31`
    // Previous = year before
    const prevYear = filterValues.value.year - 1
    prevStartDate = `${prevYear}-01-01`
    prevEndDate = `${prevYear}-12-31`
  } else if (filterValues.value.reportType === 'monthly') {
    const d = new Date(`${filterValues.value.year}-${filterValues.value.selectedMonth}-02`)
    startDate = dayjs(d).startOf('month').format('YYYY-MM-DD')
    endDate = dayjs(d).endOf('month').format('YYYY-MM-DD')

    const prev = dayjs(d).subtract(1, 'month')
    prevStartDate = prev.startOf('month').format('YYYY-MM-DD')
    prevEndDate = prev.endOf('month').format('YYYY-MM-DD')
  } else {
    startDate = filterValues.value.startDate
    endDate = filterValues.value.endDate
    // For custom range, calculate same-length period before
    const startMs = new Date(startDate).getTime()
    const endMs = new Date(endDate).getTime()
    const diffMs = endMs - startMs
    prevEndDate = dayjs(startMs - 1).format('YYYY-MM-DD') // day before start
    prevStartDate = dayjs(startMs - 1 - diffMs).format('YYYY-MM-DD')
  }
  return {
    startDate,
    endDate,
    prevStartDate,
    prevEndDate,
    source: filterValues.value.source,
    shopName: filterValues.value.shopName
  }
}

const mainFilters = computed(() => {
  const filters = [
    { type: 'segmented', key: 'reportType', label: t('analytics.shop.report_type'), options: reportTypeOptions.value }
  ]

  if (filterValues.value.reportType === 'annual') {
    filters.push({
      type: 'select',
      key: 'year',
      label: t('analytics.reports.year'),
      options: availableYears.value.map(y => ({ id: y, label: y })),
      clearable: false,
      searchable: false
    })
  } else if (filterValues.value.reportType === 'monthly') {
    filters.push({
      type: 'select',
      key: 'selectedMonth',
      label: t('common.label.month'),
      options: availableMonths.value,
      trackBy: 'value',
      clearable: false,
      searchable: false,
      placeholder: t('analytics.reports.select_month')
    })
    filters.push({
      type: 'select',
      key: 'year',
      label: t('analytics.reports.year'),
      options: availableYears.value.map(y => ({ id: y, label: y })),
      clearable: false,
      searchable: false
    })
  } else {
    filters.push({
      type: 'daterange',
      keyStart: 'startDate',
      keyEnd: 'endDate',
      label: t('analytics.reports.date_range')
    })
  }

  filters.push(
    {
      type: 'triselect',
      key: 'source',
      label: t('analytics.shop.channel'),
      options: sourceOptions.value,
      optionLabel: 'label',
      trackBy: 'id',
      placeholder: t('analytics.shop.all_channels')
    },
    {
      type: 'triselect',
      key: 'shopName',
      label: t('analytics.shop.shop_name'),
      options: shopOptions.value,
      optionLabel: 'label',
      trackBy: 'id',
      placeholder: t('analytics.shop.all_shops')
    }
  )

  return filters
})

const fetchStatistics = async () => {
  const payload = getApiPayload()
  if (!payload.startDate || !payload.endDate) return
  isDataLoading.value = true
  try {
    const response = await analyticsApi.fetchShopPerformance(serializeFilterParams(payload))
    summaryData.value = response.summary || []
    dailyTrendData.value = response.dailyTrend || []
    topProductsData.value = response.topProducts || []
    comparisonData.value = response.comparison || { current: {}, previous: {}, delta: {} }
  } catch (error) {
    console.error(error) // Auto-added to prevent unused var
  } finally {
    isDataLoading.value = false
  }
}

onMounted(async () => {
  // Fetch shop names for filter
  try {
    const channels = await salesChannelApi.fetchAllSalesChannels(true)
    const list = Array.isArray(channels) ? channels : channels?.data || []
    shopOptions.value = list.map((ch: any) => ({ id: ch.name, label: `${ch.name} (${ch.platform})` }))
  } catch {
    /* silently fail, dropdown stays with 'All' */
  }
  fetchStatistics()
})
const applyFilters = () => fetchStatistics()

const resetFilters = (): void => {
  filterValues.value = {
    reportType: 'monthly',
    year: new Date().getFullYear(),
    selectedMonth: ('0' + (new Date().getMonth() + 1)).slice(-2),
    startDate: dayjs().startOf('month').format('YYYY-MM-DD'),
    endDate: dayjs().endOf('month').format('YYYY-MM-DD'),
    source: { include: [], exclude: [] },
    shopName: { include: [], exclude: [] }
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
    f.source.include.length > 0 ||
    f.source.exclude.length > 0 ||
    f.shopName.include.length > 0 ||
    f.shopName.exclude.length > 0
  )
})

const topShopTakeaway = computed(() => {
  if (summaryData.value.length === 0 || totalRevenueOverall.value <= 0) return ''
  let leader = summaryData.value[0]
  for (let i = 1; i < summaryData.value.length; i++) {
    if ((summaryData.value[i].total_revenue || 0) > (leader.total_revenue || 0)) {
      leader = summaryData.value[i]
    }
  }
  const pct = getPercentage(leader.total_revenue, totalRevenueOverall.value)
  return t('analytics.shop.insight_top_shop', {
    name: leader.shop_name,
    pct,
    revenue: formatCurrency(leader.total_revenue)
  })
})

const comparisonTakeaway = computed(() => {
  const rev = compMetrics.value[0]
  if (!rev) return ''
  const sign = rev.delta > 0 ? '+' : ''
  return t('analytics.shop.insight_comparison', {
    delta: `${sign}${rev.delta}`,
    previousPeriod: periodLabel.value.previous,
    current: formatCurrency(rev.current),
    previous: formatCurrency(rev.previous)
  })
})

const labelColor = computed(() => themeColors.value.text)

// === SUMMARY TAB ===
const totalRevenueOverall = computed(() => summaryData.value.reduce((a, c) => a + c.total_revenue, 0))
const totalItemsOverall = computed(() => summaryData.value.reduce((a, c) => a + c.total_items_sold, 0))
const totalOrdersOverall = computed(() => summaryData.value.reduce((a, c) => a + c.total_orders, 0))
const aovOverall = computed(() =>
  totalOrdersOverall.value > 0 ? totalRevenueOverall.value / totalOrdersOverall.value : 0
)

const getPercentage = (val, total) => {
  if (!total) return 0
  return ((Number(val) / total) * 100).toFixed(1)
}

const pieSeries = computed(() => summaryData.value.map(s => s.total_revenue))
const pieOptions = computed(() => ({
  chart: { type: 'pie', background: 'transparent' },
  labels: summaryData.value.map(s => `${s.shop_name} (${s.source})`),
  theme: { mode: isDarkTheme.value ? 'dark' : 'light' },
  dataLabels: {
    enabled: true,
    style: {
      fontSize: '11px',
      fontWeight: 'bold',
      colors: [themeColors.value.text]
    },
    dropShadow: { enabled: false },
    background: {
      enabled: true,
      foreColor: themeColors.value.surface,
      padding: 5,
      borderRadius: 2,
      opacity: 0.85
    },
    formatter: (val, opts) => {
      const name = opts.w.globals.labels[opts.seriesIndex]
      return name.length > 18 ? `${val.toFixed(1)}%` : `${name}\n${val.toFixed(1)}%`
    }
  },
  legend: {
    position: 'bottom',
    fontSize: '12px',
    labels: { colors: labelColor.value },
    itemMargin: { horizontal: 8, vertical: 4 }
  },
  stroke: { show: true, width: 2, colors: [themeColors.value.background] },
  tooltip: {
    y: { formatter: val => formatCurrency(val) }
  },
  responsive: [
    {
      breakpoint: 640,
      options: {
        legend: { position: 'bottom', fontSize: '10px' },
        dataLabels: { style: { fontSize: '9px' } }
      }
    }
  ]
}))

// === TREND TAB ===
const trendMetric = ref('omset')

const trendSeries = computed(() => {
  if (trendMetric.value === 'omset') {
    return [
      {
        name: `${t('analytics.shop.col_revenue')} (Rp)`,
        type: 'area',
        data: dailyTrendData.value.map(d => d.totalRevenue)
      }
    ]
  } else if (trendMetric.value === 'qty') {
    return [{ name: t('analytics.shop.col_qty_sold'), type: 'area', data: dailyTrendData.value.map(d => d.totalItemsSold) }]
  } else {
    return [{ name: t('analytics.shop.opt_orders'), type: 'area', data: dailyTrendData.value.map(d => d.totalOrders) }]
  }
})

const trendOptions = computed(() => ({
  chart: { background: 'transparent', toolbar: { show: false }, stacked: false },
  theme: { mode: isDarkTheme.value ? 'dark' : 'light' },
  xaxis: {
    categories: dailyTrendData.value.map(d => d.date),
    labels: { style: { colors: labelColor.value }, rotate: -45 }
  },
  yaxis: [
    {
      title: {
        text:
          trendMetric.value === 'omset'
            ? `${t('analytics.shop.col_revenue')} (Rp)`
            : trendMetric.value === 'qty'
              ? 'Qty'
              : t('analytics.shop.opt_orders'),
        style: { color: labelColor.value }
      },
      labels: {
        style: { colors: labelColor.value },
        formatter: v => (trendMetric.value === 'omset' ? formatCurrency(v) : formatNumber(v))
      }
    }
  ],
  stroke: { width: 2, curve: 'smooth' },
  fill: { type: 'gradient', opacity: 0.3 },
  legend: { show: false },
  tooltip: {
    y: { formatter: v => (trendMetric.value === 'omset' ? formatCurrency(v) : formatNumber(v)) }
  },
  grid: { borderColor: themeColors.value.border },
  colors: [
    trendMetric.value === 'omset'
      ? themeColors.value.primary
      : trendMetric.value === 'qty'
        ? themeColors.value.warning
        : themeColors.value.success
  ]
}))

// === SOURCE BADGE ===
const sourceBadgeClass = source => {
  if (source === 'Shopee') return 'bg-[#ee4d2d]/10 text-[#ee4d2d]'
  if (source === 'Tokopedia') return 'bg-[#00AA5B]/10 text-[#00AA5B]'
  return 'bg-secondary/20 text-text/70'
}

// === COMPARISON TAB ===
const compMetrics = computed(() => [
  {
    label: t('analytics.shop.total_revenue'),
    current: comparisonData.value.current?.totalRevenue ?? 0,
    previous: comparisonData.value.previous?.totalRevenue ?? 0,
    delta: comparisonData.value.delta?.revenue ?? 0,
    format: 'currency'
  },
  {
    label: t('analytics.shop.col_orders'),
    current: comparisonData.value.current?.totalOrders ?? 0,
    previous: comparisonData.value.previous?.totalOrders ?? 0,
    delta: comparisonData.value.delta?.orders ?? 0,
    format: 'number'
  },
  {
    label: t('analytics.shop.total_qty_sold'),
    current: comparisonData.value.current?.totalItemsSold ?? 0,
    previous: comparisonData.value.previous?.totalItemsSold ?? 0,
    delta: comparisonData.value.delta?.items ?? 0,
    format: 'number'
  }
])

const compBarSeries = computed(() => [
  { name: t('analytics.shop.this_period'), data: compMetrics.value.map(m => m.current) },
  { name: t('analytics.shop.prev_period'), data: compMetrics.value.map(m => m.previous) }
])
const compBarOptions = computed(() => ({
  chart: { type: 'bar', background: 'transparent', toolbar: { show: false } },
  theme: { mode: isDarkTheme.value ? 'dark' : 'light' },
  plotOptions: { bar: { horizontal: false, columnWidth: '55%', borderRadius: 4 } },
  xaxis: {
    categories: compMetrics.value.map(m => m.label),
    labels: { style: { colors: labelColor.value } }
  },
  yaxis: { labels: { style: { colors: labelColor.value }, formatter: v => formatCurrency(v) } },
  legend: { labels: { colors: labelColor.value } },
  dataLabels: { enabled: false },
  grid: { borderColor: themeColors.value.border },
  tooltip: { y: { formatter: v => formatCurrency(v) } }
}))

const periodLabel = computed(() => {
  const f = filterValues.value
  if (f.reportType === 'annual') return { current: `${f.year}`, previous: `${f.year - 1}` }
  if (f.reportType === 'monthly') {
    const monthName = availableMonths.value.find(m => m.value === f.selectedMonth)?.label || f.selectedMonth
    const prevDate = dayjs(`${f.year}-${f.selectedMonth}-02`).subtract(1, 'month').toDate()
    const prevMonthName = availableMonths.value.find(
      m => m.value === ('0' + (prevDate.getMonth() + 1)).slice(-2)
    )?.label
    return {
      current: `${monthName} ${f.year}`,
      previous: `${prevMonthName} ${prevDate.getFullYear()}`
    }
  }
  return { current: `${f.startDate} - ${f.endDate}`, previous: t('analytics.shop.prev_period') }
})
</script>

<template>
  <div class="space-y-6">
    <div
      class="mb-6 border-b border-secondary/20 pb-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4"
    >
      <div>
        <h3 class="text-lg font-bold text-text">{{ t('analytics.shop.page_title') }}</h3>
        <p class="text-sm text-text/50 mt-1">{{ t('analytics.shop.page_subtitle') }}</p>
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

    <!-- Tabs -->
    <div class="flex gap-1 bg-secondary/10 p-1 rounded-xl overflow-x-auto" role="tablist">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        role="tab"
        :aria-selected="activeTab === tab.id"
        @click="activeTab = tab.id"
        class="px-4 py-2.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
        :class="
          activeTab === tab.id
            ? 'bg-background text-primary shadow-sm'
            : 'text-text/50 hover:text-text hover:bg-background/50'
        "
      >
        <font-awesome-icon :icon="tab.icon" />
        {{ tab.label }}
      </button>
    </div>

    <!-- Loading -->
    <main
      v-if="isDataLoading"
      class="bg-background border border-secondary rounded-xl p-16 flex flex-col items-center justify-center text-center shadow-sm"
    >
      <font-awesome-icon icon="fa-solid fa-circle-notch" spin class="text-4xl mb-4 text-primary" />
      <p class="font-medium text-text/60">{{ t('analytics.shop.loading') }}</p>
    </main>

    <!-- Empty State -->
    <main
      v-else-if="summaryData.length === 0 && dailyTrendData.length === 0"
      class="bg-background border border-secondary rounded-xl p-16 flex flex-col items-center justify-center text-center shadow-sm"
    >
      <font-awesome-icon icon="fa-solid fa-store-slash" class="text-4xl mb-4 text-text/30" />
      <h4 class="font-bold text-text text-lg">{{ t('analytics.shop.empty_title') }}</h4>
      <p class="text-text/60 mt-2 text-sm max-w-sm">
        {{ t('analytics.shop.empty_desc') }}
      </p>
      <BaseButton
        v-if="hasActiveFilters"
        data-testid="shop-reset-filters"
        size="sm"
        variant="soft"
        tone="primary"
        icon="fa-solid fa-rotate-left"
        class="mt-4"
        @click="resetFilters"
      >
        {{ t('analytics.movement.reset_filters') }}
      </BaseButton>
    </main>

    <!-- ====== TAB: RINGKASAN ====== -->
    <template v-else-if="activeTab === 'summary'">
      <!-- KPI Cards -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-fade-in">
        <div class="bg-background border border-secondary rounded-xl p-5 shadow-sm">
          <p class="text-xs font-semibold text-text/50 uppercase">{{ t('analytics.shop.total_revenue') }}</p>
          <p class="text-2xl font-bold text-primary mt-1">
            {{ formatCurrency(totalRevenueOverall) }}
          </p>
        </div>
        <div class="bg-background border border-secondary rounded-xl p-5 shadow-sm">
          <p class="text-xs font-semibold text-text/50 uppercase">{{ t('analytics.shop.total_qty_sold') }}</p>
          <p class="text-2xl font-bold text-text mt-1">
            {{ formatNumber(totalItemsOverall) }} <span class="text-sm text-text/50">pcs</span>
          </p>
        </div>
        <div class="bg-background border border-secondary rounded-xl p-5 shadow-sm">
          <p class="text-xs font-semibold text-text/50 uppercase">{{ t('analytics.shop.col_orders') }}</p>
          <p class="text-2xl font-bold text-text mt-1">{{ formatNumber(totalOrdersOverall) }}</p>
        </div>
        <div class="bg-background border border-secondary rounded-xl p-5 shadow-sm">
          <div class="flex items-center gap-1.5">
            <p class="text-xs font-semibold text-text/50 uppercase">{{ t('analytics.shop.aov') }}</p>
            <ContextualHelpTip metric-id="channel_aov" />
          </div>
          <p class="text-2xl font-bold text-success mt-1">{{ formatCurrency(aovOverall) }}</p>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-fade-in">
        <!-- pie Chart -->
        <div class="bg-background border border-secondary p-5 md:p-8 rounded-xl shadow-sm w-full lg:col-span-1">
          <h4 class="font-bold text-text text-lg mb-2">{{ t('analytics.shop.revenue_dist') }}</h4>
          <p class="text-xs md:text-sm text-text/50 mb-3">{{ t('analytics.shop.revenue_dist_desc') }}</p>
          <div
            v-if="topShopTakeaway"
            data-testid="shop-revenue-insight"
            class="mb-4 rounded-lg border border-secondary/30 bg-secondary/10 px-3 py-2 text-xs text-text/80 flex items-start gap-2 leading-relaxed"
          >
            <font-awesome-icon icon="fa-solid fa-lightbulb" class="text-warning mt-0.5 shrink-0" aria-hidden="true" />
            <span>{{ topShopTakeaway }}</span>
          </div>
          <div class="w-full flex justify-center">
            <VueApexCharts
              v-if="!isThemeChanging"
              width="100%"
              :height="Math.max(350, summaryData.length * 40)"
              type="pie"
              :options="pieOptions"
              :series="pieSeries"
            />
          </div>
        </div>

        <!-- Summary Table -->
        <div class="bg-background border border-secondary rounded-xl overflow-hidden shadow-sm lg:col-span-2">
          <div class="p-4 border-b border-secondary/20 flex justify-between items-center bg-secondary/5">
            <h4 class="font-bold text-text text-sm uppercase px-2">{{ t('analytics.shop.shop_ranking') }}</h4>
          </div>
          <div class="overflow-auto max-h-[450px] custom-scrollbar">
            <table class="w-full text-left text-sm whitespace-nowrap">
              <thead class="bg-background border-b border-secondary sticky top-0 z-10">
                <tr>
                  <th class="px-6 py-4 font-semibold text-text/80">
                    {{ t('analytics.shop.col_shop_name') }}
                  </th>
                  <th class="px-6 py-4 font-semibold text-text/80 text-center">
                    {{ t('analytics.shop.col_channel') }}
                  </th>
                  <th class="px-6 py-4 font-semibold text-text/80 text-right">
                    <div class="inline-flex items-center justify-end gap-1.5">
                      <span>{{ t('analytics.shop.col_orders') }}</span>
                      <ContextualHelpTip metric-id="channel_orders" />
                    </div>
                  </th>
                  <th class="px-6 py-4 font-semibold text-text/80 text-right">
                    <div class="inline-flex items-center justify-end gap-1.5">
                      <span>{{ t('analytics.shop.col_pct_orders') }}</span>
                      <ContextualHelpTip metric-id="channel_pct_orders" />
                    </div>
                  </th>
                  <th class="px-6 py-4 font-semibold text-text/80 text-right">
                    <div class="inline-flex items-center justify-end gap-1.5">
                      <span>{{ t('analytics.shop.col_qty_sold') }}</span>
                      <ContextualHelpTip metric-id="channel_qty_sold" />
                    </div>
                  </th>
                  <th class="px-6 py-4 font-semibold text-text/80 text-right">
                    <div class="inline-flex items-center justify-end gap-1.5">
                      <span>{{ t('analytics.shop.col_revenue') }}</span>
                      <ContextualHelpTip metric-id="channel_revenue" />
                    </div>
                  </th>
                  <th class="px-6 py-4 font-semibold text-text/80 text-right">
                    <div class="inline-flex items-center justify-end gap-1.5">
                      <span>{{ t('analytics.shop.col_pct_revenue') }}</span>
                      <ContextualHelpTip metric-id="channel_pct_revenue" placement="left" />
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody class="divide-y divide-secondary/20">
                <tr
                  v-for="(item, index) in summaryData"
                  :key="item.shop_name + item.source"
                  class="hover:bg-secondary/10 transition-colors"
                >
                  <td class="px-6 py-4 font-medium text-text flex items-center gap-3">
                    <span
                      class="w-6 h-6 flex items-center justify-center rounded-full bg-secondary/20 text-xs font-bold text-text/50"
                      >{{ index + 1 }}</span
                    >
                    {{ item.shop_name }}
                  </td>
                  <td class="px-6 py-4 text-center">
                    <span class="px-2 py-1 rounded-md text-xs font-bold" :class="sourceBadgeClass(item.source)">{{
                      item.source
                    }}</span>
                  </td>
                  <td class="px-6 py-4 text-right font-mono">
                    {{ formatNumber(item.total_orders) }}
                  </td>
                  <td class="px-6 py-4 text-right">
                    <div class="flex items-center justify-end gap-2">
                      <span class="text-xs font-bold">{{ getPercentage(item.total_orders, totalOrdersOverall) }}%</span>
                      <div class="w-16 h-1.5 bg-secondary/20 rounded-full overflow-hidden">
                        <div
                          class="h-full bg-accent"
                          :style="{
                            width: `${getPercentage(item.total_orders, totalOrdersOverall)}%`
                          }"
                        ></div>
                      </div>
                    </div>
                  </td>
                  <td class="px-6 py-4 text-right font-mono">
                    {{ formatNumber(item.total_items_sold) }}
                  </td>
                  <td class="px-6 py-4 text-right font-mono text-primary font-bold">
                    {{ formatCurrency(item.total_revenue) }}
                  </td>
                  <td class="px-6 py-4 text-right">
                    <div class="flex items-center justify-end gap-2">
                      <span class="text-xs font-bold"
                        >{{ getPercentage(item.total_revenue, totalRevenueOverall) }}%</span
                      >
                      <div class="w-16 h-1.5 bg-secondary/20 rounded-full overflow-hidden">
                        <div
                          class="h-full bg-primary"
                          :style="{
                            width: `${getPercentage(item.total_revenue, totalRevenueOverall)}%`
                          }"
                        ></div>
                      </div>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </template>

    <!-- ====== TAB: TREN HARIAN ====== -->
    <template v-else-if="activeTab === 'trend'">
      <div
        v-if="dailyTrendData.length === 0"
        class="bg-background border border-secondary rounded-xl p-12 text-center shadow-sm animate-fade-in"
      >
        <font-awesome-icon icon="fa-solid fa-chart-line" class="text-3xl text-text/20 mb-3" />
        <p class="text-text/50 text-sm">{{ t('analytics.shop.no_trend_data') }}</p>
      </div>
      <div v-else class="bg-background border border-secondary p-5 md:p-8 rounded-xl shadow-sm animate-fade-in">
        <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
          <div>
            <h4 class="font-bold text-text text-lg mb-1">{{ t('analytics.shop.daily_trend_title') }}</h4>
            <p class="text-xs text-text/50">{{ t('analytics.shop.daily_trend_subtitle') }}</p>
          </div>
          <div class="flex items-center gap-2">
            <label class="text-xs font-semibold text-text/70">{{ t('analytics.shop.display_label') }}</label>
            <select
              v-model="trendMetric"
              class="px-3 py-1.5 bg-surface border border-border rounded-lg text-sm font-medium text-text focus:outline-none focus:ring-2 focus:ring-primary/50 cursor-pointer"
            >
              <option value="omset">{{ t('analytics.shop.col_revenue') }}</option>
              <option value="qty">{{ t('analytics.shop.col_qty_sold') }}</option>
              <option value="resi">{{ t('analytics.shop.opt_orders') }}</option>
            </select>
          </div>
        </div>
        <VueApexCharts
          v-if="!isThemeChanging"
          height="380"
          :type="trendSeries[0].type"
          :options="trendOptions"
          :series="trendSeries"
        />
      </div>
    </template>

    <!-- ====== TAB: PRODUK TERLARIS ====== -->
    <template v-else-if="activeTab === 'top-products'">
      <div
        v-if="topProductsData.length === 0"
        class="bg-background border border-secondary rounded-xl p-12 text-center shadow-sm animate-fade-in"
      >
        <font-awesome-icon icon="fa-solid fa-ranking-star" class="text-3xl text-text/20 mb-3" />
        <p class="text-text/50 text-sm">{{ t('analytics.shop.no_top_products') }}</p>
      </div>
      <div v-else class="bg-background border border-secondary rounded-xl overflow-hidden shadow-sm animate-fade-in">
        <div class="p-4 border-b border-secondary/20 bg-secondary/5">
          <h4 class="font-bold text-text text-sm uppercase px-2">{{ t('analytics.shop.top_products_title') }}</h4>
        </div>
        <div class="overflow-auto max-h-[500px] custom-scrollbar">
          <table class="w-full text-left text-sm whitespace-nowrap">
            <thead class="bg-background border-b border-secondary sticky top-0 z-10">
              <tr>
                <th class="px-6 py-4 font-semibold text-text/80">#</th>
                <th class="px-6 py-4 font-semibold text-text/80">SKU</th>
                <th class="px-6 py-4 font-semibold text-text/80">{{ t('common.label.product') }}</th>
                <th class="px-6 py-4 font-semibold text-text/80">{{ t('analytics.shop.col_shop_name') }}</th>
                <th class="px-6 py-4 font-semibold text-text/80 text-center">{{ t('analytics.shop.col_channel') }}</th>
                <th class="px-6 py-4 font-semibold text-text/80 text-right">
                  <div class="inline-flex items-center justify-end gap-1.5">
                    <span>{{ t('analytics.shop.col_qty_sold') }}</span>
                    <ContextualHelpTip metric-id="channel_qty_sold" />
                  </div>
                </th>
                <th class="px-6 py-4 font-semibold text-text/80 text-right">
                  <div class="inline-flex items-center justify-end gap-1.5">
                    <span>{{ t('analytics.shop.col_income') }}</span>
                    <ContextualHelpTip metric-id="channel_revenue" placement="left" />
                  </div>
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-secondary/20">
              <tr
                v-for="(item, index) in topProductsData"
                :key="`${item.sku}-${item.shopName}`"
                class="hover:bg-secondary/10 transition-colors"
              >
                <td class="px-6 py-4">
                  <span
                    class="w-6 h-6 inline-flex items-center justify-center rounded-full text-xs font-bold"
                    :class="index < 3 ? 'bg-primary/10 text-primary' : 'bg-secondary/20 text-text/50'"
                    >{{ index + 1 }}</span
                  >
                </td>
                <td class="px-6 py-4 font-mono text-xs text-text/70">{{ item.sku }}</td>
                <td class="px-6 py-4 font-medium text-text max-w-[200px] truncate" :title="item.productName">
                  {{ item.productName }}
                </td>
                <td class="px-6 py-4 text-text/70 text-xs">{{ item.shopName }}</td>
                <td class="px-6 py-4 text-center">
                  <span class="px-2 py-1 rounded-md text-xs font-bold" :class="sourceBadgeClass(item.source)">{{
                    item.source
                  }}</span>
                </td>
                <td class="px-6 py-4 text-right font-mono font-bold">
                  {{ formatNumber(item.totalSold) }}
                </td>
                <td class="px-6 py-4 text-right font-mono text-primary font-bold">
                  {{ formatCurrency(item.revenue) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>

    <!-- ====== TAB: PERBANDINGAN PERIODE ====== -->
    <template v-else-if="activeTab === 'comparison'">
      <div class="space-y-6 animate-fade-in">
        <!-- Period Labels -->
        <div class="flex items-center justify-center gap-4 text-sm">
          <span class="px-4 py-2 bg-primary/10 text-primary font-bold rounded-lg">{{ periodLabel.current }}</span>
          <font-awesome-icon icon="fa-solid fa-right-left" class="text-text/30" />
          <span class="px-4 py-2 bg-secondary/20 text-text/70 font-bold rounded-lg">{{ periodLabel.previous }}</span>
        </div>

        <div
          v-if="comparisonTakeaway"
          data-testid="shop-comparison-insight"
          class="rounded-xl border border-secondary/30 bg-secondary/10 px-4 py-2.5 text-xs text-text/80 flex items-start gap-2 leading-relaxed"
        >
          <font-awesome-icon icon="fa-solid fa-lightbulb" class="text-warning mt-0.5 shrink-0" aria-hidden="true" />
          <span>{{ comparisonTakeaway }}</span>
        </div>

        <!-- Delta Cards -->
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div
            v-for="metric in compMetrics"
            :key="metric.label"
            class="bg-background border border-secondary rounded-xl p-5 shadow-sm"
          >
            <p class="text-xs font-semibold text-text/50 uppercase mb-2">{{ metric.label }}</p>
            <p class="text-2xl font-bold text-text">
              {{ metric.format === 'currency' ? formatCurrency(metric.current) : formatNumber(metric.current) }}
            </p>
            <div class="flex items-center gap-2 mt-2">
              <span
                class="text-xs font-bold px-2 py-0.5 rounded-full"
                :class="
                  metric.delta > 0
                    ? 'bg-success/10 text-success-ink'
                    : metric.delta < 0
                      ? 'bg-danger/10 text-danger'
                      : 'bg-secondary/20 text-text/50'
                "
              >
                <font-awesome-icon
                  :icon="
                    metric.delta > 0
                      ? 'fa-solid fa-arrow-trend-up'
                      : metric.delta < 0
                        ? 'fa-solid fa-arrow-trend-down'
                        : 'fa-solid fa-minus'
                  "
                  class="mr-1"
                />
                {{ metric.delta > 0 ? '+' : '' }}{{ metric.delta }}%
              </span>
              <span class="text-[10px] text-text/40">vs {{ periodLabel.previous }}</span>
            </div>
            <p class="text-xs text-text/40 mt-1">
              {{ t('analytics.shop.previous_period_label') }}
              {{ metric.format === 'currency' ? formatCurrency(metric.previous) : formatNumber(metric.previous) }}
            </p>
          </div>
        </div>

        <!-- Grouped Bar Chart -->
        <div class="bg-background border border-secondary p-5 md:p-8 rounded-xl shadow-sm">
          <h4 class="font-bold text-text text-lg mb-1">{{ t('analytics.shop.comp_chart_title') }}</h4>
          <p class="text-xs text-text/50 mb-6">{{ periodLabel.current }} vs {{ periodLabel.previous }}</p>
          <VueApexCharts
            v-if="!isThemeChanging"
            height="350"
            type="bar"
            :options="compBarOptions"
            :series="compBarSeries"
          />
        </div>
      </div>
    </template>
  </div>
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
