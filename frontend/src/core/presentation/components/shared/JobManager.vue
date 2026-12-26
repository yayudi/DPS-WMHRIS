<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useDownloadStore } from '@/core/presentation/stores/downloadStore'
import { useUploadStore } from '@/core/presentation/stores/uploadStore'
import { useFirebaseSync } from '@/core/presentation/composables/useFirebaseSync'
import { useOverlayLayer } from '@/core/presentation/composables/useOverlayStack'
import { formatFileName } from '@/core/utils/formatters'
import { useDownload } from '@/core/presentation/composables/useDownload'
import { useI18n } from '@/core/presentation/composables/useI18n'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'

const { t, dt } = useI18n()
const downloadStore = useDownloadStore()
const uploadStore = useUploadStore()
const { openDownloadUrl } = useDownload()
const containerRef = ref(null)
const activeTab = ref('download') // 'download' | 'upload'
const isExpanded = computed(() => downloadStore.isExpanded || uploadStore.isExpanded)
const pendingCount = computed(() => downloadStore.pendingCount + uploadStore.pendingCount)

const closeWidget = () => {
  downloadStore.isExpanded = false
  uploadStore.isExpanded = false
}

const toggleWidget = () => {
  if (isExpanded.value) {
    closeWidget()
  } else {
    if (activeTab.value === 'download') {
      downloadStore.isExpanded = true
    } else {
      uploadStore.isExpanded = true
    }
  }
}

const handleOutsideClick = event => {
  if (isExpanded.value && containerRef.value && !containerRef.value.contains(event.target)) {
    closeWidget()
  }
}

useOverlayLayer(isExpanded, {
  kind: 'popover',
  onDismiss: closeWidget
})

// Auto-switch tabs if stores are expanded externally
watch(
  () => downloadStore.isExpanded,
  newVal => {
    if (newVal) activeTab.value = 'download'
  }
)
watch(
  () => uploadStore.isExpanded,
  newVal => {
    if (newVal) activeTab.value = 'upload'
  }
)

// Unified Firebase Listener
useFirebaseSync(
  ['BACKGROUND_JOBS'],
  [
    'EXPORT_COMPLETED',
    'EXPORT_FAILED',
    'EXPORT_STARTED',
    'JOB_PROGRESS',
    'IMPORT_COMPLETED',
    'IMPORT_FAILED'
  ],
  signal => {
    // Download signals
    if (signal.action === 'EXPORT_COMPLETED' || signal.action === 'EXPORT_FAILED' || signal.action === 'EXPORT_STARTED') {
      downloadStore.fetchJobs()
    }
    // Upload signals
    if (signal.action === 'JOB_PROGRESS' || signal.action === 'IMPORT_COMPLETED' || signal.action === 'IMPORT_FAILED') {
      uploadStore.fetchJobs()
    }
  }
)

onMounted(() => {
  downloadStore.fetchJobs()
  uploadStore.fetchJobs()
  document.addEventListener('mousedown', handleOutsideClick)
})

onUnmounted(() => {
  document.removeEventListener('mousedown', handleOutsideClick)
})

const formatStatus = status => {
  const map = {
    PENDING: t('common.status.pending'),
    PROCESSING: t('common.status.processing'),
    COMPLETED: t('common.status.completed'),
    COMPLETED_WITH_ERRORS: t('common.status.partial'),
    FAILED: t('common.status.failed'),
    CANCELLED: t('common.status.cancelled'),
    VOID: 'Void'
  }
  return map[status] || status
}

const getStatusClass = status => {
  const map = {
    PENDING: 'text-warning-ink bg-warning/10',
    PROCESSING: 'text-accent-ink bg-accent/10',
    COMPLETED: 'text-success-ink bg-success/10',
    COMPLETED_WITH_ERRORS: 'text-warning-ink bg-warning/10',
    FAILED: 'text-danger-ink bg-danger/10',
    CANCELLED: 'text-text/60 bg-secondary/20',
    VOID: 'text-text/60 bg-secondary/20'
  }
  return map[status] || 'text-text/60 bg-secondary/10'
}

const formatDate = date => {
  if (!date) return ''
  return dt(date)
}

const recentDownloads = computed(() => downloadStore.jobs.slice(0, 5))
const recentUploads = computed(() => uploadStore.jobs.slice(0, 5))

const getErrorUrl = job => {
  try {
    const errorLogVal = job.error_log || job.errorLog
    if (!errorLogVal) return null
    const log = typeof errorLogVal === 'string' ? JSON.parse(errorLogVal) : errorLogVal
    if (!log.download_url) return null
    let baseUrl = import.meta.env.VITE_API_BASE_URL || ''
    baseUrl = baseUrl.replace(/\/api$/, '')
    baseUrl = baseUrl.replace(/\/$/, '')
    return `${baseUrl}${log.download_url}`
  } catch {
    return null
  }
}
</script>

