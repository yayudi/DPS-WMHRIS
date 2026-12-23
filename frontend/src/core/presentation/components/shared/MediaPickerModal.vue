<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import debounce from 'lodash/debounce'
import { isCueOpen } from '@/core/presentation/composables/useCue'
import { useToast } from '@/core/presentation/composables/useToast'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import { mediaApi } from '@/modules/media/infrastructure/media.api'
import { isRequestCanceled } from '@/core/infrastructure/http.client'
import { uploadMediaToR2, formatSkippedDuplicatesMessage } from '@/modules/media/application/utils/mediaUploader'
import { resolveUrl } from '@/modules/media/presentation/composables/useImageUrl'
import { useImageActions } from '@/modules/media/presentation/composables/useImageActions'
import MediaCard from '@/core/presentation/components/common/MediaCard.vue'
import MediaLightbox, { type MediaLightboxItem } from '@/core/presentation/components/common/MediaLightbox.vue'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import SearchInput from '@/core/presentation/components/ui/SearchInput.vue'
import BaseContextMenu, { type ContextMenuOption } from '@/core/presentation/components/ui/BaseContextMenu.vue'
import { useContextMenu } from '@/core/presentation/composables/useContextMenu'
import {
  isGenericTitle,
  stripExtension,
  createImagePreview,
  revokeImagePreview,
  validateMediaImageFiles,
  formatMediaValidationWarning,
  formatAutoCompressNotice
} from '@/modules/media/application/utils/mediaUtils'

interface PickerMediaRecord {
  id: number
  title?: string | null
  main_path?: string | null
  thumbnail_path?: string | null
  status?: string | null
  width?: number | null
  height?: number | null
  size_bytes?: number | null
}

interface QueuedPickerFile extends File {
  preview?: string
}

type MediaPickerMenuTarget =
  | { kind: 'gallery'; image: PickerMediaRecord; index: number }
  | { kind: 'queued'; file: QueuedPickerFile; index: number }

const props = withDefaults(
  defineProps<{
    show?: boolean
    defaultTags?: string[]
  }>(),
  {
    show: false,
    defaultTags: () => []
  }
)

const emit = defineEmits<{
  close: []
  select: [image: PickerMediaRecord]
}>()

const { toast } = useToast()
const { t } = useI18n()
const authStore = useAuthStore()
const { copyLinkToClipboard, copyImageToClipboard, downloadImage } = useImageActions()

const loading = ref(false)
const uploadPercent = ref(0)
const fetching = ref(false)
const selectedImages = ref<QueuedPickerFile[]>([])
const existingImages = ref<PickerMediaRecord[]>([])
const searchQuery = ref('')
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
let fetchAbortController: AbortController | null = null
const fileTitles = ref<string[]>([])
const isLightboxOpen = ref(false)
const lightboxIndex = ref(0)
const queuedTitleInputs = new Map<number, HTMLInputElement>()

const { contextMenu, openContextMenu, closeContextMenu } = useContextMenu<MediaPickerMenuTarget>()

const setQueuedTitleInputRef = (index: number, el: unknown): void => {
  if (el instanceof HTMLInputElement) {
    queuedTitleInputs.set(index, el)
  } else {
    queuedTitleInputs.delete(index)
  }
}

const canUpload = computed<boolean>(() => authStore.isAuthenticated)
const getImageUrl = resolveUrl

const lightboxImages = computed<MediaLightboxItem[]>(() =>
  existingImages.value.map(img => ({
    main_path: img.main_path || img.thumbnail_path,
    thumbnail_path: img.thumbnail_path || img.main_path,
    title: img.title || t('common.label.image'),
    width: img.width,
    height: img.height,
    size_bytes: img.size_bytes
  }))
)

