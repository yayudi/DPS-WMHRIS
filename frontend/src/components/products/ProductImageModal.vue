<!-- frontend/src/components/products/ProductImageModal.vue -->
<script setup>
import { swalConfirm } from '@/composables/useSweetAlert'
import { ref, computed, watch, onMounted, onUnmounted, defineAsyncComponent } from 'vue'
import { useToast } from '@/composables/useToast.js'
import { useAuthStore } from '@/stores/auth.js'
import axios from '@/api/axios.js'
import { uploadMediaToR2 } from '@/utils/mediaUploader.js'
import apiClient from '@/api/axios'
import { fetchProductById } from '@/api/helpers/products.js'
import { resolveUrl } from '@/composables/useImageUrl'
import { useMediaQueue } from '@/composables/useMediaQueue.js'
import MediaCard from '@/components/common/MediaCard.vue'
import MediaActionBar from '@/components/common/MediaActionBar.vue'
import MediaLightbox from '@/components/common/MediaLightbox.vue'
import BaseModal from '@/components/ui/BaseModal.vue'
import { useFirebaseSync } from '@/composables/useFirebaseSync.js'
import MediaPickerModal from '@/components/shared/MediaPickerModal.vue'
const ImageCropperModal = defineAsyncComponent(() => import('@/views/media/ImageCropperModal.vue'))

const props = defineProps({
  show: Boolean,
  productData: Object
})

const emit = defineEmits(['close', 'refresh'])

const { toast } = useToast()
const authStore = useAuthStore()

const loading = ref(false)
const fetching = ref(false)
const existingImages = ref([])
const isLightboxOpen = ref(false)
const lightboxIndex = ref(0)
const isMediaPickerOpen = ref(false)
const isDragging = ref(false)
const uploadTagsStr = ref('')

const {
  files: selectedImages,
  titles: fileTitles,
  previews: filePreviews,
  autoCropProcessing: autoCropAllProcessing,
  addFiles,
  removeAt: removeSelectedImage,
  replaceAt,
  clear: clearQueue,
  autoCropAll: runAutoCropAll,
  handlePaste: queueHandlePaste,
  findGenericTitleIndex
} = useMediaQueue()

const excludedMediaIds = computed(() =>
  existingImages.value.map(img => img.media_id).filter(id => id !== null && id !== undefined)
)

const linkMediaIds = async mediaIds => {
  if (!props.productData?.id || !mediaIds?.length) return
  loading.value = true
  try {
    const { data } = await axios.post(`/products/${props.productData.id}/link-media`, {
      mediaIds
    })
    if (data.success) {
      toast(data.message || 'Media berhasil ditautkan.', 'success')
      await fetchImages()
      emit('refresh')
    }
  } catch (error) {
    console.error(error)
    const msg = error.response?.data?.message || 'Gagal menautkan media.'
    toast(msg, 'error')
  } finally {
    loading.value = false
  }
}

const handleMediaSelect = media => linkMediaIds([media.id])
const handleMediaSelectMultiple = mediaList => linkMediaIds(mediaList.map(m => m.id))

/** Map existingImages to the shape MediaLightbox expects */
const lightboxImages = computed(() =>
  existingImages.value.map(img => ({
    main_path: img.image_path,
    thumbnail_path: img.thumbnail_path || img.image_path,
    title: img.title || 'Gambar Produk'
  }))
)

const canUpload = computed(() => authStore.hasPermission('product.image.upload'))
const canDelete = computed(() => authStore.hasPermission('product.image.delete'))

async function fetchImages() {
  if (!props.productData?.id) return
  fetching.value = true
  try {
    const fullData = await fetchProductById(props.productData.id)
    existingImages.value = fullData?.images ? fullData.images : []
  } catch (error) {
    console.error('Fetch Images Error:', error)
  } finally {
    fetching.value = false
  }
}

// Auto-refresh gambar di modal jika ada pengguna lain yang menambah/menghapus gambar atau media
useFirebaseSync('MASTER_DATA', ['REFRESH_PRODUCTS', 'REFRESH_MEDIA'], () => {
  if (props.show) {
    fetchImages()
  }
})

