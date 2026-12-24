<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { formatBytes } from '@/core/utils/formatBytes'
import { resolveUrl } from '@/modules/media/presentation/composables/useImageUrl'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { isCueOpen } from '@/core/presentation/composables/useCue'
import { useBackdropDismiss } from '@/core/presentation/composables/useBackdropDismiss'
import { useStackedOverlayLayer } from '@/core/presentation/composables/useStackedOverlayLayer'
import { Z_LAYER } from '@/core/presentation/constants/zLayers'

/**
 * Image record displayed inside {@link MediaLightbox}.
 */
export interface MediaLightboxItem {
  main_path?: string | null
  thumbnail_path?: string | null
  title?: string | null
  width?: number | null
  height?: number | null
  size_bytes?: number | null
}

const props = withDefaults(
  defineProps<{
    show?: boolean
    images?: MediaLightboxItem[]
    initialIndex?: number
  }>(),
  {
    show: false,
    images: () => [],
    initialIndex: 0
  }
)

const emit = defineEmits<{
  close: []
}>()

const { t } = useI18n()
const currentIndex = ref(0)
const imgBroken = ref(false)
let previousBodyOverflow: string | null = null
let keydownBound = false

const close = (): void => {
  if (!props.show) return
  emit('close')
}

const { zIndex: resolvedZIndex, isTop } = useStackedOverlayLayer(() => props.show, {
  kind: 'lightbox',
  baseZIndex: Z_LAYER.popover,
  onDismiss: close
})

const currentImage = computed<MediaLightboxItem | null>(() => props.images[currentIndex.value] ?? null)

const currentImageUrl = computed<string | undefined>(() => {
  const img = currentImage.value
  if (!img) return undefined
  return resolveUrl(img.main_path || img.thumbnail_path) ?? undefined
})

const clampIndex = (index: number): number => {
  const max = Math.max(0, props.images.length - 1)
  if (!Number.isFinite(index) || index < 0) return 0
  return Math.min(index, max)
}

const lockBodyScroll = (): void => {
  if (previousBodyOverflow !== null) return
  previousBodyOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
}

const unlockBodyScroll = (): void => {
  if (previousBodyOverflow === null) return
  document.body.style.overflow = previousBodyOverflow
  previousBodyOverflow = null
}

const prev = (): void => {
  if (props.images.length === 0) return
  imgBroken.value = false
  currentIndex.value = currentIndex.value > 0 ? currentIndex.value - 1 : props.images.length - 1
}

const next = (): void => {
  if (props.images.length === 0) return
  imgBroken.value = false
  currentIndex.value = currentIndex.value < props.images.length - 1 ? currentIndex.value + 1 : 0
}

const handleKeydown = (event: KeyboardEvent): void => {
  if (!props.show || !isTop() || isCueOpen()) return
  if (event.key === 'ArrowRight') next()
  if (event.key === 'ArrowLeft') prev()
}

const bindKeydown = (): void => {
  if (keydownBound) return
  window.addEventListener('keydown', handleKeydown)
  keydownBound = true
}

const unbindKeydown = (): void => {
  if (!keydownBound) return
  window.removeEventListener('keydown', handleKeydown)
  keydownBound = false
}

const { handleBackdropPointerDown, handleBackdropClick } = useBackdropDismiss({
  canDismiss: isTop,
  onDismiss: close,
  resetSources: () => props.show
})

watch(
  () => props.show,
  newVal => {
    if (newVal) {
      currentIndex.value = clampIndex(props.initialIndex)
      imgBroken.value = false
      bindKeydown()
      lockBodyScroll()
    } else {
      unbindKeydown()
      unlockBodyScroll()
    }
  },
  { immediate: true }
)