const fetchImages = async (): Promise<void> => {
  if (fetchAbortController) {
    fetchAbortController.abort()
  }
  const controller = new AbortController()
  fetchAbortController = controller

  fetching.value = true
  try {
    const data = await mediaApi.getMedia(
      {
        page: 1,
        limit: 100, // Fetch up to 100 recent assets for the picker
        search: searchQuery.value,
        searchBy: searchBy.value
      },
      { signal: controller.signal }
    )
    if (controller.signal.aborted) return
    const list = (Array.isArray(data) ? data : data?.data || []) as PickerMediaRecord[]
    existingImages.value = list
    if (contextMenu.value.visible && contextMenu.value.row?.kind === 'gallery') {
      const targetId = contextMenu.value.row.image.id
      if (!existingImages.value.some(img => img.id === targetId)) {
        closeContextMenu()
      }
    }
  } catch (error) {
    if (isRequestCanceled(error) || controller.signal.aborted) return
    console.error('Fetch Media Error:', error)
  } finally {
    if (fetchAbortController === controller) {
      fetchAbortController = null
      fetching.value = false
    }
  }
}

const debouncedFetch = debounce(fetchImages, 500)

watch(searchQuery, () => {
  if (!props.show) return
  void debouncedFetch()
})

watch(searchBy, () => {
  if (!props.show || !searchQuery.value.trim()) return
  debouncedFetch.cancel()
  void fetchImages()
})

const clearSelectedImages = (): void => {
  if (contextMenu.value.row?.kind === 'queued') {
    closeContextMenu()
  }
  selectedImages.value.forEach(file => revokeImagePreview(file?.preview))
  selectedImages.value = []
  fileTitles.value = []
  queuedTitleInputs.clear()
}

const queueSelectedFiles = (rawFiles: Iterable<File> | ArrayLike<File>): void => {
  const validation = validateMediaImageFiles(rawFiles)
  const warning = formatMediaValidationWarning(validation)
  if (warning) {
    toast(warning, 'warning')
  }
  const autoCompressNotice = formatAutoCompressNotice(validation.autoCompressFiles)
  if (autoCompressNotice) {
    toast(autoCompressNotice, 'info')
  }
  if (validation.validFiles.length === 0) return

  validation.validFiles.forEach(rawFile => {
    const file: QueuedPickerFile = rawFile
    file.preview = createImagePreview(file)
    selectedImages.value.push(file)
    fileTitles.value.push(stripExtension(file.name))
  })
}

watch(
  () => props.show,
  val => {
    debouncedFetch.cancel()
    if (fetchAbortController) {
      fetchAbortController.abort()
      fetchAbortController = null
    }
    closeContextMenu()
    isLightboxOpen.value = false
    clearSelectedImages()
    if (val) {
      loading.value = false
      existingImages.value = []
      searchQuery.value = ''
      searchBy.value = 'media'
      void fetchImages()
    }
  }
)

function handleImageUpload(event: Event): void {
  const input = event.target as HTMLInputElement | null
  const files = input?.files
  if (!files || files.length === 0) return

  queueSelectedFiles(files)
  if (input) input.value = ''
}

function removeSelectedImage(index: number): void {
  if (contextMenu.value.row?.kind === 'queued') {
    closeContextMenu()
  }
  revokeImagePreview(selectedImages.value[index]?.preview)
  selectedImages.value.splice(index, 1)
  fileTitles.value.splice(index, 1)
}

const handlePaste = (event: ClipboardEvent): void => {
  if (!props.show || loading.value || isLightboxOpen.value || isCueOpen()) return
  const target = event.target as HTMLElement | null
  if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return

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
    queueSelectedFiles(pastedFiles)
  }
}

onMounted(() => {
  window.addEventListener('paste', handlePaste)
})

onUnmounted(() => {
  window.removeEventListener('paste', handlePaste)
  debouncedFetch.cancel()
  if (fetchAbortController) {
    fetchAbortController.abort()
    fetchAbortController = null
  }
  clearSelectedImages()
})

