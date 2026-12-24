<script setup lang="ts">
import { cue } from '@/core/presentation/composables/useCue'
import { ref, computed, onMounted, onUnmounted, watch, defineAsyncComponent } from 'vue'
import debounce from 'lodash/debounce'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import { useToast } from '@/core/presentation/composables/useToast'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useImageActions } from '@/modules/media/presentation/composables/useImageActions'
import { useMedia } from '../../application/useMedia'
import MediaInfoModal from '../components/MediaInfoModal.vue'
import MediaLightbox from '@/core/presentation/components/common/MediaLightbox.vue'
import LinkProductModal from '../components/LinkProductModal.vue'
import BulkLinkMediaModal from '../components/BulkLinkMediaModal.vue'
const ImageCropperModal = defineAsyncComponent(() => import('../components/ImageCropperModal.vue'))
import BulkEditTagsModal from '../components/BulkEditTagsModal.vue'
import SegmentedControl from '@/core/presentation/components/ui/SegmentedControl.vue'
import SearchInput from '@/core/presentation/components/ui/SearchInput.vue'
import BasePagination from '@/core/presentation/components/ui/BasePagination.vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import PageContainer from '@/core/presentation/components/ui/PageContainer.vue'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'
import { autoCropCenter } from '@/modules/media/application/utils/imageCropper'
import DetailPopover from '@/core/presentation/components/ui/DetailPopover.vue'
import { resolveUrl } from '@/modules/media/presentation/composables/useImageUrl'
import MediaCard from '@/core/presentation/components/common/MediaCard.vue'
import MediaActionBar from '@/core/presentation/components/common/MediaActionBar.vue'
import { useMobile } from '@/core/presentation/composables/useMobile'
import { formatBytes } from '@/core/utils/formatBytes'
import { uploadMediaToR2, formatSkippedDuplicatesMessage } from '@/modules/media/application/utils/mediaUploader'
import {
  isGenericTitle,
  stripExtension,
  createImagePreview,
  revokeImagePreview,
  validateMediaImageFiles,
  formatMediaValidationWarning,
  formatAutoCompressNotice
} from '@/modules/media/application/utils/mediaUtils'
import { formatTags } from '@/core/utils/formatters'
import { useProductSearch } from '@/modules/wms/application/useProductSearch'
import { usePagination } from '@/core/presentation/composables/usePagination'
import { useFirebaseSync } from '@/core/presentation/composables/useFirebaseSync'
import { isRequestCanceled } from '@/core/infrastructure/http.client'

const { isMobile } = useMobile()
const { toast } = useToast()
const { t } = useI18n()

const linkStatusOptions = computed(() => [
  { value: 'all', label: t('common.filter.all'), icon: 'fa-solid fa-layer-group' },
  { value: 'linked', label: t('media.filter_linked'), icon: 'fa-solid fa-link' },
  { value: 'orphaned', label: t('media.filter_orphaned'), icon: 'fa-solid fa-link-slash' }
])
const authStore = useAuthStore()
const canDelete = computed(() => authStore.hasPermission('product_image.delete'))
const { downloadImage } = useImageActions()
const mediaList = ref([])
const viewMode = ref(localStorage.getItem('mediaViewMode') || 'grid')
watch(viewMode, newMode => {
  localStorage.setItem('mediaViewMode', newMode)
})

const initialPageSize = Number(localStorage.getItem('mediaPageSize')) || 20
const totalMedia = ref(0)
const {
  currentPage,
  currentLimit,
  meta: pagination,
  changePageSize: doChangePageSize
} = usePagination({
  totalItems: totalMedia,
  initialLimit: initialPageSize,
  storageKey: 'mediaPageSize'
})

// Firebase Real-time Sync untuk Media
useFirebaseSync('MASTER_DATA', 'REFRESH_MEDIA', () => fetchMedia(currentPage.value, true))
useFirebaseSync('BACKGROUND_JOBS', 'MEDIA_PROCESSED', () => fetchMedia(currentPage.value, true))

const changePageSize = newLimit => {
  doChangePageSize(newLimit)
  fetchMedia(1)
}

const isLoading = ref(false)
const uploaderInput = ref(null)
const isUploading = ref(false)
const globalSearchStr = ref('')
const searchBy = ref<'media' | 'product'>('media')
const searchByOptions = computed(() => [
  { value: 'media', label: t('core.media.search_by_media') },
  { value: 'product', label: t('core.media.search_by_product') }
])
const searchPlaceholder = computed(() =>
  searchBy.value === 'product'
    ? t('core.media.search_placeholder_product')
    : t('core.media.search_placeholder')
)
const linkStatusFilter = ref('all')
let fetchAbortController: AbortController | null = null
const isBulkLinkMediaModalOpen = ref(false)
const isUsageTooltipVisible = ref(false)
const usageTooltipTarget = ref(null)
const hoveredMediaItem = ref(null)

const handleTooltipOpen = async (event, item) => {
  if (item.usage_count > 0) {
    usageTooltipTarget.value = event.currentTarget
    hoveredMediaItem.value = item
    isUsageTooltipVisible.value = true
  }
}

const handleTooltipClose = () => {
  isUsageTooltipVisible.value = false
}

const handleTooltipToggle = (event, item) => {
  if (item.usage_count <= 0) return
  if (isUsageTooltipVisible.value && hoveredMediaItem.value?.id === item.id) {
    isUsageTooltipVisible.value = false
    return
  }
  usageTooltipTarget.value = event.currentTarget
  hoveredMediaItem.value = item
  isUsageTooltipVisible.value = true
}

// Debounce: auto-fetch 400ms setelah user berhenti mengetik
const debouncedFetchMedia = debounce(() => fetchMedia(1), 400)
watch(globalSearchStr, () => debouncedFetchMedia())

// Switch scope: auto-switch orphaned -> linked on product scope to avoid guaranteed-empty results
watch(searchBy, newScope => {
  if (newScope === 'product' && linkStatusFilter.value === 'orphaned') {
    debouncedFetchMedia.cancel()
    linkStatusFilter.value = 'linked'
    return
  }
  if (globalSearchStr.value.trim()) {
    debouncedFetchMedia.cancel()
    fetchMedia(1)
  }
})

