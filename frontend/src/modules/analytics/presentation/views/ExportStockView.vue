<script setup>
import { ref, onMounted, computed, watch } from 'vue'
import { useI18n } from '@/core/infrastructure/localization'
import { generateDynamicExportName, formatFileName, formatJobType } from '@/core/utils/formatters'
import { analyticsApi } from '../../infrastructure/analytics.api'
import { useMasterDataStore } from '@/modules/master_data/application/masterData.store'
import { useToast } from '@/core/presentation/composables/useToast'
import SearchInput from '@/core/presentation/components/ui/SearchInput.vue'
import TriStateSelect from '@/core/presentation/components/ui/TriStateSelect.vue'
import SegmentedControl from '@/core/presentation/components/ui/SegmentedControl.vue'
import BaseFilterPanel from '@/core/presentation/components/ui/BaseFilterPanel.vue'
import BaseSkeleton from '@/core/presentation/components/ui/BaseSkeleton.vue'
import ContextualHelpTip from '@/core/presentation/components/ui/ContextualHelpTip.vue'
import { useDownloadStore } from '@/core/presentation/stores/downloadStore'
import { useDownload } from '@/core/presentation/composables/useDownload'
import { useAnalyticsFilterOptions } from '../composables/useAnalyticsFilterOptions'

const { t, d, tTime } = useI18n()
const { openDownloadUrl } = useDownload()
const masterData = useMasterDataStore()
const downloadStore = useDownloadStore()
const { toast } = useToast()
const { productTypeOptions: typeOptions, stockStatusOptions } = useAnalyticsFilterOptions()

const isRequesting = ref(false)
const isHistoryLoading = ref(false)

const jobHistory = computed(() =>
  downloadStore.jobs.filter(job => (job.job_type || job.type) === 'STOCK_REPORT')
)

const selectedFilters = ref({
  searchQuery: '',
  building: { include: [], exclude: [] },
  purpose: { include: [], exclude: [] },
  isPackage: 'all',
  stockStatus: 'all',
  format: 'xlsx'
})
const reportFilters = ref({
  allBuildings: [],
  purposes: [],
  buildingsByPurpose: {}
})

async function loadReportFilters() {
  try {
    const response = await masterData.getReportFilters()
    if (response) {
      reportFilters.value.allBuildings = response.allBuildings || []
      reportFilters.value.purposes = response.purposes || []
      reportFilters.value.buildingsByPurpose = response.buildingsByPurpose || {}
    }
  } catch (error) {
    console.error('Gagal memuat filter:', error)
  }
}

async function refreshHistory() {
  isHistoryLoading.value = true
  try {
    await downloadStore.fetchJobs()
  } catch (error) {
    console.error('Gagal memuat riwayat:', error)
  } finally {
    isHistoryLoading.value = false
  }
}

onMounted(() => {
  loadReportFilters()
  refreshHistory()
})

const purposeOptions = computed(() => {
  return (reportFilters.value?.purposes || []).map(p => ({ value: p, label: p }))
})

const formatOptions = [
  { value: 'xlsx', label: 'Excel (.xlsx)', icon: 'fa-solid fa-file-excel' },
  { value: 'csv', label: 'CSV (.csv)', icon: 'fa-solid fa-file-csv' }
]

const availableBuildings = computed(() => {
  const includedPurposes = selectedFilters.value.purpose?.include || []
  if (!includedPurposes || includedPurposes.length === 0) {
    return reportFilters.value.allBuildings.map(b => ({ value: b, label: b }))
  }
  const buildings = new Set()
  includedPurposes.forEach(p => {
    const blds = reportFilters.value.buildingsByPurpose[p] || []
    blds.forEach(b => buildings.add(b))
  })
  return Array.from(buildings).map(b => ({ value: b, label: b }))
})

watch(
  () => selectedFilters.value.purpose,
  () => {
    selectedFilters.value.building = { include: [], exclude: [] }
  },
  { deep: true }
)