async function saveNewImages(): Promise<void> {
  if (selectedImages.value.length === 0) return

  const invalidIndex = fileTitles.value.findIndex(title => isGenericTitle(title))
  if (invalidIndex !== -1) {
    toast(t('core.media.rename_generic_prompt', { filename: fileTitles.value[invalidIndex] }), 'warning')
    return
  }

  loading.value = true
  uploadPercent.value = 0
  try {
    const data = await uploadMediaToR2(
      selectedImages.value,
      fileTitles.value,
      props.defaultTags.length > 0 ? props.defaultTags : [],
      [],
      {
        t,
        onProgress: progress => {
          uploadPercent.value = progress
        },
        onDuplicatesSkipped: dups => {
          toast(formatSkippedDuplicatesMessage(dups, t), 'warning')
        }
      }
    )

    if (Array.isArray(data) && data.length > 0) {
      toast(t('media.upload_success_count', { count: data.length }), 'success')
      clearSelectedImages()

      // Refresh list immediately (no need for worker delay)
      await fetchImages()
    }
  } catch (error) {
    console.error(error)
    const err = error as { message?: string; response?: { data?: { error_code?: string; message?: string } } }
    const errData = err.response?.data
    if (errData?.error_code === 'DUPLICATE_MEDIA') {
      toast(t('core.media.duplicate_warning', { message: errData.message ?? '' }), 'warning')
    } else if (!errData || typeof errData !== 'object') {
      toast(err.message || t('media.upload_partial_failed'), 'error')
    }
  } finally {
    loading.value = false
    uploadPercent.value = 0
  }
}

const selectImage = (img: PickerMediaRecord): void => {
  closeContextMenu()
  emit('select', img)
  emit('close')
}

const openGalleryContextMenu = (event: MouseEvent, image: PickerMediaRecord, index: number): void => {
  openContextMenu(event, { kind: 'gallery', image, index })
}

const openQueuedContextMenu = (event: MouseEvent, file: QueuedPickerFile, index: number): void => {
  openContextMenu(event, { kind: 'queued', file, index })
}

const buildGalleryOptions = (image: PickerMediaRecord): ContextMenuOption[] => {
  const options: ContextMenuOption[] = [
    {
      label: t('core.media.select_media'),
      action: 'select',
      icon: 'fa-solid fa-check',
      disabled: loading.value
    },
    {
      label: t('core.media.preview_image'),
      action: 'preview',
      icon: 'fa-solid fa-expand'
    }
  ]

  const imageUrl = getImageUrl(image.main_path || image.thumbnail_path)
  if (imageUrl) {
    options.push({ divider: true })
    options.push({ label: t('core.media.copy_link'), action: 'copy_link', icon: 'fa-solid fa-link' })
    options.push({ label: t('core.media.copy_image'), action: 'copy_image', icon: 'fa-solid fa-copy' })
    options.push({ label: t('core.media.download_image'), action: 'download', icon: 'fa-solid fa-download' })
  }

  return options
}

const buildQueuedOptions = (): ContextMenuOption[] => [
  {
    label: t('media.edit_title'),
    action: 'rename',
    icon: 'fa-solid fa-pen',
    disabled: loading.value
  },
  { divider: true },
  {
    label: t('core.media.cancel_upload'),
    action: 'remove',
    icon: 'fa-solid fa-times',
    danger: true,
    disabled: loading.value
  }
]

const contextMenuOptions = computed<ContextMenuOption[]>(() => {
  const target = contextMenu.value.row
  if (!target) return []
  return target.kind === 'gallery' ? buildGalleryOptions(target.image) : buildQueuedOptions()
})

const contextMenuTitle = computed<string>(() => {
  const target = contextMenu.value.row
  if (!target) return ''
  if (target.kind === 'gallery') {
    return target.image.title || t('common.label.image')
  }
  return fileTitles.value[target.index]?.trim() || target.file.name
})

const contextMenuSubtitle = computed<string>(() => {
  const target = contextMenu.value.row
  if (!target) return ''
  if (target.kind === 'gallery') {
    return target.image.status === 'PENDING'
      ? t('core.media.status_process')
      : t('core.media.select_from_gallery')
  }
  return `${(target.file.size / 1024).toFixed(1)} KB`
})

