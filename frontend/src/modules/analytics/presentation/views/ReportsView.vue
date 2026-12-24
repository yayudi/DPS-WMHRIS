<script setup>
import { ref, computed, onMounted } from 'vue'
import { useI18n } from '@/core/infrastructure/localization'
import { useDownload } from '@/core/presentation/composables/useDownload'
import { useDownloadStore } from '@/core/presentation/stores/downloadStore'
import BaseSkeleton from '@/core/presentation/components/ui/BaseSkeleton.vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import ContextualHelpTip from '@/core/presentation/components/ui/ContextualHelpTip.vue'
import PageContainer from '@/core/presentation/components/ui/PageContainer.vue'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'
import { useMobile } from '@/core/presentation/composables/useMobile'
import { formatFileName, formatJobType, isZipArchiveFile } from '@/core/utils/formatters'

const { t, dt } = useI18n()
const { isMobile } = useMobile()
const { openDownloadUrl } = useDownload()
const downloadStore = useDownloadStore()
const jobs = computed(() => downloadStore.jobs)
const loading = ref(false)

// Format status untuk badge
const getStatusClass = status => {
  switch (status) {
    case 'COMPLETED':
      return 'bg-[hsl(var(--color-success))/0.1] text-[hsl(var(--color-success))] border-[hsl(var(--color-success))/0.2]'
    case 'FAILED':
      return 'bg-[hsl(var(--color-danger))/0.1] text-[hsl(var(--color-danger))] border-[hsl(var(--color-danger))/0.2]'
    case 'PROCESSING':
      return 'bg-[hsl(var(--color-primary))/0.1] text-[hsl(var(--color-primary))] border-[hsl(var(--color-primary))/0.2] animate-pulse'
    default:
      return 'bg-[hsl(var(--color-text))/0.1] text-[hsl(var(--color-text))/0.6] border-[hsl(var(--color-text))/0.2]'
  }
}

const formatDate = dateStr => dt(dateStr)

// Helpers untuk Label Tipe Job
const JOB_TYPE_CLASS_MAP = {
  STOCK_REPORT: 'bg-primary/5 text-primary border-primary/20',
  PRODUCT_MASTER: 'bg-accent/5 text-accent border-accent/20',
  PACKAGES: 'bg-warning/5 text-warning-ink border-warning/20',
  EXPORT_PACKAGES: 'bg-warning/5 text-warning-ink border-warning/20',
  BATCH_LOG: 'bg-primary/5 text-primary-ink border-primary/20',
  BATCH_LOG_EXPORT: 'bg-primary/5 text-primary-ink border-primary/20',
  STOCK_MOVEMENT: 'bg-success/5 text-success-ink border-success/20',
  STATISTICS_STOCK_MOVEMENT: 'bg-success/5 text-success-ink border-success/20',
  STOCK_TIMELINE: 'bg-accent/5 text-accent border-accent/20',
  STATISTICS_STOCK_TIMELINE: 'bg-accent/5 text-accent border-accent/20',
  LOCATION_CAPACITY: 'bg-primary/5 text-primary border-primary/20',
  STATISTICS_LOCATION_CAPACITY: 'bg-primary/5 text-primary border-primary/20'
}

const getJobTypeLabel = type => formatJobType(type, t)
const getJobTypeClass = type => JOB_TYPE_CLASS_MAP[type] || 'bg-secondary/5 text-text/60 border-secondary/20'

const getStatusLabel = status => {
  switch (status) {
    case 'COMPLETED':
      return t('common.status.completed')
    case 'FAILED':
      return t('common.status.failed')
    case 'PROCESSING':
      return t('analytics.reports.status_processing')
    case 'PENDING':
      return t('analytics.reports.status_pending')
    default:
      return status
  }
}

onMounted(async () => {
  const showSkeleton = downloadStore.jobs.length === 0
  if (showSkeleton) loading.value = true
  try {
    await downloadStore.fetchJobs()
  } finally {
    if (showSkeleton) loading.value = false
  }
})
</script>

