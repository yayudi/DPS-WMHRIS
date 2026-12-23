<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { onClickOutside, useMagicKeys } from '@vueuse/core'
import { autoUpdate, flip, offset, shift, size, useFloating } from '@floating-ui/vue'
import { cue, isCueOpen } from '@/core/presentation/composables/useCue'
import { mediaApi } from '@/modules/media/infrastructure/media.api'
import { productApi } from '@/modules/master_data/infrastructure/product.api'
import { useProductSearch } from '@/modules/wms/application/useProductSearch'
import { useToast } from '@/core/presentation/composables/useToast'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import { formatBytes } from '@/core/utils/formatBytes'
import { resolveUrl } from '@/modules/media/presentation/composables/useImageUrl'
import { useMobile } from '@/core/presentation/composables/useMobile'
import { formatTags } from '@/core/utils/formatters'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useScopedPopover } from '@/core/presentation/composables/useScopedPopover'
import { useClipboard } from '@/core/presentation/composables/useClipboard'
import { useImageActions } from '@/modules/media/presentation/composables/useImageActions'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import BaseContextMenu, { type ContextMenuOption } from '@/core/presentation/components/ui/BaseContextMenu.vue'
import MediaLightbox, { type MediaLightboxItem } from '@/core/presentation/components/common/MediaLightbox.vue'
import { useContextMenu } from '@/core/presentation/composables/useContextMenu'

interface ProductSearchOption {
  id: number
  sku: string
  name: string
}

interface AttachedProductItem extends ProductSearchOption {
  pivot_id?: number
}

interface MediaDetailRecord {
  id: number
  title?: string | null
  status: string
  created_at?: string | null
  main_path?: string | null
  thumbnail_path?: string | null
  temp_filepath?: string | null
  width?: number | null
  height?: number | null
  size_bytes?: number | null
  tags?: string[] | string | null
  products?: AttachedProductItem[]
}

type MediaInfoMenuTarget =
  | { kind: 'preview'; media: MediaDetailRecord }
  | { kind: 'product'; product: AttachedProductItem }

const props = withDefaults(
  defineProps<{
    show?: boolean
    mediaId?: number | string | null
  }>(),
  {
    show: false,
    mediaId: null
  }
)

const emit = defineEmits<{
  close: []
  refresh: []
}>()

const { isMobile } = useMobile()
const { t, d } = useI18n()
const { toast } = useToast()
const authStore = useAuthStore()
const { copyToClipboard } = useClipboard()
const { copyLinkToClipboard, copyImageToClipboard, downloadImage } = useImageActions()

const loading = ref(false)
const fetching = ref(false)
const mediaData = ref<MediaDetailRecord | null>(null)
const imgBroken = ref(false)
const isLightboxOpen = ref(false)

const { contextMenu, openContextMenu, closeContextMenu } = useContextMenu<MediaInfoMenuTarget>()

const lightboxImages = computed<MediaLightboxItem[]>(() => {
  if (!mediaData.value) return []
  return [
    {
      main_path: mediaData.value.main_path || mediaData.value.thumbnail_path || mediaData.value.temp_filepath,
      thumbnail_path: mediaData.value.thumbnail_path || mediaData.value.main_path || mediaData.value.temp_filepath,
      title: mediaData.value.title || t('core.media.detail_title'),
      width: mediaData.value.width,
      height: mediaData.value.height,
      size_bytes: mediaData.value.size_bytes
    }
  ]
})

// Upload/linking is allowed for all authenticated roles; deletion requires product_image.delete
const canUpload = computed<boolean>(() => authStore.isAuthenticated)
const canDelete = computed<boolean>(() => authStore.hasPermission('product_image.delete'))

const previewImageUrl = computed<string | undefined>(() => {
  if (!mediaData.value) return undefined
  const path = mediaData.value.main_path || mediaData.value.thumbnail_path || mediaData.value.temp_filepath
  return resolveUrl(path) ?? undefined
})

const closeModal = (): void => {
  emit('close')
}

