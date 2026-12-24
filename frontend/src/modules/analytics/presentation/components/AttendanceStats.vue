<script setup>
import { ref, computed, defineAsyncComponent } from 'vue'
const VueApexCharts = defineAsyncComponent(() => import('vue3-apexcharts'))
import { calculateSummaryForUser } from '@/modules/hr/application/utils/summary'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import { formatJamMenit } from '@/core/utils/time'
import { formatCurrency } from '@/core/utils/formatters'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'
import ContextualHelpTip from '@/core/presentation/components/ui/ContextualHelpTip.vue'
import { useI18n } from '@/core/infrastructure/localization'
import { useTheme } from '@/core/presentation/composables/useTheme'

const props = defineProps({
  users: {
    type: Array,
    default: () => []
  },
  summaryInfo: {
    type: Object,
    default: () => ({})
  },
  year: {
    type: [Number, String],
    default: null
  },
  month: {
    type: [Number, String],
    default: null
  },
  startDate: {
    type: String,
    default: null
  },
  endDate: {
    type: String,
    default: null
  },
  loading: {
    type: Boolean,
    default: false
  },
  mobileLayout: {
    type: String,
    default: 'card'
  }
})

const authStore = useAuthStore()
const { t, tp, d: formatDate, getMonthName } = useI18n()
const { themeColors, isDarkTheme, isThemeChanging } = useTheme()

// --- Aggregation Logic ---

// Calculate Summary per User
const userSummaries = computed(() => {
  if (!props.users.length) return []
  return props.users.map(u => {
    // Add logic to re-calculate per user based on existing helper
    // Note: year/month passed might be null in Range Mode, but summary helper now handles fullDate
    const summary = calculateSummaryForUser(
      u,
      parseInt(props.year),
      parseInt(props.month),
      props.summaryInfo,
      authStore
    )
    return {
      ...u,
      stats: summary
    }
  })
})

// KPI Calculations
const kpiStats = computed(() => {
  if (!props.users.length) return []

  const totalUsers = props.users.length
  // Support Range Workdays from globalInfo if available
  const totalWorkDays = props.summaryInfo.workDays || 20
  const maxManDays = totalUsers * totalWorkDays

  // A. Kehadiran
  const totalHadirDays = userSummaries.value.reduce((sum, u) => sum + u.stats.hadirDays, 0)
  const attendanceRate = maxManDays > 0 ? ((totalHadirDays / maxManDays) * 100).toFixed(1) : 0

  // B. Keterlambatan
  const totalTelatUsers = userSummaries.value.filter(u => u.stats.telatMinutes > 0).length

  const totalTelatMinutes = userSummaries.value.reduce((sum, u) => sum + u.stats.telatMinutes, 0)

  // C. Lembur
  const totalLemburMinutes = userSummaries.value.reduce((sum, u) => sum + u.stats.lemburMinutes, 0)

  // D. Absen
  const totalAbsenceDays = userSummaries.value.reduce((sum, u) => sum + u.stats.absenceDays, 0)

  return [
    {
      label: t('analytics.attendance.rate_label'),
      value: `${attendanceRate}%`,
      sub: `${totalHadirDays} / ${maxManDays} ${t('analytics.attendance.man_days')}`,
      color: 'text-success',
      bg: 'bg-success/10',
      icon: 'fa-solid fa-users-viewfinder',
      metricId: 'attendance_rate'
    },
    {
      label: t('analytics.attendance.lateness_label'),
      value: formatJamMenit(totalTelatMinutes),
      sub: tp('analytics.attendance.users_late', totalTelatUsers),
      color: 'text-warning',
      bg: 'bg-warning/10',
      icon: 'fa-solid fa-user-clock',
      metricId: 'attendance_lateness_penalty'
    },
    {
      label: t('analytics.attendance.total_absent_label'),
      value: `${totalAbsenceDays} ${t('analytics.attendance.days')}`,
      sub: t('analytics.attendance.monthly_accumulation'),
      color: 'text-danger',
      bg: 'bg-danger/10',
      icon: 'fa-solid fa-user-xmark'
    },
    {
      label: t('analytics.attendance.total_overtime'),
      value: formatJamMenit(totalLemburMinutes),
      sub: t('analytics.attendance.monthly_accumulation'),
      color: 'text-primary',
      bg: 'bg-primary/10',
      icon: 'fa-solid fa-briefcase'
    }
  ]
})