// Instant fetch saat dropdown filter berubah
watch(linkStatusFilter, () => {
  debouncedFetchMedia.cancel()
  fetchMedia(1)
})

// Bulk Upload State
const isBulkModalOpen = ref(false)
const selectedFiles = ref([])
const fileTitles = ref([])
const bulkTagsStr = ref('')

// Bulk Products Autocomplete State
const bulkSelectedProducts = ref([])
const {
  query: bulkProductSearchQuery,
  results: bulkProductSearchResults,
  isSearching: isBulkProductSearching,
  clear: clearBulkProductSearch
} = useProductSearch()

const selectBulkProduct = prod => {
  if (!bulkSelectedProducts.value.find(p => p.id === prod.id)) {
    bulkSelectedProducts.value.push(prod)
  }
  clearBulkProductSearch()
}

const removeBulkProduct = prodId => {
  bulkSelectedProducts.value = bulkSelectedProducts.value.filter(p => p.id !== prodId)
}

const uploadProgress = ref('')
const uploadPercent = ref(0)

const closeBulkModal = () => {
  if (isUploading.value) return
  isBulkModalOpen.value = false
}

// Media Info Modal State
const isInfoModalOpen = ref(false)
const infoMediaId = ref(null)

const openInfoModal = item => {
  infoMediaId.value = item.id
  isInfoModalOpen.value = true
}

// backendUrl and resolveUrl now come from useImageUrl composable
const isLightboxOpen = ref(false)
const lightboxIndex = ref(0)

// Bulk Actions State
const isSelectionMode = ref(false)
const selectedMediaIds = ref(new Set())
const isLinkProductModalOpen = ref(false)
const isBulkEditTagsModalOpen = ref(false)

const toggleSelectionMode = () => {
  isSelectionMode.value = !isSelectionMode.value
  if (!isSelectionMode.value) selectedMediaIds.value = new Set()
}

const toggleSelection = item => {
  if (item.status !== 'COMPLETED') return
  const newSet = new Set(selectedMediaIds.value)
  if (newSet.has(item.id)) {
    newSet.delete(item.id)
  } else {
    newSet.add(item.id)
  }
  selectedMediaIds.value = newSet
}

const toggleSelectAll = e => {
  if (e.target.checked) {
    const newSet = new Set()
    mediaList.value.filter(i => i.status === 'COMPLETED').forEach(i => newSet.add(i.id))
    selectedMediaIds.value = newSet
  } else {
    selectedMediaIds.value = new Set()
  }
}

const confirmBulkDelete = async () => {
  if (selectedMediaIds.value.size === 0) return
  if (
    !(await cue.confirm({
      title: t('media.confirm_bulk_delete', { count: selectedMediaIds.value.size }),
      variant: 'danger'
    }))
  )
    return

  isLoading.value = true
  let successCount = 0
  let usageConflictCount = 0
  let failCount = 0

  try {
    // Jalankan penghapusan berurutan agar pool database hosting tidak kebanjiran request
    for (const id of selectedMediaIds.value) {
      const item = mediaList.value.find(i => i.id === id)
      if (item && item.usage_count > 0) {
        usageConflictCount++
        continue
      }

      try {
        await useMedia().deleteMedia(id)
        successCount++
        selectedMediaIds.value.delete(id) // Hapus dari seleksi jika berhasil
      } catch (err) {
        console.error(err) // Auto-added to prevent unused var
        if (err.response?.status === 409) {
          usageConflictCount++
        } else {
          failCount++
          console.error('Gagal hapus media ID ' + id, err)
        }
      }
    }

    let msg = t('media.bulk_delete_done', { success: successCount })
    if (usageConflictCount > 0)
      msg += `\n${t('media.bulk_delete_skipped_linked', { count: usageConflictCount })}`
    if (failCount > 0) msg += `\n${t('media.bulk_delete_failed_system', { count: failCount })}`
    await cue.alert(msg)
  } finally {
    fetchMedia(pagination.value.page, true)
    isLoading.value = false
    if (selectedMediaIds.value.size === 0) {
      isSelectionMode.value = false
    }
  }
}

const fetchMedia = async (page = 1, silent = false) => {
  if (fetchAbortController) {
    fetchAbortController.abort()
  }
  const controller = new AbortController()
  fetchAbortController = controller

  if (!silent) isLoading.value = true
  try {
    const params = new URLSearchParams({
      page: String(page),
      limit: String(currentLimit.value),
      searchBy: searchBy.value
    })
    if (globalSearchStr.value.trim()) params.append('search', globalSearchStr.value.trim())
    if (linkStatusFilter.value && linkStatusFilter.value !== 'all') {
      params.append('linkStatus', JSON.stringify({ include: [linkStatusFilter.value], exclude: [] }))
    }

    const res = await useMedia().fetchMedia(params, { signal: controller.signal })
    if (controller.signal.aborted) return
    if (res?.success || res?.data) {
      mediaList.value = res.data || (Array.isArray(res) ? res : [])
      const pag = res.pagination || res.data?.pagination
      if (pag) {
        totalMedia.value = pag.total
        currentPage.value = pag.page
      }
    }
  } catch (error) {
    if (isRequestCanceled(error) || controller.signal.aborted) return
    console.error('Failed to load media:', error)
    await cue.alert(error.response?.data?.message || t('media.load_gallery_failed'))
  } finally {
    if (fetchAbortController === controller) {
      fetchAbortController = null
      isLoading.value = false
    }
  }
}

const triggerUpload = async () => {
  if (uploaderInput.value) {
    uploaderInput.value.click()
  }
}

const triggerExcelUpload = () => {
  isBulkLinkMediaModalOpen.value = true
}