async function fetchMediaDetails(): Promise<void> {
  if (!props.mediaId) return
  fetching.value = true
  try {
    const raw = await mediaApi.getMediaById(props.mediaId)
    const unwrapped = (raw as { data?: MediaDetailRecord }).data ?? (raw as unknown as MediaDetailRecord)
    mediaData.value = unwrapped
    if (contextMenu.value.visible && contextMenu.value.row?.kind === 'product') {
      const targetProdId = contextMenu.value.row.product.id
      if (!unwrapped?.products?.some(p => p.id === targetProdId)) {
        closeContextMenu()
      }
    }
  } catch (error) {
    console.error('Fetch Media Failed', error)
  } finally {
    fetching.value = false
  }
}

// Tag Editing Logic
const isEditingTags = ref(false)
const tagsInput = ref('')
const loadingTags = ref(false)

function startEditTags(): void {
  tagsInput.value = formatTags(mediaData.value?.tags ?? []).join(', ')
  isEditingTags.value = true
}

async function saveTags(): Promise<void> {
  if (!props.mediaId) return

  const rawTags = tagsInput.value
    .split(',')
    .map(tag => tag.trim())
    .filter(Boolean)

  loadingTags.value = true
  try {
    const res = await mediaApi.updateMediaTags(props.mediaId, rawTags)
    toast(res?.message || t('common.status.success'), 'success')
    isEditingTags.value = false
    await fetchMediaDetails()
    emit('refresh')
  } catch (err) {
    console.error('Update Tags Error', err)
  } finally {
    loadingTags.value = false
  }
}

// Auto-complete — powered by useProductSearch composable
const {
  query: searchQuery,
  results: searchResults,
  isSearching: searching,
  clear: clearSearch,
  invalidate: invalidateSearch
} = useProductSearch({
  maxResults: 5,
  excludeMediaId: computed(() => props.mediaId ?? null)
})

const attachedProductFilter = ref('')

const attachedProductIds = computed<Set<number>>(() => {
  const products = mediaData.value?.products || []
  return new Set(products.map(p => Number(p.id)))
})

const filteredAttachedProducts = computed<AttachedProductItem[]>(() => {
  const products = mediaData.value?.products || []
  const keyword = attachedProductFilter.value.trim().toLowerCase()
  if (!keyword) return products
  return products.filter(
    prod => prod.sku.toLowerCase().includes(keyword) || prod.name.toLowerCase().includes(keyword)
  )
})

const availableSearchResults = computed<ProductSearchOption[]>(() =>
  (searchResults.value as ProductSearchOption[]).filter(res => !attachedProductIds.value.has(Number(res.id)))
)

const triggerRef = ref<HTMLElement | null>(null)
const dropdownRef = ref<HTMLElement | null>(null)
const isSearchDropdownDismissed = ref(false)

const isSearchDropdownOpen = computed<boolean>(
  () => props.show && !isSearchDropdownDismissed.value && availableSearchResults.value.length > 0
)

const closeSearchDropdown = (): void => {
  isSearchDropdownDismissed.value = true
}

watch(searchQuery, () => {
  isSearchDropdownDismissed.value = false
})

const { zIndex: dropdownZIndex, hasBlockingLayerAbove } = useScopedPopover(
  isSearchDropdownOpen,
  closeSearchDropdown,
  'popover'
)

onClickOutside(
  dropdownRef,
  event => {
    const target = event.target as Node | null
    if (!isSearchDropdownOpen.value || hasBlockingLayerAbove()) return
    if (triggerRef.value && target && triggerRef.value.contains(target)) return
    closeSearchDropdown()
  },
  { ignore: [triggerRef], capture: false }
)

const { floatingStyles } = useFloating(triggerRef, dropdownRef, {
  placement: 'bottom-start',
  whileElementsMounted: autoUpdate,
  middleware: [
    offset(4),
    flip(),
    shift({ padding: 8 }),
    size({
      apply({ rects, elements }) {
        Object.assign(elements.floating.style, {
          width: `${rects.reference.width}px`
        })
      }
    })
  ]
})