<template>
  <div ref="containerRef" class="relative">
    <!-- Header Trigger Button -->
    <BaseIconButton
      size="sm"
      variant="ghost"
      tone="neutral"
      data-testid="activity-center-button"
      :active="isExpanded"
      :aria-label="t('core.activity.title')"
      :title="t('core.activity.title')"
      :aria-expanded="isExpanded"
      aria-haspopup="true"
      @click="toggleWidget()"
    >
      <font-awesome-icon icon="fa-solid fa-up-down" class="text-lg" aria-hidden="true" />
      <span
        v-if="pendingCount > 0"
        data-testid="activity-center-badge"
        class="absolute -top-0.5 -right-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold leading-none text-on-primary bg-primary rounded-full ring-2 ring-surface pointer-events-none"
      >
        {{ pendingCount > 99 ? '99+' : pendingCount }}
      </span>
    </BaseIconButton>

    <!-- Dropdown Popover Panel -->
    <transition
      enter-active-class="transition ease-out duration-200 transform origin-top-right"
      enter-from-class="opacity-0 scale-95 -translate-y-2"
      enter-to-class="opacity-100 scale-100 translate-y-0"
      leave-active-class="transition ease-in duration-150 transform origin-top-right"
      leave-from-class="opacity-100 scale-100 translate-y-0"
      leave-to-class="opacity-0 scale-95 -translate-y-2"
    >
      <div
        v-if="isExpanded"
        data-testid="activity-center-popover"
        class="fixed inset-x-2 top-14 sm:inset-x-auto sm:top-auto sm:absolute sm:right-0 sm:mt-2 sm:w-96 z-[200] bg-surface rounded-xl shadow-2xl border border-border overflow-hidden flex flex-col h-[450px] max-h-[calc(100vh-5rem)]"
      >
        <!-- Header -->
        <div class="px-4 py-3 bg-secondary/5 border-b border-secondary/10 flex justify-between items-center shrink-0">
          <div class="flex items-center gap-2">
            <font-awesome-icon icon="fa-solid fa-up-down" class="text-primary" />
            <h3 class="font-bold text-sm text-text">{{ t('core.activity.title') }}</h3>
          </div>
          <div class="flex items-center gap-2">
            <span v-if="downloadStore.pendingCount > 0 || uploadStore.pendingCount > 0" class="flex h-2 w-2">
              <span class="animate-ping absolute inline-flex h-2 w-2 rounded-full bg-primary opacity-75"></span>
              <span class="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
            </span>
            <BaseIconButton
              size="xs"
              variant="ghost"
              tone="neutral"
              icon="fa-solid fa-minus"
              :aria-label="t('common.btn.close')"
              :title="t('common.btn.close')"
              @click="toggleWidget()"
            />
          </div>
        </div>

        <!-- Tabs -->
        <div role="tablist" class="flex border-b border-border/60 bg-secondary/15">
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'download'"
            @click="activeTab = 'download'"
            class="flex-1 py-2 text-xs font-bold transition-colors border-b-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50"
            :class="
              activeTab === 'download'
                ? 'border-primary text-primary-ink bg-surface/60'
                : 'border-transparent text-muted hover:text-text hover:bg-secondary/25'
            "
          >
            <font-awesome-icon icon="fa-solid fa-cloud-arrow-down" class="mr-1.5" aria-hidden="true" />
            {{ t('core.activity.downloads') }}
            <span
              v-if="downloadStore.pendingCount > 0"
              class="ml-1 px-1.5 py-0.5 rounded-full bg-primary text-on-primary text-[9px]"
              >{{ downloadStore.pendingCount }}</span
            >
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'upload'"
            @click="activeTab = 'upload'"
            class="flex-1 py-2 text-xs font-bold transition-colors border-b-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50"
            :class="
              activeTab === 'upload'
                ? 'border-primary text-primary-ink bg-surface/60'
                : 'border-transparent text-muted hover:text-text hover:bg-secondary/25'
            "
          >
            <font-awesome-icon icon="fa-solid fa-cloud-arrow-up" class="mr-1.5" aria-hidden="true" />
            {{ t('core.activity.uploads') }}
            <span
              v-if="uploadStore.pendingCount > 0"
              class="ml-1 px-1.5 py-0.5 rounded-full bg-primary text-on-primary text-[9px]"
              >{{ uploadStore.pendingCount }}</span
            >
          </button>
        </div>

        <!-- Download List -->
        <div v-show="activeTab === 'download'" class="flex-1 overflow-y-auto custom-scrollbar p-2">
          <div v-if="recentDownloads.length === 0" class="py-8 text-center text-text/40">
            <font-awesome-icon icon="fa-solid fa-folder-open" class="text-3xl mb-2 opacity-50" />
            <p class="text-xs font-medium">{{ t('core.activity.no_downloads') }}</p>
          </div>

          <div v-else class="space-y-1">
            <div
              v-for="job in recentDownloads"
              :key="job.id"
              class="p-3 rounded-xl hover:bg-secondary/5 transition-colors border border-transparent hover:border-secondary/10 group"
            >
              <div class="flex justify-between items-start mb-1.5">
                <div class="flex items-center gap-2">
                  <span
                    class="px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider"
                    :class="getStatusClass(job.status)"
                  >
                    {{ formatStatus(job.status) }}
                  </span>
                </div>
                <span class="text-[10px] text-text/40 font-medium">{{ formatDate(job.created_at) }}</span>
              </div>

              <div class="text-xs font-bold text-text truncate mb-2" :title="job.file_path">
                {{ formatFileName(job.file_path, job.job_type || job.type, t) }}
              </div>

              <div class="flex justify-between items-center">
                <span class="text-[10px] text-text/50 capitalize">{{ (job.job_type || job.type || '').replace(/_/g, ' ').toLowerCase() }}</span>

                <BaseButton
                  v-if="job.status === 'COMPLETED' && job.download_url"
                  size="xs"
                  variant="soft"
                  tone="primary"
                  icon="fa-solid fa-download"
                  @click="openDownloadUrl(job.download_url)"
                >
                  {{ t('common.btn.download') }}
                </BaseButton>
                <span
                  v-else-if="job.status === 'FAILED'"
                  class="text-[10px] text-danger font-medium truncate max-w-[120px]"
                  :title="job.error_message"
                >
                  {{ job.error_message || t('common.status.failed') }}
                </span>
                <span v-else-if="job.status === 'PROCESSING' || job.status === 'PENDING'" class="text-xs text-text/40">
                  <font-awesome-icon icon="fa-solid fa-circle-notch" spin />
                </span>
              </div>
            </div>
          </div>
        </div>

        <!-- Upload List -->
        <div v-show="activeTab === 'upload'" class="flex-1 overflow-y-auto custom-scrollbar p-2">
          <div v-if="recentUploads.length === 0" class="py-8 text-center text-text/40">
            <font-awesome-icon icon="fa-solid fa-file-excel" class="text-3xl mb-2 opacity-50" />
            <p class="text-xs font-medium">{{ t('core.activity.no_uploads') }}</p>
          </div>

          <div v-else class="space-y-1">
            <div
              v-for="job in recentUploads"
              :key="job.id"
              class="p-3 rounded-xl hover:bg-secondary/5 transition-colors border border-transparent hover:border-secondary/10 group"
            >
              <div class="flex justify-between items-start mb-1.5">
                <div class="flex items-center gap-2">
                  <span
                    class="px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider"
                    :class="getStatusClass(job.status)"
                  >
                    {{ formatStatus(job.status) }}
                  </span>
                  <span
                    v-if="(job.job_type || '').endsWith('_DRY_RUN')"
                    class="text-[9px] bg-secondary/20 text-text/60 px-1.5 rounded"
                  >
                    {{ t('core.import.badge_dry_run') }}
                  </span>
                </div>
                <span class="text-[10px] text-text/40 font-medium">{{ formatDate(job.created_at) }}</span>
              </div>

              <div class="text-xs font-bold text-text truncate mb-1">
                {{ job.original_filename || t('common.status.processing') }}
              </div>

              <div v-if="job.notes" class="text-[10px] text-text/60 italic mb-2 border-l-2 border-primary/30 pl-1.5 truncate" :title="job.notes">
                {{ job.notes }}
              </div>

              <!-- Progress Bar -->
              <div v-if="job.status === 'PROCESSING'" class="mt-2 mb-2">
                <div class="flex justify-between text-[10px] text-text/60 mb-1">
                  <span>{{ t('core.activity.progress') }}</span>
                  <span>{{ job.progress || 0 }}%</span>
                </div>
                <div class="w-full bg-secondary/20 rounded-full h-1.5">
                  <div
                    class="bg-primary h-1.5 rounded-full transition-all duration-500"
                    :style="{ width: `${job.progress || 0}%` }"
                  ></div>
                </div>
              </div>

              <div class="flex justify-between items-center mt-2">
                <span class="text-[10px] text-text/50 truncate max-w-[150px]" :title="job.log_summary">
                  {{ job.log_summary || t('common.status.processing') }}
                </span>

                <BaseButton
                  v-if="getErrorUrl(job)"
                  :href="getErrorUrl(job)"
                  target="_blank"
                  size="xs"
                  variant="soft"
                  tone="danger"
                  icon="fa-solid fa-download"
                >
                  {{ t('core.import.btn_error_log') }}
                </BaseButton>
              </div>
            </div>
          </div>
        </div>

        <!-- Footer link -->
        <div class="px-4 py-2 bg-secondary/5 border-t border-secondary/10 text-center shrink-0">
          <span class="text-[10px] text-text/50 font-medium">{{ t('core.activity.showing_last_5') }}</span>
        </div>
      </div>
    </transition>
  </div>
</template>