const handlePaste = event => {
  if (!canUpload.value) return
  const { rejectedCount } = queueHandlePaste(event, { isActive: props.show })
  if (rejectedCount > 0) {
    toast('Beberapa item clipboard bukan gambar dan diabaikan.', 'warning')
  }
}

onMounted(() => {
  window.addEventListener('paste', handlePaste)
})

onUnmounted(() => {
  window.removeEventListener('paste', handlePaste)
})

watch(
  () => props.show,
  val => {
    if (val) {
      loading.value = false
      isDragging.value = false
      uploadTagsStr.value = ''
      clearQueue()
      existingImages.value = []
      fetchImages()
    } else {
      isDragging.value = false
      clearQueue()
    }
  }
)

function handleImageUpload(event) {
  const { rejectedCount } = addFiles(event.target.files)
  if (rejectedCount > 0) {
    toast('Beberapa file bukan gambar dan diabaikan.', 'warning')
  }
  event.target.value = ''
}

const handleDrop = event => {
  isDragging.value = false
  if (!canUpload.value || loading.value) return
  const { addedCount, rejectedCount } = addFiles(event.dataTransfer?.files)
  if (rejectedCount > 0 && addedCount === 0) {
    toast('Hanya format file gambar yang didukung.', 'warning')
  } else if (rejectedCount > 0) {
    toast('Beberapa file bukan gambar dan diabaikan.', 'warning')
  }
}

const autoCropAll = async () => {
  try {
    await runAutoCropAll()
  } catch (error) {
    console.error('Auto crop failed:', error)
    toast('Gagal melakukan auto-crop.', 'error')
  }
}

const isCropperOpen = ref(false)
const currentEditIndex = ref(-1)
const currentEditFile = ref(null)

const openCropper = index => {
  currentEditIndex.value = index
  currentEditFile.value = selectedImages.value[index]
  isCropperOpen.value = true
}

const handleCroppedSave = newFile => {
  if (currentEditIndex.value !== -1) {
    replaceAt(currentEditIndex.value, newFile)
  }
}

async function saveNewImages() {
  if (selectedImages.value.length === 0 || !props.productData?.id) return

  const invalidIndex = findGenericTitleIndex()
  if (invalidIndex !== -1) {
    toast(`Silakan ubah nama file "${fileTitles.value[invalidIndex]}" menjadi lebih deskriptif.`, 'warning')
    return
  }

  loading.value = true
  const tags = uploadTagsStr.value
    .trim()
    .split(',')
    .map(t => t.trim())
    .filter(Boolean)

  try {
    const count = selectedImages.value.length
    const data = await uploadMediaToR2(apiClient, selectedImages.value, fileTitles.value, tags, [props.productData.id])

    if (data.success) {
      toast(`${count} gambar berhasil diunggah.`, 'success')
      clearQueue()
      uploadTagsStr.value = ''
      await fetchImages()
      emit('refresh')
    }
  } catch (error) {
    const errData = error.response?.data || error
    if (errData?.error_code === 'DUPLICATE_MEDIA') {
      const idInfo = errData.duplicateOf ? ` (ID aset: ${errData.duplicateOf})` : ''
      toast(`Duplikat: ${errData.message}${idInfo}`, 'warning')
    } else if (!error.response) {
      toast(error.message || 'Gagal mengunggah gambar.', 'error')
    } else {
      console.error(error)
    }
  } finally {
    loading.value = false
  }
}

async function deleteImage(imageId) {
  if (!(await swalConfirm('Lepaskan gambar dari produk ini? File media tetap tersimpan di Galeri Media.'))) return

  loading.value = true
  try {
    const { data } = await axios.delete(`/products/${props.productData.id}/images/${imageId}`)
    if (data.success) {
      toast('Tautan gambar dilepaskan dari produk.', 'success')
      await fetchImages()
      emit('refresh')
    }
  } catch (error) {
    console.error(error)
  } finally {
    loading.value = false
  }
}

async function setPrimary(imageId) {
  loading.value = true
  try {
    const { data } = await axios.put(`/products/${props.productData.id}/images/${imageId}/primary`)
    if (data.success) {
      toast('Gambar utama diperbarui.', 'success')
      await fetchImages()
      emit('refresh')
    }
  } catch (error) {
    console.error(error)
  } finally {
    loading.value = false
  }
}

