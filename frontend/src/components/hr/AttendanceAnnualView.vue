<script setup>
import { ref, computed, watch, defineAsyncComponent } from 'vue'
import { getAnnualAttendanceSummary } from '@/api/helpers/attendance.js'
import { formatCurrency, SHORT_MONTH_NAMES, MONTH_OPTIONS, formatDate } from '@/utils/formatters.js'
import { usePagination } from '@/composables/usePagination.js'
import { useToast } from '@/composables/useToast.js'
import BasePagination from '@/components/ui/BasePagination.vue'
import BaseModal from '@/components/ui/BaseModal.vue'

const VueApexCharts = defineAsyncComponent(() => import('vue3-apexcharts'))

const props = defineProps({
  year: {
    type: [Number, String],
    required: true
  },
  selectedUserIds: {
    type: Array,
    default: () => []
  },
  canViewAll: {
    type: Boolean,
    default: false
  },
  mobileLayout: {
    type: String,
    default: 'card'
  }
})

const { toast } = useToast()

const loading = ref(false)
const annualData = ref(null)
const tableSearch = ref('')
const sortKey = ref('alphaDays')
const sortDir = ref('desc')
const selectedEmployee = ref(null)

const formatDurationHM = minutes => {
  const total = Math.max(0, Math.floor(Number(minutes) || 0))
  const h = Math.floor(total / 60)
  const m = total % 60
  return `${h}j ${m}m`
}

const getMonthName = monthNum => {
  const item = MONTH_OPTIONS[monthNum - 1]
  return item ? item.label : String(monthNum)
}

async function fetchAnnualData() {
  if (!props.year) return
  loading.value = true
  try {
    annualData.value = await getAnnualAttendanceSummary(props.year, props.selectedUserIds)
  } catch (err) {
    annualData.value = null
    toast(err?.message || 'Gagal memuat rekap absensi tahunan.', 'error')
  } finally {
    loading.value = false
  }
}

watch(
  () => [props.year, props.selectedUserIds.join(',')],
  () => {
    fetchAnnualData()
  },
  { immediate: true }
)

const formattedCutoff = computed(() => {
  if (!annualData.value?.cutoffDate) return 'Belum berjalan'
  return formatDate(annualData.value.cutoffDate, 'DD MMM YYYY')
})

const kpiCards = computed(() => {
  const t = annualData.value?.totals
  if (!t) return []
  return [
    {
      label: 'Total Alpha',
      value: `${t.alphaDays} Hari`,
      sub: 'Tercatat tidak hadir & tanpa absen',
      color: 'text-danger',
      bg: 'bg-danger/10',
      icon: 'fa-solid fa-user-xmark'
    },
    {
      label: 'Sakit & Izin',
      value: `${t.sakitDays + t.izinDays} Hari`,
      sub: `Sakit ${t.sakitDays} | Izin ${t.izinDays}`,
      color: 'text-accent',
      bg: 'bg-accent/10',
      icon: 'fa-solid fa-notes-medical'
    },
    {
      label: 'Total Keterlambatan',
      value: `${t.lateDays}x`,
      sub: formatDurationHM(t.lateMinutes),
      color: 'text-warning',
      bg: 'bg-warning/10',
      icon: 'fa-solid fa-user-clock'
    },
    {
      label: 'Estimasi Denda Telat',
      value: formatCurrency(t.lateFine),
      sub: `${t.employeeCount} Karyawan`,
      color: 'text-primary',
      bg: 'bg-primary/10',
      icon: 'fa-solid fa-coins'
    }
  ]
})

const chartSeries = computed(() => {
  const monthly = annualData.value?.monthlyTotals || []
  return [
    { name: 'Alpha', data: monthly.map(m => m.alphaDays) },
    { name: 'Sakit', data: monthly.map(m => m.sakitDays) },
    { name: 'Izin', data: monthly.map(m => m.izinDays) },
    { name: 'Telat (Hari)', data: monthly.map(m => m.lateDays) }
  ]
})

