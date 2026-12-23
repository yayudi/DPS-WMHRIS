<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import { cue, isCueOpen } from '@/core/presentation/composables/useCue'
import { useToast } from '@/core/presentation/composables/useToast'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useClipboard } from '@/core/presentation/composables/useClipboard'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import { uploadMediaToR2, formatSkippedDuplicatesMessage } from '@/modules/media/application/utils/mediaUploader'
import { productApi } from '@/modules/master_data/infrastructure/product.api'
import { resolveUrl } from '@/modules/media/presentation/composables/useImageUrl'
import { useImageActions } from '@/modules/media/presentation/composables/useImageActions'
import MediaCard from '@/core/presentation/components/common/MediaCard.vue'
import MediaActionBar from '@/core/presentation/components/common/MediaActionBar.vue'
import MediaLightbox, { type MediaLightboxItem } from '@/core/presentation/components/common/MediaLightbox.vue'
import { autoCropCenter } from '@/modules/media/application/utils/imageCropper'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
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
import { useFirebaseSync } from '@/core/presentation/composables/useFirebaseSync'
import MediaPickerModal from '@/core/presentation/components/shared/MediaPickerModal.vue'

const ImageCropperModal = defineAsyncComponent(
  () => import('@/modules/media/presentation/components/ImageCropperModal.vue')
)

interface ProductSummary {
  id: number
  sku?: string
  name?: string
}

interface ProductImageRecord {
  id: number
  image_path?: string | null
  main_path?: string | null
  thumbnail_path?: string | null
  title?: string | null
  is_primary?: boolean | number | null
}

interface QueuedImageFile extends File {
  preview?: string
}

type ProductImageMenuTarget =
  | { kind: 'saved'; image: ProductImageRecord; index: number }
  | { kind: 'queued'; file: QueuedImageFile; index: number }
  | { kind: 'surface' }

const props = withDefaults(
  defineProps<{
    show?: boolean
    productData?: ProductSummary | null
  }>(),
  {
    show: false,
    productData: null
  }
)

const emit = defineEmits<{
  close: []
  refresh: []
}>()

const { toast } = useToast()
const { t } = useI18n()
const { copyToClipboard } = useClipboard()
const authStore = useAuthStore()
const { copyLinkToClipboard, copyImageToClipboard, readImagesFromClipboard, downloadImage } = useImageActions()

const loading = ref(false)
const uploadPercent = ref(0)
const fetching = ref(false)
const selectedImages = ref<QueuedImageFile[]>([])
const existingImages = ref<ProductImageRecord[]>([])
const isLightboxOpen = ref(false)
const lightboxIndex = ref(0)
const isMediaPickerOpen = ref(false)

const fileTitles = ref<string[]>([])
const uploadTagsStr = ref('')
const autoCropAllProcessing = ref(false)
const isCropperOpen = ref(false)
const currentEditIndex = ref(-1)
const currentEditFile = ref<File | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)
const queuedTitleInputs = new Map<number, HTMLInputElement>()

const { contextMenu, openContextMenu, closeContextMenu } = useContextMenu<ProductImageMenuTarget>()

const setQueuedTitleInputRef = (index: number, el: unknown): void => {
  if (el instanceof HTMLInputElement) {
    queuedTitleInputs.set(index, el)
  } else {
    queuedTitleInputs.delete(index)
  }
}

const getImageUrl = resolveUrl

const handleMediaSelect = async (media: { id: number }): Promise<void> => {
  if (!props.productData?.id) return
  loading.value = true
  try {
    const res = await productApi.linkMedia(props.productData.id, {
      mediaIds: [media.id]
    })
    toast(res?.message || t('common.status.success'), 'success')
    await fetchImages()
    emit('refresh')
  } catch (error) {
    console.error(error)
    const err = error as { response?: { data?: { message?: string } } }
    const msg = err.response?.data?.message || t('media.link_error')
    toast(msg, 'error')
  } finally {
    loading.value = false
  }
}

/** Map existingImages to the shape MediaLightbox expects */
const lightboxImages = computed<MediaLightboxItem[]>(() =>
  existingImages.value.map(img => ({
    main_path: img.image_path || img.main_path,
    thumbnail_path: img.thumbnail_path || img.image_path || img.main_path,
    title: img.title || t('media.default_product_title')
  }))
)

