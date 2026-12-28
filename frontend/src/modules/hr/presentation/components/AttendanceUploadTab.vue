<script setup>
import { ref } from 'vue'
import { useToast } from '@/core/presentation/composables/useToast'
import { useJobHistory } from '@/core/presentation/composables/useJobHistory'
import { useAttendance } from '@/modules/hr/application/useAttendance'
import UploadForm from '@/core/presentation/components/ui/UploadForm.vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import ContextualHelpBanner from '@/core/presentation/components/ui/ContextualHelpBanner.vue'
import { useI18n } from '@/core/presentation/composables/useI18n'

const { t, d, tTime } = useI18n()
const { toast } = useToast()
const emit = defineEmits(['view-errors', 'switch-tab'])
const { importJobHistory, isHistoryLoading, fetchJobHistory, handleVoidJob, getProgress } =
  useJobHistory('IMPORT_ATTENDANCE')
const isUploading = ref(false)
const uploadFormRef = ref(null)

async function handleUpload(formData) {
  isUploading.value = true
  toast(t('hris.attendance.uploading_file'), 'info')
  try {
    const response = await useAttendance().uploadAbsensiFile(formData)

    if (response?.success) {
      uploadFormRef.value?.reset()
      // Trigger refresh segera setelah upload
      fetchJobHistory()

      if (response.jobId) {
        toast(response.message || t('hris.attendance.file_queued'), 'success')
      } else if (response.processed) {
        toast(t('hris.attendance.upload_success'), 'success')
        // Legacy: jika proses sinkron, bisa switch tab
        emit('switch-tab', 'summary')
      }
    } else {
      throw new Error(response?.message || t('errors.internal_server_error'))
    }
  } catch (error) {
    console.error('Upload error:', error)
    toast(t('hris.attendance.upload_error'), 'error')
  } finally {
    isUploading.value = false
  }
}
</script>