// Charts Data
const chartDataPoints = computed(() => {
  if (!props.users.length) return { length: 0, hadir: [], telat: [] }

  // Use the length of logs from the first user (normalized logs should be same length for all)
  const sampleLogs = props.users[0].logs || []
  const validLength = sampleLogs.length

  const dataHadir = new Array(validLength).fill(0)
  const dataTelat = new Array(validLength).fill(0)

  userSummaries.value.forEach(u => {
    if (Array.isArray(u.logs)) {
      u.logs.forEach((log, index) => {
        if (!log || index >= validLength) return

        // Count Present
        if (log.jamMasuk && log.jamKeluar) {
          dataHadir[index]++
        }

        // Count Late (Using direct log property is safer than dendaPerHari index for Range)
        if (log.lateness > 0) {
          dataTelat[index]++
        }
      })
    }
  })

  return { length: validLength, hadir: dataHadir, telat: dataTelat }
})

const chartSeries = computed(() => {
  const { hadir, telat } = chartDataPoints.value
  return [
    { name: t('hris.attendance.present'), data: hadir },
    { name: t('hris.attendance.late'), data: telat }
  ]
})

const chartOptions = computed(() => {
  // Generate categories (Labels)
  let categories = []
  if (props.startDate && props.endDate) {
    const s = new Date(props.startDate)
    const e = new Date(props.endDate)
    const days = []
    for (let d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) {
      days.push(new Date(d))
    }
    categories = days.map(d => d.getDate().toString())
    if (days.length <= 31) categories = days.map(d => d.getDate())
    else categories = days.map(dayItem => `${dayItem.getDate()} ${formatDate(dayItem, { month: 'short' })}`)
  } else if (props.year && props.month) {
    const daysInMonth = new Date(props.year, props.month, 0).getDate()
    categories = Array.from({ length: daysInMonth }, (_, i) => i + 1)
  }

  return {
    chart: {
      type: 'area',
      toolbar: { show: false },
      fontFamily: 'inherit',
      background: 'transparent'
    },
    colors: [themeColors.value.success, themeColors.value.warning],
    stroke: { curve: 'smooth', width: 2 },
    xaxis: {
      categories: categories,
      tooltip: { enabled: false },
      labels: {
        show: true,
        style: { colors: themeColors.value.muted, fontSize: '11px', fontFamily: 'inherit' }
      },
      axisBorder: { show: false },
      axisTicks: { show: false }
    },
    yaxis: {
      show: true,
      labels: {
        show: true,
        style: { colors: themeColors.value.muted, fontSize: '11px', fontFamily: 'inherit' },
        formatter: value => Math.floor(value)
      }
    },
    theme: { mode: isDarkTheme.value ? 'dark' : 'light' },
    grid: {
      show: true,
      borderColor: themeColors.value.border,
      strokeDashArray: 4,
      xaxis: { lines: { show: false } }
    },
    dataLabels: { enabled: false }
  }
})

// Tables (Top Lists)
const topLateUsers = computed(() => {
  return [...userSummaries.value]
    .map(u => ({
      name: u.nama,
      minutes: u.stats.dendaPerHari.reduce((acc, curr) => acc + curr.telat, 0),
      count: u.stats.dendaPerHari.length
    }))
    .filter(u => u.minutes > 0)
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 5)
})

const topOvertimeUsers = computed(() => {
  return [...userSummaries.value]
    .map(u => ({
      name: u.nama,
      minutes: u.stats.lemburPerHari.reduce((acc, curr) => acc + curr.lembur, 0)
    }))
    .filter(u => u.minutes > 0)
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 5)
})

const topAbsentUsers = computed(() => {
  return [...userSummaries.value]
    .map(u => ({
      name: u.nama,
      days: u.stats.absenceDays
    }))
    .filter(u => u.days > 0)
    .sort((a, b) => b.days - a.days)
    .slice(0, 5)
})

// Per-Person Table Logic
const tableSearch = ref('')
const filteredUserSummaries = computed(() => {
  let data = userSummaries.value
  if (tableSearch.value) {
    const q = tableSearch.value.toLowerCase()
    data = data.filter(u => u.nama.toLowerCase().includes(q))
  }
  return data.sort((a, b) => a.nama.localeCompare(b.nama))
})

// User Detail Modal Logic
const selectedUser = ref(null)

const openDetail = user => {
  selectedUser.value = user
}