async function linkProduct(product: ProductSearchOption): Promise<void> {
  if (!product || !props.mediaId) return
  if (attachedProductIds.value.has(Number(product.id))) {
    toast(t('core.media.product_already_linked'), 'warning')
    return
  }

  loading.value = true
  try {
    const payload = { mediaIds: [Number(props.mediaId)] }
    const res = await productApi.linkMedia(product.id, payload)
    toast(res?.message || t('common.status.success'), 'success')
    clearSearch()
    await Promise.all([fetchMediaDetails(), invalidateSearch()])
    emit('refresh')
  } catch (err) {
    console.error(err)
  } finally {
    loading.value = false
  }
}

async function unlinkProduct(productRaw: AttachedProductItem): Promise<void> {
  if (
    !(await cue.confirm({
      title: t('core.media.unlink_confirm', { sku: productRaw.sku }),
      variant: 'danger'
    }))
  ) {
    return
  }
  loading.value = true
  try {
    const res = await productApi.deleteProductImage(productRaw.id, productRaw.pivot_id)
    toast(res?.message || t('common.status.success'), 'success')
    await Promise.all([fetchMediaDetails(), invalidateSearch()])
    emit('refresh')
  } catch (err) {
    console.error(err)
  } finally {
    loading.value = false
  }
}

// --- TITLE EDITING ---
const isEditingTitle = ref(false)
const editTitle = ref('')
const loadingTitle = ref(false)

const startEditTitle = (): void => {
  editTitle.value = mediaData.value?.title || ''
  isEditingTitle.value = true
}

const saveTitle = async (): Promise<void> => {
  if (!props.mediaId) return
  if (!editTitle.value.trim()) {
    toast(t('core.media.title_empty_warning'), 'warning')
    return
  }
  loadingTitle.value = true
  try {
    const res = await mediaApi.updateMediaTitle(props.mediaId, editTitle.value)
    toast(res?.message || t('common.status.success'), 'success')
    isEditingTitle.value = false
    await fetchMediaDetails()
    emit('refresh')
  } catch (err) {
    console.error(err)
  } finally {
    loadingTitle.value = false
  }
}

watch(
  () => props.show,
  val => {
    closeContextMenu()
    isLightboxOpen.value = false
    clearSearch()
    attachedProductFilter.value = ''
    isSearchDropdownDismissed.value = false
    isEditingTitle.value = false
    editTitle.value = ''
    isEditingTags.value = false
    tagsInput.value = ''
    imgBroken.value = false
    if (val) {
      mediaData.value = null
      void fetchMediaDetails()
    }
  },
  { immediate: true }
)

const openPreviewContextMenu = (event: MouseEvent): void => {
  if (!mediaData.value || fetching.value) return
  openContextMenu(event, { kind: 'preview', media: mediaData.value })
}

const openProductContextMenu = (event: MouseEvent, product: AttachedProductItem): void => {
  openContextMenu(event, { kind: 'product', product })
}

const buildPreviewOptions = (): ContextMenuOption[] => {
  const options: ContextMenuOption[] = []
  const hasImage = Boolean(previewImageUrl.value && !imgBroken.value)

  if (hasImage) {
    options.push({ label: t('core.media.preview_image'), action: 'preview', icon: 'fa-solid fa-expand' })
    options.push({ divider: true })
    options.push({ label: t('core.media.copy_link'), action: 'copy_link', icon: 'fa-solid fa-link' })
    options.push({ label: t('core.media.copy_image'), action: 'copy_image', icon: 'fa-solid fa-copy' })
    options.push({ label: t('core.media.download_image'), action: 'download', icon: 'fa-solid fa-download' })
  }

  if (canUpload.value) {
    if (options.length > 0) options.push({ divider: true })
    options.push({
      label: t('media.edit_title'),
      action: 'edit_title',
      icon: 'fa-solid fa-pen',
      disabled: loadingTitle.value
    })
    options.push({
      label: t('core.media.edit_tags'),
      action: 'edit_tags',
      icon: 'fa-solid fa-tags',
      disabled: loadingTags.value
    })
  }

  return options
}

const buildProductOptions = (): ContextMenuOption[] => {
  const options: ContextMenuOption[] = [
    {
      label: t('common.a11y.copy_value', { value: 'SKU' }),
      action: 'copy_sku',
      icon: 'fa-solid fa-barcode'
    },
    {
      label: t('common.a11y.copy_value', { value: t('common.label.name') }),
      action: 'copy_name',
      icon: 'fa-solid fa-copy'
    }
  ]

  if (canDelete.value) {
    options.push({ divider: true })
    options.push({
      label: t('core.media.unlink_title'),
      action: 'unlink',
      icon: 'fa-solid fa-link-slash',
      danger: true,
      disabled: loading.value
    })
  }

  return options
}

