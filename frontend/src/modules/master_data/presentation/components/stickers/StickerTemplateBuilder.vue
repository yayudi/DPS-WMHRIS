<script setup>
import { cue } from '@/core/presentation/composables/useCue'
import { provide, ref, watch } from 'vue'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useMobile } from '@/core/presentation/composables/useMobile'
import { useStackedOverlayLayer } from '@/core/presentation/composables/useStackedOverlayLayer'
import { MODAL_CONTEXT } from '@/core/presentation/components/ui/modalContext'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'
import BaseSwitch from '@/core/presentation/components/ui/BaseSwitch.vue'
import { stickerApi } from '@/modules/master_data/infrastructure/sticker.api'
import MediaPickerModal from '@/core/presentation/components/shared/MediaPickerModal.vue'
import ContextualHelpBanner from '@/core/presentation/components/ui/ContextualHelpBanner.vue'
import ContextualHelpTip from '@/core/presentation/components/ui/ContextualHelpTip.vue'
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { useStickerFabric } from '@/modules/master_data/presentation/composables/sticker-builder/useStickerFabric'
import { useStickerSelection } from '@/modules/master_data/presentation/composables/sticker-builder/useStickerSelection'
import { useStickerHistory } from '@/modules/master_data/presentation/composables/sticker-builder/useStickerHistory'
import { useStickerLayers } from '@/modules/master_data/presentation/composables/sticker-builder/useStickerLayers'
import { useStickerMinimap } from '@/modules/master_data/presentation/composables/sticker-builder/useStickerMinimap'
import { useStickerElements } from '@/modules/master_data/presentation/composables/sticker-builder/useStickerElements'
import { useStickerHotkeys } from '@/modules/master_data/presentation/composables/sticker-builder/useStickerHotkeys'
import { useStickerSnapping } from '@/modules/master_data/presentation/composables/sticker-builder/useStickerSnapping'
import { useStickerWorkspace } from '@/modules/master_data/presentation/composables/sticker-builder/useStickerWorkspace'

const props = defineProps({
  show: Boolean,
  initialTemplate: { type: Object, default: null }
})
const emit = defineEmits(['close', 'saved'])
const { t } = useI18n()
const { isMobile } = useMobile()

const builderPanelRef = ref(null)
const builderScrollRef = ref(null)

// Basic State
const templateName = ref('')
const isSaving = ref(false)
const paperSizes = ref([])
const selectedPaperSize = ref(null)

const canvasEl = ref(null)
let fabricCanvas = null
const getFabricCanvas = () => fabricCanvas
const setFabricCanvas = canvas => {
  fabricCanvas = canvas
}
const paperWidth = ref(80)
const paperHeight = ref(40)

// --- Composables Initialization ---
const { setupCustomControls } = useStickerFabric()

let doSyncLayers = () => {}
let doSaveHistory = () => {}

const {
  activeObject,
  activeObjLeft,
  activeObjTop,
  activeObjWidth,
  activeObjHeight,
  activeObjAngle,
  activeObjFlipX,
  activeObjFlipY,
  activeObjFontSize,
  activeObjTextAlign,
  activeObjFontWeight,
  activeObjFontStyle,
  activeObjUnderline,
  activeObjLinethrough,
  activeObjFill,
  activeObjStroke,
  activeObjStrokeWidth,
  handleSelection,
  updateProperty,
  updateTransformProperty,
  alignObjects,
  setVerticalAlign
} = useStickerSelection(getFabricCanvas, () => {
  if (fabricCanvas) fabricCanvas.requestRenderAll()
  doSyncLayers()
})

const { historyStack, historyIndex, saveHistory, undo, redo } = useStickerHistory(getFabricCanvas, () => {
  doSyncLayers()
})
doSaveHistory = saveHistory

const {
  canvasLayers,
  draggedLayerIndex,
  dragOverLayerIndex,
  syncLayers,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  selectLayer,
  toggleLockLayer,
  toggleVisibilityLayer,
  updateLayerName
} = useStickerLayers(getFabricCanvas, () => activeObject.value, doSaveHistory)
doSyncLayers = syncLayers

const editingLayerId = ref(null)
const editingLayerName = ref('')

const startEditingLayer = layer => {
  if (layer.id === 'paper-bg') return
  editingLayerId.value = layer.id
  editingLayerName.value = layer.text
}

const saveLayerName = layer => {
  if (editingLayerId.value === layer.id) {
    updateLayerName(layer, editingLayerName.value)
    editingLayerId.value = null
  }
}

const {
  canvasWrapper,
  canvasZoom,
  minimapUrl,
  minimapRect,
  minimapImgWidth,
  minimapImgHeight,
  updateMinimapViewport,
  debouncedUpdateMinimapBg,
  isExporting
} = useStickerMinimap(getFabricCanvas, paperWidth, paperHeight)

const {
  isDynamicMenuOpen,
  isBarcodeModalOpen,
  isMediaPickerOpen,
  barcodeConfig,
  openMediaPicker,
  closeMediaPicker,
  openBarcodeModal,
  closeBarcodeModal,
  toggleDynamicMenu,
  addSpecificText,
  addText,
  addDynamicText,
  insertMediaToCanvas,
  addBarcode,
  addRectangle,
  addCircle,
  addTriangle,
  addLine,
  deleteSelected,
  duplicateSelected,
  copySelected,
  pasteCopied,
  groupSelected,
  ungroupSelected
} = useStickerElements(getFabricCanvas, doSyncLayers)

const { initSnapping } = useStickerSnapping(getFabricCanvas, isExporting)

useStickerWorkspace({
  canvasEl,
  canvasWrapper,
  paperWidth,
  paperHeight,
  paperSizes,
  selectedPaperSize,
  props,
  templateName,
  getFabricCanvas,
  setFabricCanvas,
  canvasZoom,
  setupCustomControls,
  handleSelection,
  syncLayers: doSyncLayers,
  updateMinimapViewport,
  debouncedUpdateMinimapBg,
  initSnapping
})

const closeBuilder = () => {
  if (!props.show) return
  emit('close')
}

const handleBuilderEscape = () => {
  if (fabricCanvas && fabricCanvas.getActiveObject()) {
    fabricCanvas.discardActiveObject()
    fabricCanvas.requestRenderAll()
    handleSelection()
    doSyncLayers()
    return
  }
  closeBuilder()
}

const { zIndex: builderZIndex, isTop: isBuilderTop } = useStackedOverlayLayer(() => props.show, {
  kind: 'modal',
  onDismiss: handleBuilderEscape
})

provide(MODAL_CONTEXT, {
  zIndex: builderZIndex,
  panelEl: builderPanelRef,
  scrollEl: builderScrollRef,
  isMobile,
  isTop: isBuilderTop,
  close: closeBuilder
})

useStickerHotkeys({
  getShow: () => props.show,
  isTop: isBuilderTop,
  getFabricCanvas,
  deleteSelected,
  handleSelection,
  syncLayers: doSyncLayers,
  saveTemplate: () => saveTemplate(),
  undo,
  redo,
  duplicateSelected,
  copySelected,
  pasteCopied,
  groupSelected,
  ungroupSelected,
  updateProperty
})

// --- API & Template Saving ---
const fetchPaperSizes = async () => {
  try {
    const data = await stickerApi.fetchPaperSizes()
    paperSizes.value = Array.isArray(data) ? data : data?.data || []
  } catch (error) {
    console.error('Gagal memuat ukuran kertas', error)
  }
}
watch(() => props.show, (newVal) => {
  if (newVal && paperSizes.value.length === 0) {
    fetchPaperSizes()
  }
}, { immediate: true })