const userArrivalSeries = computed(() => {
  if (!selectedUser.value || !props.year || !props.month) return []

  const daysInMonth = new Date(props.year, props.month, 0).getDate()
  const dataPoints = new Array(daysInMonth).fill(null)

  if (Array.isArray(selectedUser.value.logs)) {
    selectedUser.value.logs.forEach((log, index) => {
      if (!log || index >= daysInMonth) return
      if (log.jamMasuk) {
        const hours = log.jamMasuk / 60
        dataPoints[index] = parseFloat(hours.toFixed(2))
      }
    })
  }

  return [{ name: t('analytics.attendance.arrival_time'), data: dataPoints }]
})

const userOvertimeSeries = computed(() => {
  if (!selectedUser.value || !props.year || !props.month) return []

  const daysInMonth = new Date(props.year, props.month, 0).getDate()
  const dataPoints = new Array(daysInMonth).fill(0)

  if (Array.isArray(selectedUser.value.stats.lemburPerHari)) {
    selectedUser.value.stats.lemburPerHari.forEach(l => {
      if (l.tanggal <= daysInMonth) {
        dataPoints[l.tanggal - 1] = l.lembur
      }
    })
  }
  return [{ name: t('analytics.attendance.overtime_duration_min'), data: dataPoints }]
})

const userDetailChartOptions = computed(() => ({
  chart: { type: 'line', toolbar: { show: false }, background: 'transparent', fontFamily: 'inherit' },
  colors: [themeColors.value.primary],
  stroke: { curve: 'straight', width: 2 },
  markers: { size: 4 },
  xaxis: {
    categories: Array.from({ length: new Date(props.year || 2025, props.month || 1, 0).getDate() }, (_, i) => i + 1),
    tooltip: { enabled: false }
  },
  yaxis: {
    min: 6,
    max: 12,
    labels: {
      formatter: val =>
        `${Math.floor(val)}:${Math.round((val % 1) * 60)
          .toString()
          .padStart(2, '0')}`
    }
  },
  grid: { borderColor: themeColors.value.border },
  theme: { mode: isDarkTheme.value ? 'dark' : 'light' },
  annotations: {
    yaxis: [
      {
        y: 8,
        borderColor: themeColors.value.danger,
        label: {
          text: '08:00',
          style: { color: themeColors.value.onDanger, background: themeColors.value.danger }
        }
      }
    ]
  }
}))

const userOvertimeChartOptions = computed(() => ({
  chart: { type: 'bar', toolbar: { show: false }, background: 'transparent', fontFamily: 'inherit' },
  colors: [themeColors.value.accent],
  plotOptions: { bar: { borderRadius: 4 } },
  xaxis: {
    categories: Array.from({ length: new Date(props.year || 2025, props.month || 1, 0).getDate() }, (_, i) => i + 1)
  },
  theme: { mode: isDarkTheme.value ? 'dark' : 'light' },
  grid: { borderColor: themeColors.value.border }
}))
</script>