const canUpload = computed<boolean>(() => authStore.isAuthenticated)
const canDelete = computed<boolean>(() => authStore.hasPermission('product_image.delete'))

const productTitleBase = computed<string>(() => {
  const name = props.productData?.name?.trim()
  if (name) return name
  return props.productData?.sku?.trim() || ''
})

const allocateUniqueProductTitle = (usedTitles: ReadonlySet<string>): string => {
  const base = productTitleBase.value
  if (!base) return ''
  if (!usedTitles.has(base.toLowerCase())) return base
  let suffix = 2
  while (usedTitles.has(`${base} (${suffix})`.toLowerCase())) {
    suffix++
  }
  return `${base} (${suffix})`
}

const applyProductTitleToRow = (index: number): void => {
  if (!productTitleBase.value || index < 0 || index >= fileTitles.value.length) return
  const usedTitles = new Set<string>()
  for (let i = 0; i < fileTitles.value.length; i++) {
    if (i === index) continue
    const normalized = fileTitles.value[i]?.trim().toLowerCase()
    if (normalized) usedTitles.add(normalized)
  }
  fileTitles.value[index] = allocateUniqueProductTitle(usedTitles)
}

const applyProductTitleToAll = (): void => {
  if (!productTitleBase.value || selectedImages.value.length === 0) return
  const usedTitles = new Set<string>()
  fileTitles.value = selectedImages.value.map(() => {
    const nextTitle = allocateUniqueProductTitle(usedTitles)
    if (nextTitle.trim()) {
      usedTitles.add(nextTitle.trim().toLowerCase())
    }
    return nextTitle
  })
}

async function fetchImages(): Promise<void> {
  if (!props.productData?.id) return
  fetching.value = true
  try {
    const fullData = (await productApi.fetchProductById(props.productData.id)) as {
      images?: ProductImageRecord[]
    } | null
    existingImages.value = fullData?.images ?? []
    if (contextMenu.value.visible && contextMenu.value.row?.kind === 'saved') {
      const targetId = contextMenu.value.row.image.id
      if (!existingImages.value.some(img => img.id === targetId)) {
        closeContextMenu()
      }
    }
  } catch (error) {
    console.error('Fetch Images Error:', error)
  } finally {
    fetching.value = false
  }
}

// Auto-refresh images when another session adds or deletes media
useFirebaseSync('MASTER_DATA', ['REFRESH_PRODUCTS', 'REFRESH_MEDIA'], () => {
  if (props.show) {
    void fetchImages()
  }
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

  const usedTitles = new Set<string>(fileTitles.value.map(title => title.trim().toLowerCase()).filter(Boolean))

  validation.validFiles.forEach(rawFile => {
    const file: QueuedImageFile = rawFile
    file.preview = createImagePreview(file)
    selectedImages.value.push(file)
    const rawTitle = stripExtension(file.name)
    const resolvedTitle =
      isGenericTitle(rawTitle) && productTitleBase.value ? allocateUniqueProductTitle(usedTitles) : rawTitle
    if (resolvedTitle.trim()) {
      usedTitles.add(resolvedTitle.trim().toLowerCase())
    }
    fileTitles.value.push(resolvedTitle)
  })
}

const pasteFromClipboardAction = async (): Promise<void> => {
  if (!canUpload.value || loading.value) return
  const pastedFiles = await readImagesFromClipboard()
  if (pastedFiles.length > 0) {
    queueSelectedFiles(pastedFiles)
  }
}

const handlePaste = (event: ClipboardEvent): void => {
  if (
    !props.show ||
    loading.value ||
    isMediaPickerOpen.value ||
    isCropperOpen.value ||
    isLightboxOpen.value ||
    isCueOpen()
  ) {
    return
  }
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
  clearSelectedImages()
})