const processFilesForUpload = (files: File[]) => {
  if (!files || files.length === 0) return

  selectedFiles.value = Array.from(files)
  fileTitles.value = Array.from(files).map(f => stripExtension(f.name))
  bulkTagsStr.value = ''
  bulkSelectedProducts.value = []
  clearBulkProductSearch()
  isBulkModalOpen.value = true
}

const queueMediaFiles = async (rawFiles: FileList | File[] | null | undefined, { appendIfOpen = false } = {}) => {
  if (!rawFiles || rawFiles.length === 0) return

  const validation = validateMediaImageFiles(rawFiles)
  const warning = formatMediaValidationWarning(validation)
  if (warning) {
    if (validation.validFiles.length === 0) {
      await cue.alert(warning)
      return
    }
    toast(warning, 'warning')
  }

  if (validation.validFiles.length === 0) return

  const autoCompressNotice = formatAutoCompressNotice(validation.autoCompressFiles)
  if (autoCompressNotice) {
    toast(autoCompressNotice, 'info')
  }

  if (appendIfOpen && isBulkModalOpen.value) {
    selectedFiles.value = [...selectedFiles.value, ...validation.validFiles]
    fileTitles.value = [...fileTitles.value, ...validation.validFiles.map(f => stripExtension(f.name))]
  } else {
    processFilesForUpload(validation.validFiles)
  }
}

const handleMultipleFiles = async event => {
  await queueMediaFiles(event.target.files, { appendIfOpen: false })
  event.target.value = null // reset input
}

// --- PREVIEW & CROPPER STATE ---
const filePreviews = ref<string[]>([])

watch(
  selectedFiles,
  newFiles => {
    // Revoke old URLs to prevent memory leak
    filePreviews.value.forEach(url => revokeImagePreview(url))

    // Create new URLs
    filePreviews.value = newFiles.map(f => createImagePreview(f))
  },
  { deep: true }
)

const isCropperOpen = ref(false)
const currentEditIndex = ref(-1)
const currentEditFile = ref(null)

const openCropper = index => {
  currentEditIndex.value = index
  currentEditFile.value = selectedFiles.value[index]
  isCropperOpen.value = true
}

const handleCroppedSave = newFile => {
  if (currentEditIndex.value !== -1) {
    // Replace file
    const updatedFiles = [...selectedFiles.value]
    updatedFiles[currentEditIndex.value] = newFile
    selectedFiles.value = updatedFiles
  }
}

const removeSelectedFile = index => {
  const updatedFiles = [...selectedFiles.value]
  updatedFiles.splice(index, 1)
  selectedFiles.value = updatedFiles

  const updatedTitles = [...fileTitles.value]
  updatedTitles.splice(index, 1)
  fileTitles.value = updatedTitles

  if (selectedFiles.value.length === 0) {
    isBulkModalOpen.value = false
  }
}

const autoCropAllProcessing = ref(false)

const autoCropAll = async () => {
  if (selectedFiles.value.length === 0) return
  autoCropAllProcessing.value = true

  try {
    const newFiles = await autoCropCenter(selectedFiles.value)
    selectedFiles.value = newFiles
  } catch (error) {
    console.error('Auto crop failed:', error)
    await cue.alert(t('media.auto_crop_failed'))
  } finally {
    autoCropAllProcessing.value = false
  }
}

const handlePaste = async event => {
  if (isUploading.value) return
  // Abaikan paste jika pengguna sedang mengetik di dalam input/textarea (misal sedang ngetik pencarian)
  if (event.target.tagName === 'INPUT' || event.target.tagName === 'TEXTAREA') {
    return
  }

  const items = event.clipboardData?.items
  if (!items) return

  const pastedFiles: File[] = []
  for (let i = 0; i < items.length; i++) {
    if (items[i].kind === 'file' || items[i].type?.startsWith('image/')) {
      const file = items[i].getAsFile()
      if (file) pastedFiles.push(file)
    }
  }

  if (pastedFiles.length > 0) {
    await queueMediaFiles(pastedFiles, { appendIfOpen: true })
  }
}

const executeBulkUpload = async () => {
  if (isUploading.value || selectedFiles.value.length === 0) return
  const invalidIndex = fileTitles.value.findIndex(t => isGenericTitle(t))
  if (invalidIndex !== -1) {
    toast(t('media.rename_warning', { filename: fileTitles.value[invalidIndex] }), 'warning')
    return
  }

  const totalFiles = selectedFiles.value.length
  const tags = bulkTagsStr.value.trim()
    ? bulkTagsStr.value
        .trim()
        .split(',')
        .map(tag => tag.trim())
        .filter(Boolean)
    : []
  const products = bulkSelectedProducts.value.map(p => p.id)

  isUploading.value = true
  uploadPercent.value = 0
  uploadProgress.value = t('media.upload_progress_status', { total: totalFiles, progress: 0 })

  let committedFileCount = 0
  let committedAssetCount = 0

  try {
    const result = await uploadMediaToR2(selectedFiles.value, fileTitles.value, tags, products, {
      chunkSize: 5,
      silentErrorToast: true,
      t,
      onProgress: progress => {
        uploadPercent.value = progress
        uploadProgress.value = t('media.upload_progress_status', { total: totalFiles, progress })
      },
      onDuplicatesSkipped: dups => {
        toast(formatSkippedDuplicatesMessage(dups, t), 'warning')
      },
      onChunkCommitted: (chunkFileCount, items) => {
        committedFileCount += chunkFileCount
        committedAssetCount += items.length
      }
    })

    if (!Array.isArray(result) || result.length === 0) {
      throw new Error(t('media.upload_partial_failed'))
    }

    toast(t('media.upload_success_count', { count: result.length }), 'success')
    selectedFiles.value = []
    fileTitles.value = []
    isBulkModalOpen.value = false
    fetchMedia(1)
  } catch (err) {
    console.error(err)
    const errObj = err as { response?: { data?: { error_code?: string; message?: string } }; message?: string }
    const errData = errObj?.response?.data || errObj

    if (committedFileCount > 0) {
      selectedFiles.value = selectedFiles.value.slice(committedFileCount)
      fileTitles.value = fileTitles.value.slice(committedFileCount)
      fetchMedia(1)
      const reason = errData?.message || t('media.upload_partial_failed')
      await cue.alert(
        t('media.upload_partial_summary', {
          uploaded: committedAssetCount,
          remaining: selectedFiles.value.length,
          reason
        })
      )
    } else if (errData?.error_code === 'DUPLICATE_MEDIA') {
      await cue.alert(t('media.duplicate_detected', { message: errData.message }))
    } else {
      console.error('Upload Error:', err)
      await cue.alert(errData?.message || t('media.upload_partial_failed'))
    }
  } finally {
    isUploading.value = false
    uploadProgress.value = ''
    uploadPercent.value = 0
  }
}

