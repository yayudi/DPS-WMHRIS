<script setup>
import { ref, watch, computed } from 'vue'
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { stickerApi } from '@/modules/master_data/infrastructure/sticker.api'
import { useToast } from '@/core/presentation/composables/useToast'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { cue } from '@/core/presentation/composables/useCue'

const props = defineProps({
  show: { type: Boolean, required: true }
})
const emit = defineEmits(['close', 'updated'])
const { toast } = useToast()
const { t } = useI18n()

const paperSizes = ref([])
const isLoading = ref(false)
const showForm = ref(false)

const formData = ref({
  id: null,
  name: '',
  topMargin: 0,
  sideMargin: 0,
  verticalPitch: 0,
  horizontalPitch: 0,
  labelHeight: 0,
  labelWidth: 0,
  numberAcross: 1,
  numberDown: 1,
  pageWidth: 0,
  pageHeight: 0
})

const fetchPaperSizes = async () => {
  isLoading.value = true
  try {
    const data = await stickerApi.fetchPaperSizes()
    paperSizes.value = Array.isArray(data) ? data : data?.data || []
  } catch (error) {
    console.error(error)
    toast(t('master_data.paper.load_error'), 'error')
  } finally {
    isLoading.value = false
  }
}
watch(() => props.show, (newVal) => {
  if (newVal && paperSizes.value.length === 0) {
    fetchPaperSizes()
  }
}, { immediate: true })

const openAddForm = () => {
  formData.value = {
    id: null,
    name: '',
    topMargin: 0,
    sideMargin: 0,
    verticalPitch: 40,
    horizontalPitch: 80,
    labelHeight: 40,
    labelWidth: 80,
    numberAcross: 1,
    numberDown: 1,
    pageWidth: 80,
    pageHeight: 40
  }
  showForm.value = true
}

const editPaperSize = item => {
  formData.value = { ...item }
  showForm.value = true
}

const deletePaperSize = async id => {
  const confirmed = await cue.confirm({ title: t('master_data.paper.confirm_delete'), variant: 'danger' })
  if (!confirmed) return

  try {
    const res = await stickerApi.deletePaperSize(id)
    toast(res?.message || t('common.status.success'), 'success')
    fetchPaperSizes()
    emit('updated')
  } catch (error) {
    console.error(error)
    cue.alert(error?.response?.data?.message || t('master_data.paper.delete_error'))
  }
}

const submitForm = async () => {
  if (
    !formData.value.name ||
    !formData.value.labelWidth ||
    !formData.value.labelHeight ||
    !formData.value.pageWidth ||
    !formData.value.pageHeight
  ) {
    toast(t('master_data.paper.validation_required'), 'warning')
    return
  }

  try {
    let res
    if (formData.value.id) {
      res = await stickerApi.updatePaperSize(formData.value.id, formData.value)
    } else {
      res = await stickerApi.createPaperSize(formData.value)
    }

    toast(res?.message || t('common.status.success'), 'success')
    showForm.value = false
    fetchPaperSizes()
    emit('updated')
  } catch (error) {
    console.error(error)
    cue.alert(error?.response?.data?.message || t('master_data.paper.save_error'))
  }
}

const previewScale = computed(() => {
  const maxDim = Math.max(formData.value.pageWidth || 1, formData.value.pageHeight || 1)
  // Fit within a 280px box
  return 280 / maxDim
})
</script>