const chartOptions = computed(() => ({
  chart: {
    type: 'bar',
    toolbar: { show: false },
    fontFamily: 'inherit',
    background: 'transparent'
  },
  plotOptions: {
    bar: {
      columnWidth: '60%',
      borderRadius: 3
    }
  },
  colors: ['#ef4444', '#3b82f6', '#8b5cf6', '#f59e0b'],
  xaxis: {
    categories: SHORT_MONTH_NAMES,
    labels: {
      style: { colors: '#6b7280', fontSize: '11px', fontFamily: 'inherit' }
    },
    axisBorder: { show: false },
    axisTicks: { show: false }
  },
  yaxis: {
    labels: {
      style: { colors: '#6b7280', fontSize: '11px', fontFamily: 'inherit' },
      formatter: val => Math.floor(val)
    }
  },
  legend: {
    position: 'top',
    fontSize: '12px'
  },
  grid: {
    borderColor: 'rgba(148, 163, 184, 0.2)',
    strokeDashArray: 4
  },
  dataLabels: { enabled: false },
  theme: { mode: 'dark' }
}))

const employees = computed(() => annualData.value?.employees || [])

const showTopLists = computed(() => props.canViewAll && employees.value.length > 1)

const topAbsentEmployees = computed(() => {
  return [...employees.value]
    .filter(e => e.totalAbsentDays > 0)
    .sort((a, b) => b.totalAbsentDays - a.totalAbsentDays || b.alphaDays - a.alphaDays)
    .slice(0, 5)
})

const topLateEmployees = computed(() => {
  return [...employees.value]
    .filter(e => e.lateDays > 0 || e.lateMinutes > 0)
    .sort((a, b) => b.lateDays - a.lateDays || b.lateMinutes - a.lateMinutes)
    .slice(0, 5)
})

const toggleSort = key => {
  if (sortKey.value === key) {
    sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc'
  } else {
    sortKey.value = key
    sortDir.value = key === 'displayName' ? 'asc' : 'desc'
  }
}

const filteredEmployees = computed(() => {
  let list = [...employees.value]
  if (tableSearch.value.trim()) {
    const q = tableSearch.value.trim().toLowerCase()
    list = list.filter(
      e => e.displayName.toLowerCase().includes(q) || e.username.toLowerCase().includes(q)
    )
  }
  const key = sortKey.value
  const factor = sortDir.value === 'asc' ? 1 : -1
  return list.sort((a, b) => {
    if (key === 'displayName') {
      return a.displayName.localeCompare(b.displayName) * factor
    }
    return ((a[key] || 0) - (b[key] || 0)) * factor
  })
})

const {
  paginatedData: paginatedEmployees,
  meta: pagination,
  changePage,
  changePageSize
} = usePagination({
  totalItems: filteredEmployees,
  storageKey: 'attendanceAnnualPageSize',
  initialLimit: 15
})

const openEmployeeDetail = emp => {
  selectedEmployee.value = emp
}

const sortIcon = key => {
  if (sortKey.value !== key) return 'fa-solid fa-sort'
  return sortDir.value === 'asc' ? 'fa-solid fa-sort-up' : 'fa-solid fa-sort-down'
}

defineExpose({ refresh: fetchAnnualData })
</script>

