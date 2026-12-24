<script setup lang="ts">
import { ref, watch, computed, defineAsyncComponent } from 'vue'
import { dayjs } from '@/core/utils/time'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import { useToast } from '@/core/presentation/composables/useToast'
import { useAttendance } from '@/modules/hr/application/useAttendance'
import { useMasterDataStore } from '@/modules/master_data/application/masterData.store'
import { useMobile } from '@/core/presentation/composables/useMobile'
import { calculateSummaryForUser } from '@/modules/hr/application/utils/summary'
import BaseTabs from '@/core/presentation/components/ui/BaseTabs.vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'
import FilterBar from '@/core/presentation/components/ui/FilterBar.vue'
import FilterToggle from '@/core/presentation/components/ui/FilterToggle.vue'
import DateRangeFilter from '@/core/presentation/components/ui/DateRangeFilter.vue'
import BaseSelect from '@/core/presentation/components/ui/BaseSelect.vue'
import PageContainer from '@/core/presentation/components/ui/PageContainer.vue'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'
import { useI18n } from '@/core/presentation/composables/useI18n'

// Lazy load tab components
const DetailView = defineAsyncComponent(() => import('@/modules/hr/presentation/components/DetailView.vue'))
const SummaryView = defineAsyncComponent(() => import('@/modules/hr/presentation/components/SummaryView.vue'))
const AttendanceStats = defineAsyncComponent(
  () => import('@/modules/analytics/presentation/components/AttendanceStats.vue')
)
const AttendanceUploadTab = defineAsyncComponent(
  () => import('@/modules/hr/presentation/components/AttendanceUploadTab.vue')
)
const AttendanceExclusionsModal = defineAsyncComponent(
  () => import('@/modules/hr/presentation/components/AttendanceExclusionsModal.vue')
)

// --- STATE ---
const { t } = useI18n()
const { toast } = useToast()
const { fetchAbsensiRange, attendanceData } = useAttendance()
const authStore = useAuthStore()
const masterData = useMasterDataStore()
const activeTab = ref('statistik')
const summary = ref(null)
const users = ref([])
const allUsersForFilter = ref([])
const dataNotFoundForCurrentUser = ref(false)
const isExclusionsModalOpen = ref(false)
const isHeaderExpanded = ref(true)
const isLoadingUsers = ref(false)
const isDataLoading = ref(false)
const showFilters = ref(false)
const { isMobile } = useMobile()
const mobileLayout = ref(isMobile.value ? 'card' : 'compact') // 'card' | 'compact'
const filterValues = ref({
  startDate: dayjs().startOf('month').format('YYYY-MM-DD'),
  endDate: dayjs().endOf('month').format('YYYY-MM-DD'),
  name: []
})

watch(isMobile, mobile => {
  mobileLayout.value = mobile ? 'card' : 'compact'
})
const canViewAll = computed(() => authStore.hasPermission('attendance.view_other'))

const tabs = computed(() =>
  canViewAll.value
    ? [
        { label: t('hris.tab.statistics'), value: 'statistik' },
        { label: t('hris.tab.summary'), value: 'summary' },
        { label: t('hris.tab.detail'), value: 'detail' },
        { label: t('hris.tab.upload'), value: 'upload' }
      ]
    : [
        { label: t('hris.tab.statistics'), value: 'statistik' },
        { label: t('hris.tab.summary'), value: 'summary' },
        { label: t('hris.tab.detail'), value: 'detail' }
      ]
)

const displayedUsers = computed(() => {
  if (canViewAll.value && filterValues.value.name && filterValues.value.name.length > 0) {
    const selectedIds = filterValues.value.name.map(n => n.value)
    return users.value.filter(u => selectedIds.includes(u.id))
  }
  return users.value
})

const currentYear = computed(() => dayjs(filterValues.value.startDate).year())
const currentMonth = computed(() => dayjs(filterValues.value.startDate).month() + 1)