const deleteMedia = async (id, usageCount) => {
  if (usageCount > 0) {
    await cue.alert(t('media.media_in_use_error', { count: usageCount }))
    return
  }
  if (!(await cue.confirm({ title: t('media.confirm_delete_asset'), variant: 'danger' }))) return

  try {
    await useMedia().deleteMedia(id)
    fetchMedia(pagination.value.page)
  } catch (error: any) {
    console.error('Delete Error:', error)
    await cue.alert(error.response?.data?.message || error.message || t('media.delete_image_failed'))
  }
}

// --- Bulk helpers ---
const getSelectedItems = () => mediaList.value.filter(i => selectedMediaIds.value.has(i.id) && i.status === 'COMPLETED')

const bulkCopyLinks = async () => {
  const items = getSelectedItems()
  if (items.length === 0) return
  const links = items.map(i => resolveUrl(i.main_path)).join('\n')
  try {
    await navigator.clipboard.writeText(links)
    toast(t('media.links_copied', { count: items.length }), 'success')
  } catch (e) {
    console.error(e)
  }
}

const bulkDownloadImages = async () => {
  const items = getSelectedItems()
  if (items.length === 0) return
  for (const item of items) {
    await downloadImage(resolveUrl(item.main_path), item.title || t('common.label.image'))
  }
  toast(t('media.images_downloading', { count: items.length }), 'success')
}

// Global Drag and Drop State
const isDragging = ref(false)

const handleDragEnter = e => {
  e.preventDefault()
  isDragging.value = true
}

const handleDragLeave = e => {
  e.preventDefault()
  if (e.clientX === 0 || e.clientY === 0) {
    isDragging.value = false
  }
}

const handleDragOver = e => {
  e.preventDefault()
  isDragging.value = true
}

const handleDrop = async e => {
  e.preventDefault()
  isDragging.value = false
  if (isUploading.value) return

  await queueMediaFiles(e.dataTransfer?.files, { appendIfOpen: true })
}

onMounted(() => {
  fetchMedia(1)
  window.addEventListener('paste', handlePaste)
})

onUnmounted(() => {
  window.removeEventListener('paste', handlePaste)
  if (debouncedFetchMedia) debouncedFetchMedia.cancel()
  if (fetchAbortController) {
    fetchAbortController.abort()
    fetchAbortController = null
  }
  filePreviews.value.forEach(url => revokeImagePreview(url))
  filePreviews.value = []
})
</script>