onUnmounted(() => {
  unbindKeydown()
  unlockBodyScroll()
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="show"
      role="dialog"
      aria-modal="true"
      :aria-label="currentImage?.title || t('common.label.image')"
      class="fixed inset-0 flex items-center justify-center bg-black/90 backdrop-blur-md transition-opacity duration-300"
      :style="{ zIndex: resolvedZIndex }"
      @pointerdown="handleBackdropPointerDown"
      @mousedown="handleBackdropPointerDown"
      @click.self="handleBackdropClick"
    >
      <!-- Top Bar Close Button -->
      <button
        type="button"
        @click="close"
        class="absolute top-4 right-4 w-11 h-11 inline-flex items-center justify-center rounded-full bg-black/55 border border-white/15 text-white hover:bg-white hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 active:scale-95 transition-colors cursor-pointer"
        :title="t('core.media.close_esc')"
        :aria-label="t('core.media.close_esc')"
      >
        <font-awesome-icon icon="fa-solid fa-xmark" class="text-xl" aria-hidden="true" />
      </button>

      <!-- Left Navigation -->
      <button
        v-if="images.length > 1"
        type="button"
        @click.stop="prev"
        class="absolute left-4 top-1/2 -translate-y-1/2 w-12 h-12 inline-flex items-center justify-center text-white bg-black/55 border border-white/15 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 active:scale-95 rounded-full transition-colors opacity-80 hover:opacity-100 cursor-pointer z-10"
        :title="t('core.media.prev_arrow')"
        :aria-label="t('core.media.prev_arrow')"
      >
        <font-awesome-icon icon="fa-solid fa-chevron-left" class="text-xl" aria-hidden="true" />
      </button>

      <!-- Right Navigation -->
      <button
        v-if="images.length > 1"
        type="button"
        @click.stop="next"
        class="absolute right-4 top-1/2 -translate-y-1/2 w-12 h-12 inline-flex items-center justify-center text-white bg-black/55 border border-white/15 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 active:scale-95 rounded-full transition-colors opacity-80 hover:opacity-100 cursor-pointer z-10"
        :title="t('core.media.next_arrow')"
        :aria-label="t('core.media.next_arrow')"
      >
        <font-awesome-icon icon="fa-solid fa-chevron-right" class="text-xl" aria-hidden="true" />
      </button>

      <!-- Image Container -->
      <div
        class="relative w-full h-full max-w-[90vw] max-h-[90vh] flex flex-col items-center justify-center pointer-events-none px-12 pb-16"
      >
        <template v-if="currentImage">
          <img
            v-if="currentImageUrl && !imgBroken"
            :src="currentImageUrl"
            class="max-h-full max-w-full object-contain pointer-events-auto rounded shadow-2xl transition-transform duration-300"
            :alt="currentImage.title || t('common.label.image')"
            @error="imgBroken = true"
          />
          <div v-else class="w-64 h-64 flex flex-col items-center justify-center text-white/30 pointer-events-auto">
            <font-awesome-icon icon="fa-solid fa-image" class="text-7xl mb-3" />
            <span class="text-sm font-medium">{{ t('core.media.image_not_available') }}</span>
          </div>

          <!-- Bottom Metadata Overlay -->
          <div
            class="absolute bottom-4 left-1/2 -translate-x-1/2 bg-black/70 text-white px-6 py-2 rounded-full flex flex-col items-center pointer-events-auto backdrop-blur-sm shadow-lg border border-white/10 min-w-[200px]"
          >
            <span class="font-bold text-sm truncate max-w-[250px] md:max-w-md">{{
              currentImage.title || t('common.label.image')
            }}</span>
            <div class="flex items-center gap-3 text-[10px] text-white/70 mt-0.5 uppercase tracking-wider font-semibold">
              <span>{{ t('core.media.lightbox_counter', { current: currentIndex + 1, total: images.length }) }}</span>
              <template v-if="currentImage.width && currentImage.height">
                <span class="text-white/30">•</span>
                <span>{{ currentImage.width }}×{{ currentImage.height }}</span>
              </template>
              <template v-if="currentImage.size_bytes">
                <span class="text-white/30">•</span>
                <span>{{ formatBytes(currentImage.size_bytes) }}</span>
              </template>
            </div>
          </div>
        </template>
      </div>
    </div>
  </Teleport>
</template>