// --- FETCH DATA ---
async function fetchAttendanceData() {
  const startDate = filterValues.value.startDate
  const endDate = filterValues.value.endDate
  const user = authStore.user

  if (!startDate || !endDate || !user) return

  dataNotFoundForCurrentUser.value = false
  isDataLoading.value = true

  try {
    // Use new Range API
    await fetchAbsensiRange(startDate, endDate)
    const data = attendanceData.value || {}
    summary.value = data.summary || null
    const fetchedUsers = data.users || []

    // Logika RBAC (Role Based Access Control)
    if (!canViewAll.value) {
      const currentUserData = fetchedUsers.find(u => u.nama.toLowerCase() === authStore.user.username.toLowerCase())
      users.value = currentUserData ? [currentUserData] : []
      dataNotFoundForCurrentUser.value = !currentUserData
    } else {
      users.value = fetchedUsers
    }
  } catch {
    toast(t('hris.attendance.fetch_data_error'), 'error')
    users.value = []
    summary.value = null
  } finally {
    isDataLoading.value = false
  }
}

// --- WATCHERS & LIFECYCLE ---
watch([() => filterValues.value.startDate, () => filterValues.value.endDate, () => authStore.user], () => {
  // Basic debounce or check if valid
  fetchAttendanceData()
})

function handleRefresh() {
  fetchAttendanceData()
  toast(t('hris.attendance.data_updated_success'), 'success')
}

// Watcher User Login: Init Data Awal
watch(
  () => authStore.user,
  async user => {
    if (user) {
      fetchAttendanceData() // Fetch initial

      if (canViewAll.value) {
        isLoadingUsers.value = true
        try {
          const usersList = await masterData.getUsers()
          allUsersForFilter.value = usersList.map(u => ({
            label: u.nickname || u.username,
            value: u.id
          }))
        } catch (err) {
          console.error('Gagal mengambil daftar user:', err)
        } finally {
          isLoadingUsers.value = false
        }
      }
    }
  },
  { immediate: true }
)

function clearFilters() {
  filterValues.value.name = []
  // Reset date to current month
  filterValues.value.startDate = dayjs().startOf('month').format('YYYY-MM-DD')
  filterValues.value.endDate = dayjs().endOf('month').format('YYYY-MM-DD')
}