<template>
  <div class="animate-fade-in space-y-6">
    <!-- Loading State -->
    <div v-if="loading" class="flex justify-center py-20">
      <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
    </div>

    <template v-else>
      <!-- KPI Cards -->
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <SurfaceCard
          v-for="(kpi, index) in kpiStats"
          :key="index"
          variant="recessed"
          padding="sm"
          class="hover:border-primary/40 transition-colors group"
        >
          <div class="flex justify-between items-start mb-2">
            <span class="inline-flex items-center gap-1.5 text-xs font-bold text-muted uppercase">
              <span>{{ kpi.label }}</span>
              <ContextualHelpTip v-if="kpi.metricId" :metric-id="kpi.metricId" placement="bottom" />
            </span>
            <div :class="`w-8 h-8 rounded-full ${kpi.bg} flex items-center justify-center ${kpi.color}`">
              <font-awesome-icon :icon="kpi.icon" />
            </div>
          </div>
          <div class="flex flex-col">
            <span class="text-2xl font-bold text-text tabular-nums">{{ kpi.value }}</span>
            <span class="text-xs text-muted">{{ kpi.sub }}</span>
          </div>
        </SurfaceCard>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <!-- Main Chart -->
        <SurfaceCard variant="recessed" padding="md" class="lg:col-span-2">
          <h4 class="text-sm font-bold text-muted uppercase mb-6">
            {{ t('analytics.attendance.daily_trend') }} ({{ getMonthName(Number(month), 'long') }} {{ year }})
          </h4>
          <div class="h-[300px] w-full">
            <VueApexCharts v-if="!isThemeChanging" type="area" height="100%" :options="chartOptions" :series="chartSeries" />
          </div>
        </SurfaceCard>

        <!-- Top Lists -->
        <div class="space-y-4">
          <!-- Top Late -->
          <SurfaceCard variant="recessed" padding="md">
            <h4 class="text-sm font-bold text-muted uppercase mb-4 flex items-center gap-2">
              <font-awesome-icon icon="fa-solid fa-triangle-exclamation" class="text-warning" />
              {{ t('analytics.attendance.top_late') }}
            </h4>
            <div class="space-y-3">
              <div v-for="(u, idx) in topLateUsers" :key="idx" class="flex justify-between items-center text-sm">
                <div class="flex items-center gap-3">
                  <span class="text-muted font-mono text-xs w-4">#{{ idx + 1 }}</span>
                  <span class="font-medium text-text">{{ u.name }}</span>
                </div>
                <div class="text-right">
                  <div class="font-bold text-warning-ink">{{ formatJamMenit(u.minutes) }}</div>
                  <div class="text-[10px] text-muted">{{ u.count }}x</div>
                </div>
              </div>
              <div v-if="!topLateUsers.length" class="text-center text-muted text-xs py-4">
                {{ t('analytics.attendance.none') }}
              </div>
            </div>
          </SurfaceCard>

          <!-- Top Absen -->
          <SurfaceCard variant="recessed" padding="md">
            <h4 class="text-sm font-bold text-muted uppercase mb-4 flex items-center gap-2">
              <font-awesome-icon icon="fa-solid fa-user-xmark" class="text-danger-ink" />
              {{ t('analytics.attendance.top_absent') }}
            </h4>
            <div class="space-y-3">
              <div v-for="(u, idx) in topAbsentUsers" :key="idx" class="flex justify-between items-center text-sm">
                <div class="flex items-center gap-3">
                  <span class="text-muted font-mono text-xs w-4">#{{ idx + 1 }}</span>
                  <span class="font-medium text-text">{{ u.name }}</span>
                </div>
                <div class="text-right">
                  <div class="font-bold text-danger-ink">{{ u.days }} {{ t('analytics.attendance.days') }}</div>
                </div>
              </div>
              <div v-if="!topAbsentUsers.length" class="text-center text-muted text-xs py-4">
                {{ t('analytics.attendance.none') }}
              </div>
            </div>
          </SurfaceCard>

          <!-- Top Overtime -->
          <SurfaceCard variant="recessed" padding="md">
            <h4 class="text-sm font-bold text-muted uppercase mb-4 flex items-center gap-2">
              <font-awesome-icon icon="fa-solid fa-moon" class="text-primary-ink" />
              {{ t('analytics.attendance.top_overtime') }}
            </h4>
            <div class="space-y-3">
              <div v-for="(u, idx) in topOvertimeUsers" :key="idx" class="flex justify-between items-center text-sm">
                <div class="flex items-center gap-3">
                  <span class="text-muted font-mono text-xs w-4">#{{ idx + 1 }}</span>
                  <span class="font-medium text-text">{{ u.name }}</span>
                </div>
                <div class="font-bold text-primary-ink">{{ formatJamMenit(u.minutes) }}</div>
              </div>
              <div v-if="!topOvertimeUsers.length" class="text-center text-muted text-xs py-4">
                {{ t('analytics.attendance.none') }}
              </div>
            </div>
          </SurfaceCard>
        </div>
      </div>

      <!-- Per-Person Table -->
      <SurfaceCard variant="table">
        <template #toolbar>
          <div class="flex flex-wrap justify-between items-center gap-3">
            <h4 class="text-sm font-bold text-muted uppercase">{{ t('analytics.attendance.per_employee_stats') }}</h4>
            <input
              type="text"
              v-model="tableSearch"
              :placeholder="t('analytics.attendance.search_employee_placeholder')"
              class="bg-surface border border-border rounded-lg px-3 py-1.5 text-sm text-text placeholder:text-muted/75 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary"
            />
          </div>
        </template>
        <div class="overflow-x-auto custom-scrollbar bg-surface">
          <table class="w-full text-left text-sm border-collapse block md:table">
            <thead class="hidden md:table-header-group bg-surface border-b border-border">
              <tr class="text-muted uppercase text-[11px] font-bold tracking-wider">
                <th class="px-6 py-3">{{ t('common.table.name') }}</th>
                <th class="px-6 py-3 text-center">{{ t('hris.attendance.present') }}</th>
                <th class="px-6 py-3 text-center">{{ t('hris.attendance.late') }}</th>
                <th class="px-6 py-3 text-center">{{ t('hris.attendance.early') }}</th>
                <th class="px-6 py-3 text-center">{{ t('hris.attendance.overtime') }}</th>
                <th class="px-6 py-3 text-center">{{ t('hris.attendance.absent') }}</th>
                <th class="px-6 py-3 text-right">
                  <span class="inline-flex items-center justify-end gap-1">
                    <span>{{ t('hris.attendance.penalty') }}</span>
                    <ContextualHelpTip metric-id="attendance_lateness_penalty" placement="bottom" />
                  </span>
                </th>
              </tr>
            </thead>
            <tbody class="block md:table-row-group p-3 md:p-0 space-y-3 md:space-y-0 divide-y-0 md:divide-y md:divide-border/50">
              <tr
                v-for="u in filteredUserSummaries"
                :key="u.id"
                class="block md:table-row hover:bg-primary/5 transition-colors cursor-pointer group bg-secondary/15 md:bg-transparent rounded-xl md:rounded-none shadow-sm md:shadow-none p-4 md:p-0 border border-border/70 md:border-none"
                :class="{ 'mx-0': mobileLayout === 'card' }"
                @click="openDetail(u)"
              >
                <td
                  class="flex justify-between items-center md:table-cell px-2 md:px-6 py-2 md:py-4 font-bold text-text group-hover:text-primary transition-colors border-b border-secondary/10 md:border-none mb-2 md:mb-0"
                >
                  <span class="text-base md:text-sm">{{ u.nama }}</span>
                  <span class="md:hidden text-xs font-normal text-text/60 bg-secondary/10 px-2 py-1 rounded"
                    >{{ t('common.table.detail') }} ></span
                  >
                </td>

                <td class="flex justify-between items-center md:table-cell px-2 md:px-6 py-1 md:py-4 text-center">
                  <span class="md:hidden text-text/60 text-xs uppercase font-semibold">{{
                    t('hris.attendance.present')
                  }}</span>
                  <span class="inline-block px-2 py-0.5 rounded-md bg-success/10 text-success-ink font-bold text-xs">
                    {{ u.stats.hadirDays }} {{ t('analytics.attendance.days') }}
                  </span>
                </td>

                <td class="flex justify-between items-center md:table-cell px-2 md:px-6 py-1 md:py-4 text-center">
                  <span class="md:hidden text-text/60 text-xs uppercase font-semibold">{{
                    t('hris.attendance.late')
                  }}</span>
                  <div v-if="u.stats.telatMinutes > 0" class="text-warning font-bold">
                    {{ u.stats.telatHours }}
                  </div>
                  <div v-else class="text-text/30">
                    <span class="md:block hidden">-</span>
                    <span class="md:hidden">{{ formatJamMenit(0) }}</span>
                  </div>
                </td>

                <td
                  v-if="mobileLayout !== 'compact'"
                  class="flex justify-between items-center md:table-cell px-2 md:px-6 py-1 md:py-4 text-center"
                >
                  <span class="md:hidden text-text/60 text-xs uppercase font-semibold">{{
                    t('hris.attendance.early')
                  }}</span>
                  <div v-if="u.stats.earlyOutMinutes > 0" class="text-danger font-bold">
                    {{ u.stats.earlyOutHours }}
                  </div>
                  <div v-else class="text-text/30">
                    <span class="md:block hidden">-</span>
                    <span class="md:hidden">{{ formatJamMenit(0) }}</span>
                  </div>
                </td>

                <td class="flex justify-between items-center md:table-cell px-2 md:px-6 py-1 md:py-4 text-center">
                  <span class="md:hidden text-text/60 text-xs uppercase font-semibold">{{
                    t('hris.attendance.overtime')
                  }}</span>
                  <div v-if="u.stats.lemburMinutes > 0" class="text-primary font-bold">
                    {{ u.stats.lemburHours }}
                  </div>
                  <div v-else class="text-text/30">
                    <span class="md:block hidden">-</span>
                    <span class="md:hidden">{{ formatJamMenit(0) }}</span>
                  </div>
                </td>

                <td class="flex justify-between items-center md:table-cell px-2 md:px-6 py-1 md:py-4 text-center">
                  <span class="md:hidden text-text/60 text-xs uppercase font-semibold">{{
                    t('hris.attendance.absent')
                  }}</span>
                  <span v-if="u.stats.absenceDays > 0" class="text-danger font-bold"
                    >{{ u.stats.absenceDays }} {{ t('analytics.attendance.days') }}</span
                  >
                  <span v-else class="text-text/30">
                    <span class="md:block hidden">-</span>
                    <span class="md:hidden">0 {{ t('analytics.attendance.days') }}</span>
                  </span>
                </td>

                <td
                  v-if="mobileLayout !== 'compact'"
                  class="flex justify-between items-center md:table-cell px-2 md:px-6 py-1 md:py-4 text-right font-mono text-text/70 border-t border-secondary/10 md:border-none mt-2 md:mt-0 pt-2 md:pt-4"
                >
                  <span class="md:hidden text-text/60 text-xs uppercase font-semibold">{{
                    t('hris.attendance.penalty')
                  }}</span>
                  <span>{{ formatCurrency(u.stats.dendaTelat) }}</span>
                </td>
              </tr>
              <tr v-if="!filteredUserSummaries.length" class="block md:table-row">
                <td colspan="7" class="px-6 py-8 text-center text-text/40 italic block md:table-cell">
                  {{ t('analytics.attendance.no_employee_match') }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </SurfaceCard>
    </template>
  </div>

  <!-- User Detail Modal -->
  <Teleport to="body">
    <BaseModal :show="!!selectedUser" @close="selectedUser = null" maxWidth="max-w-4xl">
      <template #title>
        <div class="-mt-1">
          <h4 class="text-xl font-bold text-text">{{ selectedUser?.nama }}</h4>
          <p class="text-sm text-muted font-normal mt-1">
            {{ t('analytics.attendance.detail_modal_subtitle', { month: getMonthName(Number(month), 'long'), year }) }}
          </p>
        </div>
      </template>

      <div v-if="selectedUser" class="space-y-6">
        <!-- Summary Cards Small -->
        <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div class="bg-secondary/15 rounded-lg p-3 border border-border/70">
            <div class="text-xs text-muted uppercase font-bold">{{ t('analytics.attendance.total_present') }}</div>
            <div class="text-lg font-bold text-success-ink tabular-nums">
              {{ selectedUser.stats.hadirDays }} {{ t('analytics.attendance.days') }}
            </div>
          </div>
          <div class="bg-secondary/15 rounded-lg p-3 border border-border/70">
            <div class="text-xs text-muted uppercase font-bold">{{ t('analytics.attendance.total_late') }}</div>
            <div class="text-lg font-bold text-warning-ink tabular-nums">{{ selectedUser.stats.telatHours }}</div>
          </div>
          <div class="bg-secondary/15 rounded-lg p-3 border border-border/70">
            <div class="text-xs text-muted uppercase font-bold">{{ t('analytics.attendance.total_overtime') }}</div>
            <div class="text-lg font-bold text-primary-ink tabular-nums">{{ selectedUser.stats.lemburHours }}</div>
          </div>
          <div class="bg-secondary/15 rounded-lg p-3 border border-border/70">
            <div class="text-xs text-muted uppercase font-bold">
              {{ t('analytics.attendance.estimated_penalty') }}
            </div>
            <div class="text-lg font-bold text-danger-ink tabular-nums">
              {{ formatCurrency(selectedUser.stats.dendaTelat) }}
            </div>
          </div>
        </div>

        <!-- Charts Grid -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <!-- Arrival Time Chart -->
          <div class="bg-secondary/15 rounded-xl p-4 border border-border/70">
            <h5 class="text-sm font-bold text-text/80 mb-4">{{ t('analytics.attendance.arrival_time') }}</h5>
            <div class="h-[250px]">
              <VueApexCharts v-if="!isThemeChanging" type="line" height="100%" :options="userDetailChartOptions" :series="userArrivalSeries" />
            </div>
          </div>
          <!-- Overtime Duration Chart -->
          <div class="bg-secondary/15 rounded-xl p-4 border border-border/70">
            <h5 class="text-sm font-bold text-text/80 mb-4">{{ t('analytics.attendance.overtime_duration_min') }}</h5>
            <div class="h-[250px]">
              <VueApexCharts
                v-if="!isThemeChanging"
                type="bar"
                height="100%"
                :options="userOvertimeChartOptions"
                :series="userOvertimeSeries"
              />
            </div>
          </div>
        </div>
      </div>
    </BaseModal>
  </Teleport>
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