const contextMenuOptions = computed<ContextMenuOption[]>(() => {
  const target = contextMenu.value.row
  if (!target) return []
  return target.kind === 'preview' ? buildPreviewOptions() : buildProductOptions()
})

const contextMenuTitle = computed<string>(() => {
  const target = contextMenu.value.row
  if (!target) return ''
  if (target.kind === 'preview') {
    return target.media.title || t('core.media.detail_title')
  }
  return target.product.name
})

const contextMenuSubtitle = computed<string>(() => {
  const target = contextMenu.value.row
  if (!target) return ''
  if (target.kind === 'preview') {
    const parts: string[] = []
    if (target.media.width && target.media.height) {
      parts.push(`${target.media.width}×${target.media.height} px`)
    }
    if (target.media.size_bytes) {
      parts.push(formatBytes(target.media.size_bytes))
    }
    return parts.length > 0 ? parts.join(' • ') : target.media.status
  }
  return target.product.sku
})

const handleContextMenuAction = (action: string | undefined): void => {
  const target = contextMenu.value.row
  if (!target || !action) return

  if (target.kind === 'preview') {
    const imageUrl = previewImageUrl.value
    switch (action) {
      case 'preview':
        if (imageUrl && !imgBroken.value) {
          isLightboxOpen.value = true
        }
        break
      case 'copy_link':
        if (imageUrl) void copyLinkToClipboard(imageUrl)
        break
      case 'copy_image':
        if (imageUrl) void copyImageToClipboard(imageUrl)
        break
      case 'download':
        if (imageUrl) void downloadImage(imageUrl, target.media.title || undefined)
        break
      case 'edit_title':
        startEditTitle()
        break
      case 'edit_tags':
        startEditTags()
        break
    }
    return
  }

  switch (action) {
    case 'copy_sku':
      copyToClipboard(target.product.sku, 'SKU')
      break
    case 'copy_name':
      copyToClipboard(target.product.name, t('common.label.name'))
      break
    case 'unlink':
      void unlinkProduct(target.product)
      break
  }
}

// --- LOCAL HOTKEYS ---
const { Alt_S } = useMagicKeys()

watch(Alt_S, pressed => {
  if (pressed && props.show && isEditingTags.value && !loadingTags.value && !isCueOpen()) {
    void saveTags()
  }
})
</script>