<template>
  <transition name="modal-fade">
    <div v-if="show" class="fixed inset-0 z-[110] flex items-center justify-center">
      <div class="absolute inset-0 bg-black/60 backdrop-blur-sm" @click="$emit('close')"></div>

      <div
        class="bg-secondary w-full max-w-5xl max-h-[95vh] rounded-2xl shadow-2xl relative flex flex-col border border-secondary/20 z-10 m-4"
      >
        <!-- Header -->
        <div
          class="p-5 border-b border-primary/10 flex justify-between items-center bg-background/50 rounded-t-2xl shrink-0"
        >
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center text-primary">
              <font-awesome-icon icon="fa-solid fa-ruler-combined" />
            </div>
            <div>
              <h3 class="text-xl font-bold text-text">{{ t('master_data.paper.modal_title') }}</h3>
              <p class="text-sm text-text/60">{{ t('master_data.paper.modal_subtitle') }}</p>
            </div>
          </div>
          <button
            @click="$emit('close')"
            class="text-text/50 hover:text-accent transition-colors w-8 h-8 rounded-full hover:bg-accent/10 flex items-center justify-center"
          >
            <font-awesome-icon icon="fa-solid fa-times" />
          </button>
        </div>

        <!-- Body -->
        <div class="p-6 overflow-y-auto custom-scrollbar flex-1 relative">
          <!-- Form Mode -->
          <div v-if="showForm" class="flex flex-col lg:flex-row gap-6">
            <!-- Left: Inputs -->
            <div class="flex-1 space-y-4">
              <div class="space-y-1">
                <label class="text-sm font-bold text-text/70">{{ t('master_data.paper.label_name') }}</label>
                <input
                  v-model="formData.name"
                  type="text"
                  class="w-full bg-background border border-primary/20 rounded-lg px-4 py-2 text-text focus:outline-none focus:border-primary"
                  :placeholder="t('master_data.paper.label_name_placeholder')"
                />
              </div>

              <div class="grid grid-cols-2 gap-4">
                <div class="space-y-1">
                  <label class="text-sm font-bold text-text/70">{{ t('master_data.paper.side_margin') }}</label>
                  <input
                    v-model.number="formData.sideMargin"
                    type="number"
                    step="0.1"
                    class="w-full bg-background border border-primary/20 rounded-lg px-3 py-1.5 text-text focus:outline-none focus:border-primary"
                  />
                </div>
                <div class="space-y-1">
                  <label class="text-sm font-bold text-text/70">{{ t('master_data.paper.top_margin') }}</label>
                  <input
                    v-model.number="formData.topMargin"
                    type="number"
                    step="0.1"
                    class="w-full bg-background border border-primary/20 rounded-lg px-3 py-1.5 text-text focus:outline-none focus:border-primary"
                  />
                </div>

                <div class="space-y-1">
                  <label class="text-sm font-bold text-text/70">{{ t('master_data.paper.horizontal_pitch') }}</label>
                  <input
                    v-model.number="formData.horizontalPitch"
                    type="number"
                    step="0.1"
                    class="w-full bg-background border border-primary/20 rounded-lg px-3 py-1.5 text-text focus:outline-none focus:border-primary"
                    :title="t('master_data.paper.horizontal_pitch_tooltip')"
                  />
                </div>
                <div class="space-y-1">
                  <label class="text-sm font-bold text-text/70">{{ t('master_data.paper.vertical_pitch') }}</label>
                  <input
                    v-model.number="formData.verticalPitch"
                    type="number"
                    step="0.1"
                    class="w-full bg-background border border-primary/20 rounded-lg px-3 py-1.5 text-text focus:outline-none focus:border-primary"
                    :title="t('master_data.paper.vertical_pitch_tooltip')"
                  />
                </div>

                <div class="space-y-1">
                  <label class="text-sm font-bold text-text/70">{{ t('master_data.paper.label_width') }}</label>
                  <input
                    v-model.number="formData.labelWidth"
                    type="number"
                    step="0.1"
                    class="w-full bg-background border border-primary/20 rounded-lg px-3 py-1.5 text-text focus:outline-none focus:border-primary"
                  />
                </div>
                <div class="space-y-1">
                  <label class="text-sm font-bold text-text/70">{{ t('master_data.paper.label_height') }}</label>
                  <input
                    v-model.number="formData.labelHeight"
                    type="number"
                    step="0.1"
                    class="w-full bg-background border border-primary/20 rounded-lg px-3 py-1.5 text-text focus:outline-none focus:border-primary"
                  />
                </div>

                <div class="space-y-1">
                  <label class="text-sm font-bold text-text/70">{{ t('master_data.paper.number_across') }}</label>
                  <input
                    v-model.number="formData.numberAcross"
                    type="number"
                    step="1"
                    class="w-full bg-background border border-primary/20 rounded-lg px-3 py-1.5 text-text focus:outline-none focus:border-primary"
                    :title="t('master_data.paper.number_across_tooltip')"
                  />
                </div>
                <div class="space-y-1">
                  <label class="text-sm font-bold text-text/70">{{ t('master_data.paper.number_down') }}</label>
                  <input
                    v-model.number="formData.numberDown"
                    type="number"
                    step="1"
                    class="w-full bg-background border border-primary/20 rounded-lg px-3 py-1.5 text-text focus:outline-none focus:border-primary"
                    :title="t('master_data.paper.number_down_tooltip')"
                  />
                </div>

                <div class="space-y-1">
                  <label class="text-sm font-bold text-text/70">{{ t('master_data.paper.page_width') }}</label>
                  <input
                    v-model.number="formData.pageWidth"
                    type="number"
                    step="0.1"
                    class="w-full bg-background border border-primary/20 rounded-lg px-3 py-1.5 text-text focus:outline-none focus:border-primary"
                  />
                </div>
                <div class="space-y-1">
                  <label class="text-sm font-bold text-text/70">{{ t('master_data.paper.page_height') }}</label>
                  <input
                    v-model.number="formData.pageHeight"
                    type="number"
                    step="0.1"
                    class="w-full bg-background border border-primary/20 rounded-lg px-3 py-1.5 text-text focus:outline-none focus:border-primary"
                  />
                </div>
              </div>
            </div>

            <!-- Right: Live Preview -->
            <div class="w-full lg:w-[350px] shrink-0 flex flex-col gap-4">
              <div class="bg-background rounded-xl border border-primary/20 p-4 flex flex-col h-full">
                <h4 class="font-bold text-text/80 text-sm mb-4 text-center">{{ t('master_data.sticker.live_preview') }}</h4>
                <div
                  class="flex-1 w-full bg-gray-200/50 dark:bg-gray-800/50 rounded-lg flex items-center justify-center overflow-hidden border border-gray-300 dark:border-gray-700 min-h-[300px]"
                >
                  <!-- The virtual Page -->
                  <div
                    class="bg-white shadow-sm relative overflow-hidden"
                    :style="{
                      width: formData.pageWidth + 'px',
                      height: formData.pageHeight + 'px',
                      transform: `scale(${previewScale})`,
                      transformOrigin: 'center center'
                    }"
                  >
                    <!-- Render each label block -->
                    <template v-for="r in formData.numberDown || 1" :key="'r' + r">
                      <template v-for="c in formData.numberAcross || 1" :key="'c' + c">
                        <div
                          class="absolute bg-primary/20 border border-primary flex items-center justify-center"
                          :style="{
                            width: formData.labelWidth + 'px',
                            height: formData.labelHeight + 'px',
                            top: formData.topMargin + (r - 1) * formData.verticalPitch + 'px',
                            left: formData.sideMargin + (c - 1) * formData.horizontalPitch + 'px'
                          }"
                        >
                          <span
                            v-if="formData.numberAcross <= 5 && formData.numberDown <= 10"
                            class="text-[6px] text-primary font-bold opacity-50 select-none"
                            >{{ t('master_data.paper.preview_label') }}</span
                          >
                        </div>
                      </template>
                    </template>
                  </div>
                </div>
                <div class="text-xs text-text/50 mt-3 text-center">
                  {{ t('master_data.paper.preview_disclaimer') }}
                </div>
              </div>

              <div class="flex justify-end gap-3 mt-auto">
                <button
                  @click="showForm = false"
                  class="px-5 py-2 rounded-xl font-bold text-text bg-secondary border border-primary/20 hover:bg-background transition-colors"
                >
                  {{ t('common.btn.cancel') }}
                </button>
                <button
                  @click="submitForm"
                  class="px-5 py-2 rounded-xl font-bold text-white bg-primary hover:bg-primary/90 transition-colors shadow-lg shadow-primary/30"
                >
                  {{ t('common.btn.save') }}
                </button>
              </div>
            </div>
          </div>

          <!-- List Mode -->
          <div v-else>
            <div class="flex justify-between items-center mb-6">
              <h4 class="font-bold text-text">{{ t('master_data.paper.saved_list_title') }}</h4>
              <button
                @click="openAddForm"
                class="text-xs px-4 py-2 bg-primary/10 text-primary rounded-xl font-bold hover:bg-primary hover:text-white transition-colors flex items-center gap-2"
              >
                <font-awesome-icon icon="fa-solid fa-plus" /> {{ t('master_data.paper.btn_create') }}
              </button>
            </div>

            <div v-if="isLoading" class="text-center py-12 text-text/50">
              <font-awesome-icon icon="fa-solid fa-circle-notch" class="fa-spin text-2xl text-primary mb-3" />
              <div>{{ t('common.status.loading') }}</div>
            </div>

            <div
              v-else-if="paperSizes.length === 0"
              class="text-center py-12 text-text/50 border-2 border-dashed border-primary/20 rounded-2xl"
            >
              {{ t('master_data.paper.empty_list') }}
            </div>

            <div v-else class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div
                v-for="item in paperSizes"
                :key="item.id"
                class="p-5 bg-background border border-primary/20 rounded-2xl relative group hover:border-primary/50 transition-colors"
              >
                <div class="absolute top-4 right-4 flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    @click="editPaperSize(item)"
                    class="w-8 h-8 rounded-lg bg-accent/10 text-accent hover:bg-accent hover:text-white flex items-center justify-center transition-colors shadow-sm"
                  >
                    <font-awesome-icon icon="fa-solid fa-pen" class="text-xs" />
                  </button>
                  <button
                    @click="deletePaperSize(item.id)"
                    class="w-8 h-8 rounded-lg bg-danger/10 text-danger hover:bg-danger hover:text-white flex items-center justify-center transition-colors shadow-sm"
                  >
                    <font-awesome-icon icon="fa-solid fa-trash" class="text-xs" />
                  </button>
                </div>

                <div class="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center mb-3">
                  <font-awesome-icon
                    :icon="item.numberAcross > 1 ? 'fa-solid fa-border-all' : 'fa-solid fa-receipt'"
                    class="text-lg"
                  />
                </div>

                <div class="font-bold text-text text-lg pr-16 mb-1">{{ item.name }}</div>

                <div class="space-y-1.5 mt-4 text-sm">
                  <div class="flex justify-between border-b border-primary/10 pb-1">
                    <span class="text-text/60">{{ t('master_data.paper.page_size_label') }}</span>
                    <span class="font-mono font-medium text-text">{{ item.pageWidth }} × {{ item.pageHeight }} mm</span>
                  </div>
                  <div class="flex justify-between border-b border-primary/10 pb-1">
                    <span class="text-text/60">{{ t('master_data.paper.label_size_label') }}</span>
                    <span class="font-mono font-medium text-text"
                      >{{ item.labelWidth }} × {{ item.labelHeight }} mm</span
                    >
                  </div>
                  <div class="flex justify-between pb-1">
                    <span class="text-text/60">{{ t('master_data.paper.layout_label') }}</span>
                    <span class="font-medium text-text"
                      >{{
                        t('master_data.paper.layout_value', { across: item.numberAcross, down: item.numberDown })
                      }}</span
                    >
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </transition>
</template>
