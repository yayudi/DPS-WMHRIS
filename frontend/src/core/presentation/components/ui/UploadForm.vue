<script setup>
import { ref } from 'vue'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useToast } from '@/core/presentation/composables/useToast'

const { t } = useI18n()
const { toast } = useToast()

const props = defineProps({
  accept: {
    type: String,
    default: '.json,.csv,.xlsx,.xls'
  },
  submitLabel: {
    type: String,
    default: 'Upload'
  },
  loading: {
    type: Boolean,
    default: false
  },
  multiple: {
    type: Boolean,
    default: false
  },
  showDryRun: {
    type: Boolean,
    default: false
  },
  fileFieldName: {
    type: String,
    default: 'file'
  }
})

const emit = defineEmits(['submit'])
const fileInputRef = ref(null)
const files = ref([])
const isDragging = ref(false)
const isDryRun = ref(false)
const userNotes = ref('')

function matchesAccept(file, acceptStr) {
  if (!acceptStr || !acceptStr.trim()) return true
  const tokens = acceptStr
    .split(',')
    .map(token => token.trim().toLowerCase())
    .filter(Boolean)
  if (tokens.length === 0 || tokens.includes('*') || tokens.includes('*/*')) return true

  const fileName = (file?.name || '').toLowerCase()
  const fileType = (file?.type || '').split(';')[0].trim().toLowerCase()

  return tokens.some(token => {
    if (token.startsWith('.')) {
      return fileName.endsWith(token)
    }
    if (token.endsWith('/*')) {
      const prefix = token.slice(0, -1)
      return fileType.startsWith(prefix)
    }
    return fileType === token
  })
}

function getFileKey(file) {
  return `${file.name}:${file.size}:${file.lastModified}`
}

function triggerFileSelect() {
  if (props.loading) return
  fileInputRef.value?.click()
}

function handleFileChange(e) {
  processFiles(e.target.files)
  if (e.target) {
    e.target.value = ''
  }
}

function onDrop(e) {
  isDragging.value = false
  if (props.loading) return
  processFiles(e.dataTransfer?.files)
}

function processFiles(fileList) {
  if (!fileList || fileList.length === 0) return

  const incoming = Array.from(fileList)
  const validFiles = []
  let rejectedCount = 0
  for (const file of incoming) {
    if (matchesAccept(file, props.accept)) {
      validFiles.push(file)
    } else {
      rejectedCount++
    }
  }

  if (rejectedCount > 0) {
    toast(`${rejectedCount} file tidak sesuai format (${props.accept}) dan diabaikan.`, 'warning')
  }
  if (validFiles.length === 0) return

  if (props.multiple) {
    const seen = new Set(files.value.map(getFileKey))
    const appended = []
    for (const file of validFiles) {
      const key = getFileKey(file)
      if (!seen.has(key)) {
        seen.add(key)
        appended.push(file)
      }
    }
    if (appended.length > 0) {
      files.value = [...files.value, ...appended]
    }
  } else {
    // Single file mode: replace array with single item
    files.value = [validFiles[0]]
  }
}

function removeFile(index) {
  if (props.loading) return
  files.value.splice(index, 1)
  if (files.value.length === 0 && fileInputRef.value) {
    fileInputRef.value.value = ''
  }
}

function reset() {
  files.value = []
  userNotes.value = ''
  isDryRun.value = false
  if (fileInputRef.value) {
    fileInputRef.value.value = ''
  }
}

defineExpose({ reset })

function handleSubmit() {
  if (files.value.length === 0) return

  const formData = new FormData()

  // Logic FormData
  if (props.multiple) {
    files.value.forEach(f => formData.append(props.fileFieldName, f))
  } else {
    formData.append(props.fileFieldName, files.value[0])
  }

  // Append Dry Run Flag
  if (props.showDryRun && isDryRun.value) {
    formData.append('dryRun', 'true')
  }

  if (userNotes.value.trim()) {
    formData.append('notes', userNotes.value.trim())
  }

  emit('submit', formData)
}
</script>