const contextMenuHeaderThumb = computed<string | undefined>(() => {
  const target = contextMenu.value.row
  if (!target) return undefined
  if (target.kind === 'gallery') {
    return getImageUrl(target.image.thumbnail_path || target.image.main_path) ?? undefined
  }
  return target.file.preview
})

const handleContextMenuAction = (action: string | undefined): void => {
  const target = contextMenu.value.row
  if (!target || !action) return

  if (target.kind === 'gallery') {
    const imageUrl = getImageUrl(target.image.main_path || target.image.thumbnail_path)
    switch (action) {
      case 'select':
        selectImage(target.image)
        break
      case 'preview':
        lightboxIndex.value = target.index
        isLightboxOpen.value = true
        break
      case 'copy_link':
        if (imageUrl) void copyLinkToClipboard(imageUrl)
        break
      case 'copy_image':
        if (imageUrl) void copyImageToClipboard(imageUrl)
        break
      case 'download':
        if (imageUrl) void downloadImage(imageUrl, target.image.title || undefined)
        break
    }
    return
  }

  switch (action) {
    case 'rename': {
      const input = queuedTitleInputs.get(target.index)
      input?.focus({ preventScroll: true })
      input?.select()
      break
    }
    case 'remove':
      removeSelectedImage(target.index)
      break
  }
}
</script>

