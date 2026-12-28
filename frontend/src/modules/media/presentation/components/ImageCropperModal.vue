<script setup>
import { ref, onUnmounted, watch } from 'vue'
import { onClickOutside } from '@vueuse/core'
import { useFloating, offset, flip, shift, autoUpdate } from '@floating-ui/vue'
import 'cropperjs' // This auto-registers the web components (e.g. <cropper-canvas>)
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'
import ContextualHelpBanner from '@/core/presentation/components/ui/ContextualHelpBanner.vue'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useOverlayLayer } from '@/core/presentation/composables/useOverlayStack'
import { Z_LAYER } from '@/core/presentation/constants/zLayers'

const props = defineProps({
  show: Boolean,
  file: File
})

const emit = defineEmits(['close', 'save'])
const { t } = useI18n()

const cropperKey = ref(0)
const cropperImage = ref(null)
const cropperSelection = ref(null)
const imageObjectUrl = ref('')
const isProcessing = ref(false)
const aspectRatio = ref(1)
const isRatioDropdownOpen = ref(false)
const dropdownBtnRef = ref(null)
const dropdownRef = ref(null)
const isModalReady = ref(false)

const { floatingStyles } = useFloating(dropdownBtnRef, dropdownRef, {
  placement: 'top-start',
  middleware: [offset(8), flip(), shift({ padding: 10 })],
  whileElementsMounted: autoUpdate
})

const closeRatioDropdown = () => {
  isRatioDropdownOpen.value = false
}

const { hasBlockingLayerAbove: isRatioBlocked } = useOverlayLayer(isRatioDropdownOpen, {
  kind: 'popover',
  onDismiss: closeRatioDropdown
})

onClickOutside(
  dropdownRef,
  event => {
    if (!isRatioDropdownOpen.value || isRatioBlocked()) return
    if (dropdownBtnRef.value && dropdownBtnRef.value.contains(event.target)) return
    closeRatioDropdown()
  },
  { ignore: [dropdownBtnRef], capture: false }
)

watch(
  () => props.show,
  async newVal => {
    if (newVal && props.file) {
      imageObjectUrl.value = URL.createObjectURL(props.file)
      setTimeout(() => {
        isModalReady.value = true
      }, 300)
    } else {
      closeRatioDropdown()
      isModalReady.value = false
      if (imageObjectUrl.value) {
        URL.revokeObjectURL(imageObjectUrl.value)
        imageObjectUrl.value = ''
      }
    }
  }
)

onUnmounted(() => {
  if (imageObjectUrl.value) URL.revokeObjectURL(imageObjectUrl.value)
})

const rotateLeft = () => {
  if (cropperImage.value) cropperImage.value.$rotate('-90deg')
}

const rotateRight = () => {
  if (cropperImage.value) cropperImage.value.$rotate('90deg')
}

const flipHorizontal = () => {
  if (cropperImage.value) cropperImage.value.$scale(-1, 1)
}

const flipVertical = () => {
  if (cropperImage.value) cropperImage.value.$scale(1, -1)
}

const setAspectRatio = ratio => {
  aspectRatio.value = isNaN(ratio) ? undefined : ratio
  if (cropperSelection.value) {
    // Modify the Web Component property directly
    cropperSelection.value.aspectRatio = isNaN(ratio) ? NaN : ratio
    cropperSelection.value.$reset() // Snap back to center with the new ratio
  }
  closeRatioDropdown()
}

const toggleRatioDropdown = () => {
  isRatioDropdownOpen.value = !isRatioDropdownOpen.value
}

const reset = () => {
  cropperKey.value += 1
}