async function handleRequestExport() {
  const parts = [
    selectedFilters.value.searchQuery ? selectedFilters.value.searchQuery.substring(0, 15) : null,
    selectedFilters.value.purpose?.include?.join('_'),
    selectedFilters.value.building?.include?.join('_'),
    selectedFilters.value.stockStatus !== 'all' ? selectedFilters.value.stockStatus : null
  ]
  const exportName = generateDynamicExportName('stock_report', parts)

  const filters = {
    searchQuery: selectedFilters.value.searchQuery || null,
    building: selectedFilters.value.building,
    purpose: selectedFilters.value.purpose,
    isPackage: selectedFilters.value.isPackage === 'all' ? '' : selectedFilters.value.isPackage,
    stockStatus: selectedFilters.value.stockStatus || 'all',
    format: selectedFilters.value.format || 'xlsx',
    exportType: 'STOCK_REPORT',
    exportName: exportName
  }

  isRequesting.value = true
  try {
    const response = await analyticsApi.requestExportStock(filters)
    toast(response.message || t('analytics.export.request_accepted'), 'success')
    downloadStore.notifyNewJob()
  } catch (error) {
    console.error(error)
  } finally {
    isRequesting.value = false
  }
}
</script>

<template>
  <div
    class="bg-background rounded-xl shadow-md border border-secondary/20 p-6 relative overflow-visible animate-fade-in"
  >
    <div class="mb-6 border-b border-secondary pb-4 space-y-2">
      <div>
        <h3 class="text-lg font-bold text-text">{{ t('analytics.export.title') }}</h3>
        <p class="text-sm text-text/50 mt-1">{{ t('analytics.export.subtitle') }}</p>
      </div>
      <p
        data-testid="export-stock-async-hint"
        class="inline-flex items-center gap-2 rounded-lg border border-secondary/25 bg-secondary/10 px-3 py-1.5 text-xs text-text/75"
      >
        <font-awesome-icon icon="fa-solid fa-info-circle" class="text-primary shrink-0" aria-hidden="true" />
        <span>{{ t('analytics.export.async_hint') }}</span>
      </p>
    </div>

    <div class="grid lg:grid-cols-3 gap-8">
      <div class="lg:col-span-1">
        <BaseFilterPanel :title="t('analytics.export.filter_title')">
          <template #filters>
            <div class="space-y-5 w-full">
              <div>
                <label class="label-input">{{ t('common.filter.search_product') }}</label>
                <SearchInput
                  id="search-filter"
                  v-model="selectedFilters.searchQuery"
                  :placeholder="t('common.placeholder.search_sku')"
                />
              </div>

              <div>
                <label class="label-input">{{ t('common.label.purpose') }}</label>
                <TriStateSelect
                  v-model="selectedFilters.purpose"
                  :options="purposeOptions"
                  label="label"
                  track-by="value"
                  :placeholder="t('common.filter.all_purposes')"
                />
              </div>

              <div>
                <label class="label-input">{{ t('common.label.building') }}</label>
                <TriStateSelect
                  v-model="selectedFilters.building"
                  :options="availableBuildings"
                  label="label"
                  track-by="value"
                  :placeholder="t('common.filter.all_buildings')"
                />
              </div>

              <SegmentedControl
                :label="t('common.label.type')"
                label-variant="compact"
                v-model="selectedFilters.isPackage"
                :options="typeOptions"
                class="w-full"
              />

              <SegmentedControl
                :label="t('common.label.stock_status')"
                label-variant="compact"
                v-model="selectedFilters.stockStatus"
                :options="stockStatusOptions"
                class="w-full"
              />

              <SegmentedControl
                :label="t('analytics.export.label_file_format')"
                label-variant="compact"
                v-model="selectedFilters.format"
                :options="formatOptions"
                class="w-full"
              />

              <button
                @click="handleRequestExport"
                :disabled="isRequesting"
                class="w-full py-3 flex items-center justify-center gap-2 border border-primary/30 rounded-xl text-sm font-bold text-primary hover:bg-primary/10 transition-all bg-primary/5 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <font-awesome-icon v-if="isRequesting" icon="fa-solid fa-circle-notch" spin />
                <font-awesome-icon v-else icon="fa-solid fa-file-export" />
                <span>{{ isRequesting ? t('common.processing') : t('analytics.export.generate_report') }}</span>
              </button>
            </div>
          </template>
        </BaseFilterPanel>
      </div>

      <div class="lg:col-span-2">
        <div class="flex justify-between items-center mb-4">
          <div class="flex items-center gap-1.5">
            <h4 class="text-sm font-bold text-text/70 uppercase tracking-wide">{{ t('analytics.export.history_title') }}</h4>
            <ContextualHelpTip metric-id="export_async_jobs" placement="bottom" />
          </div>
          <button
            @click="refreshHistory"
            class="text-xs text-text/60 hover:text-primary transition-colors flex items-center gap-1.5"
            :disabled="isHistoryLoading"
          >
            <font-awesome-icon icon="fa-solid fa-arrows-rotate" :class="{ 'animate-spin': isHistoryLoading }" />
            <span>{{ t('common.btn.refresh') }}</span>
          </button>
        </div>

        <div
          class="bg-background border border-secondary/20 rounded-xl overflow-hidden shadow-md overflow-x-auto overflow-y-auto relative custom-scrollbar max-h-[400px]"
        >
          <table class="w-full text-left text-sm min-w-[500px] border-collapse">
            <thead class="sticky top-0 z-50 bg-background/95 backdrop-blur-md shadow-sm ring-1 ring-secondary">
              <tr>
                <th
                  class="px-3 py-3 font-bold text-xs text-text/60 uppercase sticky left-0 z-10 bg-background/95 backdrop-blur-md border-b border-secondary/10 shadow-[4px_0_8px_-4px_rgba(0,0,0,0.05)]"
                >
                  {{ t('common.label.file') }}
                </th>
                <th
                  class="px-3 py-3 font-bold text-xs text-text/60 uppercase sticky left-0 z-10 bg-background/95 backdrop-blur-md border-b border-secondary/10 shadow-[4px_0_8px_-4px_rgba(0,0,0,0.05)]"
                >
                  {{ t('analytics.reports.col_request_time') }}
                </th>
                <th
                  class="px-3 py-3 font-bold text-xs text-text/60 uppercase sticky left-0 z-10 bg-background/95 backdrop-blur-md border-b border-secondary/10 shadow-[4px_0_8px_-4px_rgba(0,0,0,0.05)]"
                >
                  {{ t('common.label.type') }}
                </th>
                <th class="px-3 py-3 font-bold text-xs text-text/60 uppercase border-b border-secondary/10">{{ t('common.label.status') }}</th>
                <th
                  class="px-3 py-3 font-bold text-xs text-text/60 uppercase text-right border-b border-secondary/10 sticky right-0 z-30 bg-background/95 backdrop-blur-md shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.05)]"
                >
                  {{ t('common.label.action') }}
                </th>
              </tr>
            </thead>
            <TransitionGroup tag="tbody" name="list" class="divide-y divide-secondary/5 relative">
              <template v-if="isHistoryLoading && jobHistory.length === 0">
                <tr v-for="n in 3" :key="`skeleton-${n}`" class="border-b border-secondary/20 animate-pulse">
                  <td v-for="i in 5" :key="i" class="px-6 py-4">
                    <BaseSkeleton
                      :shape="i === 5 ? 'rect' : 'text'"
                      :className="i === 1 ? 'w-8 h-4 mx-auto' : i === 5 ? 'w-16 h-6 mx-auto rounded-md' : 'w-full h-4'"
                    />
                  </td>
                </tr>
              </template>

              <tr v-else-if="jobHistory.length === 0" key="empty">
                <td colspan="5" class="px-6 py-12 text-sm text-text/40 text-center italic">
                  <font-awesome-icon
                    icon="fa-solid fa-clock-rotate-left"
                    class="mb-3 text-3xl opacity-20 block mx-auto"
                  />
                  {{ t('analytics.export.empty_history') }}
                </td>
              </tr>

              <tr
                v-else
                v-for="job in jobHistory"
                :key="job.id"
                class="hover:bg-secondary/5 transition-colors group relative"
              >
                <td
                  class="px-2 py-1 text-text text-xs sticky left-0 bg-background group-hover:bg-secondary/5 transition-colors shadow-[4px_0_8px_-4px_rgba(0,0,0,0.05)]"
                >
                  <div class="flex flex-col">
                    <span class="font-bold text-sm">{{ formatFileName(job.file_path, job.job_type || job.type, t) }}</span>
                  </div>
                </td>
                <td
                  class="px-2 py-1 text-text text-xs sticky left-0 bg-background group-hover:bg-secondary/5 transition-colors shadow-[4px_0_8px_-4px_rgba(0,0,0,0.05)]"
                >
                  <div class="flex flex-col">
                    <span class="font-bold text-sm">{{ d(job.created_at || job.createdAt) }}</span>
                    <span class="text-text/40 text-[10px]">{{ tTime(job.created_at || job.createdAt) }}</span>
                  </div>
                </td>
                <td class="px-2 py-1">
                  <div class="flex flex-col">
                    <span class="font-bold text-sm">{{ formatJobType(job.job_type || job.type, t) }}</span>
                  </div>
                </td>
                <td class="px-2 py-1">
                  <span
                    v-if="job.status === 'PENDING'"
                    class="inline-flex items-center gap-1.5 justify-center px-2.5 py-1 rounded-full text-[10px] font-bold bg-warning/10 text-warning border border-warning/20 whitespace-nowrap"
                  >
                    <font-awesome-icon icon="fa-solid fa-clock" class="animate-pulse" aria-hidden="true" />
                    <span>{{ t('analytics.reports.status_pending') }}</span>
                  </span>
                  <span
                    v-else-if="job.status === 'COMPLETED'"
                    class="inline-flex items-center gap-1.5 justify-center px-2.5 py-1 rounded-full text-[10px] font-bold bg-success/10 text-success border border-success/20 whitespace-nowrap"
                  >
                    <font-awesome-icon icon="fa-solid fa-check" aria-hidden="true" />
                    <span>{{ t('common.status.completed') }}</span>
                  </span>
                  <span
                    v-else-if="job.status === 'FAILED'"
                    class="inline-flex items-center gap-1.5 justify-center px-2.5 py-1 rounded-full text-[10px] font-bold bg-danger/10 text-danger border border-danger/20 whitespace-nowrap"
                  >
                    <font-awesome-icon icon="fa-solid fa-xmark" aria-hidden="true" />
                    <span>{{ t('common.status.failed') }}</span>
                  </span>
                  <span
                    v-else-if="job.status === 'PROCESSING'"
                    class="inline-flex items-center gap-1.5 justify-center px-2.5 py-1 rounded-full text-[10px] font-bold bg-warning/10 text-warning border border-warning/20 whitespace-nowrap"
                  >
                    <span class="w-1.5 h-1.5 rounded-full bg-current animate-ping" aria-hidden="true"></span>
                    <span>{{ t('analytics.reports.status_processing') }}</span>
                  </span>
                </td>
                <td
                  class="px-2 py-1 text-right sticky right-0 bg-background group-hover:bg-secondary/5 transition-colors shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.05)]"
                >
                  <a
                    v-if="job.status === 'COMPLETED'"
                    href="#"
                    @click.prevent="openDownloadUrl(job.download_url)"
                    :aria-label="t('analytics.reports.btn_download')"
                    class="inline-flex items-center align-center justify-center gap-1.5 px-3 py-1.5 bg-primary/10 text-primary rounded-lg text-xs font-bold w-full hover:bg-primary hover:text-on-primary transition-all shadow-sm"
                  >
                    <font-awesome-icon icon="fa-solid fa-download" aria-hidden="true" />
                  </a>
                  <div v-else-if="job.status === 'FAILED'" class="flex flex-col items-end gap-0.5 max-w-[180px] ml-auto">
                    <span class="text-xs text-danger font-semibold">{{ t('common.status.failed') }}</span>
                    <span v-if="job.error_message" class="text-[10px] text-danger/75 line-clamp-2 text-right">
                      {{ job.error_message }}
                    </span>
                  </div>
                  <span v-else class="text-xs text-text/30 align-center justify-center italic"> {{ t('analytics.reports.status_pending') }}... </span>
                </td>
              </tr>
            </TransitionGroup>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>

<style lang="postcss" scoped>
.label-input {
  @apply block text-xs font-bold text-text/60 uppercase mb-1.5;
}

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

.list-enter-active,
.list-leave-active {
  transition: all 0.3s ease;
}

.list-enter-from,
.list-leave-to {
  opacity: 0;
  transform: translateX(-10px);
}
</style>