<template>
  <BaseModal :show="show" @close="$emit('close')" maxWidth="max-w-4xl">
    <template #title>
      <div class="-mt-1">
        <h3 class="font-bold text-lg text-text">{{ t('core.media.select_media') }}</h3>
        <p class="text-xs text-text/60 font-mono font-normal mt-1">{{ t('core.media.gallery_subtitle') }}</p>
      </div>
    </template>

    <div class="flex flex-col gap-6 min-h-[65vh] pb-2">
      <!-- Search Bar -->
      <div class="sticky top-0 bg-background/90 backdrop-blur-sm z-10 border-b border-secondary/20 pb-2">
        <div class="py-1">
          <SearchInput
            v-model="searchQuery"
            v-model:search-by="searchBy"
            :search-by-options="searchByOptions"
            :placeholder="searchPlaceholder"
          />
        </div>
        <p data-testid="media-picker-hint" class="px-1 pt-1 text-[11px] text-text/60 flex items-center gap-1.5">
          <font-awesome-icon icon="fa-solid fa-info-circle" class="text-primary shrink-0" aria-hidden="true" />
          <span>{{ t('core.media.picker_reuse_hint') }}</span>
        </p>
      </div>

      <div
        v-if="fetching && existingImages.length === 0"
        class="flex flex-col items-center justify-center py-12 text-text/40"
      >
        <font-awesome-icon icon="fa-solid fa-spinner" class="animate-spin text-3xl mb-3" />
        <span class="text-sm">{{ t('core.media.loading_gallery') }}</span>
      </div>

      <div v-else class="flex flex-col gap-8">
        <div v-if="canUpload" class="border-t border-secondary/10 pb-6">
          <div class="flex justify-between items-center mb-3">
            <h4 class="font-bold text-text/80 text-sm uppercase tracking-wide">{{ t('core.media.upload_new') }}</h4>
          </div>
          <div class="flex flex-col gap-4">
            <label
              class="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-primary/30 rounded-xl cursor-pointer bg-primary/5 hover:bg-primary/10 transition-colors group"
            >
              <div
                class="flex flex-col items-center justify-center pt-5 pb-6 text-primary group-hover:scale-105 transition-transform"
              >
                <font-awesome-icon icon="fa-solid fa-cloud-arrow-up" class="text-3xl mb-2" />
                <p class="text-sm font-bold">{{ t('core.media.click_to_select') }}</p>
                <p class="text-xs opacity-70">
                  {{ t('core.media.upload_hint') }}
                </p>
              </div>
              <input
                type="file"
                @change="handleImageUpload"
                accept="image/*"
                class="hidden"
                multiple
                :disabled="loading"
              />
            </label>
            <div v-if="selectedImages.length > 0" class="flex flex-col gap-3 animate-slide-up">
              <!-- File Item List with Title Edit -->
              <div class="flex flex-col gap-2">
                <div
                  v-for="(file, idx) in selectedImages"
                  :key="idx"
                  data-testid="picker-queued-row"
                  @contextmenu.prevent.stop="openQueuedContextMenu($event, file, idx)"
                  class="flex flex-col md:flex-row gap-3 items-start md:items-center p-3 bg-secondary/5 rounded-lg border border-secondary/20 hover:border-primary/30 transition-colors"
                >
                  <div class="flex items-center gap-3 w-full md:w-auto shrink-0">
                    <div
                      class="relative w-16 h-16 rounded overflow-hidden bg-background border border-secondary/10 group"
                    >
                      <img :src="file.preview" class="w-full h-full object-cover" />
                    </div>
                    <div class="flex flex-col flex-1 min-w-0">
                      <span class="text-xs font-bold text-text truncate" :title="file.name">{{ file.name }}</span>
                      <span class="text-[10px] text-text/50">{{ (file.size / 1024).toFixed(1) }} KB</span>
                    </div>
                  </div>

                  <div class="flex items-center gap-2 w-full md:w-auto md:flex-1 mt-2 md:mt-0">
                    <div class="flex-1 relative">
                      <font-awesome-icon
                        icon="fa-solid fa-pen"
                        class="absolute left-3 top-1/2 -translate-y-1/2 text-text/30 text-xs"
                      />
                      <input
                        type="text"
                        :ref="el => setQueuedTitleInputRef(idx, el)"
                        v-model="fileTitles[idx]"
                        class="w-full bg-background border border-secondary/20 rounded pl-8 pr-3 py-1.5 text-xs text-text focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                        :placeholder="t('core.media.edit_title_placeholder')"
                      />
                    </div>
                    <button
                      type="button"
                      data-testid="picker-queued-menu-trigger"
                      @click.stop.prevent="openQueuedContextMenu($event, file, idx)"
                      class="shrink-0 w-8 h-8 rounded-full bg-secondary/15 text-text/60 flex items-center justify-center hover:bg-primary/15 hover:text-primary transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                      :title="t('common.table.advanced_options')"
                      :aria-label="t('common.table.advanced_options')"
                    >
                      <font-awesome-icon icon="fa-solid fa-ellipsis-vertical" class="text-xs" />
                    </button>
                    <button
                      type="button"
                      @click.prevent="removeSelectedImage(idx)"
                      class="shrink-0 w-8 h-8 rounded-full bg-danger/10 text-danger flex items-center justify-center hover:bg-danger hover:text-on-danger transition-colors"
                      :title="t('core.media.cancel_upload')"
                    >
                      <font-awesome-icon icon="fa-solid fa-times" />
                    </button>
                  </div>
                </div>
              </div>

              <div class="flex justify-end gap-3 mt-4 border-t border-secondary/10 pt-4">
                <button
                  type="button"
                  @click="clearSelectedImages"
                  :disabled="loading"
                  class="px-4 py-2 text-text/60 font-bold hover:bg-secondary/10 rounded-lg text-sm transition-colors disabled:opacity-50"
                >
                  {{ t('common.btn.cancel') }}
                </button>
                <button
                  type="button"
                  @click="saveNewImages"
                  :disabled="loading"
                  class="px-6 py-2 bg-primary hover:bg-primary/90 text-on-primary font-bold rounded-lg shadow-lg flex items-center gap-2 transition-all active:scale-95"
                >
                  <template v-if="loading">
                    <font-awesome-icon icon="fa-solid fa-spinner" class="animate-spin" />
                    <span v-if="uploadPercent > 0">{{ uploadPercent }}%</span>
                  </template>
                  <span v-else>{{ t('core.media.save_with_count', { count: selectedImages.length }) }}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
        <div>
          <div class="flex items-center justify-between mb-3">
            <h4 class="font-bold text-text/80 text-sm uppercase tracking-wide">{{ t('core.media.select_from_gallery') }}</h4>
            <span class="text-xs text-text/50">{{ t('core.media.images_count', { count: existingImages.length }) }}</span>
          </div>

          <div
            v-if="existingImages.length === 0"
            class="p-8 border-2 border-dashed border-secondary/20 rounded-xl flex flex-col items-center text-text/30 bg-secondary/5"
          >
            <font-awesome-icon icon="fa-solid fa-images" class="text-4xl mb-2" />
            <span class="text-sm font-medium">{{ t('core.media.no_search_result') }}</span>
          </div>

          <div v-else class="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
            <MediaCard
              v-for="(img, index) in existingImages"
              :key="img.id"
              :image-url="getImageUrl(img.thumbnail_path || img.main_path)"
              :image-id="img.id"
              :display-name="img.title || t('common.label.image')"
              @click="selectImage(img)"
              @contextmenu.prevent.stop="openGalleryContextMenu($event, img, index)"
              class="cursor-pointer hover:ring-2 hover:ring-primary transition-all"
            >
              <template #badges>
                <div
                  v-if="img.status === 'PENDING'"
                  class="absolute top-2 left-2 bg-warning text-text text-[10px] font-bold px-2 py-0.5 rounded shadow-sm z-10 flex items-center gap-1"
                >
                  <font-awesome-icon icon="fa-solid fa-spinner" spin /> {{ t('core.media.status_process') }}
                </div>
                <button
                  type="button"
                  data-testid="picker-gallery-menu-trigger"
                  @click.stop="openGalleryContextMenu($event, img, index)"
                  class="absolute top-2 right-2 z-20 w-8 h-8 sm:w-7 sm:h-7 rounded-full bg-background/85 backdrop-blur-sm border border-secondary/30 text-text/70 hover:text-primary hover:bg-background flex items-center justify-center shadow-sm transition-opacity opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  :title="t('common.table.advanced_options')"
                  :aria-label="t('common.table.advanced_options')"
                >
                  <font-awesome-icon icon="fa-solid fa-ellipsis-vertical" class="text-xs" />
                </button>
              </template>
            </MediaCard>
          </div>
        </div>
      </div>
    </div>

    <BaseContextMenu
      :visible="contextMenu.visible"
      :x="contextMenu.x"
      :y="contextMenu.y"
      boundary="modal"
      :title="contextMenuTitle"
      :options="contextMenuOptions"
      @close="closeContextMenu"
      @action="handleContextMenuAction"
    >
      <template #header>
        <div v-if="contextMenu.row" data-testid="media-picker-menu-header" class="flex items-center gap-2.5 min-w-0">
          <img
            v-if="contextMenuHeaderThumb"
            :src="contextMenuHeaderThumb"
            :alt="contextMenuTitle"
            class="w-9 h-9 rounded-md object-cover border border-secondary/20 shrink-0 bg-secondary/10"
          />
          <div
            v-else
            class="w-9 h-9 rounded-md border border-secondary/20 bg-secondary/10 flex items-center justify-center text-text/40 shrink-0"
          >
            <font-awesome-icon icon="fa-solid fa-image" class="text-sm" />
          </div>
          <div class="flex flex-col min-w-0 flex-1">
            <span class="text-xs font-bold text-text truncate">{{ contextMenuTitle }}</span>
            <span class="text-[10px] text-text/50 truncate">{{ contextMenuSubtitle }}</span>
          </div>
        </div>
      </template>
    </BaseContextMenu>
  </BaseModal>

  <MediaLightbox
    :show="isLightboxOpen"
    :images="lightboxImages"
    :initialIndex="lightboxIndex"
    @close="isLightboxOpen = false"
  />
</template>

<style scoped>
.animate-slide-up {
  animation: slideUp 0.3s ease-out forwards;
}

@keyframes slideUp {
  from {
    opacity: 0;
    transform: translateY(10px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