<template>
  <PageContainer
    data-testid="media-dropzone"
    @dragenter="handleDragEnter"
    @dragover="handleDragOver"
    @dragleave="handleDragLeave"
    @drop="handleDrop"
  >
    <!-- Global Drag overlay -->
    <div
      v-show="isDragging"
      class="fixed inset-0 z-[100] bg-primary/20 backdrop-blur-sm border-4 border-dashed border-primary flex items-center justify-center pointer-events-none transition-colors"
    >
      <div class="bg-surface border border-border px-10 py-8 rounded-2xl shadow-2xl flex flex-col items-center">
        <font-awesome-icon icon="fa-solid fa-cloud-arrow-up" class="text-6xl text-primary mb-4 animate-bounce" />
        <h2 class="text-2xl font-bold text-text">{{ t('media.drop_title') }}</h2>
        <p class="text-muted mt-2">{{ t('media.drop_subtitle') }}</p>
      </div>
    </div>

    <!-- Bulk Actions Bar (Hidden when not in selection mode) -->
    <div
      v-if="isSelectionMode"
      class="fixed bottom-6 left-1/2 -translate-x-1/2 bg-surface border border-border shadow-2xl rounded-full px-5 py-3 flex items-center gap-4 z-[60] animate-fade-in-up"
    >
        <div class="flex items-center gap-3 pr-4 border-r border-secondary/30">
          <input
            type="checkbox"
            class="w-5 h-5 rounded border-secondary text-primary focus:ring-primary cursor-pointer accent-primary"
            :checked="
              selectedMediaIds.size > 0 &&
              selectedMediaIds.size === mediaList.filter(i => i.status === 'COMPLETED').length
            "
            @change="toggleSelectAll"
          />
          <span
            class="font-bold text-sm text-text whitespace-nowrap"
            v-text="`${selectedMediaIds.size} Terpilih`"
          ></span>
        </div>

        <div
          class="flex items-center gap-2"
          :class="{ 'opacity-50 grayscale pointer-events-none': selectedMediaIds.size === 0 }"
        >
          <BaseButton
            size="xs"
            variant="ghost"
            tone="neutral"
            icon="fa-solid fa-link"
            :title="t('media.copy_all_links_tooltip')"
            @click="bulkCopyLinks"
          >
            {{ t('core.media.copy_link') }}
          </BaseButton>
          <BaseButton
            size="xs"
            variant="ghost"
            tone="neutral"
            icon="fa-solid fa-download"
            :title="t('media.download_selected_tooltip')"
            @click="bulkDownloadImages"
          >
            {{ t('common.btn.download') }}
          </BaseButton>
          <div class="w-px h-6 bg-secondary/30"></div>
          <BaseButton
            size="xs"
            variant="ghost"
            tone="primary"
            icon="fa-solid fa-chart-diagram"
            @click="isLinkProductModalOpen = true"
          >
            {{ t('core.media.link_product_title') }}
          </BaseButton>
          <BaseButton
            size="xs"
            variant="ghost"
            tone="accent"
            icon="fa-solid fa-tags"
            @click="isBulkEditTagsModalOpen = true"
          >
            {{ t('core.media.tag_bulk_title') }}
          </BaseButton>
          <BaseButton
            v-if="canDelete"
            size="xs"
            variant="soft"
            tone="danger"
            icon="fa-solid fa-trash"
            @click="confirmBulkDelete"
          >
            {{ t('common.btn.delete') }}
          </BaseButton>
        </div>
      </div>
    <SurfaceCard variant="table" overflow="visible" toolbar-class="space-y-3" body-class="p-4">
      <template #toolbar>
        <input type="file" ref="uploaderInput" class="hidden" multiple accept="image/*" @change="handleMultipleFiles" />
        <div class="flex flex-wrap items-end gap-2">
        <!-- Cluster 1: Search -->
        <div class="order-1 w-full md:flex-1 md:min-w-[260px]">
          <SearchInput
            v-model="globalSearchStr"
            v-model:search-by="searchBy"
            :search-by-options="searchByOptions"
            :placeholder="searchPlaceholder"
          />
        </div>

        <!-- Cluster 2: Filters (Status Taut & View Mode) -->
        <div
          class="order-2 md:order-3 xl:order-2 w-full xl:w-auto flex flex-col sm:flex-row items-stretch sm:items-end gap-2 shrink-0"
        >
          <div class="w-full sm:flex-1 xl:flex-none xl:w-auto shrink-0">
            <SegmentedControl
              :label="t('media.link_status_label')"
              label-variant="compact"
              full-width
              v-model="linkStatusFilter"
              :options="linkStatusOptions"
            />
          </div>
          <div class="w-full sm:flex-1 xl:flex-none xl:w-auto shrink-0">
            <SegmentedControl
              :label="t('media.view_mode_label')"
              label-variant="compact"
              full-width
              v-model="viewMode"
              :options="[
                { value: 'grid', label: 'Grid', icon: 'fa-solid fa-border-all' },
                { value: 'list', label: 'List', icon: 'fa-solid fa-list-ul' },
                { value: 'compact', label: 'Compact', icon: 'fa-solid fa-table-cells' }
              ]"
            />
          </div>
        </div>

        <!-- Cluster 3: Actions -->
        <div class="order-3 md:order-2 xl:order-3 w-full md:w-auto flex items-center gap-2 shrink-0">
          <BaseIconButton
            size="md"
            variant="outline"
            tone="neutral"
            icon="fa-solid fa-sync"
            :icon-class="isLoading ? 'animate-spin' : ''"
            class="shrink-0"
            :title="t('common.btn.refresh')"
            :aria-label="t('common.btn.refresh')"
            @click="fetchMedia(pagination.page)"
          />
          <BaseButton
            size="md"
            :variant="isSelectionMode ? 'soft' : 'outline'"
            :tone="isSelectionMode ? 'primary' : 'neutral'"
            :active="isSelectionMode"
            icon="fa-solid fa-check-double"
            class="flex-1 md:flex-none whitespace-nowrap"
            @click="toggleSelectionMode"
          >
            {{ isSelectionMode ? t('common.btn.cancel') : t('core.media.select_media') }}
          </BaseButton>
          <BaseIconButton
            size="md"
            variant="solid"
            tone="accent"
            icon="fa-solid fa-file-excel"
            class="shrink-0"
            :disabled="isUploading || isLoading"
            :title="t('media.bulk_link_excel')"
            :aria-label="t('media.bulk_link_excel')"
            @click="triggerExcelUpload"
          />
          <BaseIconButton
            size="md"
            variant="solid"
            tone="primary"
            icon="fa-solid fa-upload"
            class="shrink-0"
            :loading="isUploading"
            :title="isUploading ? t('common.status.uploading') : t('media.upload_new')"
            :aria-label="isUploading ? t('common.status.uploading') : t('media.upload_new')"
            @click="triggerUpload"
          />
          </div>
        </div>
        <div
          data-testid="media-management-hint"
          class="flex items-center gap-2 rounded-lg border border-border/70 bg-surface/70 px-3 py-1.5 text-xs text-muted"
        >
          <font-awesome-icon icon="fa-solid fa-info-circle" class="text-primary shrink-0" aria-hidden="true" />
          <span>{{ t('media.workflow_hint') }}</span>
        </div>
      </template>

    <div
      :class="{
        'grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 relative': viewMode === 'grid',
        'flex flex-col gap-3 relative': viewMode === 'list',
        'grid grid-cols-3 sm:grid-cols-5 md:grid-cols-7 xl:grid-cols-10 gap-2 relative': viewMode === 'compact'
      }"
    >
      <div
        v-for="(item, index) in mediaList"
        :key="item.id"
        class="card border transition-all relative overflow-hidden rounded-xl"
        :class="[
          selectedMediaIds.has(item.id)
            ? 'border-primary ring-1 ring-primary ring-offset-0 ring-offset-background'
            : 'bg-surface border-border hover:border-primary/50',
          viewMode === 'list' ? 'flex flex-row items-center py-2 px-3 gap-4' : 'shadow-sm'
        ]"
      >
        <template v-if="viewMode === 'list'">
          <!-- List Mode Layout -->
          <div v-if="isSelectionMode" class="flex items-center">
            <input
              type="checkbox"
              :checked="selectedMediaIds.has(item.id)"
              @change="toggleSelection(item)"
              class="w-5 h-5 accent-primary cursor-pointer"
            />
          </div>

          <figure
            class="w-16 h-16 shrink-0 relative rounded-md overflow-hidden cursor-pointer"
            :class="selectedMediaIds.has(item.id) ? 'bg-primary/10' : 'bg-secondary/30'"
            @click="item.status === 'COMPLETED' ? ((isLightboxOpen = true), (lightboxIndex = index)) : null"
          >
            <img
              v-if="item.status === 'COMPLETED'"
              :src="resolveUrl(item.thumbnail_path || item.main_path)"
              class="w-full h-full object-cover"
            />
            <div v-else class="flex w-full h-full items-center justify-center text-text/50">
              <font-awesome-icon icon="fa-solid fa-image" class="text-2xl opacity-30" />
            </div>
          </figure>

          <div class="flex-1 min-w-0 flex flex-col justify-center">
            <div class="font-medium text-text truncate" :title="item.title">
              {{ item.title || t('common.label.image') }}
            </div>
            <div class="text-sm text-text/60 mt-1 flex items-center gap-x-4 gap-y-1">
              <span>{{ formatBytes(item.size_bytes) }}</span>
              <span class="hidden sm:inline" v-if="item.width && item.height"
                >{{ item.width }} &times; {{ item.height }} px</span
              >
              <span
                v-if="item.usage_count > 0"
                class="badge text-xs bg-primary/20 text-primary border border-primary/20 hidden sm:inline-flex cursor-help px-2 py-0.5 rounded-md"
                @mouseenter="e => handleTooltipOpen(e, item)"
                @mouseleave="handleTooltipClose"
                >{{ t('media.product_count', { count: item.usage_count }) }}</span
              >
            </div>
          </div>

          <div class="flex gap-2 shrink-0">
            <MediaActionBar
              :image-url="item.status === 'COMPLETED' ? resolveUrl(item.main_path) : null"
              :filename="item.title"
              show-info
              :show-delete="canDelete"
              :disable-delete="item.usage_count > 0"
              :class="viewMode === 'list' ? 'grid grid-cols-5' : 'grid grid-cols-3'"
              @info="openInfoModal(item)"
              @delete="deleteMedia(item.id, item.usage_count)"
            />
          </div>
        </template>

        <template v-else>
          <!-- Grid & Compact Mode Layout -->
          <div
            role="button"
            tabindex="0"
            :aria-label="item.title || t('common.label.image')"
            :aria-pressed="isSelectionMode ? selectedMediaIds.has(item.id) : undefined"
            class="relative overflow-hidden cursor-pointer rounded-xl h-full flex flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            :class="[
              selectedMediaIds.has(item.id)
                ? 'bg-primary/10 border border-transparent'
                : 'bg-secondary/5 border border-transparent hover:border-secondary/30',
              viewMode === 'compact' ? 'p-0.5' : 'p-2'
            ]"
            @click="
              isSelectionMode
                ? toggleSelection(item)
                : item.status === 'COMPLETED'
                  ? ((isLightboxOpen = true), (lightboxIndex = index))
                  : null
            "
            @keydown.enter.self.prevent="
              isSelectionMode
                ? toggleSelection(item)
                : item.status === 'COMPLETED'
                  ? ((isLightboxOpen = true), (lightboxIndex = index))
                  : null
            "
            @keydown.space.self.prevent="
              isSelectionMode
                ? toggleSelection(item)
                : item.status === 'COMPLETED'
                  ? ((isLightboxOpen = true), (lightboxIndex = index))
                  : null
            "
          >
            <MediaCard
              :image-url="resolveUrl(item.thumbnail_path || item.main_path)"
              :image-id="item.id"
              :display-name="item.title || t('common.label.image')"
              :status="item.status"
              :selected="selectedMediaIds.has(item.id)"
              :selectable="isSelectionMode && item.status === 'COMPLETED'"
              :show-overlay="!isSelectionMode && viewMode !== 'compact'"
              :interactive="false"
              class="w-full flex-1 !rounded-none !border-0 !shadow-none bg-transparent"
            >
              <template #actions>
                <MediaActionBar
                  :image-url="item.status === 'COMPLETED' ? resolveUrl(item.main_path) : null"
                  :filename="item.title"
                  show-info
                  :show-delete="canDelete"
                  :disable-delete="item.usage_count > 0"
                  @info="openInfoModal(item)"
                  @delete="deleteMedia(item.id, item.usage_count)"
                />
              </template>

              <template #footer v-if="viewMode !== 'compact'">
                <div class="flex flex-wrap gap-1 justify-center px-1 max-h-[50px] overflow-hidden">
                  <span
                    v-for="tag in formatTags(item.tags).slice(0, 4)"
                    :key="tag"
                    class="border border-primary text-primary rounded-full px-2 py-0.5 text-[10px] font-semibold flex items-center justify-center h-5"
                  >
                    {{ tag }}
                  </span>
                  <span v-if="formatTags(item.tags).length > 4" class="text-[10px] opacity-70">...</span>
                </div>
              </template>

              <template #badges>
                <div class="absolute bottom-2 left-2 z-50">
                  <button
                    type="button"
                    data-testid="media-usage-badge"
                    @mouseenter="!isMobile && handleTooltipOpen($event, item)"
                    @mouseleave="!isMobile && handleTooltipClose()"
                    @click.stop="handleTooltipToggle($event, item)"
                    class="badge text-xs shadow-sm bg-background/80 px-2 py-1 rounded-lg border border-secondary font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                    :class="[
                      item.usage_count > 0
                        ? 'bg-primary/90 text-on-primary hover:bg-primary cursor-pointer'
                        : 'text-text hover:bg-secondary cursor-default'
                    ]"
                  >
                    {{ item.usage_count }} Produk
                  </button>
                </div>
              </template>
            </MediaCard>
          </div>
        </template>
      </div>
    </div>

    <!-- Usage Popover (Desktop Hover + Mobile Tap) -->
    <DetailPopover
      data-testid="media-usage-popover"
      :show="isUsageTooltipVisible"
      :reference-el="usageTooltipTarget"
      placement="top"
      :show-arrow="true"
      :interactive="isMobile"
      @close="handleTooltipClose"
    >
      <template v-if="hoveredMediaItem?.linked_products">
        <ul class="list-disc list-inside text-xs space-y-1">
          <li
            v-for="prodName in hoveredMediaItem.linked_products.split('||').slice(0, 7)"
            :key="prodName"
            class="whitespace-normal break-words leading-tight"
          >
            {{ prodName }}
          </li>
        </ul>
        <div
          v-if="hoveredMediaItem.linked_products.split('||').length > 7"
          class="text-[10px] text-text/60 italic mt-2 pt-1 border-t border-secondary/30 text-center"
        >
          {{ t('media.more_products', { count: hoveredMediaItem.linked_products.split('||').length - 7 }) }}
        </div>
      </template>
      <p v-else class="text-xs">{{ t('common.status.loading') }}</p>
    </DetailPopover>

    <!-- Loading State -->
    <div v-if="isLoading" class="flex justify-center py-10">
      <span class="loading loading-spinner text-primary"></span>
    </div>

    <!-- Empty State -->
    <div
      v-if="!isLoading && mediaList.length === 0"
      class="text-center py-12 bg-secondary/10 rounded-xl border border-border border-dashed"
    >
      <div class="w-16 h-16 bg-secondary/25 shadow-inner rounded-full flex items-center justify-center mx-auto mb-4">
        <font-awesome-icon icon="fa-solid fa-images" class="text-2xl text-muted" />
      </div>
      <h3 class="text-lg font-bold text-text">{{ t('media.empty_assets') }}</h3>
      <p class="text-muted text-sm mt-1 max-w-sm mx-auto">
        {{ t('media.empty_assets_hint') }}
      </p>
    </div>

      <!-- Pagination -->
      <template v-if="pagination.totalPages > 1" #footer>
        <BasePagination
          :pagination="pagination"
          :show-limit-picker="true"
          :docked="true"
          @changePage="p => fetchMedia(p)"
          @update:limit="changePageSize"
        />
      </template>
    </SurfaceCard>

    <ImageCropperModal
      v-if="currentEditIndex !== -1 && currentEditFile"
      :show="isCropperOpen"
      :file="currentEditFile"
      @close="((isCropperOpen = false), (currentEditIndex = -1), (currentEditFile = null))"
      @save="handleCroppedSave"
    />
  </PageContainer>

  <!-- Bulk Upload Modal -->

  <Teleport to="body">
    <BaseModal
      :show="isBulkModalOpen"
      @close="closeBulkModal"
      maxWidth="max-w-4xl"
      height="h-[calc(80vh-100px)]"
      class="h-full"
    >
      <template #title>
        <div class="flex items-center justify-between w-full pr-4">
          <span class="font-bold text-xl font-display text-text">{{
            t('media.upload_assets_title', { count: selectedFiles.length })
          }}</span>
          <BaseButton
            size="xs"
            variant="soft"
            tone="primary"
            icon="fa-solid fa-crop-simple"
            class="ml-4"
            :loading="autoCropAllProcessing"
            :disabled="isUploading"
            :title="t('media.auto_crop_all_tooltip')"
            @click="autoCropAll"
          >
            <span class="hidden sm:inline">{{ t('media.auto_crop_all') }}</span>
          </BaseButton>
        </div>
      </template>

      <div
        class="mb-4 max-h-64 overflow-y-auto bg-secondary/10 rounded-lg p-3 border border-secondary custom-scrollbar"
      >
        <div class="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3">
          <div
            v-for="(file, index) in selectedFiles"
            :key="index"
            class="relative aspect-square rounded-lg overflow-hidden border border-secondary group bg-background shadow-sm"
          >
            <img :src="filePreviews[index]" class="w-full h-full object-cover" />

            <!-- Hover Overlay -->
            <div
              v-if="!isUploading"
              class="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-2 backdrop-blur-[2px]"
            >
              <BaseIconButton
                size="xs"
                shape="pill"
                variant="solid"
                tone="primary"
                icon="fa-solid fa-crop-simple"
                :aria-label="t('core.media.cropper_title')"
                :title="t('core.media.cropper_title')"
                @click="openCropper(index)"
              />
              <BaseIconButton
                size="xs"
                shape="pill"
                variant="solid"
                tone="danger"
                icon="fa-solid fa-trash-can"
                :aria-label="t('common.btn.delete')"
                :title="t('common.btn.delete')"
                @click="removeSelectedFile(index)"
              />
            </div>

            <!-- Size indicator -->
            <div class="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-1">
              <p class="text-[10px] text-white text-center truncate px-1">{{ (file.size / 1024).toFixed(0) }} KB</p>
            </div>
          </div>
        </div>
      </div>

      <!-- Per-File Title Editing -->
      <div class="mb-4">
        <label class="block text-xs font-bold text-text/70 mb-2">
          <font-awesome-icon icon="fa-solid fa-pen" class="mr-1" />
          {{ t('media.file_names_label') }} ({{ selectedFiles.length }})
        </label>
        <div class="max-h-40 overflow-y-auto space-y-2 custom-scrollbar">
          <div
            v-for="(file, index) in selectedFiles"
            :key="index"
            class="flex items-center gap-2 bg-secondary/10 rounded-lg p-1.5 border border-secondary/20"
          >
            <img :src="filePreviews[index]" class="w-8 h-8 rounded object-cover shrink-0 border border-secondary/30" />
            <input
              type="text"
              v-model="fileTitles[index]"
              :disabled="isUploading"
              class="flex-1 bg-surface border border-border rounded px-2 py-1 text-xs text-text focus:border-primary/50 focus:ring-1 focus:ring-primary/50 outline-none disabled:opacity-60"
              :placeholder="file.name"
            />
          </div>
        </div>
      </div>

      <!-- Tautan Produk Otomatis (Autocomplete) -->
      <div class="form-control mb-4">
        <label class="label"
          ><span class="label-text text-text font-semibold">{{ t('core.media.link_product_title') }}</span></label
        >

        <!-- Selected Products Pills -->
        <div v-if="bulkSelectedProducts.length > 0" class="flex flex-wrap gap-2 mb-2">
          <div
            v-for="prod in bulkSelectedProducts"
            :key="prod.id"
            class="badge bg-primary/10 text-primary border-primary rounded-md gap-1 py-1 px-2"
          >
            <span class="max-w-[150px] truncate text-xs font-bold">{{ prod.sku }}</span>
            <button
              type="button"
              :aria-label="t('common.btn.remove')"
              @click="removeBulkProduct(prod.id)"
              :disabled="isUploading"
              class="text-primary hover:text-danger ml-1 rounded transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:opacity-50"
            >
              <font-awesome-icon icon="fa-solid fa-times" />
            </button>
          </div>
        </div>

        <!-- Search Input -->
        <div class="relative">
          <input
            type="text"
            v-model="bulkProductSearchQuery"
            :disabled="isUploading"
            class="input input-bordered border border-border bg-surface rounded-md px-2 py-1 text-text w-full disabled:opacity-60"
            :placeholder="t('core.media.link_search_placeholder')"
          />
          <font-awesome-icon
            v-if="isBulkProductSearching"
            icon="fa-solid fa-spinner"
            spin
            class="absolute right-3 top-1/2 -translate-y-1/2 text-primary"
          />
          <font-awesome-icon
            v-else
            icon="fa-solid fa-search"
            class="absolute right-3 top-1/2 -translate-y-1/2 text-text/40"
          />

          <!-- Autocomplete Dropdown -->
          <div
            v-if="bulkProductSearchResults.length > 0 && bulkProductSearchQuery.length >= 2"
            class="absolute top-full left-0 w-full mt-1 bg-background border border-secondary rounded-lg shadow-2xl z-[60] max-h-[250px] overflow-y-auto custom-scrollbar"
          >
            <button
              v-for="prod in bulkProductSearchResults"
              :key="prod.id"
              type="button"
              @click="selectBulkProduct(prod)"
              class="w-full text-left p-3 hover:bg-primary/10 focus-visible:outline-none focus-visible:bg-primary/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50 border-b border-secondary/20 last:border-b-0 flex flex-col transition-colors cursor-pointer"
            >
              <div class="flex justify-between items-center w-full mb-1">
                <span class="font-bold text-sm text-text">{{ prod.sku }}</span>
                <span
                  v-if="prod.is_active === 0"
                  class="text-[10px] bg-danger/10 text-danger px-2 py-0.5 rounded font-bold"
                >
                  {{ t('common.status.archived') }}
                </span>
              </div>
              <span class="text-xs text-text/80">{{ prod.name }}</span>
            </button>
          </div>

          <div
            v-if="
              !isBulkProductSearching && bulkProductSearchQuery.length >= 2 && bulkProductSearchResults.length === 0
            "
            class="absolute top-full left-0 w-full mt-1 bg-background border border-secondary p-3 text-center text-xs text-text/60 rounded-lg shadow-xl z-[60]"
          >
            {{ t('core.media.link_no_match') }}
          </div>
        </div>
      </div>

      <div class="form-control mb-4">
        <label class="label"
          ><span class="label-text text-text">{{ t('core.media.global_tags') }}</span></label
        >
        <input
          type="text"
          v-model="bulkTagsStr"
          :disabled="isUploading"
          class="input input-bordered border border-border bg-surface rounded-md px-2 py-1 text-text w-full disabled:opacity-60"
          :placeholder="t('core.media.tag_input_placeholder')"
        />
        <label class="label">
          <span class="label-text-alt text-text/60">{{ t('media.global_tags_hint') }}</span>
        </label>
      </div>

      <template #footer>
        <div class="flex w-full items-center justify-end gap-3">
          <div v-if="isUploading" class="flex-1 mr-auto min-w-0">
            <div class="text-xs font-medium text-primary flex items-center mb-1 truncate">
              <font-awesome-icon icon="fa-solid fa-spinner" spin class="mr-2 shrink-0" />
              <span class="truncate">{{ uploadProgress || t('common.status.preparing') }}</span>
            </div>
            <div class="w-full h-1.5 bg-background/60 rounded-full overflow-hidden border border-primary/20">
              <div
                class="h-full bg-primary transition-all duration-200"
                :style="{ width: `${uploadPercent}%` }"
              ></div>
            </div>
          </div>
          <BaseButton variant="soft" tone="neutral" :disabled="isUploading" @click="closeBulkModal">
            {{ t('common.btn.cancel') }}
          </BaseButton>
          <BaseButton
            variant="solid"
            tone="primary"
            icon="fa-solid fa-cloud-upload-alt"
            :loading="isUploading"
            @click="executeBulkUpload"
          >
            {{ t('common.btn.apply') }}
          </BaseButton>
        </div>
      </template>
    </BaseModal>
  </Teleport>

  <MediaInfoModal
    :show="isInfoModalOpen"
    :mediaId="infoMediaId"
    @close="isInfoModalOpen = false"
    @refresh="fetchMedia(pagination.page, true)"
  />

  <MediaLightbox
    :show="isLightboxOpen"
    :images="mediaList"
    :initialIndex="lightboxIndex"
    @close="isLightboxOpen = false"
  />

  <LinkProductModal
    :show="isLinkProductModalOpen"
    :selectedMediaIds="Array.from(selectedMediaIds)"
    @close="isLinkProductModalOpen = false"
    @linked="(fetchMedia(pagination.page, true), toggleSelectionMode())"
  />

  <BulkLinkMediaModal
    :show="isBulkLinkMediaModalOpen"
    @close="isBulkLinkMediaModalOpen = false"
    @uploaded="fetchMedia(pagination.page, true)"
  />

  <BulkEditTagsModal
    :show="isBulkEditTagsModalOpen"
    :selectedMediaIds="Array.from(selectedMediaIds)"
    @close="isBulkEditTagsModalOpen = false"
    @updated="(fetchMedia(pagination.page, true), toggleSelectionMode())"
  />

  <ImageCropperModal
    :show="isCropperOpen"
    :file="currentEditFile"
    @close="isCropperOpen = false"
    @save="handleCroppedSave"
  />
</template>

<style scoped>
@keyframes fadeInUp {
  from {
    opacity: 0;
    transform: translate(-50%, 20px);
  }

  to {
    opacity: 1;
    transform: translate(-50%, 0);
  }
}

.animate-fade-in-up {
  animation: fadeInUp 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards;
}
</style>