async function moveImage(index, direction) {
  const targetIndex = index + direction
  if (targetIndex < 0 || targetIndex >= existingImages.value.length || loading.value) return

  const reordered = [...existingImages.value]
  const [moved] = reordered.splice(index, 1)
  reordered.splice(targetIndex, 0, moved)

  loading.value = true
  try {
    const orderedImageIds = reordered.map(img => Number(img.id))
    const { data } = await axios.put(`/products/${props.productData.id}/images/reorder`, {
      orderedImageIds
    })
    if (data.success) {
      existingImages.value = reordered
      toast('Urutan gambar diperbarui.', 'success')
      emit('refresh')
    }
  } catch (error) {
    console.error('Reorder images failed:', error)
    await fetchImages()
  } finally {
    loading.value = false
  }
}

const getImageUrl = resolveUrl
</script>

<template>
  <BaseModal :show="show" @close="$emit('close')" maxWidth="max-w-4xl">
    <template #title>
      <div class="-mt-1">
        <h3 class="font-bold text-lg text-text">Galeri Produk</h3>
        <p class="text-xs text-text/60 font-mono font-normal mt-1">
          {{ productData?.sku }} - {{ productData?.name }}
        </p>
      </div>
    </template>

    <div class="flex flex-col gap-6 h-full pb-6 overflow-y-auto custom-scrollbar">
      <div v-if="fetching" class="flex flex-col items-center justify-center py-12 text-text/40">
        <font-awesome-icon icon="fa-solid fa-spinner" class="animate-spin text-3xl mb-3" />
        <span class="text-sm">Memuat galeri...</span>
      </div>

      <div v-else class="flex flex-col gap-8">
        <div>
          <div class="flex items-center justify-between mb-3">
            <h4 class="font-bold text-text/80 text-sm uppercase tracking-wide">Foto Tersimpan</h4>
            <span class="text-xs text-text/50">{{ existingImages.length }} gambar</span>
          </div>

          <div
            v-if="existingImages.length === 0"
            class="p-8 border-2 border-dashed border-secondary/20 rounded-xl flex flex-col items-center text-text/30 bg-secondary/5"
          >
            <font-awesome-icon icon="fa-solid fa-images" class="text-4xl mb-2" />
            <span class="text-sm font-medium">Belum ada foto produk.</span>
          </div>

          <div v-else class="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-5 px-2.5">
            <div
              v-for="(img, index) in existingImages"
              :key="img.id"
              class="relative group/card"
            >
              <MediaCard
                :image-url="getImageUrl(img.thumbnail_path || img.image_path)"
                :image-id="img.id"
                :display-name="img.title || 'Gambar Produk'"
                @click="((isLightboxOpen = true), (lightboxIndex = index))"
              >
                <template #badges>
                  <div
                    v-if="img.is_primary"
                    class="absolute top-2 left-2 bg-primary text-background text-[10px] font-bold px-2 py-0.5 rounded shadow-sm z-10 flex items-center gap-1"
                  >
                    <font-awesome-icon icon="fa-solid fa-star" /> Utama
                  </div>
                </template>

                <template #actions>
                  <MediaActionBar :image-url="getImageUrl(img.image_path)" :filename="img.title" />
                </template>

                <template #footer v-if="(!img.is_primary && canUpload) || canDelete">
                  <div class="flex items-center justify-center gap-1.5 pb-1 md:pb-0">
                    <button
                      v-if="!img.is_primary && canUpload"
                      @click.stop="setPrimary(img.id)"
                      :disabled="loading"
                      class="w-8 h-8 inline-flex items-center justify-center rounded-lg border text-xs bg-accent/15 border-accent/40 text-accent hover:bg-accent hover:text-background hover:border-accent transition-all duration-150 hover:scale-105 active:scale-95 shadow-sm disabled:opacity-35 disabled:cursor-not-allowed"
                      title="Jadikan Utama"
                    >
                      <font-awesome-icon icon="fa-solid fa-star" />
                    </button>
                    <button
                      v-if="canDelete"
                      @click.stop="deleteImage(img.id)"
                      :disabled="loading"
                      class="w-8 h-8 inline-flex items-center justify-center rounded-lg border text-xs bg-danger/15 border-danger/40 text-danger hover:bg-danger hover:text-background hover:border-danger transition-all duration-150 hover:scale-105 active:scale-95 shadow-sm disabled:opacity-35 disabled:cursor-not-allowed"
                      title="Lepaskan dari Produk"
                    >
                      <font-awesome-icon icon="fa-solid fa-link-slash" />
                    </button>
                  </div>
                </template>
              </MediaCard>

              <!-- Off-grid slideshow-style reorder handles (offset slightly outside card edges) -->
              <button
                v-if="canUpload && existingImages.length > 1 && index > 0"
                @click.stop="moveImage(index, -1)"
                :disabled="loading"
                class="absolute -left-2 top-1/2 -translate-y-1/2 z-30 w-6 h-9 rounded-full bg-background/95 border border-secondary/40 text-text shadow-md hover:bg-primary hover:text-background hover:border-primary hover:scale-110 active:scale-95 transition-all duration-150 inline-flex items-center justify-center text-[11px] opacity-100 md:opacity-0 md:group-hover/card:opacity-100 focus:opacity-100 disabled:opacity-35 disabled:cursor-not-allowed"
                title="Geser Kiri"
              >
                <font-awesome-icon icon="fa-solid fa-chevron-left" />
              </button>
              <button
                v-if="canUpload && existingImages.length > 1 && index < existingImages.length - 1"
                @click.stop="moveImage(index, 1)"
                :disabled="loading"
                class="absolute -right-2 top-1/2 -translate-y-1/2 z-30 w-6 h-9 rounded-full bg-background/95 border border-secondary/40 text-text shadow-md hover:bg-primary hover:text-background hover:border-primary hover:scale-110 active:scale-95 transition-all duration-150 inline-flex items-center justify-center text-[11px] opacity-100 md:opacity-0 md:group-hover/card:opacity-100 focus:opacity-100 disabled:opacity-35 disabled:cursor-not-allowed"
                title="Geser Kanan"
              >
                <font-awesome-icon icon="fa-solid fa-chevron-right" />
              </button>
            </div>
          </div>
        </div>

        <div v-if="canUpload" class="border-t border-secondary/10 pt-6 flex flex-col gap-4">
          <div class="flex justify-between items-center">
            <h4 class="font-bold text-text/80 text-sm uppercase tracking-wide">Upload Baru</h4>
            <button
              v-if="selectedImages.length > 0"
              @click="autoCropAll"
              :disabled="autoCropAllProcessing"
              class="px-3 py-1 text-xs rounded-lg bg-primary/10 text-primary hover:bg-primary/20 transition-colors flex items-center gap-2 font-medium"
            >
              <font-awesome-icon v-if="autoCropAllProcessing" icon="fa-solid fa-spinner" spin />
              <font-awesome-icon v-else icon="fa-solid fa-crop-simple" />
              Auto 1:1 Semua
            </button>
          </div>

          <div class="flex flex-col sm:flex-row gap-4">
            <label
              @dragover.prevent="isDragging = true"
              @dragleave.prevent="isDragging = false"
              @drop.prevent="handleDrop"
              class="flex-1 flex flex-col items-center justify-center h-32 border-2 border-dashed rounded-xl cursor-pointer transition-colors group"
              :class="isDragging ? 'border-primary bg-primary/15' : 'border-primary/30 bg-primary/5 hover:bg-primary/10'"
            >
              <div
                class="flex flex-col items-center justify-center pt-5 pb-6 text-primary group-hover:scale-105 transition-transform text-center px-4"
              >
                <font-awesome-icon icon="fa-solid fa-cloud-arrow-up" class="text-3xl mb-2" />
                <p class="text-sm font-bold">Upload Baru</p>
                <p class="text-[10px] opacity-70">
                  Klik/Seret/Paste (Max 5MB)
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
            <div
              @click="isMediaPickerOpen = true"
              class="flex-1 flex flex-col items-center justify-center h-32 border-2 border-dashed border-primary/30 rounded-xl cursor-pointer bg-primary/5 hover:bg-primary/10 transition-colors group"
            >
              <div
                class="flex flex-col items-center justify-center pt-5 pb-6 text-primary group-hover:scale-105 transition-transform text-center px-4"
              >
                <font-awesome-icon icon="fa-solid fa-images" class="text-3xl mb-2" />
                <p class="text-sm font-bold">Dari Galeri</p>
                <p class="text-[10px] opacity-70">
                  Pilih media yang sudah ada
                </p>
              </div>
            </div>
          </div>

          <!-- Queued File List (rendered BELOW dropzone row) -->
          <div v-if="selectedImages.length > 0" class="flex flex-col gap-3 animate-slide-up">
            <div class="flex flex-col gap-2">
              <div
                v-for="(file, idx) in selectedImages"
                :key="idx"
                class="flex flex-col md:flex-row gap-3 items-start md:items-center p-3 bg-secondary/5 rounded-lg border border-secondary/20 hover:border-primary/30 transition-colors"
              >
                <div class="flex items-center gap-3 w-full md:w-auto shrink-0">
                  <div
                    class="relative w-16 h-16 rounded overflow-hidden bg-background border border-secondary/10 group"
                  >
                    <img :src="filePreviews[idx]" class="w-full h-full object-cover" />
                    <div
                      class="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1 backdrop-blur-[2px]"
                    >
                      <button
                        @click.prevent="openCropper(idx)"
                        class="w-6 h-6 rounded-full bg-primary text-background flex items-center justify-center hover:scale-110 transition-transform shadow-lg"
                        title="Crop Gambar"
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

                <div class="flex items-center gap-2 w-full md:w-auto md:flex-1 mt-2 md:mt-0">
                  <div class="flex-1 relative">
                    <font-awesome-icon
                      icon="fa-solid fa-pen"
                      class="absolute left-3 top-1/2 -translate-y-1/2 text-text/30 text-xs"
                    />
                    <input
                      type="text"
                      v-model="fileTitles[idx]"
                      class="w-full bg-background border border-secondary/20 rounded pl-8 pr-3 py-1.5 text-xs text-text focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                      placeholder="Ubah judul gambar..."
                    />
                  </div>
                  <button
                    @click.prevent="removeSelectedImage(idx)"
                    class="shrink-0 w-8 h-8 rounded-full bg-danger/10 text-danger flex items-center justify-center hover:bg-danger hover:text-white transition-colors"
                    title="Batal Unggah"
                  >
                    <font-awesome-icon icon="fa-solid fa-times" />
                  </button>
                </div>
              </div>
            </div>

            <div class="mt-2 flex items-center gap-3">
              <font-awesome-icon icon="fa-solid fa-tags" class="text-primary/50" />
              <input
                type="text"
                v-model="uploadTagsStr"
                class="flex-1 bg-background border border-secondary/20 rounded px-3 py-1.5 text-xs text-text focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                placeholder="Tambahkan tag (pisahkan dengan koma). Contoh: depan, atas, merah"
              />
            </div>

            <div class="flex justify-end gap-3 mt-4 border-t border-secondary/10 pt-4">
              <button
                @click="((uploadTagsStr = ''), clearQueue())"
                class="px-4 py-2 text-text/60 font-bold hover:bg-secondary/10 rounded-lg text-sm transition-colors"
              >
                Batal
              </button>
              <button
                @click="saveNewImages"
                :disabled="loading"
                class="px-6 py-2 bg-primary hover:bg-primary-dark text-secondary font-bold rounded-lg shadow-lg flex items-center gap-2 transition-all active:scale-95"
              >
                <font-awesome-icon v-if="loading" icon="fa-solid fa-spinner" class="animate-spin" />
                <span v-else>Simpan ({{ selectedImages.length }})</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </BaseModal>

  <MediaLightbox
    :show="isLightboxOpen"
    :images="lightboxImages"
    :initialIndex="lightboxIndex"
    @close="isLightboxOpen = false"
  />

  <ImageCropperModal
    v-if="currentEditIndex !== -1 && currentEditFile"
    :show="isCropperOpen"
    :file="currentEditFile"
    @close="((isCropperOpen = false), (currentEditIndex = -1), (currentEditFile = null))"
    @save="handleCroppedSave"
  />

  <MediaPickerModal
    :show="isMediaPickerOpen"
    :multiple="true"
    :excluded-media-ids="excludedMediaIds"
    @close="isMediaPickerOpen = false"
    @select="handleMediaSelect"
    @select-multiple="handleMediaSelectMultiple"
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