<template>
  <BaseModal :show="show" maxWidth="max-w-4xl" @close="closeModal">
    <template #title>{{ t('core.media.detail_title') }}</template>

    <div class="flex flex-col md:flex-row gap-5">
      <!-- Left: Image Preview -->
      <div
        data-testid="media-info-preview-pane"
        @contextmenu.prevent.stop="openPreviewContextMenu($event)"
        class="w-full md:w-1/2 bg-secondary/30 rounded-xl flex flex-col items-center justify-center relative p-6 border border-secondary/10 min-h-[240px] md:sticky md:top-0 self-start group"
      >
        <div
          v-if="fetching"
          class="absolute inset-0 flex items-center justify-center bg-background/80 z-10 backdrop-blur-sm rounded-xl"
        >
          <font-awesome-icon icon="fa-solid fa-spinner" spin class="text-primary text-3xl" />
        </div>

        <button
          v-if="mediaData && !fetching"
          type="button"
          data-testid="media-info-preview-menu-trigger"
          @click.stop="openPreviewContextMenu($event)"
          class="absolute top-3 right-3 z-20 w-8 h-8 rounded-full bg-background/85 backdrop-blur-sm border border-secondary/30 text-text/70 hover:text-primary hover:bg-background flex items-center justify-center shadow-sm transition-opacity opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          :title="t('common.table.advanced_options')"
          :aria-label="t('common.table.advanced_options')"
        >
          <font-awesome-icon icon="fa-solid fa-ellipsis-vertical" class="text-xs" />
        </button>

        <img
          v-if="mediaData && previewImageUrl && !imgBroken"
          :src="previewImageUrl"
          :alt="mediaData.title || t('core.media.detail_title')"
          @click="isLightboxOpen = true"
          class="w-full h-auto rounded-xl shadow-lg border border-secondary/20 object-contain max-h-[60vh] max-w-full cursor-zoom-in"
          @error="imgBroken = true"
        />
        <div
          v-else-if="mediaData"
          class="w-full h-64 flex flex-col items-center justify-center text-text/20 rounded-xl border border-secondary/20 bg-secondary/5"
        >
          <font-awesome-icon icon="fa-solid fa-image" class="text-6xl mb-2" />
          <span class="text-sm font-medium">{{ t('core.media.image_not_available') }}</span>
        </div>
      </div>

      <!-- Right: Info & Products -->
      <div class="w-full md:w-1/2 flex flex-col min-w-0">
        <div class="mb-3">
          <div v-if="!isEditingTitle" class="flex items-center gap-2 group">
            <p class="text-sm text-text font-semibold font-mono truncate flex-1" :title="mediaData?.title ?? undefined">
              {{ mediaData?.title || t('common.status.loading') }}
            </p>
            <button
              type="button"
              @click="startEditTitle"
              class="text-primary/50 hover:text-primary shrink-0"
              :title="t('media.edit_title')"
              :aria-label="t('media.edit_title')"
            >
              <font-awesome-icon icon="fa-solid fa-pen" class="text-xs" />
            </button>
          </div>

          <div v-else class="flex items-center gap-2 mt-1">
            <input
              type="text"
              v-model="editTitle"
              @keyup.enter="saveTitle"
              @keyup.esc="isEditingTitle = false"
              class="flex-1 bg-background border border-primary/30 rounded px-2 py-1 text-xs text-text focus:border-primary focus:ring-1 focus:ring-primary outline-none font-mono"
              :placeholder="t('core.media.title_placeholder')"
              :disabled="loadingTitle"
            />
            <button
              type="button"
              @click="saveTitle"
              :disabled="loadingTitle"
              :aria-label="t('common.btn.save')"
              class="text-success hover:text-success/80"
            >
              <font-awesome-icon
                :icon="loadingTitle ? 'fa-solid fa-spinner' : 'fa-solid fa-check'"
                :spin="loadingTitle"
              />
            </button>
            <button
              type="button"
              @click="isEditingTitle = false"
              :disabled="loadingTitle"
              :aria-label="t('common.btn.cancel')"
              class="text-danger hover:text-danger/80"
            >
              <font-awesome-icon icon="fa-solid fa-times" />
            </button>
          </div>
        </div>

        <template v-if="mediaData && !fetching">
          <!-- Meta Stats -->
          <div class="grid grid-cols-2 gap-4 mb-2">
            <div class="bg-secondary/5 rounded-lg p-3 border border-secondary/10">
              <span class="block text-[10px] text-text/50 font-bold uppercase mb-1">{{ t('common.label.status') }}</span>
              <span
                class="text-sm font-semibold flex items-center gap-1"
                :class="mediaData.status === 'COMPLETED' ? 'text-success' : 'text-primary'"
              >
                <font-awesome-icon
                  :icon="mediaData.status === 'COMPLETED' ? 'fa-solid fa-check-circle' : 'fa-solid fa-spinner'"
                  :spin="mediaData.status !== 'COMPLETED'"
                />
                {{ mediaData.status }}
              </span>
            </div>
            <div class="bg-secondary/5 rounded-lg p-3 border border-secondary/10">
              <span class="block text-[10px] text-text/50 font-bold uppercase mb-1">{{ t('core.media.uploaded_at') }}</span>
              <span class="text-sm font-mono text-text/80">{{ mediaData.created_at ? d(mediaData.created_at) : '—' }}</span>
            </div>
          </div>

          <!-- File Info -->
          <div v-if="mediaData.width || mediaData.size_bytes" class="mb-4">
            <span class="block text-[10px] text-text/50 font-bold uppercase mb-2">{{ t('core.media.file_info') }}</span>
            <div class="grid grid-cols-2 gap-3">
              <div
                v-if="mediaData.width && mediaData.height"
                class="bg-secondary/5 rounded-lg p-3 border border-secondary/10 flex items-center gap-2"
              >
                <font-awesome-icon icon="fa-solid fa-ruler-combined" class="text-primary/60 text-sm" />
                <div>
                  <span class="block text-[10px] text-text/50 font-bold uppercase">{{ t('core.media.dimensions') }}</span>
                  <span class="text-sm font-mono text-text/80"
                    >{{ mediaData.width }} × {{ mediaData.height }} px</span
                  >
                </div>
              </div>
              <div
                v-if="mediaData.size_bytes"
                class="bg-secondary/5 rounded-lg p-3 border border-secondary/10 flex items-center gap-2"
              >
                <font-awesome-icon icon="fa-solid fa-file" class="text-primary/60 text-sm" />
                <div>
                  <span class="block text-[10px] text-text/50 font-bold uppercase">{{ t('core.media.size') }}</span>
                  <span class="text-sm font-mono text-text/80">{{ formatBytes(mediaData.size_bytes) }}</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Tags -->
          <div class="mb-2 border border-secondary rounded-lg p-2">
            <div class="flex justify-between items-center mb-2">
              <span class="block text-[10px] text-text/50 font-bold uppercase">{{ t('core.media.global_tags') }}</span>
              <button
                v-if="!isEditingTags && canUpload"
                type="button"
                @click="startEditTags"
                class="text-[10px] text-primary hover:underline font-semibold flex items-center gap-1 transition-colors"
              >
                <font-awesome-icon icon="fa-solid fa-pen" /> {{ t('core.media.edit_tags') }}
              </button>
            </div>

            <div v-if="isEditingTags" class="bg-secondary/5 border border-secondary/20 rounded-lg p-3">
              <div class="form-control mb-3">
                <input
                  type="text"
                  v-model="tagsInput"
                  @keyup.enter="saveTags"
                  :placeholder="t('core.media.tags_placeholder')"
                  class="input input-sm border-secondary focus:border-primary bg-background text-text w-full text-xs transition-colors"
                  :disabled="loadingTags"
                />
              </div>
              <div class="flex justify-end gap-2">
                <button
                  type="button"
                  @click="isEditingTags = false"
                  class="px-3 py-1.5 rounded-md text-[10px] font-bold uppercase bg-background border border-secondary hover:bg-secondary text-text transition-colors"
                  :disabled="loadingTags"
                >
                  {{ t('common.btn.cancel') }}
                </button>
                <button
                  type="button"
                  @click="saveTags"
                  class="px-3 py-1.5 rounded-md text-[10px] font-bold uppercase bg-primary text-on-primary hover:bg-accent transition-colors flex items-center gap-1 min-w-[80px] justify-center"
                  :disabled="loadingTags"
                >
                  <font-awesome-icon v-if="loadingTags" icon="fa-solid fa-spinner" spin />
                  <span v-else><font-awesome-icon icon="fa-solid fa-save" class="mr-1" /> {{ t('common.btn.save') }}</span>
                </button>
              </div>
            </div>

            <div v-else class="flex flex-wrap gap-2">
              <span
                v-for="tag in formatTags(mediaData.tags ?? [])"
                :key="tag"
                class="px-2 py-1 bg-secondary/10 text-text/70 rounded-md text-[10px] border border-secondary/20 font-bold uppercase"
              >
                #{{ tag }}
              </span>
              <span v-if="formatTags(mediaData.tags ?? []).length === 0" class="text-xs text-text/40 italic">
                {{ t('core.media.no_tags') }}
              </span>
            </div>
          </div>

          <!-- Attached Products -->
          <div class="mb-1">
            <h4 class="font-bold text-sm text-text flex items-center justify-between mb-3">
              {{ t('core.media.attached_products') }}
              <span class="bg-primary/10 text-primary text-[10px] px-2 py-1 rounded-full font-mono">
                {{ mediaData.products?.length || 0 }}
              </span>
            </h4>

            <!-- Product Search & Attach -->
            <div class="mb-2 relative" v-if="canUpload && mediaData.status === 'COMPLETED'">
              <span class="block text-[10px] text-text/50 font-bold uppercase mb-2">{{ t('core.media.link_new_product') }}</span>
              <div class="relative" ref="triggerRef">
                <font-awesome-icon
                  icon="fa-solid fa-search"
                  class="absolute left-3 top-1/2 -translate-y-1/2 text-text/40"
                />
                <input
                  type="text"
                  v-model="searchQuery"
                  @focus="isSearchDropdownDismissed = false"
                  :placeholder="t('core.media.search_product_sku_name')"
                  class="w-full bg-background border-2 border-secondary rounded-lg py-2 pl-9 pr-4 text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary placeholder:text-text/30 text-text transition-colors"
                />
                <font-awesome-icon
                  v-if="searching"
                  icon="fa-solid fa-spinner"
                  spin
                  class="absolute right-3 top-1/2 -translate-y-1/2 text-primary"
                />
              </div>

              <!-- Dropdown List -->
              <Teleport to="body">
                <div
                  v-if="isSearchDropdownOpen"
                  ref="dropdownRef"
                  data-testid="media-info-product-dropdown"
                  :style="[floatingStyles, { zIndex: dropdownZIndex }]"
                  class="fixed bg-background border border-secondary/20 shadow-xl rounded-lg max-h-48 overflow-y-auto"
                >
                  <button
                    v-for="res in availableSearchResults"
                    :key="res.id"
                    type="button"
                    @click="linkProduct(res)"
                    class="w-full text-left px-4 py-2 hover:bg-primary/5 border-b border-secondary/10 last:border-0 flex items-center justify-between group transition-colors"
                  >
                    <div class="flex flex-col min-w-0">
                      <span class="font-mono text-[10px] text-text/60 font-bold">{{ res.sku }}</span>
                      <span class="text-xs font-semibold text-text/90 truncate">{{ res.name }}</span>
                    </div>
                    <div
                      class="w-6 h-6 flex items-center justify-center rounded-full bg-primary/10 text-primary transition-opacity shrink-0"
                      :class="isMobile ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'"
                    >
                      <font-awesome-icon icon="fa-solid fa-plus" class="text-xs" />
                    </div>
                  </button>
                </div>
              </Teleport>
            </div>
            <div
              v-else-if="mediaData.status !== 'COMPLETED'"
              class="p-3 bg-secondary/10 rounded-lg border border-secondary/20 text-center flex flex-col items-center justify-center"
            >
              <font-awesome-icon icon="fa-solid fa-info-circle" class="text-text/40 text-lg mb-1" />
              <p class="text-[10px] font-bold text-text/50 uppercase">{{ t('core.media.wait_compression') }}</p>
            </div>

            <div v-if="mediaData.products && mediaData.products.length > 0" class="mb-2 relative">
              <font-awesome-icon
                icon="fa-solid fa-filter"
                class="absolute left-3 top-1/2 -translate-y-1/2 text-text/40 text-xs pointer-events-none"
              />
              <input
                type="text"
                v-model="attachedProductFilter"
                data-testid="media-info-attached-filter"
                :placeholder="t('core.media.filter_attached_placeholder')"
                class="w-full bg-background border border-secondary rounded-lg py-1.5 pl-8 pr-8 text-xs focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary placeholder:text-text/30 text-text transition-colors"
              />
              <button
                v-if="attachedProductFilter"
                type="button"
                data-testid="media-info-attached-filter-clear"
                @click="attachedProductFilter = ''"
                class="absolute right-2.5 top-1/2 -translate-y-1/2 text-text/40 hover:text-danger transition-colors"
                :title="t('common.btn.clear_search')"
                :aria-label="t('common.btn.clear_search')"
              >
                <font-awesome-icon icon="fa-solid fa-times-circle" class="text-xs" />
              </button>
            </div>
            <p
              v-if="mediaData.products && mediaData.products.length > 0"
              data-testid="media-info-unlink-hint"
              class="text-[11px] text-text/65 mb-1.5 flex items-center gap-1.5"
            >
              <font-awesome-icon icon="fa-solid fa-info-circle" class="text-primary shrink-0" aria-hidden="true" />
              <span>{{ t('core.media.unlink_safe_hint') }}</span>
            </p>
            <div
              v-if="mediaData.products && mediaData.products.length > 0 && filteredAttachedProducts.length > 0"
              class="flex rounded-lg flex-col gap-2 max-h-48 overflow-y-auto custom-scrollbar pr-2"
            >
              <div
                v-for="prod in filteredAttachedProducts"
                :key="prod.id"
                data-testid="media-info-product-row"
                @contextmenu.prevent.stop="openProductContextMenu($event, prod)"
                class="flex items-center justify-between bg-secondary/20 border border-secondary/20 p-2 rounded-lg shadow-sm hover:border-text/20 transition-colors gap-2"
              >
                <div class="flex items-center gap-2 min-w-0">
                  <span
                    class="font-mono bg-secondary/60 border border-secondary/20 px-1.5 py-0.5 rounded text-[10px] text-text/80 font-bold shrink-0"
                  >
                    {{ prod.sku }}
                  </span>
                  <span class="text-xs font-semibold text-text truncate">
                    {{ prod.name }}
                  </span>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    data-testid="media-info-product-menu-trigger"
                    @click.stop="openProductContextMenu($event, prod)"
                    class="w-7 h-7 flex items-center justify-center rounded-md bg-secondary/15 text-text/60 hover:bg-primary/15 hover:text-primary transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                    :title="t('common.table.advanced_options')"
                    :aria-label="t('common.table.advanced_options')"
                  >
                    <font-awesome-icon icon="fa-solid fa-ellipsis-vertical" class="text-xs" />
                  </button>
                  <button
                    v-if="canDelete"
                    type="button"
                    @click="unlinkProduct(prod)"
                    :disabled="loading"
                    class="w-7 h-7 flex items-center justify-center rounded-md bg-danger/10 text-danger hover:bg-danger hover:text-on-danger transition-colors shrink-0"
                    :title="t('core.media.unlink_title')"
                    :aria-label="t('core.media.unlink_title')"
                  >
                    <font-awesome-icon icon="fa-solid fa-link-slash" class="text-xs" />
                  </button>
                </div>
              </div>
            </div>
            <div
              v-else-if="mediaData.products && mediaData.products.length > 0"
              data-testid="media-info-attached-empty"
              class="text-center p-3 border border-dashed border-secondary/30 rounded-xl bg-secondary/5 mt-1"
            >
              <p class="text-xs text-text/50 font-semibold">{{ t('core.media.no_matching_attached_products') }}</p>
            </div>
            <div
              v-else
              class="text-center p-4 border border-dashed border-secondary/30 rounded-xl bg-secondary/5 mt-2"
            >
              <font-awesome-icon icon="fa-solid fa-box-open" class="text-text/30 text-2xl mb-2" />
              <p class="text-xs text-text/50 font-semibold mb-1">{{ t('core.media.no_products_attached') }}</p>
            </div>
          </div>
        </template>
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
        <div v-if="contextMenu.row" data-testid="media-info-menu-header" class="flex items-center gap-2.5 min-w-0">
          <img
            v-if="contextMenu.row.kind === 'preview' && previewImageUrl && !imgBroken"
            :src="previewImageUrl"
            :alt="contextMenuTitle"
            class="w-9 h-9 rounded-md object-cover border border-secondary/20 shrink-0 bg-secondary/10"
          />
          <div
            v-else
            class="w-9 h-9 rounded-md border border-secondary/20 bg-secondary/10 flex items-center justify-center text-text/50 shrink-0"
          >
            <font-awesome-icon
              :icon="contextMenu.row.kind === 'preview' ? 'fa-solid fa-image' : 'fa-solid fa-box'"
              class="text-sm"
            />
          </div>
          <div class="flex flex-col min-w-0 flex-1">
            <span class="text-xs font-bold text-text truncate">{{ contextMenuTitle }}</span>
            <span class="text-[10px] text-text/50 font-mono truncate">{{ contextMenuSubtitle }}</span>
          </div>
        </div>
      </template>
    </BaseContextMenu>
  </BaseModal>

  <MediaLightbox
    :show="isLightboxOpen"
    :images="lightboxImages"
    :initialIndex="0"
    @close="isLightboxOpen = false"
  />
</template>

<style scoped></style>
