<template>
  <BaseModal :show="isOpen" @close="close" :title="title" maxWidth="max-w-md">
    <div class="space-y-5">
      <!-- Info Box -->
      <div class="bg-primary/10 text-primary p-4 rounded-lg text-sm border border-primary/20">
        <slot name="instructions">
          <p class="font-bold mb-2 flex items-center gap-2">
            <font-awesome-icon icon="fa-solid fa-file-csv" /> {{ t('core.import.guide_title') }}
          </p>
          <ul class="list-disc list-inside opacity-90 space-y-1">
            <li v-for="item in instructions" :key="item">{{ item }}</li>
          </ul>
        </slot>
        <div v-if="templateUrl" class="mt-3 pt-3 border-t border-primary/20">
          <button @click="downloadTemplate" class="font-bold hover:underline inline-flex items-center gap-1">
            <font-awesome-icon icon="fa-solid fa-download" /> {{ t('core.import.download_template') }}
          </button>
        </div>
      </div>

      <!-- File Input -->
      <div
        class="border-2 border-dashed border-secondary/40 rounded-3xl flex flex-col items-center justify-center py-6 px-8 text-center cursor-pointer hover:border-primary/50 hover:bg-primary/5 transition-all group relative"
        @click="$refs.fileInput.click()"
        @dragover.prevent
        @drop.prevent="handleDrop"
      >
        <input type="file" ref="fileInput" class="hidden" :accept="accept" @change="handleFileSelect" />

        <div v-if="selectedFile" class="z-10 flex flex-col items-center">
          <div
            class="w-16 h-16 bg-success/10 rounded-full flex items-center justify-center mb-4 text-success shadow-inner"
          >
            <font-awesome-icon icon="fa-solid fa-file-circle-check" class="text-3xl" />
          </div>
          <p class="font-bold text-lg text-text max-w-[250px] truncate">
            {{ selectedFile.name }}
          </p>
          <p class="text-sm text-text/50 mt-1 font-medium">{{ (selectedFile.size / 1024).toFixed(1) }} KB</p>
          <div
            class="mt-4 px-4 py-1.5 bg-background rounded-full text-xs font-bold text-text/70 border border-secondary/20 shadow-sm group-hover:text-primary group-hover:border-primary/30 transition-colors"
          >
            {{ t('core.import.click_to_replace') }}
          </div>
        </div>

        <div v-else class="z-10 flex flex-col items-center">
          <div
            class="w-20 h-20 bg-secondary/10 rounded-full flex items-center justify-center mb-4 text-text/30 group-hover:bg-primary/10 group-hover:text-primary transition-all duration-300"
          >
            <font-awesome-icon
              icon="fa-solid fa-cloud-arrow-up"
              class="text-4xl group-hover:-translate-y-1 transition-transform"
            />
          </div>
          <p class="font-bold text-text text-lg mb-1">{{ t('core.import.drag_and_drop') }}</p>
          <p class="text-sm text-text/50 font-medium">{{ t('core.import.supported_formats') }} {{ accept }}</p>
        </div>
      </div>

      <!-- Extra Fields Slot (e.g. Dry Run toggle) -->
      <slot name="extra-fields"></slot>

      <!-- Notes -->
      <div>
        <label class="block text-sm font-bold text-text mb-1.5">{{ t('common.label.notes') }} <span class="text-text/40 font-normal">{{ t('common.label.optional') }}</span></label>
        <textarea
          v-model="userNotes"
          rows="2"
          :placeholder="t('core.import.notes_placeholder')"
          class="w-full px-3 py-2 border border-secondary/30 rounded-lg bg-background text-text text-sm outline-none focus:border-primary transition-colors resize-none placeholder:text-text/30"
        ></textarea>
      </div>

      <!-- Error Message -->
      <div v-if="errorMessage" class="bg-danger/10 text-danger px-4 py-3 rounded-lg text-sm flex items-start gap-3">
        <font-awesome-icon icon="fa-solid fa-circle-exclamation" class="mt-0.5 shrink-0" />
        <span>{{ errorMessage }}</span>
      </div>

      <!-- Jobs History -->
      <div v-if="jobType" class="pt-4 border-t border-secondary/20">
        <h4 class="font-bold text-text mb-3 flex items-center gap-1.5">
          <span>{{ t('core.import.process_history') }}</span>
          <ContextualHelpTip metric-id="generic_import_recovery" />
        </h4>

        <div v-if="isLoadingJobs && jobs.length === 0" class="flex justify-center py-4">
          <font-awesome-icon icon="fa-solid fa-spinner" spin class="text-primary text-xl" />
        </div>
        <div v-else-if="jobs.length === 0" class="text-center py-6 bg-secondary/10 rounded-lg">
          <p class="text-sm text-text/50">{{ t('core.import.no_history') }}</p>
        </div>
        <div v-else class="space-y-3">
          <div
            v-for="job in jobs"
            :key="job.id"
            class="p-3 border rounded-lg flex flex-col gap-2 transition-colors"
            :class="
              job.status === 'COMPLETED'
                ? 'bg-success/5 border-success/20'
                : job.status === 'COMPLETED_WITH_ERRORS'
                  ? 'bg-warning/5 border-warning/20'
                  : ['ERROR', 'FAILED'].includes(job.status)
                    ? 'bg-danger/5 border-danger/20'
                    : 'bg-primary/5 border-primary/20'
            "
          >
            <div class="flex justify-between items-start">
              <div>
                <div class="font-bold text-sm text-text">{{ job.originalFilename || job.original_filename || t('core.import.file_upload') }}</div>
                <div class="text-xs text-text/60">{{ dt(job.createdAt || job.created_at) || '-' }}</div>
              </div>
              <div>
                <span
                  v-if="job.status === 'PENDING'"
                  class="px-2 py-1 text-[10px] font-bold uppercase tracking-wider rounded-md bg-secondary/20 text-text/70 border border-secondary/30 flex items-center gap-1.5"
                >
                  <font-awesome-icon icon="fa-solid fa-hourglass-half" />
                  {{ t('common.status.pending') }}
                </span>
                <span
                  v-else-if="job.status === 'PROCESSING'"
                  class="px-2 py-1 text-[10px] font-bold uppercase tracking-wider rounded-md bg-primary/10 text-primary border border-primary/30 flex items-center gap-1.5 animate-pulse"
                >
                  <font-awesome-icon icon="fa-solid fa-spinner" spin />
                  {{ t('common.status.processing') }}
                </span>
                <span
                  v-else-if="job.status === 'COMPLETED'"
                  class="px-2 py-1 text-[10px] font-bold uppercase tracking-wider rounded-md bg-success/10 text-success border border-success/30 flex items-center gap-1.5"
                >
                  <font-awesome-icon icon="fa-solid fa-check-circle" />
                  {{ t('common.status.completed') }}
                </span>
                <span
                  v-else-if="job.status === 'COMPLETED_WITH_ERRORS'"
                  class="px-2 py-1 text-[10px] font-bold uppercase tracking-wider rounded-md bg-warning/10 text-warning border border-warning/30 flex items-center gap-1.5"
                >
                  <font-awesome-icon icon="fa-solid fa-triangle-exclamation" />
                  {{ t('common.status.partial') }}
                </span>
                <span
                  v-else-if="['ERROR', 'FAILED'].includes(job.status)"
                  class="px-2 py-1 text-[10px] font-bold uppercase tracking-wider rounded-md bg-danger/10 text-danger border border-danger/30 flex items-center gap-1.5"
                >
                  <font-awesome-icon icon="fa-solid fa-circle-exclamation" />
                  {{ t('common.status.failed') }}
                </span>
              </div>
            </div>

            <div
              v-if="job.summary || job.log_summary"
              class="text-xs text-text/80 bg-background/50 p-2 rounded border border-secondary/10"
            >
              {{ job.summary || job.log_summary }}
            </div>

            <!-- Jika error, download log -->
            <div v-if="['ERROR', 'FAILED', 'COMPLETED_WITH_ERRORS'].includes(job.status) && getErrorUrl(job)" class="mt-1 space-y-1">
              <p class="text-[11px] text-text/65 leading-relaxed">
                {{ t('core.import.error_recovery_hint') }}
              </p>
              <a
                :href="getErrorUrl(job)"
                target="_blank"
                download
                class="text-xs text-danger hover:underline inline-flex items-center gap-1"
              >
                <font-awesome-icon icon="fa-solid fa-file-excel" /> {{ t('core.import.download_error_log') }}
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Footer -->
    <template #footer>
      <div class="flex justify-end gap-3 w-full">
        <button
          @click="close"
          class="px-4 py-2 rounded-lg font-medium text-text opacity-70 hover:opacity-100 hover:bg-secondary/10 transition-all"
        >
          {{ t('common.btn.cancel') }}
        </button>
        <button
          @click="upload"
          :disabled="!selectedFile || isUploading"
          class="px-5 py-2 bg-primary text-on-primary rounded-lg shadow-lg shadow-primary/30 font-bold hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2"
        >
          <font-awesome-icon v-if="isUploading" icon="fa-solid fa-spinner" spin />
          <font-awesome-icon v-else icon="fa-solid fa-file-import" />
          <span>{{ isUploading ? t('common.status.uploading') : t('core.import.start_import') }}</span>
        </button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup>