watch(
  () => props.show,
  val => {
    closeContextMenu()
    clearSelectedImages()
    uploadTagsStr.value = ''
    if (val) {
      loading.value = false
      existingImages.value = []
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

const autoCropAll = async (): Promise<void> => {
  if (selectedImages.value.length === 0) return
  autoCropAllProcessing.value = true
  try {
    const prevPreviews = selectedImages.value.map(file => file?.preview)
    const newFiles = (await autoCropCenter(selectedImages.value)) as QueuedImageFile[]
    newFiles.forEach(file => {
      file.preview = createImagePreview(file)
    })
    selectedImages.value = newFiles
    prevPreviews.forEach(url => revokeImagePreview(url))
  } catch (error) {
    console.error('Auto crop failed:', error)
  } finally {
    autoCropAllProcessing.value = false
  }
}

const openCropper = (index: number): void => {
  const targetFile = selectedImages.value[index]
  if (!targetFile) return
  currentEditIndex.value = index
  currentEditFile.value = targetFile
  isCropperOpen.value = true
}

const handleCroppedSave = (newFile: File): void => {
  if (currentEditIndex.value !== -1) {
    revokeImagePreview(selectedImages.value[currentEditIndex.value]?.preview)
    const nextFile: QueuedImageFile = newFile
    nextFile.preview = createImagePreview(nextFile)
    selectedImages.value[currentEditIndex.value] = nextFile
  }
}

async function saveNewImages(): Promise<void> {
  if (selectedImages.value.length === 0 || !props.productData?.id) return

  const invalidIndex = fileTitles.value.findIndex(title => isGenericTitle(title))
  if (invalidIndex !== -1) {
    toast(t('media.rename_warning', { filename: fileTitles.value[invalidIndex] }), 'warning')
    return
  }

  loading.value = true
  uploadPercent.value = 0
  let tags: string[] = []
  if (uploadTagsStr.value.trim()) {
    tags = uploadTagsStr.value
      .trim()
      .split(',')
      .map(tag => tag.trim())
      .filter(Boolean)
  }

  try {
    const data = await uploadMediaToR2(selectedImages.value, fileTitles.value, tags, [props.productData.id], {
      t,
      onProgress: progress => {
        uploadPercent.value = progress
      },
      onDuplicatesSkipped: dups => {
        toast(formatSkippedDuplicatesMessage(dups, t), 'warning')
      }
    })

    if (Array.isArray(data) && data.length > 0) {
      toast(t('media.upload_success_count', { count: data.length }), 'success')
      clearSelectedImages()
      uploadTagsStr.value = ''

      setTimeout(async () => {
        await fetchImages()
        emit('refresh')
      }, 1500)
    }
  } catch (error) {
    console.error(error)
    const err = error as {
      message?: string
      response?: { data?: { error_code?: string; message?: string; duplicate?: number; duplicateOf?: number } }
    }
    const errData = err.response?.data
    if (errData?.error_code === 'DUPLICATE_MEDIA') {
      toast(
        t('media.duplicate_warning', {
          message: errData.message ?? '',
          id: errData.duplicate ?? errData.duplicateOf ?? ''
        }),
        'warning'
      )
    } else if (!errData || typeof errData !== 'object') {
      toast(err.message || t('media.upload_partial_failed'), 'error')
    }
  } finally {
    loading.value = false
    uploadPercent.value = 0
  }
}

async function deleteImage(imageId: number): Promise<void> {
  if (!props.productData?.id) return
  if (!(await cue.confirm({ title: t('media.confirm_delete'), variant: 'danger' }))) return

  loading.value = true
  try {
    const res = await productApi.deleteProductImage(props.productData.id, imageId)
    toast(res?.message || t('common.status.success'), 'success')
    await fetchImages()
    emit('refresh')
  } catch (error) {
    console.error(error)
  } finally {
    loading.value = false
  }
}

async function setPrimary(imageId: number): Promise<void> {
  if (!props.productData?.id) return
  loading.value = true
  try {
    const res = await productApi.setPrimaryImage(props.productData.id, imageId)
    toast(res?.message || t('common.status.success'), 'success')
    await fetchImages()
    emit('refresh')
  } catch (error) {
    console.error(error)
  } finally {
    loading.value = false
  }
}

const openSavedContextMenu = (event: MouseEvent, image: ProductImageRecord, index: number): void => {
  openContextMenu(event, { kind: 'saved', image, index })
}

const isTextInputTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && Boolean(target.closest('input, textarea, select, [contenteditable="true"]'))

const openQueuedContextMenu = (event: MouseEvent, file: QueuedImageFile, index: number): void => {
  if (isTextInputTarget(event.target)) return
  event.preventDefault()
  event.stopPropagation()
  openContextMenu(event, { kind: 'queued', file, index })
}

const openSurfaceContextMenu = (event: MouseEvent): void => {
  if (fetching.value || isTextInputTarget(event.target)) return
  event.preventDefault()
  event.stopPropagation()
  openContextMenu(event, { kind: 'surface' })
}

const openSurfaceMenuFromButton = (event: MouseEvent): void => {
  if (fetching.value) return
  openContextMenu(event, { kind: 'surface' })
}

const buildSavedImageOptions = (image: ProductImageRecord): ContextMenuOption[] => {
  const options: ContextMenuOption[] = [
    { label: t('core.media.preview_image'), action: 'preview', icon: 'fa-solid fa-expand' }
  ]

  if (canUpload.value) {
    options.push({ divider: true })
    options.push({
      label: t('media.set_primary_title'),
      action: 'set_primary',
      icon: 'fa-solid fa-star',
      disabled: Boolean(image.is_primary) || loading.value
    })
  }

  const savedUrl = getImageUrl(image.image_path || image.main_path)
  if (savedUrl) {
    options.push({ divider: true })
    options.push({ label: t('core.media.copy_link'), action: 'copy_link', icon: 'fa-solid fa-link' })
    options.push({ label: t('core.media.copy_image'), action: 'copy_image', icon: 'fa-solid fa-copy' })
    options.push({ label: t('core.media.download_image'), action: 'download', icon: 'fa-solid fa-download' })
  }

  if (canDelete.value) {
    options.push({ divider: true })
    options.push({
      label: t('media.delete_image_title'),
      action: 'delete',
      icon: 'fa-solid fa-trash',
      danger: true,
      disabled: loading.value
    })
  }

  return options
}

const buildQueuedImageOptions = (): ContextMenuOption[] => {
  const options: ContextMenuOption[] = [
    {
      label: t('media.crop_image'),
      action: 'crop',
      icon: 'fa-solid fa-crop-simple',
      disabled: loading.value
    },
    {
      label: t('media.edit_title'),
      action: 'rename',
      icon: 'fa-solid fa-pen',
      disabled: loading.value
    }
  ]

  if (productTitleBase.value) {
    options.push({
      label: t('media.use_product_title'),
      action: 'use_product_title',
      icon: 'fa-solid fa-tag',
      disabled: loading.value
    })
  }

  options.push(
    { divider: true },
    {
      label: t('core.media.cancel_upload'),
      action: 'remove',
      icon: 'fa-solid fa-times',
      danger: true,
      disabled: loading.value
    }
  )

  return options
}

const buildSurfaceOptions = (): ContextMenuOption[] => {
  const options: ContextMenuOption[] = []

  if (canUpload.value) {
    options.push(
      {
        label: t('core.media.paste_image'),
        action: 'paste_image',
        icon: 'fa-solid fa-paste',
        disabled: loading.value
      },
      {
        label: t('media.upload_new'),
        action: 'upload_device',
        icon: 'fa-solid fa-cloud-arrow-up',
        disabled: loading.value
      },
      {
        label: t('core.media.select_from_gallery'),
        action: 'pick_gallery',
        icon: 'fa-solid fa-images',
        disabled: loading.value
      }
    )

    if (selectedImages.value.length > 0) {
      options.push(
        { divider: true },
        {
          label: t('media.auto_crop_all'),
          action: 'auto_crop_all',
          icon: 'fa-solid fa-crop-simple',
          disabled: loading.value || autoCropAllProcessing.value
        }
      )

      if (selectedImages.value.length > 1 && productTitleBase.value) {
        options.push({
          label: t('media.apply_product_title_all'),
          action: 'apply_product_title_all',
          icon: 'fa-solid fa-tags',
          disabled: loading.value
        })
      }

      options.push(
        {
          label: t('core.media.save_with_count', { count: selectedImages.value.length }),
          action: 'save_queue',
          icon: 'fa-solid fa-save',
          disabled: loading.value
        },
        {
          label: t('core.media.clear_upload_queue'),
          action: 'clear_queue',
          icon: 'fa-solid fa-eraser',
          danger: true,
          disabled: loading.value
        }
      )
    }
  }

  if (options.length > 0) {
    options.push({ divider: true })
  }

  options.push({
    label: t('common.btn.refresh'),
    action: 'refresh_gallery',
    icon: 'fa-solid fa-rotate',
    disabled: fetching.value || loading.value
  })

  if (props.productData?.sku) {
    options.push({
      label: t('common.a11y.copy_value', { value: t('common.label.sku') }),
      action: 'copy_sku',
      icon: 'fa-solid fa-barcode'
    })
  }

  return options
}

const contextMenuOptions = computed<ContextMenuOption[]>(() => {
  const target = contextMenu.value.row
  if (!target) return []
  if (target.kind === 'saved') return buildSavedImageOptions(target.image)
  if (target.kind === 'queued') return buildQueuedImageOptions()
  return buildSurfaceOptions()
})

const contextMenuTitle = computed<string>(() => {
  const target = contextMenu.value.row
  if (!target) return ''
  if (target.kind === 'saved') {
    return target.image.title || t('media.default_product_title')
  }
  if (target.kind === 'queued') {
    return fileTitles.value[target.index]?.trim() || target.file.name
  }
  return props.productData?.name || t('media.gallery_title')
})

const contextMenuSubtitle = computed<string>(() => {
  const target = contextMenu.value.row
  if (!target) return ''
  if (target.kind === 'saved') {
    return target.image.is_primary ? t('common.label.primary') : t('media.saved_photos')
  }
  if (target.kind === 'queued') {
    return `${(target.file.size / 1024).toFixed(1)} KB`
  }
  const countLabel = `${existingImages.value.length} ${t('media.images_count')}`
  return props.productData?.sku ? `${props.productData.sku} • ${countLabel}` : countLabel
})

const contextMenuHeaderThumb = computed<string | undefined>(() => {
  const target = contextMenu.value.row
  if (!target) return undefined
  if (target.kind === 'surface') {
    const cover = existingImages.value.find(img => img.is_primary) ?? existingImages.value[0]
    return cover ? (getImageUrl(cover.thumbnail_path || cover.image_path || cover.main_path) ?? undefined) : undefined
  }
  if (target.kind === 'saved') {
    return getImageUrl(target.image.thumbnail_path || target.image.image_path || target.image.main_path) ?? undefined
  }
  return target.file.preview
})

const handleContextMenuAction = (action: string | undefined): void => {
  const target = contextMenu.value.row
  if (!target || !action) return

  if (target.kind === 'surface') {
    switch (action) {
      case 'paste_image':
        void pasteFromClipboardAction()
        break
      case 'upload_device':
        fileInputRef.value?.click()
        break
      case 'pick_gallery':
        isMediaPickerOpen.value = true
        break
      case 'auto_crop_all':
        void autoCropAll()
        break
      case 'apply_product_title_all':
        applyProductTitleToAll()
        break
      case 'save_queue':
        void saveNewImages()
        break
      case 'clear_queue':
        clearSelectedImages()
        break
      case 'refresh_gallery':
        void fetchImages()
        break
      case 'copy_sku':
        if (props.productData?.sku) {
          copyToClipboard(props.productData.sku, t('common.label.sku'))
        }
        break
    }
    return
  }

  if (target.kind === 'saved') {
    const savedUrl = getImageUrl(target.image.image_path || target.image.main_path)
    switch (action) {
      case 'preview':
        lightboxIndex.value = target.index
        isLightboxOpen.value = true
        break
      case 'set_primary':
        if (!target.image.is_primary) {
          void setPrimary(target.image.id)
        }
        break
      case 'copy_link':
        if (savedUrl) void copyLinkToClipboard(savedUrl)
        break
      case 'copy_image':
        if (savedUrl) void copyImageToClipboard(savedUrl)
        break
      case 'download':
        if (savedUrl) void downloadImage(savedUrl, target.image.title || undefined)
        break
      case 'delete':
        void deleteImage(target.image.id)
        break
    }
    return
  }

  switch (action) {
    case 'crop':
      openCropper(target.index)
      break
    case 'rename': {
      const input = queuedTitleInputs.get(target.index)
      input?.focus({ preventScroll: true })
      input?.select()
      break
    }
    case 'use_product_title':
      applyProductTitleToRow(target.index)
      break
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
        <h3 class="font-bold text-lg text-text">{{ t('media.gallery_title') }}</h3>
        <p class="text-xs text-text/60 font-mono font-normal mt-1">{{ productData?.sku }} - {{ productData?.name }}</p>
      </div>
    </template>

    <div data-testid="product-image-surface" class="flex flex-col gap-6 pb-2" @contextmenu="openSurfaceContextMenu">
      <div v-if="fetching" class="flex flex-col items-center justify-center py-12 text-text/40">
        <font-awesome-icon icon="fa-solid fa-spinner" class="animate-spin text-3xl mb-3" />
        <span class="text-sm">{{ t('core.media.loading_gallery') }}</span>
      </div>

      <div v-else class="flex flex-col gap-8">
        <div>
          <div class="flex items-center justify-between mb-1.5">
            <h4 class="font-bold text-text/80 text-sm uppercase tracking-wide">
              {{ t('media.saved_photos') }}
            </h4>
            <div class="flex items-center gap-2">
              <span class="text-xs text-text/50"
                >{{ existingImages.length }} {{ t('media.images_count') }}</span
              >
              <button
                type="button"
                data-testid="surface-menu-trigger"
                @click.stop="openSurfaceMenuFromButton"
                class="w-7 h-7 rounded-full border border-secondary/30 bg-background/80 text-text/60 hover:text-primary hover:border-primary/40 flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                :title="t('common.table.advanced_options')"
                :aria-label="t('common.table.advanced_options')"
              >
                <font-awesome-icon icon="fa-solid fa-ellipsis-vertical" class="text-xs" />
              </button>
            </div>
          </div>
          <p data-testid="product-image-hint" class="text-[11px] text-text/65 mb-3 flex items-center gap-1.5">
            <font-awesome-icon icon="fa-solid fa-info-circle" class="text-primary shrink-0" aria-hidden="true" />
            <span>{{ t('media.primary_duplicate_hint') }}</span>
          </p>

          <div
            v-if="existingImages.length === 0"
            class="p-8 border-2 border-dashed border-secondary/20 rounded-xl flex flex-col items-center text-text/30 bg-secondary/5"
          >
            <font-awesome-icon icon="fa-solid fa-images" class="text-4xl mb-2" />
            <span class="text-sm font-medium">{{ t('media.no_photos') }}</span>
          </div>

          <div v-else class="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
            <MediaCard
              v-for="(img, index) in existingImages"
              :key="img.id"
              :image-url="getImageUrl(img.thumbnail_path || img.image_path || img.main_path)"
              :image-id="img.id"
              :display-name="img.title || t('media.default_product_title')"
              @click="((isLightboxOpen = true), (lightboxIndex = index))"
              @contextmenu.prevent.stop="openSavedContextMenu($event, img, index)"
            >
              <template #badges>
                <div
                  v-if="img.is_primary"
                  class="absolute top-2 left-2 bg-primary text-on-primary text-[10px] font-bold px-2 py-0.5 rounded shadow-sm z-10 flex items-center gap-1"
                >
                  <font-awesome-icon icon="fa-solid fa-star" /> {{ t('common.label.primary') }}
                </div>
                <button
                  type="button"
                  data-testid="saved-image-menu-trigger"
                  @click.stop="openSavedContextMenu($event, img, index)"
                  class="absolute top-2 right-2 z-20 w-8 h-8 sm:w-7 sm:h-7 rounded-full bg-background/85 backdrop-blur-sm border border-secondary/30 text-text/70 hover:text-primary hover:bg-background flex items-center justify-center shadow-sm transition-opacity opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  :title="t('common.table.advanced_options')"
                  :aria-label="t('common.table.advanced_options')"
                >
                  <font-awesome-icon icon="fa-solid fa-ellipsis-vertical" class="text-xs" />
                </button>
              </template>

              <template #actions>
                <MediaActionBar :image-url="getImageUrl(img.image_path || img.main_path)" :filename="img.title">
                  <button
                    v-if="!img.is_primary && canUpload"
                    type="button"
                    @click.stop="setPrimary(img.id)"
                    :disabled="loading"
                    class="px-2 py-1 md:py-3 align-center items-center justify-center rounded-md bg-accent text-on-accent hover:backdrop-brightness-75 transition-transform hover:scale-110 shadow-md"
                    :title="t('media.set_primary_title')"
                  >
                    <font-awesome-icon icon="fa-solid fa-star" />
                  </button>
                  <button
                    v-if="canDelete"
                    type="button"
                    @click.stop="deleteImage(img.id)"
                    :disabled="loading"
                    class="px-2 py-1 md:py-3 align-center items-center justify-center rounded-md bg-danger text-on-danger hover:backdrop-brightness-75 transition-transform hover:scale-110 shadow-md"
                    :title="t('media.delete_image_title')"
                  >
                    <font-awesome-icon icon="fa-solid fa-trash" />
                  </button>
                </MediaActionBar>
              </template>
            </MediaCard>
          </div>
        </div>
        <div v-if="canUpload" class="border-t border-secondary/10 pt-6">
          <div class="flex justify-between items-center mb-3">
            <h4 class="font-bold text-text/80 text-sm uppercase tracking-wide">
              {{ t('media.upload_new') }}
            </h4>
            <button
              v-if="selectedImages.length > 0"
              type="button"
              @click="autoCropAll"
              :disabled="autoCropAllProcessing"
              class="px-3 py-1 text-xs rounded-lg bg-primary/10 text-primary hover:bg-primary/20 transition-colors flex items-center gap-2 font-medium"
            >
              <font-awesome-icon v-if="autoCropAllProcessing" icon="fa-solid fa-spinner" spin />
              <font-awesome-icon v-else icon="fa-solid fa-crop-simple" />
              {{ t('media.auto_crop_all') }}
            </button>
          </div>
          <div class="flex flex-col sm:flex-row gap-4">
            <label
              class="flex-1 flex flex-col items-center justify-center h-32 border-2 border-dashed border-primary/30 rounded-xl cursor-pointer bg-primary/5 hover:bg-primary/10 transition-colors group"
            >
              <div
                class="flex flex-col items-center justify-center pt-5 pb-6 text-primary group-hover:scale-105 transition-transform text-center px-4"
              >
                <font-awesome-icon icon="fa-solid fa-cloud-arrow-up" class="text-3xl mb-2" />
                <p class="text-sm font-bold">{{ t('media.upload_new') }}</p>
                <p class="text-[10px] opacity-70">
                  {{ t('media.upload_drop_hint') }}
                </p>
              </div>
              <!-- Input Multiple -->
              <input
                ref="fileInputRef"
                type="file"
                @change="handleImageUpload"
                accept="image/*"
                class="hidden"
                multiple
                :disabled="loading"
              />
            </label>
            <div
              @click="isMediaPickerOpen = true"
              class="flex-1 flex flex-col items-center justify-center h-32 border-2 border-dashed border-primary/30 rounded-xl cursor-pointer bg-primary/5 hover:bg-primary/10 transition-colors group"
            >
              <div
                class="flex flex-col items-center justify-center pt-5 pb-6 text-primary group-hover:scale-105 transition-transform text-center px-4"
              >
                <font-awesome-icon icon="fa-solid fa-images" class="text-3xl mb-2" />
                <p class="text-sm font-bold">{{ t('media.from_gallery') }}</p>
                <p class="text-[10px] opacity-70">
                  {{ t('media.pick_existing_hint') }}
                </p>
              </div>
            </div>
            <div v-if="selectedImages.length > 0" class="flex flex-col gap-3 animate-slide-up">
              <!-- File Item List with Title Edit -->
              <div class="flex flex-col gap-2">
                <div
                  v-for="(file, idx) in selectedImages"
                  :key="idx"
                  data-testid="queued-image-row"
                  @contextmenu="openQueuedContextMenu($event, file, idx)"
                  class="flex flex-col md:flex-row gap-3 items-start md:items-center p-3 bg-secondary/5 rounded-lg border border-secondary/20 hover:border-primary/30 transition-colors"
                >
                  <!-- Thumbnail & Base actions -->
                  <div class="flex items-center gap-3 w-full md:w-auto shrink-0">
                    <div
                      class="relative w-16 h-16 rounded overflow-hidden bg-background border border-secondary/10 group"
                    >
                      <img :src="file.preview" class="w-full h-full object-cover" />
                      <div
                        class="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1 backdrop-blur-[2px]"
                      >
                        <button
                          type="button"
                          @click.prevent="openCropper(idx)"
                          class="w-6 h-6 rounded-full bg-primary text-on-primary flex items-center justify-center hover:scale-110 transition-transform shadow-lg"
                          :title="t('media.crop_image')"
                        >
                          <font-awesome-icon icon="fa-solid fa-crop-simple" class="text-[10px]" />
                        </button>
                      </div>
                    </div>
                    <div class="flex flex-col flex-1 min-w-0">
                      <span class="text-xs font-bold text-text truncate" :title="file.name">{{ file.name }}</span>
                      <span class="text-[10px] text-text/50">{{ (file.size / 1024).toFixed(1) }} KB</span>
                    </div>
                  </div>

                  <!-- Title Input & Actions -->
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
                        :placeholder="t('media.edit_title_placeholder')"
                      />
                    </div>
                    <button
                      type="button"
                      data-testid="queued-image-menu-trigger"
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

              <!-- Bulk Tags -->
              <div class="mt-2 flex items-center gap-3">
                <font-awesome-icon icon="fa-solid fa-tags" class="text-primary/50" />
                <input
                  type="text"
                  v-model="uploadTagsStr"
                  class="flex-1 bg-background border border-secondary/20 rounded px-3 py-1.5 text-xs text-text focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                  :placeholder="t('media.tags_placeholder')"
                />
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
                  <span v-else>{{ t('common.btn.save') }} ({{ selectedImages.length }})</span>
                </button>
              </div>
            </div>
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
        <div v-if="contextMenu.row" data-testid="product-image-menu-header" class="flex items-center gap-2.5 min-w-0">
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
            <font-awesome-icon
              :icon="contextMenu.row?.kind === 'surface' ? 'fa-solid fa-images' : 'fa-solid fa-image'"
              class="text-sm"
            />
          </div>
          <div class="flex flex-col min-w-0 flex-1">
            <span class="text-xs font-bold text-text truncate">{{ contextMenuTitle }}</span>
            <span class="text-[10px] text-text/50 truncate">{{ contextMenuSubtitle }}</span>
          </div>
        </div>
      </template>

      <template #item="{ item }">
        <font-awesome-icon v-if="item.icon" :icon="item.icon" class="w-4 text-center opacity-70 shrink-0" />
        <span class="flex-1 truncate">{{ item.label }}</span>
        <span
          v-if="contextMenu.row?.kind === 'saved' && contextMenu.row.image.is_primary && item.action === 'set_primary'"
          data-testid="product-image-menu-primary-badge"
          class="px-1.5 py-0.5 rounded bg-primary/15 text-primary text-[10px] font-bold uppercase shrink-0"
        >
          {{ t('common.label.primary') }}
        </span>
      </template>
    </BaseContextMenu>
  </BaseModal>
  <MediaLightbox
    :show="isLightboxOpen"
    :images="lightboxImages"
    :initialIndex="lightboxIndex"
    @close="isLightboxOpen = false"
  />

  <ImageCropperModal
    :show="isCropperOpen"
    :file="currentEditFile"
    @close="((isCropperOpen = false), (currentEditIndex = -1), (currentEditFile = null))"
    @save="handleCroppedSave"
  />

  <MediaPickerModal :show="isMediaPickerOpen" @close="isMediaPickerOpen = false" @select="handleMediaSelect" />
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