<template>
  <div class="w-full space-y-4">
    <!-- Dropzone Area -->
    <div
      @click="triggerFileSelect"
      @dragover.prevent="isDragging = true"
      @dragleave.prevent="isDragging = false"
      @drop.prevent="onDrop"
      :class="[
        'relative border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all duration-200 group',
        isDragging
          ? 'border-primary bg-primary/5 scale-[1.01]'
          : 'border-secondary/30 hover:border-primary/50 hover:bg-secondary/5 bg-background'
      ]"
    >
      <input
        ref="fileInputRef"
        type="file"
        :accept="accept"
        :multiple="multiple"
        :disabled="loading"
        class="hidden"
        @change="handleFileChange"
      />

      <div class="flex flex-col items-center justify-center gap-3 py-2">
        <!-- Icon -->
        <div
          class="w-12 h-12 rounded-full flex items-center justify-center transition-colors"
          :class="
            files.length > 0 ? 'bg-success/10 text-success' : 'bg-primary/10 text-primary group-hover:bg-primary/20'
          "
        >
          <font-awesome-icon
            :icon="files.length > 0 ? 'fa-solid fa-file-circle-check' : 'fa-solid fa-cloud-arrow-up'"
            class="text-xl"
          />
        </div>

        <!-- Text -->
        <div class="space-y-1">
          <p class="text-sm font-bold text-text/80">
            {{ files.length > 0 ? t('core.import.files_selected').replace('{count}', String(files.length)) : t('core.import.drag_or_click') }}
          </p>
          <p class="text-[10px] text-text/40 uppercase font-bold tracking-wider">{{ t('core.import.format_label') }} {{ accept }}</p>
        </div>
      </div>
    </div>

    <!-- File List Preview -->
    <div v-if="files.length > 0" class="space-y-2 max-h-32 overflow-y-auto custom-scrollbar">
      <div
        v-for="(f, i) in files"
        :key="i"
        class="flex items-center gap-3 p-2 bg-secondary/5 border border-secondary/10 rounded-lg text-xs group hover:bg-secondary/10 transition-colors"
      >
        <font-awesome-icon
          :icon="f.name.endsWith('.csv') ? 'fa-solid fa-file-csv' : 'fa-solid fa-file-excel'"
          class="text-text/40 text-lg ml-1"
        />
        <div class="flex-1 min-w-0">
          <div class="font-semibold text-text/80 truncate">{{ f.name }}</div>
          <div class="text-[10px] text-text/40 font-mono">{{ (f.size / 1024).toFixed(0) }} KB</div>
        </div>
        <button
          @click.stop="removeFile(i)"
          :disabled="loading"
          class="p-1.5 hover:bg-danger/10 text-text/30 hover:text-danger rounded transition-colors disabled:opacity-40"
          :title="t('common.btn.delete')"
          type="button"
        >
          <font-awesome-icon icon="fa-solid fa-xmark" />
        </button>
      </div>
    </div>

    <!-- Catatan -->
    <div class="pt-2">
      <label class="block text-[10px] font-bold uppercase text-text/40 mb-2 tracking-wider"
        >{{ t('common.label.notes') }} <span class="text-text/40 font-normal">{{ t('common.label.optional') }}</span></label
      >
      <textarea
        v-model="userNotes"
        rows="2"
        :placeholder="t('core.import.notes_placeholder')"
        class="w-full px-3 py-2 border border-secondary/30 rounded-lg bg-background text-text text-sm outline-none focus:border-primary transition-colors resize-none placeholder:text-text/30"
      ></textarea>
    </div>

    <!-- Options & Actions -->
    <div class="pt-2 space-y-4">
      <!-- Dry Run Checkbox -->
      <div v-if="showDryRun && files.length > 0" class="flex items-center gap-2 px-1">
        <div class="relative flex items-center">
          <input
            type="checkbox"
            id="dryRunCheckGeneric"
            v-model="isDryRun"
            class="peer h-4 w-4 cursor-pointer appearance-none rounded border border-secondary/40 checked:bg-primary checked:border-primary transition-all"
          />
          <font-awesome-icon
            icon="fa-solid fa-check"
            class="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-[10px] text-on-primary opacity-0 peer-checked:opacity-100"
          />
        </div>
        <label for="dryRunCheckGeneric" class="text-xs text-text/70 cursor-pointer select-none font-medium">
          {{ t('core.import.dry_run_mode') }} <span class="text-text/40 font-normal">{{ t('core.import.dry_run_hint') }}</span>
        </label>
      </div>

      <!-- Submit Button -->
      <button
        type="button"
        @click="handleSubmit"
        :disabled="loading || files.length === 0"
        :class="[
          'w-full px-6 py-3.5 rounded-xl font-bold shadow-lg hover:-translate-y-0.5 active:translate-y-0 active:shadow-sm disabled:opacity-50 disabled:shadow-none disabled:translate-y-0 disabled:cursor-not-allowed transition-all duration-200 flex items-center justify-center gap-3',
          isDryRun
            ? 'bg-secondary text-text hover:bg-secondary/80 shadow-secondary/20'
            : 'bg-primary text-on-primary hover:bg-primary/90 shadow-primary/20 hover:shadow-primary/40'
        ]"
      >
        <font-awesome-icon v-if="loading" icon="fa-solid fa-circle-notch" class="animate-spin text-lg" />
        <span class="text-sm tracking-wide">{{
          loading ? (isDryRun ? t('core.import.simulating') : t('common.status.uploading')) : isDryRun ? t('core.import.check_validation') : submitLabel
        }}</span>
      </button>
    </div>
  </div>
</template>