import { ref, watch, computed } from 'vue'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import ContextualHelpTip from '@/core/presentation/components/ui/ContextualHelpTip.vue'
import { useUploadStore } from '@/core/presentation/stores/uploadStore'
import { useToast } from '@/core/presentation/composables/useToast'
import { useDownload } from '@/core/presentation/composables/useDownload'
import { useUpload } from '@/core/presentation/composables/useUpload'
import { useI18n } from '@/core/presentation/composables/useI18n'

const props = defineProps({
  isOpen: Boolean,
  title: { type: String, default: 'Import File' },
  templateUrl: { type: String, default: '' },
  templateFilename: { type: String, default: 'Template.xlsx' },
  uploadUrl: { type: String, required: true },
  uploadFieldName: { type: String, default: 'file' },
  additionalData: { type: Object, default: () => ({}) },
  instructions: { type: Array, default: () => ['Gunakan Template Excel yang disediakan'] },
  accept: { type: String, default: '.xlsx, .xls, .csv' },
  jobType: { type: [String, Array], default: '' } // Contoh: 'LINK_MEDIA_EXCEL' atau ['BATCH_EDIT_PRODUCT', 'BATCH_EDIT_PRODUCT_DRY_RUN']
})

const emit = defineEmits(['close', 'success'])
const { t, dt } = useI18n()
const { toast } = useToast()
const { downloadFile } = useDownload()
const { uploadFile } = useUpload()
const uploadStore = useUploadStore()