<template>
  <div class="animate-fade-in space-y-6">
    <!-- Loading State -->
    <div v-if="loading" class="flex justify-center py-20">
      <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
    </div>

    <template v-else-if="annualData">
      <!-- Period Banner -->
      <div
        class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-background border border-secondary/20 rounded-xl px-4 py-3 text-sm"
      >
        <div class="flex items-center gap-2 text-text/80">
          <font-awesome-icon icon="fa-solid fa-calendar-check" class="text-primary" />
          <span>
            Periode Tahun <strong class="text-text">{{ annualData.year }}</strong> — Dihitung s/d
            <strong class="text-text">{{ formattedCutoff }}</strong>
          </span>
        </div>
        <div class="text-xs text-text/60">
          Hari Kerja Berjalan: <strong class="text-text">{{ annualData.elapsedWorkDays }}</strong> /
          {{ annualData.totalWorkDays }} hari
        </div>
      </div>

      <!-- KPI Cards -->
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          v-for="(kpi, index) in kpiCards"
          :key="index"
          class="bg-background border border-secondary/20 rounded-xl p-4 shadow-sm hover:border-primary/20 transition-colors"
        >
          <div class="flex justify-between items-start mb-2">
            <span class="text-xs font-bold text-text/50 uppercase">{{ kpi.label }}</span>
            <div :class="`w-8 h-8 rounded-full ${kpi.bg} flex items-center justify-center ${kpi.color}`">
              <font-awesome-icon :icon="kpi.icon" />
            </div>
          </div>
          <div class="flex flex-col">
            <span class="text-2xl font-bold text-text">{{ kpi.value }}</span>
            <span class="text-xs text-text/50">{{ kpi.sub }}</span>
          </div>
        </div>
      </div>

      <!-- Chart + Top Lists -->
      <div class="grid grid-cols-1 gap-6" :class="showTopLists ? 'lg:grid-cols-3' : ''">
        <div
          class="bg-background border border-secondary/20 rounded-xl p-6 shadow-sm"
          :class="showTopLists ? 'lg:col-span-2' : ''"
        >
          <h4 class="text-sm font-bold text-text/70 uppercase mb-4">
            Tren Bulanan Tidak Masuk &amp; Telat ({{ annualData.year }})
          </h4>
          <div class="h-[300px] w-full">
            <VueApexCharts type="bar" height="100%" :options="chartOptions" :series="chartSeries" />
          </div>
        </div>

        <div v-if="showTopLists" class="space-y-6">
          <!-- Top Tidak Masuk -->
          <div class="bg-background border border-secondary/20 rounded-xl p-6 shadow-sm">
            <h4 class="text-sm font-bold text-text/70 uppercase mb-4 flex items-center gap-2">
              <font-awesome-icon icon="fa-solid fa-user-xmark" class="text-danger" />
              Top Tidak Masuk
            </h4>
            <div class="space-y-3">
              <div
                v-for="(emp, idx) in topAbsentEmployees"
                :key="emp.userId"
                class="flex justify-between items-center text-sm cursor-pointer hover:bg-secondary/5 rounded-lg px-2 py-1 -mx-2 transition-colors"
                @click="openEmployeeDetail(emp)"
              >
                <div class="flex items-center gap-3 min-w-0">
                  <span class="text-text/40 font-mono text-xs w-4">#{{ idx + 1 }}</span>
                  <span class="font-medium text-text truncate">{{ emp.displayName }}</span>
                </div>
                <div class="flex items-center gap-1.5 shrink-0 text-[10px] font-bold">
                  <span class="px-1.5 py-0.5 rounded bg-danger/10 text-danger">A: {{ emp.alphaDays }}</span>
                  <span class="px-1.5 py-0.5 rounded bg-accent/10 text-accent">S: {{ emp.sakitDays }}</span>
                  <span class="px-1.5 py-0.5 rounded bg-primary/10 text-primary">I: {{ emp.izinDays }}</span>
                </div>
              </div>
              <div v-if="!topAbsentEmployees.length" class="text-center text-text/40 text-xs py-4">Nihil</div>
            </div>
          </div>

          <!-- Top Terlambat -->
          <div class="bg-background border border-secondary/20 rounded-xl p-6 shadow-sm">
            <h4 class="text-sm font-bold text-text/70 uppercase mb-4 flex items-center gap-2">
              <font-awesome-icon icon="fa-solid fa-triangle-exclamation" class="text-warning" />
              Top Terlambat
            </h4>
            <div class="space-y-3">
              <div
                v-for="(emp, idx) in topLateEmployees"
                :key="emp.userId"
                class="flex justify-between items-center text-sm cursor-pointer hover:bg-secondary/5 rounded-lg px-2 py-1 -mx-2 transition-colors"
                @click="openEmployeeDetail(emp)"
              >
                <div class="flex items-center gap-3 min-w-0">
                  <span class="text-text/40 font-mono text-xs w-4">#{{ idx + 1 }}</span>
                  <span class="font-medium text-text truncate">{{ emp.displayName }}</span>
                </div>
                <div class="text-right shrink-0">
                  <div class="font-bold text-warning">{{ emp.lateDays }}x</div>
                  <div class="text-[10px] text-text/40">{{ formatDurationHM(emp.lateMinutes) }}</div>
                </div>
              </div>
              <div v-if="!topLateEmployees.length" class="text-center text-text/40 text-xs py-4">Nihil</div>
            </div>
          </div>
        </div>
      </div>

      <!-- Employee Summary Table -->
      <div class="bg-background border border-secondary/20 rounded-xl p-6 shadow-sm">
        <div class="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 mb-4">
          <h4 class="text-sm font-bold text-text/70 uppercase">Rekap Per Karyawan ({{ annualData.year }})</h4>
          <input
            v-if="canViewAll"
            type="text"
            v-model="tableSearch"
            placeholder="Cari karyawan..."
            class="bg-secondary/10 border border-secondary/20 rounded-lg px-3 py-1.5 text-sm text-text focus:outline-none focus:ring-1 focus:ring-primary w-full sm:w-64"
          />
        </div>

        <div class="overflow-x-auto custom-scrollbar">
          <table class="w-full text-left text-sm border-collapse block md:table">
            <thead class="hidden md:table-header-group">
              <tr class="text-text/60 uppercase text-xs border-b border-secondary/20">
                <th class="px-4 py-3 cursor-pointer hover:text-primary" @click="toggleSort('displayName')">
                  Nama <font-awesome-icon :icon="sortIcon('displayName')" class="ml-1 opacity-60" />
                </th>
                <th class="px-4 py-3 text-center cursor-pointer hover:text-primary" @click="toggleSort('hadirDays')">
                  Hadir <font-awesome-icon :icon="sortIcon('hadirDays')" class="ml-1 opacity-60" />
                </th>
                <th class="px-4 py-3 text-center cursor-pointer hover:text-primary" @click="toggleSort('alphaDays')">
                  Alpha <font-awesome-icon :icon="sortIcon('alphaDays')" class="ml-1 opacity-60" />
                </th>
                <th class="px-4 py-3 text-center cursor-pointer hover:text-primary" @click="toggleSort('sakitDays')">
                  Sakit <font-awesome-icon :icon="sortIcon('sakitDays')" class="ml-1 opacity-60" />
                </th>
                <th class="px-4 py-3 text-center cursor-pointer hover:text-primary" @click="toggleSort('izinDays')">
                  Izin <font-awesome-icon :icon="sortIcon('izinDays')" class="ml-1 opacity-60" />
                </th>
                <th class="px-4 py-3 text-center cursor-pointer hover:text-primary" @click="toggleSort('totalAbsentDays')">
                  Total Absen <font-awesome-icon :icon="sortIcon('totalAbsentDays')" class="ml-1 opacity-60" />
                </th>
                <th class="px-4 py-3 text-center cursor-pointer hover:text-primary" @click="toggleSort('lateDays')">
                  Telat (Kali) <font-awesome-icon :icon="sortIcon('lateDays')" class="ml-1 opacity-60" />
                </th>
                <th class="px-4 py-3 text-center cursor-pointer hover:text-primary" @click="toggleSort('lateMinutes')">
                  Durasi Telat <font-awesome-icon :icon="sortIcon('lateMinutes')" class="ml-1 opacity-60" />
                </th>
                <th class="px-4 py-3 text-right cursor-pointer hover:text-primary" @click="toggleSort('lateFine')">
                  Denda Telat <font-awesome-icon :icon="sortIcon('lateFine')" class="ml-1 opacity-60" />
                </th>
              </tr>
            </thead>
            <tbody class="block md:table-row-group">
              <tr
                v-for="emp in paginatedEmployees"
                :key="emp.userId"
                @click="openEmployeeDetail(emp)"
                class="block md:table-row hover:bg-secondary/5 transition-colors cursor-pointer group mb-4 md:mb-0 bg-background/50 md:bg-transparent rounded-xl md:rounded-none shadow-sm md:shadow-none p-4 md:p-0 border border-secondary/20 md:border-none md:border-b md:border-secondary/20"
                :class="{ 'mx-0': mobileLayout === 'card' }"
              >
                <td
                  class="flex justify-between items-center md:table-cell px-2 md:px-4 py-2 md:py-3 font-bold text-text group-hover:text-primary transition-colors border-b border-secondary/10 md:border-none mb-2 md:mb-0"
                >
                  <div>
                    <div class="text-base md:text-sm">{{ emp.displayName }}</div>
                    <div v-if="emp.nickname" class="text-[11px] font-normal text-text/50">{{ emp.username }}</div>
                  </div>
                  <span class="md:hidden text-xs font-normal text-text/60 bg-secondary/10 px-2 py-1 rounded">Detail &gt;</span>
                </td>

                <td class="flex justify-between items-center md:table-cell px-2 md:px-4 py-1 md:py-3 text-center">
                  <span class="md:hidden text-text/60 text-xs uppercase font-semibold">Hadir</span>
                  <span class="inline-block px-2 py-0.5 rounded-md bg-success/10 text-success font-bold text-xs">
                    {{ emp.hadirDays }}
                  </span>
                </td>

                <td class="flex justify-between items-center md:table-cell px-2 md:px-4 py-1 md:py-3 text-center">
                  <span class="md:hidden text-text/60 text-xs uppercase font-semibold">Alpha</span>
                  <span
                    v-if="emp.alphaDays > 0"
                    class="inline-block px-2 py-0.5 rounded-md bg-danger/10 text-danger font-bold text-xs"
                  >
                    {{ emp.alphaDays }}
                  </span>
                  <span v-else class="text-text/30">0</span>
                </td>

                <td
                  v-if="mobileLayout !== 'compact'"
                  class="flex justify-between items-center md:table-cell px-2 md:px-4 py-1 md:py-3 text-center"
                >
                  <span class="md:hidden text-text/60 text-xs uppercase font-semibold">Sakit</span>
                  <span
                    v-if="emp.sakitDays > 0"
                    class="inline-block px-2 py-0.5 rounded-md bg-accent/10 text-accent font-bold text-xs"
                  >
                    {{ emp.sakitDays }}
                  </span>
                  <span v-else class="text-text/30">0</span>
                </td>

                <td
                  v-if="mobileLayout !== 'compact'"
                  class="flex justify-between items-center md:table-cell px-2 md:px-4 py-1 md:py-3 text-center"
                >
                  <span class="md:hidden text-text/60 text-xs uppercase font-semibold">Izin</span>
                  <span
                    v-if="emp.izinDays > 0"
                    class="inline-block px-2 py-0.5 rounded-md bg-primary/10 text-primary font-bold text-xs"
                  >
                    {{ emp.izinDays }}
                  </span>
                  <span v-else class="text-text/30">0</span>
                </td>

                <td class="flex justify-between items-center md:table-cell px-2 md:px-4 py-1 md:py-3 text-center font-bold">
                  <span class="md:hidden text-text/60 text-xs uppercase font-semibold">Total Absen</span>
                  <span :class="emp.totalAbsentDays > 0 ? 'text-danger' : 'text-text/30'">
                    {{ emp.totalAbsentDays }} Hari
                  </span>
                </td>

                <td class="flex justify-between items-center md:table-cell px-2 md:px-4 py-1 md:py-3 text-center">
                  <span class="md:hidden text-text/60 text-xs uppercase font-semibold">Telat (Kali)</span>
                  <span v-if="emp.lateDays > 0" class="text-warning font-bold">{{ emp.lateDays }}x</span>
                  <span v-else class="text-text/30">-</span>
                </td>

                <td
                  v-if="mobileLayout !== 'compact'"
                  class="flex justify-between items-center md:table-cell px-2 md:px-4 py-1 md:py-3 text-center font-mono"
                >
                  <span class="md:hidden text-text/60 text-xs uppercase font-semibold">Durasi Telat</span>
                  <span :class="emp.lateMinutes > 0 ? 'text-warning font-bold' : 'text-text/30'">
                    {{ formatDurationHM(emp.lateMinutes) }}
                  </span>
                </td>

                <td
                  v-if="mobileLayout !== 'compact'"
                  class="flex justify-between items-center md:table-cell px-2 md:px-4 py-1 md:py-3 text-right font-mono text-text/80 border-t border-secondary/10 md:border-none mt-2 md:mt-0 pt-2 md:pt-3"
                >
                  <span class="md:hidden text-text/60 text-xs uppercase font-semibold">Denda Telat</span>
                  <span>{{ formatCurrency(emp.lateFine) }}</span>
                </td>
              </tr>

              <tr v-if="!filteredEmployees.length" class="block md:table-row">
                <td colspan="9" class="px-6 py-10 text-center text-text/40 italic block md:table-cell">
                  Tidak ada data karyawan untuk tahun {{ annualData.year }}.
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-if="filteredEmployees.length > 0" class="mt-4">
          <BasePagination
            :pagination="pagination"
            :show-limit-picker="true"
            @changePage="changePage"
            @update:limit="changePageSize"
            class="bg-transparent mb-0 pb-1"
          />
        </div>
      </div>
    </template>

    <div v-else class="text-center text-text/60 py-16">
      Data rekap tahunan belum tersedia.
    </div>
  </div>

  <!-- 12-Month Breakdown Modal -->
  <Teleport to="body">
    <BaseModal :show="!!selectedEmployee" @close="selectedEmployee = null" maxWidth="max-w-4xl">
      <template #title>
        <div class="-mt-1">
          <h4 class="text-xl font-bold text-text">{{ selectedEmployee?.displayName }}</h4>
          <p class="text-sm text-text/50 font-normal mt-1">
            Rincian 12 Bulan — Tahun {{ annualData?.year }}
          </p>
        </div>
      </template>

      <div v-if="selectedEmployee" class="space-y-4">
        <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div class="bg-danger/5 rounded-lg p-3 border border-danger/20">
            <div class="text-[11px] text-text/50 uppercase font-bold">Alpha</div>
            <div class="text-lg font-bold text-danger">{{ selectedEmployee.alphaDays }} Hari</div>
          </div>
          <div class="bg-accent/5 rounded-lg p-3 border border-accent/20">
            <div class="text-[11px] text-text/50 uppercase font-bold">Sakit / Izin</div>
            <div class="text-lg font-bold text-accent">
              {{ selectedEmployee.sakitDays }} / {{ selectedEmployee.izinDays }} Hari
            </div>
          </div>
          <div class="bg-warning/5 rounded-lg p-3 border border-warning/20">
            <div class="text-[11px] text-text/50 uppercase font-bold">Total Telat</div>
            <div class="text-lg font-bold text-warning">
              {{ selectedEmployee.lateDays }}x ({{ formatDurationHM(selectedEmployee.lateMinutes) }})
            </div>
          </div>
          <div class="bg-primary/5 rounded-lg p-3 border border-primary/20">
            <div class="text-[11px] text-text/50 uppercase font-bold">Estimasi Denda</div>
            <div class="text-lg font-bold text-primary">{{ formatCurrency(selectedEmployee.lateFine) }}</div>
          </div>
        </div>

        <div class="overflow-x-auto custom-scrollbar border border-secondary/20 rounded-xl">
          <table class="w-full text-sm text-left border-collapse">
            <thead class="bg-secondary/10 text-xs uppercase text-text/70">
              <tr>
                <th class="px-4 py-2.5">Bulan</th>
                <th class="px-3 py-2.5 text-center">Hari Kerja</th>
                <th class="px-3 py-2.5 text-center">Hadir</th>
                <th class="px-3 py-2.5 text-center">Alpha</th>
                <th class="px-3 py-2.5 text-center">Sakit</th>
                <th class="px-3 py-2.5 text-center">Izin</th>
                <th class="px-3 py-2.5 text-center">Telat (Kali)</th>
                <th class="px-3 py-2.5 text-center">Durasi Telat</th>
                <th class="px-4 py-2.5 text-right">Denda</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-secondary/10">
              <tr v-for="m in selectedEmployee.monthly" :key="m.month" class="hover:bg-secondary/5">
                <td class="px-4 py-2 font-semibold text-text">{{ getMonthName(m.month) }}</td>
                <td class="px-3 py-2 text-center text-text/70">{{ m.workDays }}</td>
                <td class="px-3 py-2 text-center text-success font-medium">{{ m.hadirDays }}</td>
                <td class="px-3 py-2 text-center" :class="m.alphaDays > 0 ? 'text-danger font-bold' : 'text-text/30'">
                  {{ m.alphaDays }}
                </td>
                <td class="px-3 py-2 text-center" :class="m.sakitDays > 0 ? 'text-accent font-bold' : 'text-text/30'">
                  {{ m.sakitDays }}
                </td>
                <td class="px-3 py-2 text-center" :class="m.izinDays > 0 ? 'text-primary font-bold' : 'text-text/30'">
                  {{ m.izinDays }}
                </td>
                <td class="px-3 py-2 text-center" :class="m.lateDays > 0 ? 'text-warning font-bold' : 'text-text/30'">
                  {{ m.lateDays > 0 ? `${m.lateDays}x` : '-' }}
                </td>
                <td class="px-3 py-2 text-center font-mono text-xs" :class="m.lateMinutes > 0 ? 'text-warning font-bold' : 'text-text/30'">
                  {{ formatDurationHM(m.lateMinutes) }}
                </td>
                <td class="px-4 py-2 text-right font-mono text-xs text-text/80">
                  {{ formatCurrency(m.lateFine) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </BaseModal>
  </Teleport>
</template>

<style scoped>
.animate-fade-in {
  animation: fadeIn 0.35s ease-out forwards;
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