const saveTemplate = async () => {
  if (!templateName.value.trim()) {
    await cue.alert(t('master_data.sticker.empty_name_alert'))
    return
  }
  if (!fabricCanvas) return

  isSaving.value = true
  try {
    const paperBg = fabricCanvas.getObjects().find(o => o.id === 'paper-bg')
    if (paperBg) fabricCanvas.remove(paperBg)

    const exportData = fabricCanvas.toJSON(['id'])
    const objects = fabricCanvas.getObjects()
    if (exportData.objects) {
      exportData.objects.forEach((rawObj, index) => {
        const obj = objects[index]
        if (obj && obj.isDynamicBarcode) {
          rawObj.isDynamicBarcode = obj.isDynamicBarcode
          rawObj.barcodeType = obj.barcodeType
          rawObj.barcodeValue = obj.barcodeValue
          rawObj.barcodeDisplayValue = obj.barcodeDisplayValue
        }
      })
    }

    if (selectedPaperSize.value && selectedPaperSize.value.id) {
      exportData.paper_size_id = selectedPaperSize.value.id
    }

    const designData = JSON.stringify(exportData)

    if (paperBg) fabricCanvas.insertAt(0, paperBg)

    const payload = {
      name: templateName.value,
      paper_size: `${paperWidth.value}x${paperHeight.value}`,
      config_json: designData
    }

    let savedId = props.initialTemplate?.id
    if (props.initialTemplate && props.initialTemplate.id) {
      await stickerApi.updateStickerTemplate(props.initialTemplate.id, payload)
    } else {
      const result = await stickerApi.createStickerTemplate(payload)
      savedId = result?.id || result?.data?.id
    }

    emit('saved', { id: savedId, name: templateName.value })
    emit('close')
  } catch (err) {
    console.error('Save error', err)
    await cue.alert(t('master_data.sticker.network_error'))
  } finally {
    isSaving.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <transition name="modal-fade">
      <div
        v-if="show"
        data-testid="sticker-builder-overlay"
        class="fixed inset-0 flex items-center justify-center print:hidden bg-secondary"
        :style="{ zIndex: builderZIndex }"
      >
        <div
          ref="builderPanelRef"
          role="dialog"
          aria-modal="true"
          :aria-label="t('master_data.sticker.builder_title')"
          class="w-full h-full relative flex flex-col z-10 overflow-hidden"
        >
          <!-- Header -->
          <div class="p-4 border-b border-primary/10 flex justify-between items-center bg-background">
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center text-accent">
                <font-awesome-icon icon="fa-solid fa-object-group" class="text-xl" />
              </div>
              <div>
                <div class="flex items-center gap-1.5">
                  <h3 class="text-xl font-black text-text tracking-tight">{{ t('master_data.sticker.builder_title') }}</h3>
                  <ContextualHelpTip metric-id="sticker_template_variables" placement="bottom" />
                </div>
                <p class="text-sm text-text/60">{{ t('master_data.sticker.builder_subtitle') }}</p>
              </div>
              <div class="hidden xl:block ml-4">
                <ContextualHelpBanner
                  hint-id="master_data.sticker.variables_cheat_strip"
                  data-testid="sticker-variable-cheat-strip"
                  icon=""
                  tone="muted"
                  size="xs"
                  class="border-secondary/30 bg-secondary/10 font-mono text-text/75"
                  content-class="gap-1.5"
                >
                  <span class="font-sans text-[10px] font-bold uppercase tracking-wider text-text/50 mr-1">{{
                    t('master_data.sticker.variables_strip_label')
                  }}</span>
                  <code class="px-1.5 py-0.5 rounded bg-background border border-secondary/20 text-primary">&#123;&#123;produk&#125;&#125;</code>
                  <code class="px-1.5 py-0.5 rounded bg-background border border-secondary/20 text-primary">&#123;&#123;sku&#125;&#125;</code>
                  <code class="px-1.5 py-0.5 rounded bg-background border border-secondary/20 text-primary">&#123;&#123;harga_rp&#125;&#125;</code>
                  <code class="px-1.5 py-0.5 rounded bg-background border border-secondary/20 text-primary">&#123;&#123;tanggal&#125;&#125;</code>
                </ContextualHelpBanner>
              </div>
            </div>
            <BaseIconButton
              size="xs"
              shape="pill"
              variant="ghost"
              tone="neutral"
              icon="fa-solid fa-times"
              :aria-label="t('common.btn.close')"
              @click="closeBuilder"
            />
          </div>

          <!-- Toolbar & Canvas Area -->
          <div ref="builderScrollRef" class="flex flex-col lg:flex-row flex-1 bg-background min-h-0">
            <!-- Toolbar Kiri -->
            <div class="w-full lg:w-[20%] border-r border-primary/10 flex flex-col bg-secondary/30 h-full">
              <!-- PROPERTY INSPECTOR -->
              <div
                class="p-4 flex-1 bg-background/50 max-h-[calc(100vh-150px)] custom-scrollbar overflow-y-auto"
                v-if="activeObject"
              >
                <div class="flex justify-between items-center mb-3">
                  <h4 class="text-xs font-bold text-primary uppercase tracking-widest flex items-center gap-2">
                    <font-awesome-icon icon="fa-solid fa-sliders-h" /> {{ t('master_data.sticker.object_properties') }}
                  </h4>
                  <span class="text-[10px] px-2 py-0.5 bg-accent/10 text-accent rounded-full font-bold">{{ t('common.label.selected') }}</span>
                </div>

                <!-- Transform Properties -->
                <div class="mb-4 space-y-3 pb-4 border-b border-primary/10">
                  <div class="flex gap-2">
                    <div class="flex-1">
                      <label class="block text-[10px] font-bold text-text/70 mb-1">{{ t('master_data.sticker.pos_x_label') }}</label>
                      <input
                        type="number"
                        v-model.number="activeObjLeft"
                        @input="updateTransformProperty('left', activeObjLeft)"
                        class="w-full bg-surface border border-primary/20 rounded-lg px-2 py-1.5 text-sm text-text focus:outline-none focus:border-primary transition-colors"
                      />
                    </div>
                    <div class="flex-1">
                      <label class="block text-[10px] font-bold text-text/70 mb-1">{{ t('master_data.sticker.pos_y_label') }}</label>
                      <input
                        type="number"
                        v-model.number="activeObjTop"
                        @input="updateTransformProperty('top', activeObjTop)"
                        class="w-full bg-surface border border-primary/20 rounded-lg px-2 py-1.5 text-sm text-text focus:outline-none focus:border-primary transition-colors"
                      />
                    </div>
                  </div>

                  <div class="flex gap-2">
                    <div class="flex-1">
                      <label class="block text-[10px] font-bold text-text/70 mb-1">{{ t('common.label.width') }}</label>
                      <input
                        type="number"
                        v-model.number="activeObjWidth"
                        @input="updateTransformProperty('width', activeObjWidth)"
                        class="w-full bg-surface border border-primary/20 rounded-lg px-2 py-1.5 text-sm text-text focus:outline-none focus:border-primary transition-colors"
                        min="1"
                      />
                    </div>
                    <div class="flex-1">
                      <label class="block text-[10px] font-bold text-text/70 mb-1">{{ t('common.label.height') }}</label>
                      <input
                        type="number"
                        v-model.number="activeObjHeight"
                        @input="updateTransformProperty('height', activeObjHeight)"
                        class="w-full bg-surface border border-primary/20 rounded-lg px-2 py-1.5 text-sm text-text focus:outline-none focus:border-primary transition-colors"
                        min="1"
                      />
                    </div>
                  </div>

                  <div class="flex gap-2">
                    <div class="flex-1">
                      <label class="block text-[10px] font-bold text-text/70 mb-1">{{
                        t('master_data.sticker.rotation_label')
                      }}</label>
                      <input
                        type="number"
                        v-model.number="activeObjAngle"
                        @input="updateTransformProperty('angle', activeObjAngle)"
                        class="w-full bg-surface border border-primary/20 rounded-lg px-2 py-1.5 text-sm text-text focus:outline-none focus:border-primary transition-colors"
                      />
                    </div>
                    <div class="flex-1 flex gap-2">
                      <div class="flex-1">
                        <label class="block text-[10px] font-bold text-text/70 mb-1">{{ t('master_data.sticker.flip_x') }}</label>
                        <button
                          type="button"
                          :aria-label="t('master_data.sticker.flip_x')"
                          :aria-pressed="Boolean(activeObjFlipX)"
                          @click="updateTransformProperty('flipX', !activeObjFlipX)"
                          class="w-full py-1.5 rounded-lg border text-sm transition-all flex items-center justify-center cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                          :class="
                            activeObjFlipX
                              ? 'bg-primary/10 border-primary text-primary'
                              : 'bg-background border-secondary text-text/70 hover:border-primary/50'
                          "
                        >
                          <font-awesome-icon icon="fa-solid fa-arrows-left-right" />
                        </button>
                      </div>
                      <div class="flex-1">
                        <label class="block text-[10px] font-bold text-text/70 mb-1">{{ t('master_data.sticker.flip_y') }}</label>
                        <button
                          type="button"
                          :aria-label="t('master_data.sticker.flip_y')"
                          :aria-pressed="Boolean(activeObjFlipY)"
                          @click="updateTransformProperty('flipY', !activeObjFlipY)"
                          class="w-full py-1.5 rounded-lg border text-sm transition-all flex items-center justify-center cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                          :class="
                            activeObjFlipY
                              ? 'bg-primary/10 border-primary text-primary'
                              : 'bg-background border-secondary text-text/70 hover:border-primary/50'
                          "
                        >
                          <font-awesome-icon icon="fa-solid fa-arrows-up-down" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Alignment Tools -->
                <div class="space-y-4">
                  <label class="text-xs font-bold text-text/70 mb-1 block">
                    {{ t('master_data.sticker.align_objects') }}
                    <span class="font-normal opacity-70 text-[10px] ml-1"
                      >({{
                        activeObject.type === 'activeSelection'
                          ? t('master_data.sticker.align_relative_selection')
                          : t('master_data.sticker.align_relative_canvas')
                      }})
                      </span>
                  </label>
                  <div class="grid grid-cols-6 gap-2">
                    <button
                      type="button"
                      @click="alignObjects('left')"
                      class="py-2 rounded-lg border bg-background border-secondary text-text/70 hover:border-primary hover:text-primary transition-all flex items-center justify-center cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                      :title="t('master_data.sticker.align_left')"
                      :aria-label="t('master_data.sticker.align_left')"
                    >
                      <font-awesome-icon icon="fa-solid fa-arrow-left" />
                    </button>
                    <button
                      type="button"
                      @click="alignObjects('center')"
                      class="py-2 rounded-lg border bg-background border-secondary text-text/70 hover:border-primary hover:text-primary transition-all flex items-center justify-center cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                      :title="t('master_data.sticker.align_center_h')"
                      :aria-label="t('master_data.sticker.align_center_h')"
                    >
                      <font-awesome-icon icon="fa-solid fa-arrows-left-right" />
                    </button>
                    <button
                      type="button"
                      @click="alignObjects('right')"
                      class="py-2 rounded-lg border bg-background border-secondary text-text/70 hover:border-primary hover:text-primary transition-all flex items-center justify-center cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                      :title="t('master_data.sticker.align_right')"
                      :aria-label="t('master_data.sticker.align_right')"
                    >
                      <font-awesome-icon icon="fa-solid fa-arrow-right" />
                    </button>
                    <button
                      type="button"
                      @click="alignObjects('top')"
                      class="py-2 rounded-lg border bg-background border-secondary text-text/70 hover:border-primary hover:text-primary transition-all flex items-center justify-center cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                      :title="t('master_data.sticker.align_top')"
                      :aria-label="t('master_data.sticker.align_top')"
                    >
                      <font-awesome-icon icon="fa-solid fa-arrow-up" />
                    </button>
                    <button
                      type="button"
                      @click="alignObjects('middle')"
                      class="py-2 rounded-lg border bg-background border-secondary text-text/70 hover:border-primary hover:text-primary transition-all flex items-center justify-center cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                      :title="t('master_data.sticker.align_center_v')"
                      :aria-label="t('master_data.sticker.align_center_v')"
                    >
                      <font-awesome-icon icon="fa-solid fa-arrows-up-down" />
                    </button>
                    <button
                      type="button"
                      @click="alignObjects('bottom')"
                      class="py-2 rounded-lg border bg-background border-secondary text-text/70 hover:border-primary hover:text-primary transition-all flex items-center justify-center cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                      :title="t('master_data.sticker.align_bottom')"
                      :aria-label="t('master_data.sticker.align_bottom')"
                    >
                      <font-awesome-icon icon="fa-solid fa-arrow-down" />
                    </button>
                  </div>
                </div>

                <!-- Text Properties -->
                <div
                  v-if="
                    activeObject.type === 'i-text' || activeObject.type === 'text' || activeObject.type === 'textbox'
                  "
                  class="space-y-4 pt-4 border-t border-primary/10"
                >
                  <!-- Font Size -->
                  <div>
                    <label class="text-xs font-bold text-text/70 mb-1 flex justify-between">
                      <span>{{ t('master_data.sticker.font_size') }}</span>
                      <span class="text-primary">{{ activeObjFontSize }}px</span>
                    </label>
                    <input
                      type="range"
                      min="10"
                      max="120"
                      step="1"
                      v-model.number="activeObjFontSize"
                      @input="updateProperty('fontSize', activeObjFontSize)"
                      class="w-full accent-primary"
                    />
                  </div>

                  <!-- Font Weight & Alignment -->
                  <div class="flex gap-2">
                    <!-- Bold Toggle -->
                    <button
                      type="button"
                      aria-label="Bold"
                      :aria-pressed="activeObjFontWeight === 'bold'"
                      @click="updateProperty('fontWeight', activeObjFontWeight === 'bold' ? 'normal' : 'bold')"
                      class="flex-1 py-2 rounded-lg border text-sm font-bold transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                      :class="
                        activeObjFontWeight === 'bold'
                          ? 'bg-primary/10 border-primary text-primary'
                          : 'bg-background border-secondary text-text/70 hover:border-primary/50'
                      "
                    >
                      <font-awesome-icon icon="fa-solid fa-bold" />
                    </button>

                    <!-- Italic Toggle -->
                    <button
                      type="button"
                      aria-label="Italic"
                      :aria-pressed="activeObjFontStyle === 'italic'"
                      @click="updateProperty('fontStyle', activeObjFontStyle === 'italic' ? 'normal' : 'italic')"
                      class="flex-1 py-2 rounded-lg border text-sm font-bold transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                      :class="
                        activeObjFontStyle === 'italic'
                          ? 'bg-primary/10 border-primary text-primary'
                          : 'bg-background border-secondary text-text/70 hover:border-primary/50'
                      "
                    >
                      <font-awesome-icon icon="fa-solid fa-italic" />
                    </button>

                    <!-- Underline Toggle -->
                    <button
                      type="button"
                      aria-label="Underline"
                      :aria-pressed="Boolean(activeObjUnderline)"
                      @click="updateProperty('underline', !activeObjUnderline)"
                      class="flex-1 py-2 rounded-lg border text-sm font-bold transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                      :class="
                        activeObjUnderline
                          ? 'bg-primary/10 border-primary text-primary'
                          : 'bg-background border-secondary text-text/70 hover:border-primary/50'
                      "
                    >
                      <font-awesome-icon icon="fa-solid fa-underline" />
                    </button>

                    <!-- Strikethrough Toggle -->
                    <button
                      type="button"
                      aria-label="Strikethrough"
                      :aria-pressed="Boolean(activeObjLinethrough)"
                      @click="updateProperty('linethrough', !activeObjLinethrough)"
                      class="flex-1 py-2 rounded-lg border text-sm font-bold transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                      :class="
                        activeObjLinethrough
                          ? 'bg-primary/10 border-primary text-primary'
                          : 'bg-background border-secondary text-text/70 hover:border-primary/50'
                      "
                    >
                      <font-awesome-icon icon="fa-solid fa-strikethrough" />
                    </button>
                  </div>

                  <div class="flex gap-2">
                    <!-- Alignment Group -->
                    <div class="flex rounded-lg border border-secondary overflow-hidden flex-1">
                      <button
                        type="button"
                        aria-label="Align left"
                        :aria-pressed="activeObjTextAlign === 'left'"
                        @click="updateProperty('textAlign', 'left')"
                        class="flex-1 py-2 text-sm transition-all flex items-center justify-center hover:bg-secondary/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50"
                        :class="
                          activeObjTextAlign === 'left' ? 'bg-secondary text-primary' : 'bg-background text-text/70'
                        "
                      >
                        <font-awesome-icon icon="fa-solid fa-align-left" />
                      </button>
                      <button
                        type="button"
                        aria-label="Align center"
                        :aria-pressed="activeObjTextAlign === 'center'"
                        @click="updateProperty('textAlign', 'center')"
                        class="flex-1 py-2 text-sm transition-all border-x border-secondary flex items-center justify-center hover:bg-secondary/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50"
                        :class="
                          activeObjTextAlign === 'center' ? 'bg-secondary text-primary' : 'bg-background text-text/70'
                        "
                      >
                        <font-awesome-icon icon="fa-solid fa-align-center" />
                      </button>
                      <button
                        type="button"
                        aria-label="Align right"
                        :aria-pressed="activeObjTextAlign === 'right'"
                        @click="updateProperty('textAlign', 'right')"
                        class="flex-1 py-2 text-sm transition-all flex items-center justify-center hover:bg-secondary/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50"
                        :class="
                          activeObjTextAlign === 'right' ? 'bg-secondary text-primary' : 'bg-background text-text/70'
                        "
                      >
                        <font-awesome-icon icon="fa-solid fa-align-right" />
                      </button>
                    </div>

                    <!-- Vertical Align Group (originY) -->
                    <div
                      class="flex rounded-lg border border-secondary overflow-hidden flex-1"
                      v-if="
                        activeObject.type === 'textbox' ||
                        activeObject.type === 'i-text' ||
                        activeObject.type === 'text'
                      "
                    >
                      <button
                        type="button"
                        :aria-label="t('master_data.sticker.align_v_top_grow')"
                        :aria-pressed="activeObject.originY === 'top' || !activeObject.originY"
                        @click="setVerticalAlign('top')"
                        class="flex-1 py-2 text-sm transition-all flex items-center justify-center hover:bg-secondary/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50"
                        :class="
                          activeObject.originY === 'top' || !activeObject.originY
                            ? 'bg-secondary text-primary'
                            : 'bg-background text-text/70'
                        "
                        :title="t('master_data.sticker.align_v_top_grow')"
                      >
                        <font-awesome-icon icon="fa-solid fa-align-left" class="rotate-90" />
                      </button>
                      <button
                        type="button"
                        :aria-label="t('master_data.sticker.align_v_center_grow')"
                        :aria-pressed="activeObject.originY === 'center'"
                        @click="setVerticalAlign('center')"
                        class="flex-1 py-2 text-sm transition-all border-x border-secondary flex items-center justify-center hover:bg-secondary/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50"
                        :class="
                          activeObject.originY === 'center' ? 'bg-secondary text-primary' : 'bg-background text-text/70'
                        "
                        :title="t('master_data.sticker.align_v_center_grow')"
                      >
                        <font-awesome-icon icon="fa-solid fa-align-center" class="rotate-90" />
                      </button>
                      <button
                        type="button"
                        :aria-label="t('master_data.sticker.align_v_bottom_grow')"
                        :aria-pressed="activeObject.originY === 'bottom'"
                        @click="setVerticalAlign('bottom')"
                        class="flex-1 py-2 text-sm transition-all flex items-center justify-center hover:bg-secondary/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50"
                        :class="
                          activeObject.originY === 'bottom' ? 'bg-secondary text-primary' : 'bg-background text-text/70'
                        "
                        :title="t('master_data.sticker.align_v_bottom_grow')"
                      >
                        <font-awesome-icon icon="fa-solid fa-align-right" class="rotate-90" />
                      </button>
                    </div>
                  </div>
                </div>

                <!-- General Appearance Properties -->
                <div class="mt-4 space-y-4 pt-4 border-t border-primary/10" v-if="activeObject.type !== 'image'">
                  <!-- Colors -->
                  <div class="flex gap-4">
                    <div class="flex-1 min-w-0">
                      <label class="flex justify-between items-center text-[10px] font-bold text-text/70 mb-1">
                        <span>{{ t('master_data.sticker.main_color') }}</span>
                        <button type="button" @click="updateProperty('fill', 'transparent')" class="text-primary hover:underline font-normal text-[9px] rounded px-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">{{ t('master_data.sticker.transparent') }}</button>
                      </label>
                      <div class="flex items-center gap-1">
                        <input
                          type="color"
                          :value="(activeObjFill && activeObjFill.startsWith('#')) ? activeObjFill.substring(0, 7) : '#000000'"
                          @input="updateProperty('fill', $event.target.value)"
                          class="w-7 h-7 rounded cursor-pointer p-0 border-0 bg-transparent shrink-0"
                        />
                        <input
                          type="text"
                          v-model="activeObjFill"
                          @change="updateProperty('fill', activeObjFill)"
                          class="w-full min-w-0 text-[10px] bg-secondary/30 text-text rounded px-1.5 py-1 outline-none border border-transparent focus:border-primary/50 font-mono"
                          placeholder="rgba(0,0,0,0)"
                        />
                      </div>
                    </div>
                    <div class="flex-1 min-w-0">
                      <label class="flex justify-between items-center text-[10px] font-bold text-text/70 mb-1">
                        <span>{{ t('master_data.sticker.stroke_color') }}</span>
                        <button type="button" @click="updateProperty('stroke', 'transparent')" class="text-primary hover:underline font-normal text-[9px] rounded px-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">{{ t('master_data.sticker.transparent') }}</button>
                      </label>
                      <div class="flex items-center gap-1">
                        <input
                          type="color"
                          :value="(activeObjStroke && activeObjStroke.startsWith('#')) ? activeObjStroke.substring(0, 7) : '#000000'"
                          @input="updateProperty('stroke', $event.target.value)"
                          class="w-7 h-7 rounded cursor-pointer p-0 border-0 bg-transparent shrink-0"
                        />
                        <input
                          type="text"
                          v-model="activeObjStroke"
                          @change="updateProperty('stroke', activeObjStroke)"
                          class="w-full min-w-0 text-[10px] bg-secondary/30 text-text rounded px-1.5 py-1 outline-none border border-transparent focus:border-primary/50 font-mono"
                          placeholder="rgba(0,0,0,0)"
                        />
                      </div>
                    </div>
                  </div>

                  <!-- Stroke Width -->
                  <div>
                    <label class="text-xs font-bold text-text/70 mb-1 flex justify-between">
                      <span>{{ t('master_data.sticker.stroke_width') }}</span>
                      <span class="text-primary">{{ activeObjStrokeWidth }}px</span>
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="20"
                      step="1"
                      v-model.number="activeObjStrokeWidth"
                      @input="updateProperty('strokeWidth', activeObjStrokeWidth)"
                      class="w-full accent-primary"
                    />
                  </div>
                </div>

                <!-- Image Properties (placeholder jika diperlukan ke depannya) -->
              </div>

              <div
                v-else
                class="p-4 flex-1 bg-background/50 flex flex-col items-center justify-center text-center text-text/40"
              >
                <font-awesome-icon icon="fa-solid fa-mouse-pointer" class="text-3xl mb-2 opacity-50" />
                <p class="text-xs">{{ t('master_data.sticker.click_element_hint') }}</p>
              </div>
            </div>

            <!-- Canvas Area -->
            <div class="flex-1 p-0 flex relative bg-secondary/35 overflow-hidden" ref="canvasWrapper">
              <canvas ref="canvasEl" class="absolute inset-0"></canvas>

              <!-- FLOATING TOOLBAR: TAMBAH ELEMEN -->
              <div
                class="absolute bottom-6 left-1/2 -translate-x-1/2 bg-secondary/90 backdrop-blur-md border border-primary/20 p-2 rounded-2xl shadow-xl flex gap-2 z-10 hover:bg-secondary transition-colors"
              >
                <button
                  type="button"
                  @click="addText"
                  class="p-3 bg-background border border-secondary rounded-xl hover:border-primary/40 hover:text-primary hover:bg-primary/5 transition-all shadow-sm group w-12 h-12 flex items-center justify-center cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  :title="t('master_data.sticker.tool_static_text')"
                  :aria-label="t('master_data.sticker.tool_static_text')"
                >
                  <font-awesome-icon icon="fa-solid fa-font" class="text-lg text-text/50 group-hover:text-primary" />
                </button>

                <div class="relative group">
                  <button
                    type="button"
                    @click="toggleDynamicMenu"
                    class="p-3 bg-background border border-secondary rounded-xl hover:border-primary/40 hover:text-primary hover:bg-primary/5 transition-all shadow-sm group w-12 h-12 flex items-center justify-center cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                    :aria-expanded="isDynamicMenuOpen"
                    :title="t('master_data.sticker.tool_dynamic_data')"
                    :aria-label="t('master_data.sticker.tool_dynamic_data')"
                  >
                    <font-awesome-icon icon="fa-solid fa-tags" class="text-lg text-text/50 group-hover:text-primary" />
                  </button>

                  <!-- Dropdown -->
                  <transition
                    enter-active-class="transition ease-out duration-200"
                    enter-from-class="opacity-0 translate-y-2 scale-95"
                    enter-to-class="opacity-100 translate-y-0 scale-100"
                    leave-active-class="transition ease-in duration-150"
                    leave-from-class="opacity-100 translate-y-0 scale-100"
                    leave-to-class="opacity-0 translate-y-2 scale-95"
                  >
                    <div
                      v-if="isDynamicMenuOpen"
                      class="absolute bottom-[calc(100%+0.5rem)] left-1/2 -translate-x-1/2 bg-secondary/95 backdrop-blur-md border border-primary/20 rounded-xl shadow-xl flex flex-col min-w-[180px] overflow-hidden z-20 pb-1"
                    >
                      <div
                        class="px-3 py-2 text-[10px] font-bold text-text/50 uppercase tracking-widest border-b border-primary/10 mb-1 bg-background/50"
                      >
                        {{ t('master_data.sticker.select_variable') }}
                      </div>

                      <button
                        type="button"
                        @click="addSpecificText('produk')"
                        class="px-4 py-2.5 text-sm text-left hover:bg-primary/10 hover:text-primary transition-colors flex items-center gap-3 text-text/80 cursor-pointer focus-visible:outline-none focus-visible:bg-primary/10 focus-visible:text-primary"
                      >
                        <font-awesome-icon icon="fa-solid fa-box" class="w-4 opacity-70" /> {{ t('common.label.product_name') }}
                      </button>

                      <button
                        type="button"
                        @click="addSpecificText('sku')"
                        class="px-4 py-2.5 text-sm text-left hover:bg-primary/10 hover:text-primary transition-colors flex items-center gap-3 text-text/80 cursor-pointer focus-visible:outline-none focus-visible:bg-primary/10 focus-visible:text-primary"
                      >
                        <font-awesome-icon icon="fa-solid fa-barcode" class="w-4 opacity-70" /> {{ t('master_data.sticker.var_product_sku') }}
                      </button>

                      <button
                        type="button"
                        @click="addSpecificText('harga_rp')"
                        class="px-4 py-2.5 text-sm text-left hover:bg-primary/10 hover:text-primary transition-colors flex items-center gap-3 text-text/80 cursor-pointer focus-visible:outline-none focus-visible:bg-primary/10 focus-visible:text-primary"
                      >
                        <font-awesome-icon icon="fa-solid fa-money-bill" class="w-4 opacity-70" /> {{ t('master_data.sticker.var_price_rp') }}
                      </button>

                      <button
                        type="button"
                        @click="addSpecificText('tanggal')"
                        class="px-4 py-2.5 text-sm text-left hover:bg-primary/10 hover:text-primary transition-colors flex items-center gap-3 text-text/80 cursor-pointer focus-visible:outline-none focus-visible:bg-primary/10 focus-visible:text-primary"
                      >
                        <font-awesome-icon icon="fa-solid fa-calendar-day" class="w-4 opacity-70" /> {{ t('master_data.sticker.var_print_date') }}
                      </button>

                      <div class="h-px bg-primary/10 my-1 mx-2"></div>

                      <button
                        type="button"
                        @click="addDynamicText"
                        class="px-4 py-2.5 text-sm text-left hover:bg-primary/10 hover:text-primary transition-colors flex items-center gap-3 text-text/80 cursor-pointer focus-visible:outline-none focus-visible:bg-primary/10 focus-visible:text-primary"
                      >
                        <font-awesome-icon icon="fa-solid fa-plus" class="w-4 opacity-70" /> {{ t('master_data.sticker.var_custom_data') }}
                      </button>
                    </div>
                  </transition>
                </div>
                <button
                  type="button"
                  @click="openMediaPicker"
                  class="p-3 bg-background border border-secondary rounded-xl hover:border-primary/40 hover:text-primary hover:bg-primary/5 transition-all shadow-sm group w-12 h-12 flex items-center justify-center cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  :title="t('master_data.sticker.select_image')"
                  :aria-label="t('master_data.sticker.select_image')"
                >
                  <font-awesome-icon icon="fa-solid fa-image" class="text-lg text-text/50 group-hover:text-primary" />
                </button>
                <div class="w-px h-8 bg-primary/20 mx-1 self-center"></div>
                <button
                  type="button"
                  @click="addRectangle"
                  class="p-3 bg-background border border-secondary rounded-xl hover:border-primary/40 hover:text-primary hover:bg-primary/5 transition-all shadow-sm group w-12 h-12 flex items-center justify-center cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  :title="t('master_data.sticker.layer_rect')"
                  :aria-label="t('master_data.sticker.layer_rect')"
                >
                  <font-awesome-icon icon="fa-solid fa-square" class="text-lg text-text/50 group-hover:text-primary" />
                </button>
                <button
                  type="button"
                  @click="addCircle"
                  class="p-3 bg-background border border-secondary rounded-xl hover:border-primary/40 hover:text-primary hover:bg-primary/5 transition-all shadow-sm group w-12 h-12 flex items-center justify-center cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  :title="t('master_data.sticker.shape_circle')"
                  :aria-label="t('master_data.sticker.shape_circle')"
                >
                  <font-awesome-icon icon="fa-solid fa-circle" class="text-lg text-text/50 group-hover:text-primary" />
                </button>
                <button
                  type="button"
                  @click="addTriangle"
                  class="p-3 bg-background border border-secondary rounded-xl hover:border-primary/40 hover:text-primary hover:bg-primary/5 transition-all shadow-sm group w-12 h-12 flex items-center justify-center cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  :title="t('master_data.sticker.layer_triangle')"
                  :aria-label="t('master_data.sticker.layer_triangle')"
                >
                  <font-awesome-icon icon="fa-solid fa-caret-up" class="text-[26px] mb-[-4px] text-text/50 group-hover:text-primary" />
                </button>
                <button
                  type="button"
                  @click="addLine"
                  class="p-3 bg-background border border-secondary rounded-xl hover:border-primary/40 hover:text-primary hover:bg-primary/5 transition-all shadow-sm group w-12 h-12 flex items-center justify-center cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  :title="t('master_data.sticker.layer_line')"
                  :aria-label="t('master_data.sticker.layer_line')"
                >
                  <font-awesome-icon icon="fa-solid fa-minus" class="text-lg text-text/50 group-hover:text-primary" />
                </button>

                <div class="w-px h-8 bg-primary/20 mx-1 self-center"></div>

                <button
                  type="button"
                  @click="openBarcodeModal"
                  class="p-3 bg-background border border-secondary rounded-xl hover:border-primary/40 hover:text-primary hover:bg-primary/5 transition-all shadow-sm group w-12 h-12 flex items-center justify-center cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  :title="t('master_data.sticker.tool_barcode_qr')"
                  :aria-label="t('master_data.sticker.tool_barcode_qr')"
                >
                  <font-awesome-icon icon="fa-solid fa-qrcode" class="text-lg text-text/50 group-hover:text-primary" />
                </button>

                <!-- Undo / Redo Buttons -->
                <button
                  type="button"
                  @click="undo"
                  :disabled="historyIndex <= 0"
                  class="p-3 bg-background border border-secondary rounded-xl transition-all shadow-sm group w-12 h-12 flex items-center justify-center cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:opacity-50 disabled:cursor-not-allowed"
                  :class="historyIndex > 0 ? 'hover:border-primary/40 hover:text-primary hover:bg-primary/5' : ''"
                  :title="t('master_data.sticker.tool_undo')"
                  :aria-label="t('master_data.sticker.tool_undo')"
                >
                  <font-awesome-icon
                    icon="fa-solid fa-rotate-left"
                    class="text-lg"
                    :class="historyIndex > 0 ? 'text-text/50 group-hover:text-primary' : 'text-text/30'"
                  />
                </button>
                <button
                  type="button"
                  @click="redo"
                  :disabled="historyIndex >= historyStack.length - 1"
                  class="p-3 bg-background border border-secondary rounded-xl transition-all shadow-sm group w-12 h-12 flex items-center justify-center cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:opacity-50 disabled:cursor-not-allowed"
                  :class="
                    historyIndex < historyStack.length - 1
                      ? 'hover:border-primary/40 hover:text-primary hover:bg-primary/5'
                      : ''
                  "
                  :title="t('master_data.sticker.tool_redo')"
                  :aria-label="t('master_data.sticker.tool_redo')"
                >
                  <font-awesome-icon
                    icon="fa-solid fa-rotate-right"
                    class="text-lg"
                    :class="
                      historyIndex < historyStack.length - 1 ? 'text-text/50 group-hover:text-primary' : 'text-text/30'
                    "
                  />
                </button>
              </div>
            </div>

            <!-- Toolbar Kanan (Layers List) -->
            <div class="w-full lg:w-[20%] border-l border-primary/10 flex flex-col bg-secondary/30 h-full min-h-0">
              <div
                class="p-4 border-b border-primary/10 sticky top-0 bg-secondary/90 backdrop-blur-sm z-10 flex items-center justify-between"
              >
                <h4 class="text-xs font-bold text-text/50 uppercase tracking-widest flex items-center gap-2">
                  <font-awesome-icon icon="fa-solid fa-layer-group" /> {{ t('master_data.sticker.layer_list') }}
                </h4>
              </div>

              <div class="flex-1 min-h-0 p-2 flex flex-col gap-1 overflow-y-auto custom-scrollbar">
                <div v-if="canvasLayers.length === 0" class="text-center text-text/40 text-xs py-8">
                  {{ t('master_data.sticker.empty_layers') }}
                </div>
                <div
                  v-for="(layer, index) in canvasLayers"
                  :key="layer.id"
                  role="button"
                  tabindex="0"
                  :aria-pressed="Boolean(layer.isActive)"
                  draggable="true"
                  @dragstart="e => onDragStart(e, index)"
                  @dragover="e => onDragOver(e, index)"
                  @drop="e => onDrop(e, index)"
                  @dragend="onDragEnd"
                  @click="e => selectLayer(layer, e)"
                  @keydown.enter.self.prevent="e => selectLayer(layer, e)"
                  @keydown.space.self.prevent="e => selectLayer(layer, e)"
                  class="flex items-center justify-between p-1.5 rounded border cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50"
                  :class="[
                    layer.isActive
                      ? 'bg-primary/10 border-primary shadow-sm'
                      : 'bg-background border-secondary hover:border-primary/50',
                    dragOverLayerIndex === index ? 'border-t-2 border-t-primary' : '',
                    draggedLayerIndex === index ? 'opacity-50' : ''
                  ]"
                >
                  <!-- Layer Info -->
                  <div class="flex items-center gap-2 overflow-hidden flex-1">
                    <button
                      type="button"
                      @click.stop="toggleVisibilityLayer(layer)"
                      class="w-5 h-5 shrink-0 rounded flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                      :class="
                        !layer.isVisible
                          ? 'text-text/30 bg-secondary hover:text-text/50'
                          : 'text-primary/70 hover:text-primary'
                      "
                      :title="layer.isVisible ? t('master_data.sticker.hide_layer') : t('master_data.sticker.show_layer')"
                      :aria-label="layer.isVisible ? t('master_data.sticker.hide_layer') : t('master_data.sticker.show_layer')"
                    >
                      <font-awesome-icon
                        :icon="layer.isVisible ? 'fa-solid fa-eye' : 'fa-solid fa-eye-slash'"
                        class="text-[10px]"
                      />
                    </button>
                    <div
                      class="flex items-center gap-1 cursor-grab hover:text-primary text-text/30 shrink-0"
                      :title="t('master_data.sticker.drag_handle')"
                    >
                      <font-awesome-icon icon="fa-solid fa-grip-vertical" class="text-[10px]" />
                    </div>
                    <div
                      class="w-5 h-5 rounded bg-secondary/50 flex items-center justify-center shrink-0"
                      :class="layer.isActive ? 'text-primary' : 'text-text/50'"
                    >
                      <font-awesome-icon
                        v-if="layer.type === 'i-text' || layer.type === 'text'"
                        icon="fa-solid fa-font"
                        class="text-[10px]"
                      />
                      <font-awesome-icon
                        v-else-if="layer.type === 'rect'"
                        icon="fa-solid fa-square"
                        class="text-[10px]"
                      />
                      <font-awesome-icon
                        v-else-if="layer.type === 'circle'"
                        icon="fa-solid fa-circle"
                        class="text-[10px]"
                      />
                      <font-awesome-icon
                        v-else-if="layer.type === 'line'"
                        icon="fa-solid fa-minus"
                        class="text-[10px]"
                      />
                      <font-awesome-icon
                        v-else-if="layer.type === 'triangle'"
                        icon="fa-solid fa-caret-up"
                        class="text-[12px] mb-[-2px]"
                      />
                      <font-awesome-icon
                        v-else-if="layer.type === 'image'"
                        icon="fa-solid fa-image"
                        class="text-[10px]"
                      />
                      <font-awesome-icon v-else icon="fa-solid fa-cube" class="text-[10px]" />
                    </div>

                    <input
                      v-if="editingLayerId === layer.id"
                      v-model="editingLayerName"
                      @blur="saveLayerName(layer)"
                      @keyup.enter="saveLayerName(layer)"
                      @click.stop
                      ref="editingInput"
                      class="w-full text-[11px] font-semibold bg-surface border border-primary px-1 py-0.5 rounded outline-none text-text flex-1"
                      :placeholder="t('master_data.sticker.layer_name_placeholder')"
                      autofocus
                    />
                    <span
                      v-else
                      @dblclick.stop="startEditingLayer(layer)"
                      class="text-[11px] font-semibold truncate select-none flex-1"
                      :class="layer.isActive ? 'text-primary' : 'text-text/80'"
                      :title="t('master_data.sticker.layer_rename_hint')"
                    >
                      {{ layer.text }}
                    </span>
                  </div>

                  <!-- Layer Actions -->
                  <div class="flex items-center gap-1 shrink-0 ml-2">
                    <button
                      type="button"
                      @click.stop="toggleLockLayer(layer)"
                      class="w-5 h-5 rounded flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                      :class="
                        layer.isLocked
                          ? 'text-primary bg-primary/10 hover:bg-primary/20'
                          : 'text-text/30 hover:text-primary hover:bg-primary/5'
                      "
                      :title="layer.isLocked ? t('master_data.sticker.unlock_layer') : t('master_data.sticker.lock_layer')"
                      :aria-label="layer.isLocked ? t('master_data.sticker.unlock_layer') : t('master_data.sticker.lock_layer')"
                    >
                      <font-awesome-icon
                        :icon="layer.isLocked ? 'fa-solid fa-lock' : 'fa-solid fa-unlock'"
                        class="text-[10px]"
                      />
                    </button>
                  </div>
                </div>
              </div>

              <!-- Layer Actions (Bottom Bar) -->
              <div class="flex items-center justify-between p-2 bg-background border-t border-primary/10">
                <div class="flex gap-2 flex-1">
                  <!-- Blending Mode (disabled if no active object) -->
                  <select
                    v-if="activeObject"
                    v-model="activeObject.globalCompositeOperation"
                    @change="updateProperty('globalCompositeOperation', $event.target.value)"
                    class="bg-secondary/30 text-[10px] text-text rounded px-1 py-1 w-20 outline-none border border-transparent focus:border-primary/50"
                  >
                    <option value="source-over">Normal</option>
                    <option value="multiply">Multiply</option>
                    <option value="screen">Screen</option>
                    <option value="overlay">Overlay</option>
                    <option value="darken">Darken</option>
                    <option value="lighten">Lighten</option>
                  </select>
                  <select
                    v-else
                    disabled
                    class="bg-secondary/10 text-[10px] text-text/30 rounded px-1 py-1 w-20 outline-none border border-transparent"
                  >
                    <option>Normal</option>
                  </select>

                  <!-- Opacity -->
                  <div class="flex items-center gap-1 flex-1 px-1">
                    <span class="text-[9px] font-bold text-text/50 uppercase">Op</span>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      :disabled="!activeObject"
                      :value="activeObject ? activeObject.opacity : 1"
                      @input="activeObject ? updateProperty('opacity', parseFloat($event.target.value)) : null"
                      class="w-full h-1 bg-secondary rounded-lg appearance-none cursor-pointer"
                    />
                  </div>
                </div>
                <div class="flex items-center gap-1 border-l border-primary/10 pl-2 ml-1 shrink-0">
                  <button
                    type="button"
                    @click="groupSelected"
                    :disabled="!activeObject || activeObject.type !== 'activeselection'"
                    class="w-6 h-6 rounded flex items-center justify-center text-text/50 hover:bg-primary/10 hover:text-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    :title="t('master_data.sticker.group_objects')"
                    :aria-label="t('master_data.sticker.group_objects')"
                  >
                    <font-awesome-icon icon="fa-solid fa-object-group" class="text-[10px]" />
                  </button>
                  <button
                    type="button"
                    @click="ungroupSelected"
                    :disabled="!activeObject || activeObject.type !== 'group'"
                    class="w-6 h-6 rounded flex items-center justify-center text-text/50 hover:bg-primary/10 hover:text-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    :title="t('master_data.sticker.ungroup_objects')"
                    :aria-label="t('master_data.sticker.ungroup_objects')"
                  >
                    <font-awesome-icon icon="fa-solid fa-object-ungroup" class="text-[10px]" />
                  </button>
                  <button
                    type="button"
                    @click="duplicateSelected"
                    :disabled="!activeObject"
                    class="w-6 h-6 rounded flex items-center justify-center text-text/50 hover:bg-primary/10 hover:text-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    :title="t('master_data.sticker.duplicate_layer')"
                    :aria-label="t('master_data.sticker.duplicate_layer')"
                  >
                    <font-awesome-icon icon="fa-solid fa-copy" class="text-[10px]" />
                  </button>
                  <button
                    type="button"
                    @click="deleteSelected"
                    :disabled="!activeObject"
                    class="w-6 h-6 rounded flex items-center justify-center text-text/50 hover:bg-danger/10 hover:text-danger cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/50 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    :title="t('master_data.sticker.delete_layer')"
                    :aria-label="t('master_data.sticker.delete_layer')"
                  >
                    <font-awesome-icon icon="fa-solid fa-trash" class="text-[10px]" />
                  </button>
                </div>
              </div>

              <!-- MINIMAP -->
              <div class="mt-auto border-t border-primary/10 p-4 bg-background/50 sticky bottom-0 z-20">
                <h4
                  class="text-[10px] font-bold text-text/50 uppercase tracking-widest mb-2 flex items-center justify-between"
                >
                  <span class="flex items-center gap-2"
                    ><font-awesome-icon icon="fa-solid fa-map" /> {{ t('master_data.sticker.navigator_title') }}</span
                  >
                  <div class="flex items-center gap-2">
                    <button
                      type="button"
                      @click="centerCanvas"
                      class="text-primary hover:bg-primary/10 w-5 h-5 rounded flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                      :title="t('master_data.sticker.center_canvas')"
                      :aria-label="t('master_data.sticker.center_canvas')"
                    >
                      <font-awesome-icon icon="fa-solid fa-compress" />
                    </button>
                    <span
                      class="text-primary font-mono bg-primary/10 px-2 py-0.5 rounded"
                      :title="t('master_data.sticker.zoom_label')"
                    >
                      {{ Math.round(canvasZoom * 100) }}%
                    </span>
                  </div>
                </h4>
                <div
                  class="w-full h-32 bg-secondary rounded-xl border border-primary/20 relative flex items-center justify-center"
                >
                  <div
                    class="relative shadow-sm bg-white overflow-hidden border border-border"
                    :style="{ width: minimapImgWidth + 'px', height: minimapImgHeight + 'px' }"
                  >
                    <img v-if="minimapUrl" :src="minimapUrl" class="w-full h-full object-contain pointer-events-none" />

                    <!-- Viewport Indicator -->
                    <div
                      class="absolute border-2 border-primary bg-primary/10 pointer-events-none transition-all duration-75"
                      :style="{
                        left: `${minimapRect.left}%`,
                        top: `${minimapRect.top}%`,
                        width: `${minimapRect.width}%`,
                        height: `${minimapRect.height}%`
                      }"
                    ></div>
                  </div>
                </div>
                <p class="text-[9px] text-text/40 text-center mt-2 italic font-medium">
                  <span class="font-bold">Alt + Drag</span> {{ t('master_data.sticker.pan_hint') }}
                </p>
              </div>
            </div>
          </div>

          <!-- Footer / Action -->
          <div
            class="px-6 pt-2 border-t border-primary/10 bg-background/50 flex flex-col sm:flex-row justify-between items-center gap-4"
          >
            <!-- PENGATURAN KANVAS -->
            <div
              class="flex flex-wrap items-center gap-2 mr-auto bg-secondary/50 px-3 py-1.5 rounded-xl border border-primary/10"
            >
              <span class="text-[10px] font-bold text-text/50 uppercase tracking-widest whitespace-nowrap">
                <font-awesome-icon icon="fa-solid fa-expand" /> {{ t('master_data.sticker.canvas_label') }}
              </span>
              <select
                v-model="selectedPaperSize"
                class="bg-surface border border-primary/20 rounded-md px-2 py-1 text-xs font-bold text-text focus:outline-none focus:border-primary transition-colors min-w-[120px]"
              >
                <option :value="null">{{ t('master_data.sticker.custom_mm') }}</option>
                <option v-for="ps in paperSizes" :key="ps.id" :value="ps">
                  {{ ps.name }}
                </option>
              </select>

              <template v-if="!selectedPaperSize">
                <input
                  v-model.number="paperWidth"
                  @change="applyPaperSize"
                  type="number"
                  min="10"
                  class="w-14 bg-surface border border-primary/20 rounded-md px-2 py-1 text-sm font-bold text-text focus:outline-none focus:border-primary text-center"
                  :title="t('common.label.width')"
                />
                <span class="text-text/50 text-xs font-bold">x</span>
                <input
                  v-model.number="paperHeight"
                  @change="applyPaperSize"
                  type="number"
                  min="10"
                  class="w-14 bg-surface border border-primary/20 rounded-md px-2 py-1 text-sm font-bold text-text focus:outline-none focus:border-primary text-center"
                  :title="t('common.label.height')"
                />
              </template>
              <template v-else>
                <span
                  class="text-xs font-mono font-bold text-text bg-background px-2 py-1 rounded-md border border-primary/10"
                >
                  {{ selectedPaperSize.labelWidth }} x {{ selectedPaperSize.labelHeight }} mm
                </span>
              </template>
            </div>

            <div class="flex-1 w-full max-w-sm ml-auto">
              <input
                v-model="templateName"
                type="text"
                :placeholder="t('master_data.sticker.template_name_placeholder')"
                class="w-full bg-secondary border border-primary/20 rounded-xl px-4 py-2.5 text-sm font-bold text-text focus:outline-none focus:border-primary shadow-inner"
              />
            </div>

            <div class="flex gap-3">
              <BaseButton variant="outline" tone="neutral" @click="$emit('close')">
                {{ t('common.btn.cancel') }}
              </BaseButton>
              <BaseButton
                variant="solid"
                tone="primary"
                icon="fa-solid fa-save"
                :loading="isSaving"
                :loading-text="t('common.status.saving')"
                @click="saveTemplate"
              >
                {{ t('common.btn.save') }}
              </BaseButton>
            </div>
          </div>
        </div>
      </div>
    </transition>

    <!-- Media Picker Modal -->
    <MediaPickerModal :show="isMediaPickerOpen" @close="closeMediaPicker" @select="insertMediaToCanvas" />

    <!-- Barcode / QR Code Modal -->
    <BaseModal :show="isBarcodeModalOpen" maxWidth="max-w-md" @close="closeBarcodeModal">
      <template #title>
        <span class="flex items-center gap-2">
          <font-awesome-icon icon="fa-solid fa-qrcode" class="text-primary" />
          {{ t('master_data.sticker.barcode_modal_title') }}
        </span>
      </template>

      <div class="space-y-4 py-2">
        <div>
          <label class="block text-sm font-bold text-text/70 mb-2">{{ t('master_data.sticker.barcode_code_type') }}</label>
          <div class="grid grid-cols-2 gap-3">
            <button
              type="button"
              :aria-pressed="barcodeConfig.type === 'barcode'"
              @click="barcodeConfig.type = 'barcode'"
              class="py-3 px-4 rounded-xl border flex flex-col items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              :class="
                barcodeConfig.type === 'barcode'
                  ? 'bg-primary/10 border-primary text-primary'
                  : 'bg-background border-secondary text-text/60 hover:border-primary/50'
              "
            >
              <font-awesome-icon icon="fa-solid fa-barcode" class="text-2xl" />
              <span class="text-xs font-bold">{{ t('master_data.sticker.barcode_code128') }}</span>
            </button>
            <button
              type="button"
              :aria-pressed="barcodeConfig.type === 'qrcode'"
              @click="barcodeConfig.type = 'qrcode'"
              class="py-3 px-4 rounded-xl border flex flex-col items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              :class="
                barcodeConfig.type === 'qrcode'
                  ? 'bg-primary/10 border-primary text-primary'
                  : 'bg-background border-secondary text-text/60 hover:border-primary/50'
              "
            >
              <font-awesome-icon icon="fa-solid fa-qrcode" class="text-2xl" />
              <span class="text-xs font-bold">{{ t('master_data.sticker.qr_code') }}</span>
            </button>
          </div>
        </div>

        <div>
          <label class="block text-sm font-bold text-text/70 mb-2">{{ t('master_data.sticker.barcode_value_label') }}</label>
          <input
            type="text"
            v-model="barcodeConfig.value"
            :placeholder="t('master_data.sticker.barcode_value_placeholder')"
            class="w-full bg-surface border border-primary/20 rounded-xl px-4 py-2.5 text-text focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all"
          />
          <p class="text-xs text-text/50 mt-2">
            {{ t('master_data.sticker.barcode_value_hint_prefix') }}
            <code class="bg-secondary px-1 py-0.5 rounded text-primary" v-pre>{{ nama_variabel }}</code>
            {{ t('master_data.sticker.barcode_value_hint_suffix') }}
          </p>
        </div>

        <div v-if="barcodeConfig.type === 'barcode'" class="flex items-center pt-2">
          <BaseSwitch v-model="barcodeConfig.displayValue" tone="primary">
            <span class="font-bold text-text/80">{{ t('master_data.sticker.barcode_show_text') }}</span>
          </BaseSwitch>
        </div>
      </div>

      <template #footer>
        <BaseButton variant="ghost" tone="neutral" @click="closeBarcodeModal">
          {{ t('common.btn.cancel') }}
        </BaseButton>
        <BaseButton variant="solid" tone="primary" icon="fa-solid fa-check" @click="addBarcode">
          {{ t('master_data.sticker.barcode_add_to_canvas') }}
        </BaseButton>
      </template>
    </BaseModal>
  </Teleport>
</template>

<style scoped>
.modal-fade-enter-active,
.modal-fade-leave-active {
  transition:
    opacity 0.3s ease,
    transform 0.3s ease;
}

.modal-fade-enter-from,
.modal-fade-leave-to {
  opacity: 0;
  transform: scale(0.98);
}
</style>