const fileInput = ref(null)
const selectedFile = ref(null)
const isUploading = ref(false)
const errorMessage = ref('')
const userNotes = ref('')

const effectiveJobTypes = computed(() => {
  if (!props.jobType) return []
  return Array.isArray(props.jobType) ? props.jobType : [props.jobType]
})

const isLoadingJobs = computed(() => uploadStore.jobs.length === 0 && !uploadStore.isExpanded)
const jobs = computed(() => {
  if (effectiveJobTypes.value.length === 0) return []
  return uploadStore.jobs
    .filter(j => effectiveJobTypes.value.includes(j.jobType || j.job_type))
    .slice(0, 5)
})

const getErrorUrl = job => {
  try {
    const raw = job.error_log || job.errorLog
    if (!raw) return null
    if (typeof raw === 'string' && (raw.startsWith('http') || raw.startsWith('/'))) return raw
    const log = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!log?.download_url) return null
    let baseUrl = import.meta.env.VITE_API_BASE_URL || ''
    baseUrl = baseUrl.replace(/\/api$/, '').replace(/\/$/, '')
    return `${baseUrl}${log.download_url}`
  } catch {
    return null
  }
}

const downloadTemplate = async () => {
  if (!props.templateUrl) return
  try {
    await downloadFile(props.templateUrl, props.templateFilename)
  } catch (e) {
    console.error(e)
  }
}

const handleFileSelect = event => {
  const file = event.target.files[0]
  if (file) selectedFile.value = file
}

const handleDrop = event => {
  const file = event.dataTransfer.files[0]
  if (file) selectedFile.value = file
}

const upload = async () => {
  if (!selectedFile.value) return

  isUploading.value = true
  errorMessage.value = ''

  try {
    const mergedData = { ...props.additionalData }
    if (userNotes.value.trim()) {
      mergedData.notes = mergedData.notes
        ? `${mergedData.notes} | ${userNotes.value.trim()}`
        : userNotes.value.trim()
    }
    const res = await uploadFile(props.uploadUrl, selectedFile.value, props.uploadFieldName, mergedData)
    
    // Asumsi standar API sukses mengembalikan success: true
    if (res.data && res.data.success !== false) {
      toast(res.data.message || t('core.import.upload_success_bg'), 'success')
      emit('success')
      uploadStore.notifyNewJob()
      if (effectiveJobTypes.value.length === 0) close()
    } else {
      errorMessage.value = res.data.message || t('core.import.upload_failed')
    }
  } catch (error) {
    console.error(error)
    errorMessage.value = error.response?.data?.message || t('core.import.upload_failed')
  } finally {
    isUploading.value = false
  }
}

const fetchJobs = async () => {
  if (!props.isOpen || effectiveJobTypes.value.length === 0) return
  await uploadStore.fetchJobs()
}

watch(
  () => props.isOpen,
  newVal => {
    if (newVal) {
      selectedFile.value = null
      errorMessage.value = ''
      if (effectiveJobTypes.value.length > 0) {
        fetchJobs()
      }
    }
  }
)

const close = () => {
  selectedFile.value = null
  errorMessage.value = ''
  userNotes.value = ''
  emit('close')
}
</script>
