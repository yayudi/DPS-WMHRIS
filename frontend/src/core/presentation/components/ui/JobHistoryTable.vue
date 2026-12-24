<script setup lang="ts">
import { formatFileName, isZipArchiveFile } from '@/core/utils/formatters'
import { useDownload } from '@/core/presentation/composables/useDownload'
import { useI18n } from '@/core/presentation/composables/useI18n'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'

const { t, dt } = useI18n()

export interface JobItem {
  id?: string | number
  status?: string
  created_at?: string
  createdAt?: string
  type?: string
  job_type?: string
  file_path?: string
  filePath?: string
  original_filename?: string
  originalFilename?: string
  download_url?: string
  downloadUrl?: string
  error_message?: string
  errorMessage?: string
  error_file_path?: string
  filters?: string
  [key: string]: unknown
}

withDefaults(
  defineProps<{
    jobs: JobItem[]
    loading?: boolean
    emptyText?: string
    layout?: 'list' | 'table'
    showDownload?: boolean
    showType?: boolean
    showDryRunBadge?: boolean
  }>(),
  {
    loading: false,
    emptyText: 'Belum ada riwayat file.',
    layout: 'list',
    showDownload: true,
    showType: true,
    showDryRunBadge: true
  }
)

const emit = defineEmits<{
  (e: 'download', job: JobItem): void
}>()

const { openDownloadUrl } = useDownload()

const formatStatus = (status?: string): string => {
  switch (status) {
    case 'PENDING':
      return t('common.status.pending')
    case 'PROCESSING':
      return t('common.status.processing')
    case 'COMPLETED':
      return t('common.status.completed')
    case 'FAILED':
      return t('common.status.failed')
    default:
      return status || '-'
  }
}

const getStatusClass = (status?: string): string => {
  switch (status) {
    case 'PENDING':
      return 'bg-warning/10 text-warning-ink border-warning/25'
    case 'PROCESSING':
      return 'bg-accent/10 text-accent-ink border-accent/25 animate-pulse'
    case 'COMPLETED':
      return 'bg-success/10 text-success-ink border-success/25'
    case 'FAILED':
      return 'bg-danger/10 text-danger-ink border-danger/25'
    default:
      return 'bg-secondary/10 text-muted border-border/60'
  }
}

const getJobDate = (job: JobItem): string => {
  const rawDate = job.created_at || job.createdAt
  return rawDate ? dt(rawDate) || '-' : '-'
}

const getJobFileName = (job: JobItem): string => {
  if (job.original_filename) return job.original_filename
  if (job.originalFilename) return job.originalFilename
  const path = job.file_path || job.filePath
  return formatFileName(path, job.type || job.job_type, t)
}

const isZipJob = (job: JobItem): boolean => {
  return isZipArchiveFile(job.file_path || job.filePath || getJobFileName(job))
}

const getDownloadUrl = (job: JobItem): string | undefined => {
  return job.download_url || job.downloadUrl
}

const isDryRun = (job: JobItem): boolean => {
  const type = String(job.type || job.job_type || '')
  if (type.endsWith('_DRY_RUN')) return true
  if (job.filters) {
    try {
      const parsed = typeof job.filters === 'string' ? JSON.parse(job.filters) : job.filters
      return Boolean(parsed.dryRun || parsed.dry_run)
    } catch {
      return false
    }
  }
  return false
}

const handleDownload = (job: JobItem) => {
  emit('download', job)
  const url = getDownloadUrl(job)
  if (url) {
    openDownloadUrl(url)
  }
}
</script>