// --- EXPORT ---
async function handleExportExcel() {
  if (displayedUsers.value.length === 0) {
    toast(t('common.empty.no_data_export'), 'warning')
    return
  }
  toast(t('hris.attendance.preparing_excel'), 'info')

  try {
    // Siapkan Sheet Ringkasan
    const summaryData = displayedUsers.value.map(user => {
      const stats = calculateSummaryForUser(user, currentYear.value, currentMonth.value, summary.value, authStore)
      return {
        'Nama Karyawan': user.nama || user.username || '-',
        'Hadir (Hari)': stats.hadirDays,
        'Libur (Hari)': stats.holidayDays,
        'Absen (Hari)': stats.absenceDays,
        Telat: stats.telatHours,
        'Pulang Cepat': stats.earlyOutHours,
        Lembur: stats.lemburHours,
        'Denda Telat (Rp)': stats.dendaTelat,
        'Uang Lembur (Rp)': stats.uangLembur
      }
    })

    // Siapkan Sheet Detail
    const detailData = []
    displayedUsers.value.forEach(user => {
      const logs = Array.isArray(user.logs) ? user.logs : []
      logs.forEach(day => {
        let status = ''
        if (day.status === 2) status = 'Libur'
        else if (day.status === 3) status = 'Tidak Ada Log'
        else if (day.isEmpty && !day.holiday) status = 'Absen'
        else status = 'Hadir'

        detailData.push({
          'Nama Karyawan': user.nama || user.username || '-',
          Tanggal:
            day.fullDate ||
            `${currentYear.value}-${String(currentMonth.value).padStart(2, '0')}-${String(day.tanggal).padStart(2, '0')}`,
          'Jam Masuk': day.rawMasuk || '-',
          'Jam Keluar': day.rawKeluar || '-',
          Status: status,
          Keterangan: day.notes?.join(', ') || ''
        })
      })
    })

    // Buat Workbook
    const XLSX = await import('xlsx')
    const wb = XLSX.utils.book_new()
    const wsSummary = XLSX.utils.json_to_sheet(summaryData)
    const wsDetail = XLSX.utils.json_to_sheet(detailData)

    XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan')
    XLSX.utils.book_append_sheet(wb, wsDetail, 'Detail Absensi')

    // Download file
    const filename = `Laporan_Absensi_${filterValues.value.startDate}_to_${filterValues.value.endDate}.xlsx`
    XLSX.writeFile(wb, filename)
    toast(t('hris.attendance.excel_downloaded'), 'success')
  } catch (err) {
    console.error('Export Excel failed:', err)
  }
}
</script>
<template>
  <PageContainer>
    <SurfaceCard as="header" variant="default" padding="none" overflow="visible" class="sticky top-0 z-[30] transition-all duration-300">
      <transition
        enter-active-class="transition-all duration-300 ease-out"
        enter-from-class="transform -translate-y-4 opacity-0 max-h-0"
        enter-to-class="transform translate-y-0 opacity-100 max-h-[500px]"
        leave-active-class="transition-all duration-300 ease-in"
        leave-from-class="transform translate-y-0 opacity-100 max-h-[500px]"
        leave-to-class="transform -translate-y-4 opacity-0 max-h-0"
      >
        <div v-show="isHeaderExpanded" class="overflow-hidden p-3 sm:p-4">
        <div class="flex flex-col gap-3 mx-auto w-full lg:mx-0">
          <!-- TOP ROW: Tabs and Action Buttons -->
          <div class="flex flex-col md:flex-row justify-between items-center gap-3 w-full">
            <BaseTabs
              :tabs="tabs"
              v-model="activeTab"
              class="overflow-x-auto shrink-0 w-full md:w-auto custom-scrollbar"
            />

            <div class="flex flex-row items-center justify-end gap-3 shrink-0 w-full md:w-auto">
              <FilterToggle v-model="showFilters" />
              <BaseButton
                v-if="canViewAll"
                size="md"
                variant="soft"
                tone="primary"
                icon="fa-solid fa-file-export"
                class="whitespace-nowrap flex-1 md:flex-none"
                :title="t('common.btn.export')"
                :aria-label="t('common.btn.export')"
                @click="handleExportExcel"
              >
                <span class="hidden md:inline">{{ t('common.btn.export') }}</span>
              </BaseButton>

              <BaseIconButton
                v-if="canViewAll"
                size="md"
                variant="soft"
                tone="accent"
                icon="fa-solid fa-user-shield"
                :title="t('hris.attendance.exclusion_title')"
                :aria-label="t('hris.attendance.exclusion_title')"
                @click="isExclusionsModalOpen = true"
              />
            </div>
          </div>

          <!-- BOTTOM ROW: FilterBar -->
          <div v-show="showFilters" class="animate-fade-in-down w-full">
            <FilterBar :filters="[]" v-model="filterValues" @clear="clearFilters" class="flex-grow w-full md:w-auto">
              <template #prepend>
                <div class="flex gap-2">
                  <DateRangeFilter
                    v-model:startDate="filterValues.startDate"
                    v-model:endDate="filterValues.endDate"
                    align="left"
                    class="w-full sm:w-fit shrink-0 md:w-1/2"
                  />

                  <div v-if="canViewAll" class="w-full sm:w-fit sm:min-w-[200px] md:w-1/2 shrink-0">
                    <BaseSelect
                      v-model="filterValues.name"
                      :options="allUsersForFilter"
                      :multiple="true"
                      :loading="isLoadingUsers"
                      :disabled="isLoadingUsers"
                      label="label"
                      track-by="value"
                      :placeholder="t('hris.attendance.search_employee_placeholder')"
                      class="w-full"
                    />
                  </div>
                </div>
              </template>
              <template #filter-actions>
                <div
                  class="flex items-center bg-secondary/20 rounded-lg p-1 border border-secondary/20 lg:hidden shrink-0 h-[42px]"
                >
                  <button
                    type="button"
                    :aria-pressed="mobileLayout === 'card'"
                    @click="mobileLayout = 'card'"
                    class="p-2 rounded-md transition-all duration-200 flex items-center justify-center w-8 h-8 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                    :class="
                      mobileLayout === 'card'
                        ? 'bg-primary text-on-primary shadow-sm'
                        : 'text-text/60 hover:text-primary'
                    "
                    :title="t('hris.attendance.card_view')"
                    :aria-label="t('hris.attendance.card_view')"
                  >
                    <font-awesome-icon icon="fa-solid fa-grip" />
                  </button>
                  <button
                    type="button"
                    :aria-pressed="mobileLayout === 'compact'"
                    @click="mobileLayout = 'compact'"
                    class="p-2 rounded-md transition-all duration-200 flex items-center justify-center w-8 h-8 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                    :class="
                      mobileLayout === 'compact'
                        ? 'bg-primary text-on-primary shadow-sm'
                        : 'text-text/60 hover:text-primary'
                    "
                    :title="t('hris.attendance.compact_view')"
                    :aria-label="t('hris.attendance.compact_view')"
                  >
                    <font-awesome-icon icon="fa-solid fa-list" />
                  </button>
                </div>
              </template>
            </FilterBar>
          </div>
        </div>
      </div>
    </transition>

    <!-- Toggle Handle -->
    <button
      type="button"
      @click="isHeaderExpanded = !isHeaderExpanded"
      class="w-full lg:hidden flex justify-center items-center py-1.5 cursor-pointer hover:bg-secondary/15 text-muted hover:text-primary transition-colors border-t border-border/70 rounded-b-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50"
      :title="t('hris.attendance.toggle_header')"
      :aria-label="t('hris.attendance.toggle_header')"
      :aria-expanded="isHeaderExpanded"
    >
      <font-awesome-icon :icon="isHeaderExpanded ? 'fa-solid fa-chevron-up' : 'fa-solid fa-chevron-down'" />
    </button>
    </SurfaceCard>

    <SurfaceCard padding="md" class="space-y-3">
      <KeepAlive>
        <div v-if="activeTab === 'summary'" key="summary">
          <p v-if="dataNotFoundForCurrentUser" class="text-center text-text/60 py-10">
            {{ t('hris.attendance.no_user_data_period') }}
          </p>
          <SummaryView
            v-else-if="displayedUsers.length > 0 || isDataLoading"
            :users="displayedUsers"
            :start-date="filterValues.startDate"
            :end-date="filterValues.endDate"
            :year="currentYear"
            :month="currentMonth"
            :global-info="summary"
            :loading="isDataLoading"
            :mobile-layout="mobileLayout"
          />
          <p v-else class="text-center text-text/60 py-10">
            {{ t('hris.attendance.no_matching_data_filter') }}
          </p>
        </div>

        <div v-else-if="activeTab === 'statistik'" key="statistik">
          <AttendanceStats
            :users="displayedUsers"
            :summary-info="summary || {}"
            :start-date="filterValues.startDate"
            :end-date="filterValues.endDate"
            :year="currentYear"
            :month="currentMonth"
            :loading="isDataLoading"
            :mobile-layout="mobileLayout"
          />
        </div>

        <div v-else-if="activeTab === 'detail'" key="detail">
          <p v-if="dataNotFoundForCurrentUser" class="text-center text-text/60 py-10">
            {{ t('hris.attendance.no_user_data_period') }}
          </p>
          <DetailView
            v-else-if="displayedUsers.length > 0"
            :user="filterValues.name.length === 1 ? displayedUsers[0] : !canViewAll ? displayedUsers[0] : null"
            :users="
              filterValues.name.length > 1
                ? displayedUsers
                : canViewAll && filterValues.name.length === 0
                  ? users
                  : !canViewAll
                    ? displayedUsers
                    : null
            "
            :start-date="filterValues.startDate"
            :end-date="filterValues.endDate"
            :year="currentYear"
            :month="currentMonth"
            :loading="isDataLoading"
            @refresh="handleRefresh"
            :mobile-layout="mobileLayout"
          />
          <p v-else class="text-center text-text/60 py-10">{{ t('hris.attendance.no_detail_logs') }}</p>
        </div>

        <div v-else-if="activeTab === 'upload' && canViewAll" key="upload">
          <AttendanceUploadTab @switch-tab="activeTab = $event" />
        </div>
      </KeepAlive>
    </SurfaceCard>
  </PageContainer>

  <!-- MODAL PENGECUALIAN ABSEN -->
  <AttendanceExclusionsModal
    :is-open="isExclusionsModalOpen"
    @close="isExclusionsModalOpen = false"
    @updated="handleRefresh"
  />
</template>