<template>
  <PageContainer mode="viewport" max-width="7xl">
    <!-- Inline Queue Hint -->
    <div
      data-testid="reports-queue-hint"
      class="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-secondary/15 px-4 py-2.5 text-xs text-muted shrink-0"
    >
      <div class="flex items-center gap-2 min-w-0">
        <font-awesome-icon icon="fa-solid fa-info-circle" class="text-primary shrink-0" aria-hidden="true" />
        <span>{{ t('analytics.reports.queue_hint') }}</span>
      </div>
      <ContextualHelpTip metric-id="export_async_jobs" placement="bottom" />
    </div>

    <!-- Job List -->
    <SurfaceCard variant="table" fill-height scrollable>
      <table class="w-full text-left text-text border-collapse" :class="isMobile ? 'block' : 'min-w-[800px]'">
        <thead
          class="bg-surface border-b border-border text-[11px] uppercase font-bold text-muted tracking-wider"
          :class="isMobile ? 'hidden' : 'sticky top-0 z-30'"
        >
          <tr>
            <th
              class="p-4 w-16 text-center sticky left-0 z-30 bg-surface border-b border-border shadow-[4px_0_8px_-4px_rgba(0,0,0,0.05)]"
            >
              #
            </th>
            <th class="p-4 border-b border-border">{{ t('common.label.type') }}</th>
            <th class="p-4 border-b border-border">{{ t('common.label.file') }}</th>
            <th class="p-4 border-b border-border">{{ t('analytics.reports.col_request_time') }}</th>
            <th class="p-4 border-b border-border">{{ t('common.label.status') }}</th>
            <th
              class="p-4 text-right sticky right-0 z-30 bg-surface border-b border-border shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.05)]"
            >
              {{ t('common.label.action') }}
            </th>
          </tr>
        </thead>
        <TransitionGroup
          tag="tbody"
          name="list"
          class="relative"
          :class="isMobile ? 'block p-3 space-y-3' : 'divide-y divide-border/50 bg-surface'"
        >
          <!-- Loading State -->
          <template v-if="loading && jobs.length === 0">
            <tr v-for="n in 5" :key="`skeleton-${n}`" class="border-b border-border/50 animate-pulse">
              <td v-for="i in 5" :key="i" class="px-6 py-4">
                <BaseSkeleton
                  :shape="i === 5 ? 'rect' : 'text'"
                  :className="i === 1 ? 'w-8 h-4 mx-auto' : i === 5 ? 'w-16 h-6 mx-auto rounded-md' : 'w-full h-4'"
                />
              </td>
            </tr>
          </template>

          <tr v-else-if="jobs.length === 0" key="empty">
            <td colspan="6" class="p-12 text-center text-muted">
              <font-awesome-icon icon="fa-solid fa-folder-open" class="text-5xl mb-4 opacity-30" />
              <p class="font-bold text-lg text-text">{{ t('analytics.reports.empty_title') }}</p>
              <p class="text-sm">{{ t('analytics.reports.empty_desc') }}</p>
            </td>
          </tr>

          <tr
            v-else
            v-for="(job, index) in jobs"
            :key="job.id"
            class="transition-colors group relative"
            :class="
              isMobile
                ? 'block p-4 bg-secondary/15 rounded-xl border border-border/70 shadow-sm'
                : 'hover:bg-primary/5'
            "
          >
            <td
              class="font-mono opacity-60 transition-colors"
              :class="
                isMobile
                  ? 'flex justify-between items-center py-2 border-b border-border/50 bg-transparent'
                  : 'p-4 text-center sticky left-0 z-20 bg-surface group-hover:bg-gradient-to-r group-hover:from-primary/5 group-hover:to-primary/5 shadow-[4px_0_8px_-4px_rgba(0,0,0,0.05)]'
              "
            >
              <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">#</span>
              <span>{{ index + 1 }}</span>
            </td>
            <td :class="isMobile ? 'flex justify-between items-center py-2 border-b border-secondary/10' : 'p-4'">
              <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{ t('common.label.type') }}</span>
              <span
                class="font-bold text-xs uppercase tracking-wider px-2 py-1 rounded border"
                :class="getJobTypeClass(job.job_type || job.type)"
              >
                {{ getJobTypeLabel(job.job_type || job.type) }}
              </span>
            </td>
            <td :class="isMobile ? 'flex justify-between items-center py-2 border-b border-secondary/10' : 'p-4'">
              <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{ t('common.label.file') }}</span>
              <div class="flex flex-col" :class="isMobile ? 'items-end' : ''">
                <div class="flex items-center gap-1.5 max-w-xs">
                  <div class="font-bold text-sm truncate" :title="job.file_path">{{ formatFileName(job.file_path, job.job_type || job.type, t) || t('analytics.reports.waiting_process') }}</div>
                  <span
                    v-if="isZipArchiveFile(job.file_path)"
                    class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-primary/10 text-primary-ink border border-primary/25 shrink-0"
                  >
                    ZIP
                  </span>
                </div>
                <div v-if="job.error_message" class="text-xs text-danger mt-1">Error: {{ job.error_message }}</div>
              </div>
            </td>
            <td
              class="text-sm whitespace-nowrap opacity-80"
              :class="isMobile ? 'flex justify-between items-center py-2 border-b border-secondary/10' : 'p-4'">
              <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{ t('analytics.reports.col_request_time') }}</span>
              <span>{{ formatDate(job.created_at) }}</span>
            </td>
            <td :class="isMobile ? 'flex justify-between items-center py-2 border-b border-secondary/10' : 'p-4'">
              <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{ t('common.label.status') }}</span>
              <span
                class="px-2.5 py-1 rounded-full text-xs font-bold border inline-flex items-center gap-1.5"
                :class="getStatusClass(job.status)"
              >
                <span
                  v-if="job.status === 'PROCESSING'"
                  class="w-1.5 h-1.5 rounded-full bg-current animate-ping"
                ></span>
                {{ getStatusLabel(job.status) }}
              </span>
            </td>
            <td
              class="transition-colors"
              :class="
                isMobile
                  ? 'flex justify-end items-center pt-4 bg-transparent'
                  : 'p-4 text-right sticky right-0 z-20 bg-surface group-hover:bg-gradient-to-r group-hover:from-primary/5 group-hover:to-primary/5 shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.05)]'
              "
            >
              <BaseButton
                v-if="job.status === 'COMPLETED' && job.download_url"
                size="xs"
                variant="solid"
                tone="primary"
                icon="fa-solid fa-download"
                @click="openDownloadUrl(job.download_url)"
              >
                {{ t('analytics.reports.btn_download') }}
              </BaseButton>
              <button
                v-else-if="job.status === 'FAILED'"
                type="button"
                class="px-3 py-1.5 text-text/40 cursor-not-allowed text-sm font-medium"
                disabled
              >
                {{ t('common.status.failed') }}
              </button>
              <button
                v-else
                type="button"
                class="px-3 py-1.5 text-primary opacity-70 cursor-wait text-sm font-medium inline-flex items-center gap-2"
                disabled
              >
                <font-awesome-icon icon="fa-solid fa-spinner" spin />
                {{ t('analytics.reports.status_processing') }}
              </button>
            </td>
          </tr>
        </TransitionGroup>
      </table>
    </SurfaceCard>
  </PageContainer>
</template>

<style scoped>
/* List Transitions */
.list-enter-active,
.list-leave-active {
  transition: all 0.3s ease;
}

.list-enter-from,
.list-leave-to {
  opacity: 0;
  transform: translateX(-10px);
}

.list-leave-active {
  transition: all 0.3s ease;
}
</style>