<template>
  <div class="grid grid-cols-1 xl:grid-cols-3 gap-8 animate-fade-in">
    <!-- KOLOM KIRI: FORM UPLOAD -->
    <div class="xl:col-span-1 space-y-6">
      <div class="bg-secondary/30 border border-secondary/20 rounded-2xl p-6 shadow-sm">
        <h3 class="text-lg font-bold mb-6 flex items-center gap-2 text-text">
          <span class="bg-primary/20 text-primary p-2 rounded-lg text-sm">
            <font-awesome-icon icon="fa-solid fa-upload" />
          </span>
          {{ t('hris.attendance.upload_form_title') }}
        </h3>

        <UploadForm
          ref="uploadFormRef"
          @submit="handleUpload"
          :loading="isUploading"
          accept=".csv,.xlsx,.xls"
          :submit-label="t('core.import.start_import')"
          :show-dry-run="true"
        />
      </div>

      <!-- Info Box -->
      <ContextualHelpBanner
        hint-id="hris.attendance.system_notes"
        data-testid="attendance-upload-notes"
        tone="info"
        rounded="xl"
        align="start"
        class="text-primary"
      >
        <div class="font-bold mb-1">{{ t('hris.attendance.system_notes_title') }}</div>
        <div>{{ t('hris.attendance.system_notes_desc') }}</div>
      </ContextualHelpBanner>
    </div>

    <!-- KOLOM KANAN: RIWAYAT PROSES -->
    <div
      class="xl:col-span-2 bg-secondary/30 border border-secondary/20 rounded-2xl overflow-hidden flex flex-col h-[650px] shadow-sm"
    >
      <div class="p-5 border-b border-secondary/20 bg-secondary/5 flex justify-between items-center backdrop-blur-sm">
        <h3 class="font-bold flex items-center gap-2 text-text">
          <font-awesome-icon icon="fa-solid fa-clock-rotate-left" class="text-text/40" />
          {{ t('core.import.process_history') }}
        </h3>
        <div class="flex items-center gap-3">
          <font-awesome-icon
            v-if="isHistoryLoading"
            icon="fa-solid fa-circle-notch"
            class="animate-spin text-primary"
          />
        </div>
      </div>

      <div class="flex-1 overflow-y-auto custom-scrollbar relative">
        <table class="w-full text-left border-collapse">
          <thead class="bg-secondary/20 text-xs uppercase text-text/50 font-bold sticky top-0 backdrop-blur-md z-10">
            <tr>
              <th class="p-4 font-bold tracking-wider w-[140px]">{{ t('common.label.time') }}</th>
              <th class="p-4 font-bold tracking-wider">{{ t('hris.attendance.file_info') }}</th>
              <th class="p-4 font-bold tracking-wider text-right w-[180px]">{{ t('common.label.status') }}</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-secondary/10 text-sm">
            <tr v-if="importJobHistory.length === 0 && !isHistoryLoading">
              <td colspan="3" class="p-12 text-center text-text/40 italic flex flex-col items-center gap-2">
                <font-awesome-icon icon="fa-solid fa-folder-open" class="text-2xl opacity-20" />
                {{ t('hris.attendance.no_import_history') }}
              </td>
            </tr>
            <tr v-for="job in importJobHistory" :key="job.id" class="hover:bg-secondary/10 transition-colors group">
              <!-- Waktu -->
              <td class="p-4 whitespace-nowrap text-text/70 font-mono text-[11px] align-top">
                <div class="font-bold">
                  {{ d(job.created_at || job.createdAt) }}
                </div>
                <div>
                  {{ tTime(job.created_at || job.createdAt, { hour: '2-digit', minute: '2-digit' }) }}
                </div>
              </td>

              <!-- File Info -->
              <td class="p-4 align-top">
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <div class="font-bold text-text text-sm break-all">
                      {{ job.original_filename }}
                    </div>
                    <div class="text-xs text-text/50 mt-1 flex items-center gap-1">
                      <span
                        class="uppercase bg-secondary/20 px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wider"
                      >
                        {{ (job.job_type || job.jobType || '').replace('IMPORT_ATTENDANCE_', '') }}
                      </span>
                      <span v-if="job.notes" class="italic opacity-70">- {{ job.notes }}</span>
                    </div>
                  </div>
                </div>

                <!-- PROGRESS BAR -->
                <div v-if="job.status === 'PROCESSING'" class="mt-3">
                  <div class="flex justify-between text-[10px] font-bold text-text/60 mb-1">
                    <span>{{ t('hris.attendance.processing_data') }}</span>
                    <span
                      >{{ getProgress(job) }}% ({{ job.processed_records || 0 }} / {{ job.total_records || '?' }})</span
                    >
                  </div>
                  <div class="w-full bg-secondary/20 rounded-full h-1.5 overflow-hidden">
                    <div
                      class="bg-primary h-1.5 rounded-full transition-all duration-500 ease-out relative overflow-hidden"
                      :style="{ width: `${getProgress(job)}%` }"
                    >
                      <div
                        class="absolute inset-0 bg-background/30 animate-[shimmer_1s_infinite] w-full transform -skew-x-12"
                      ></div>
                    </div>
                  </div>
                </div>

                <!-- Summary Text -->
                <div
                  v-if="job.log_summary && job.status !== 'PROCESSING'"
                  class="mt-2 text-xs text-text/60 bg-secondary/5 p-2 rounded border border-secondary/10 whitespace-pre-line"
                >
                  {{ job.log_summary }}
                </div>
              </td>

              <!-- Status Badge -->
              <td class="p-4 text-right align-top">
                <div class="flex flex-col items-end gap-2">
                  <span
                    v-if="job.status === 'COMPLETED'"
                    class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold bg-success/10 text-success-ink border border-success/20 shadow-sm"
                  >
                    <font-awesome-icon icon="fa-solid fa-check" /> {{ t('common.status.completed') }}
                  </span>
                  <button
                    v-else-if="job.status === 'FAILED' || job.status === 'COMPLETED_WITH_ERRORS'"
                    type="button"
                    @click="$emit('view-errors', job)"
                    class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold bg-danger/10 text-danger border border-danger/20 cursor-pointer hover:bg-danger/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/50 transition-colors shadow-sm"
                  >
                    <font-awesome-icon icon="fa-solid fa-triangle-exclamation" />
                    {{ job.status === 'FAILED' ? t('common.status.failed') : t('hris.attendance.status_with_errors') }}
                  </button>
                  <span
                    v-else-if="['VOID', 'CANCELLED'].includes(job.status)"
                    class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold bg-secondary/20 text-text/60 border border-secondary/30"
                  >
                    <font-awesome-icon icon="fa-solid fa-ban" /> {{ t('core.import.void') }}
                  </span>
                  <span
                    v-else
                    class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-primary/10 text-primary border border-primary/20 animate-pulse"
                  >
                    <font-awesome-icon icon="fa-solid fa-circle-notch" class="animate-spin" />
                    {{ t('common.status.processing') }}
                  </span>
                  <BaseButton
                    v-if="job.status === 'PENDING'"
                    size="xs"
                    variant="ghost"
                    tone="danger"
                    icon="fa-solid fa-xmark"
                    @click="handleVoidJob(job)"
                  >
                    {{ t('core.import.void') }}
                  </BaseButton>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<style scoped>
@keyframes shimmer {
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(100%);
  }
}
</style>