<template>
  <div class="w-full">
    <!-- Loading State -->
    <div
      v-if="loading && jobs.length === 0"
      class="flex flex-col items-center justify-center p-8 text-text/40"
    >
      <font-awesome-icon icon="fa-solid fa-circle-notch" spin size="2x" />
      <p class="mt-3 text-xs font-medium">{{ t('common.status.loading') }}</p>
    </div>

    <!-- Empty State -->
    <div
      v-else-if="jobs.length === 0"
      class="flex flex-col items-center justify-center p-8 text-center"
    >
      <div class="w-14 h-14 bg-secondary/10 rounded-full flex items-center justify-center mb-3 text-text/30 text-2xl">
        <font-awesome-icon icon="fa-solid fa-folder-open" />
      </div>
      <p class="text-xs text-muted font-medium">{{ emptyText === 'Belum ada riwayat file.' ? t('core.import.no_history') : emptyText }}</p>
    </div>

    <!-- List Layout -->
    <div v-else-if="layout === 'list'" class="space-y-2.5">
      <div
        v-for="job in jobs"
        :key="job.id"
        class="flex items-center justify-between p-3.5 border border-border/70 rounded-xl bg-surface hover:border-primary/30 transition-colors shadow-sm group"
      >
        <div class="min-w-0 pr-3">
          <div class="flex items-center gap-2 mb-1.5 flex-wrap">
            <span
              class="px-2 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wider border"
              :class="getStatusClass(job.status)"
            >
              {{ formatStatus(job.status) }}
            </span>
            <span
              v-if="showDryRunBadge && isDryRun(job)"
              class="px-1.5 py-0.5 rounded text-[9px] font-bold bg-secondary/20 text-muted"
            >
              {{ t('core.import.badge_dry_run') }}
            </span>
            <span class="text-xs text-text/40 font-medium flex items-center gap-1">
              <font-awesome-icon icon="fa-solid fa-clock" />
              {{ getJobDate(job) }}
            </span>
          </div>

          <div class="flex items-center gap-1.5 mb-0.5 min-w-0">
            <p class="text-xs font-bold text-text truncate" :title="getJobFileName(job)">
              {{ getJobFileName(job) }}
            </p>
            <span
              v-if="isZipJob(job)"
              class="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-primary/10 text-primary-ink border border-primary/25 shrink-0"
            >
              ZIP
            </span>
          </div>

          <p
            v-if="job.status === 'FAILED'"
            class="text-[11px] text-danger font-semibold flex items-center gap-1 mt-1 truncate"
            :title="job.error_message || job.errorMessage || t('common.status.failed')"
          >
            <font-awesome-icon icon="fa-solid fa-circle-exclamation" />
            {{ job.error_message || job.errorMessage || t('common.status.failed') }}
          </p>
          <p
            v-else-if="showType && (job.type || job.job_type)"
            class="text-[10px] text-muted uppercase tracking-wider"
          >
            {{ String(job.type || job.job_type).replace(/_/g, ' ') }}
          </p>
        </div>

        <!-- Action / Download -->
        <div v-if="showDownload" class="shrink-0">
          <BaseButton
            v-if="job.status === 'COMPLETED' && getDownloadUrl(job)"
            size="xs"
            variant="soft"
            tone="primary"
            icon="fa-solid fa-download"
            @click.prevent="handleDownload(job)"
          >
            {{ t('common.btn.download') }}
          </BaseButton>
          <span
            v-else-if="job.status === 'PROCESSING' || job.status === 'PENDING'"
            class="text-xs text-text/40 flex items-center gap-1"
          >
            <font-awesome-icon icon="fa-solid fa-circle-notch" spin />
          </span>
        </div>
      </div>
    </div>

    <!-- Table Layout -->
    <div v-else class="w-full overflow-x-auto rounded-xl border border-border/70 bg-surface">
      <table class="w-full text-left border-collapse">
        <thead>
          <tr class="border-b border-border/70 bg-secondary/5 text-[11px] font-bold uppercase text-muted">
            <th class="p-3">{{ t('core.import.col_file_type') }}</th>
            <th class="p-3">{{ t('common.label.time') }}</th>
            <th class="p-3">{{ t('common.label.status') }}</th>
            <th v-if="showDownload" class="p-3 text-right">{{ t('common.label.action') }}</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-border/50 text-xs">
          <tr v-for="job in jobs" :key="job.id" class="hover:bg-secondary/5 transition-colors">
            <td class="p-3">
              <div class="flex items-center gap-1.5 max-w-xs">
                <div class="font-bold text-text truncate" :title="getJobFileName(job)">
                  {{ getJobFileName(job) }}
                </div>
                <span
                  v-if="isZipJob(job)"
                  class="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-primary/10 text-primary-ink border border-primary/25 shrink-0"
                >
                  ZIP
                </span>
              </div>
              <div v-if="job.error_message || job.errorMessage" class="text-[11px] text-danger mt-0.5">
                {{ job.error_message || job.errorMessage }}
              </div>
              <div v-else-if="showType && (job.type || job.job_type)" class="text-[10px] text-muted uppercase">
                {{ String(job.type || job.job_type).replace(/_/g, ' ') }}
              </div>
            </td>
            <td class="p-3 whitespace-nowrap text-muted">
              {{ getJobDate(job) }}
            </td>
            <td class="p-3 whitespace-nowrap">
              <span
                class="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border inline-flex items-center gap-1"
                :class="getStatusClass(job.status)"
              >
                <span v-if="job.status === 'PROCESSING'" class="w-1.5 h-1.5 rounded-full bg-current animate-ping"></span>
                {{ formatStatus(job.status) }}
              </span>
              <span
                v-if="showDryRunBadge && isDryRun(job)"
                class="ml-1.5 px-1.5 py-0.5 rounded text-[9px] font-bold bg-secondary/20 text-muted"
              >
                {{ t('core.import.badge_dry_run') }}
              </span>
            </td>
            <td v-if="showDownload" class="p-3 text-right whitespace-nowrap">
              <BaseButton
                v-if="job.status === 'COMPLETED' && getDownloadUrl(job)"
                size="xs"
                variant="soft"
                tone="primary"
                icon="fa-solid fa-download"
                @click.prevent="handleDownload(job)"
              >
                {{ t('common.btn.download') }}
              </BaseButton>
              <span v-else-if="job.status === 'FAILED'" class="text-danger font-medium text-xs">
                {{ t('common.status.failed') }}
              </span>
              <span v-else class="text-text/40 text-xs italic">
                {{ t('common.status.processing') }}
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