const save = async () => {
  if (!cropperSelection.value) return
  isProcessing.value = true

  try {
    const canvas = await cropperSelection.value.$toCanvas()

    if (!canvas) {
      isProcessing.value = false
      return
    }

    // Convert canvas to blob and then to File
    canvas.toBlob(
      blob => {
        if (blob) {
          // Create a new File object with the same name and type
          const newFile = new File([blob], props.file.name, {
            type: props.file.type,
            lastModified: Date.now()
          })
          emit('save', newFile)
          closeModal()
        }
        isProcessing.value = false
      },
      props.file.type,
      0.95
    )
  } catch (err) {
    console.error('Cropping failed', err)
    isProcessing.value = false
  }
}

const closeModal = () => {
  emit('close')
}
</script>

<template>
  <BaseModal :show="show" @close="closeModal" maxWidth="max-w-4xl">
    <template #title>
      <div class="flex items-center gap-2">
        <font-awesome-icon icon="fa-solid fa-crop-simple" class="text-primary" />
        {{ t('core.media.cropper_title') }}
      </div>
    </template>

    <!-- Cropper Container -->
    <ContextualHelpBanner
      hint-id="core.media.cropper_inline_hint"
      data-testid="image-cropper-hint"
      tone="plain"
      size="xs"
      class="mb-2"
    >
      {{ t('core.media.cropper_inline_hint') }}
    </ContextualHelpBanner>
    <div
      class="w-full bg-black/10 overflow-hidden relative h-[50vh] min-h-[400px] rounded-xl border border-secondary/20 flex items-center justify-center"
    >
      <div v-if="!isModalReady" class="text-text/50 flex flex-col items-center gap-2">
        <font-awesome-icon icon="fa-solid fa-spinner" spin class="text-2xl text-primary" />
        <span class="text-sm">{{ t('core.media.cropper_preparing') }}</span>
      </div>
      <cropper-canvas v-if="isModalReady" :key="cropperKey" background class="w-full h-full block fade-in">
        <cropper-image
          ref="cropperImage"
          :src="imageObjectUrl"
          :alt="t('core.media.cropper_image_alt')"
          rotatable
          scalable
        ></cropper-image>
        <cropper-shade hidden></cropper-shade>
        <cropper-handle action="select" plain></cropper-handle>
        <cropper-selection :aspect-ratio="aspectRatio" initial-coverage="1" movable resizable ref="cropperSelection">
          <cropper-grid role="grid" covered></cropper-grid>
          <cropper-crosshair centered></cropper-crosshair>
          <cropper-handle action="move" theme-color="rgba(0,0,0,0)"></cropper-handle>
          <cropper-handle action="n-resize"></cropper-handle>
          <cropper-handle action="e-resize"></cropper-handle>
          <cropper-handle action="s-resize"></cropper-handle>
          <cropper-handle action="w-resize"></cropper-handle>
          <cropper-handle action="ne-resize"></cropper-handle>
          <cropper-handle action="nw-resize"></cropper-handle>
          <cropper-handle action="se-resize"></cropper-handle>
          <cropper-handle action="sw-resize"></cropper-handle>
        </cropper-selection>
      </cropper-canvas>
    </div>

    <!-- Footer & Controls -->
    <template #footer>
      <div class="w-full flex flex-wrap gap-4 items-center justify-between">
        <!-- Tool Buttons -->
        <div class="flex flex-wrap gap-2">
          <BaseIconButton
            size="sm"
            variant="soft"
            tone="neutral"
            icon="fa-solid fa-rotate-left"
            :aria-label="t('core.media.cropper_rotate_left')"
            :title="t('core.media.cropper_rotate_left')"
            @click="rotateLeft"
          />
          <BaseIconButton
            size="sm"
            variant="soft"
            tone="neutral"
            icon="fa-solid fa-rotate-right"
            :aria-label="t('core.media.cropper_rotate_right')"
            :title="t('core.media.cropper_rotate_right')"
            @click="rotateRight"
          />
          <BaseIconButton
            size="sm"
            variant="soft"
            tone="neutral"
            icon="fa-solid fa-arrows-left-right"
            :aria-label="t('core.media.cropper_flip_horizontal')"
            :title="t('core.media.cropper_flip_horizontal')"
            @click="flipHorizontal"
          />
          <BaseIconButton
            size="sm"
            variant="soft"
            tone="neutral"
            icon="fa-solid fa-arrows-up-down"
            :aria-label="t('core.media.cropper_flip_vertical')"
            :title="t('core.media.cropper_flip_vertical')"
            @click="flipVertical"
          />
          <!-- Manual Teleported Dropdown -->
          <div class="relative">
            <button
              ref="dropdownBtnRef"
              type="button"
              @click="toggleRatioDropdown"
              class="h-[34px] px-3 rounded-lg bg-secondary/40 text-text text-xs font-semibold hover:bg-secondary/60 transition-all active:scale-[0.98] flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              :aria-label="t('core.media.cropper_aspect_ratio')"
              :aria-expanded="isRatioDropdownOpen"
              :title="t('core.media.cropper_aspect_ratio')"
            >
              <font-awesome-icon icon="fa-solid fa-expand" /> {{ t('core.media.cropper_aspect_ratio') }}
            </button>

            <Teleport to="body">
              <ul
                v-if="isRatioDropdownOpen"
                ref="dropdownRef"
                :style="[floatingStyles, { zIndex: Z_LAYER.popover }]"
                class="p-1.5 shadow-xl bg-background rounded-xl w-44 border border-secondary/30 absolute flex flex-col gap-0.5"
              >
                <li>
                  <button
                    type="button"
                    @click="setAspectRatio(NaN)"
                    class="w-full text-left px-3 py-1.5 rounded-lg text-sm transition-colors cursor-pointer hover:bg-secondary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                    :class="aspectRatio === undefined ? 'bg-primary/15 text-primary font-bold' : 'text-text'"
                  >
                    {{ t('core.media.cropper_ratio_free') }}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    @click="setAspectRatio(1)"
                    class="w-full text-left px-3 py-1.5 rounded-lg text-sm transition-colors cursor-pointer hover:bg-secondary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                    :class="aspectRatio === 1 ? 'bg-primary/15 text-primary font-bold' : 'text-text'"
                  >
                    1:1
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    @click="setAspectRatio(4 / 3)"
                    class="w-full text-left px-3 py-1.5 rounded-lg text-sm transition-colors cursor-pointer hover:bg-secondary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                    :class="aspectRatio === 4 / 3 ? 'bg-primary/15 text-primary font-bold' : 'text-text'"
                  >
                    4:3
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    @click="setAspectRatio(16 / 9)"
                    class="w-full text-left px-3 py-1.5 rounded-lg text-sm transition-colors cursor-pointer hover:bg-secondary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                    :class="aspectRatio === 16 / 9 ? 'bg-primary/15 text-primary font-bold' : 'text-text'"
                  >
                    16:9
                  </button>
                </li>
              </ul>
            </Teleport>
          </div>
          <BaseButton
            size="sm"
            variant="soft"
            tone="neutral"
            icon="fa-solid fa-rotate-left"
            :aria-label="t('common.btn.reset')"
            :title="t('common.btn.reset')"
            @click="reset"
          >
            {{ t('common.btn.reset') }}
          </BaseButton>
        </div>

        <!-- Action Buttons -->
        <div class="flex gap-2">
          <BaseButton variant="ghost" tone="neutral" :disabled="isProcessing" @click="closeModal">
            {{ t('common.btn.cancel') }}
          </BaseButton>
          <BaseButton
            variant="solid"
            tone="primary"
            icon="fa-solid fa-check"
            :loading="isProcessing"
            @click="save"
          >
            {{ t('common.btn.save_changes') }}
          </BaseButton>
        </div>
      </div>
    </template>
  </BaseModal>
</template>

<style scoped>
.fade-in {
  animation: fadeIn 0.4s ease-out forwards;
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }

  to {
    opacity: 1;
  }
}

/* Scoped styles are optional here as Cropper Canvas is a web component with its own styles */
cropper-canvas {
  height: 100%;
}
</style>
