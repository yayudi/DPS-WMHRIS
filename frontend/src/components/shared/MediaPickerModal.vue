<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useToast } from '@/composables/useToast.js'
import { useAuthStore } from '@/stores/auth.js'
import axios from '@/api/axios.js'
import { uploadMediaToR2 } from '@/utils/mediaUploader.js'
import apiClient from '@/api/axios'
import { resolveUrl } from '@/composables/useImageUrl'
import { useMediaQueue } from '@/composables/useMediaQueue.js'
import MediaCard from '@/components/common/MediaCard.vue'
import BaseModal from '@/components/ui/BaseModal.vue'
import debounce from 'lodash/debounce'

const PAGE_LIMIT = 40

const props = defineProps({
  show: Boolean,
  defaultTags: {
    type: Array,
    default: () => []
  },
  multiple: {
    type: Boolean,
    default: false
  },
  excludedMediaIds: {
    type: Array,
    default: () => []
  }
})

const emit = defineEmits(['close', 'select', 'select-multiple'])

const { toast } = useToast()
const authStore = useAuthStore()

const loading = ref(false)
const fetching = ref(false)
const existingImages = ref([])
const searchQuery = ref('')
const currentPage = ref(1)
const hasMore = ref(false)
const pickedMediaMap = ref(new Map())

const excludedSet = computed(() => new Set((props.excludedMediaIds || []).map(Number)))
const canUpload = computed(() => authStore.hasPermission('product.image.upload'))

const {
  files: selectedImages,
  titles: fileTitles,
  previews: filePreviews,
  addFiles,
  removeAt: removeSelectedImage,
  clear: clearQueue,
  handlePaste: queueHandlePaste,
  findGenericTitleIndex
} = useMediaQueue()

const fetchImages = async ({ page = 1, append = false } = {}) => {
  fetching.value = true
  try {
    const { data } = await axios.get('/media', {
      params: {
        page,
        limit: PAGE_LIMIT,
        search: searchQuery.value
      }
    })
    if (data.success && Array.isArray(data.data)) {
      existingImages.value = append ? [...existingImages.value, ...data.data] : data.data
      const pag = data.pagination
      currentPage.value = pag?.page ?? page
      hasMore.value = pag ? pag.page < pag.totalPages : data.data.length === PAGE_LIMIT
    }
  } catch (error) {
    console.error('Fetch Media Error:', error)
  } finally {
    fetching.value = false
  }
}

const loadMore = () => {
  if (fetching.value || !hasMore.value) return
  fetchImages({ page: currentPage.value + 1, append: true })
}

const debouncedFetch = debounce(() => fetchImages({ page: 1, append: false }), 400)

watch(searchQuery, () => {
  debouncedFetch()
})

watch(
  () => props.show,
  val => {
    if (val) {
      loading.value = false
      clearQueue()
      existingImages.value = []
      searchQuery.value = ''
      currentPage.value = 1
      hasMore.value = false
      pickedMediaMap.value = new Map()
      fetchImages({ page: 1, append: false })
    } else {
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

const handlePaste = event => {
  if (!canUpload.value) return
  queueHandlePaste(event, { isActive: props.show })
}

onMounted(() => {
  window.addEventListener('paste', handlePaste)
})

onUnmounted(() => {
  window.removeEventListener('paste', handlePaste)
  if (debouncedFetch) debouncedFetch.cancel()
})

async function saveNewImages() {
  if (selectedImages.value.length === 0) return

  const invalidIndex = findGenericTitleIndex()
  if (invalidIndex !== -1) {
    toast(`Silakan ubah nama file "${fileTitles.value[invalidIndex]}" menjadi lebih deskriptif.`, 'warning')
    return
  }

  loading.value = true
  try {
    const count = selectedImages.value.length
    const data = await uploadMediaToR2(
      apiClient,
      selectedImages.value,
      fileTitles.value,
      props.defaultTags.length > 0 ? props.defaultTags : [],
      []
    )

    if (data.success) {
      toast(`${count} gambar berhasil diunggah.`, 'success')
      clearQueue()
      await fetchImages({ page: 1, append: false })
    }
  } catch (error) {
    const errData = error.response?.data
    if (errData?.error_code === 'DUPLICATE_MEDIA') {
      toast(`Duplikat: ${errData.message}`, 'warning')
    } else {
      console.error(error)
    }
  } finally {
    loading.value = false
  }
}

const isExcluded = img => excludedSet.value.has(Number(img.id))
const isPicked = img => pickedMediaMap.value.has(Number(img.id))

const selectImage = img => {
  if (isExcluded(img) || img.status !== 'COMPLETED') return

  if (!props.multiple) {
    emit('select', img)
    emit('close')
    return
  }

  const next = new Map(pickedMediaMap.value)
  const id = Number(img.id)
  if (next.has(id)) {
    next.delete(id)
  } else {
    next.set(id, img)
  }
  pickedMediaMap.value = next
}

const confirmMultipleSelection = () => {
  if (pickedMediaMap.value.size === 0) return
  emit('select-multiple', Array.from(pickedMediaMap.value.values()))
  emit('close')
}

const getImageUrl = resolveUrl
</script>

<template>
  <BaseModal :show="show" @close="$emit('close')" maxWidth="max-w-4xl">
    <template #title>
      <div class="-mt-1">
        <h3 class="font-bold text-lg text-text">Pilih Media</h3>
        <p class="text-xs text-text/60 font-mono font-normal mt-1">
          {{ multiple ? 'Pilih satu atau beberapa aset media' : 'Galeri Aset Media' }}
        </p>
      </div>
    </template>

    <div class="flex flex-col gap-6 h-[70vh] pb-6 overflow-y-auto custom-scrollbar">
      <!-- Search Bar -->
      <div
        class="flex items-center gap-2 sticky top-0 bg-background/90 backdrop-blur-sm z-10 py-2 border-b border-secondary/20"
      >
        <font-awesome-icon icon="fa-solid fa-search" class="text-text/50" />
        <input
          type="text"
          v-model="searchQuery"
          placeholder="Cari berdasarkan judul atau tag..."
          class="flex-1 bg-transparent border-none focus:ring-0 text-sm p-2 outline-none"
        />
      </div>

      <div
        v-if="fetching && existingImages.length === 0"
        class="flex flex-col items-center justify-center py-12 text-text/40"
      >
        <font-awesome-icon icon="fa-solid fa-spinner" class="animate-spin text-3xl mb-3" />
        <span class="text-sm">Memuat galeri...</span>
      </div>

      <div v-else class="flex flex-col gap-8">
        <div v-if="canUpload" class="border-t border-secondary/10 pb-6">
          <div class="flex justify-between items-center mb-3">
            <h4 class="font-bold text-text/80 text-sm uppercase tracking-wide">Upload Gambar Baru</h4>
          </div>
          <div class="flex flex-col gap-4">
            <label
              class="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-primary/30 rounded-xl cursor-pointer bg-primary/5 hover:bg-primary/10 transition-colors group"
            >
              <div
                class="flex flex-col items-center justify-center pt-5 pb-6 text-primary group-hover:scale-105 transition-transform"
              >
                <font-awesome-icon icon="fa-solid fa-cloud-arrow-up" class="text-3xl mb-2" />
                <p class="text-sm font-bold">Klik untuk pilih gambar</p>
                <p class="text-xs opacity-70">
                  Bisa pilih banyak sekaligus atau tekan <strong>CTRL+V</strong> untuk paste (Max 5MB)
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

              <div class="flex justify-end gap-3 mt-4 border-t border-secondary/10 pt-4">
                <button
                  @click="clearQueue"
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
        <div>
          <div class="flex items-center justify-between mb-3">
            <h4 class="font-bold text-text/80 text-sm uppercase tracking-wide">Pilih Dari Galeri</h4>
            <span class="text-xs text-text/50">{{ existingImages.length }} gambar dimuat</span>
          </div>

          <div
            v-if="existingImages.length === 0"
            class="p-8 border-2 border-dashed border-secondary/20 rounded-xl flex flex-col items-center text-text/30 bg-secondary/5"
          >
            <font-awesome-icon icon="fa-solid fa-images" class="text-4xl mb-2" />
            <span class="text-sm font-medium">Belum ada gambar yang sesuai pencarian.</span>
          </div>

          <div v-else class="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
            <MediaCard
              v-for="img in existingImages"
              :key="img.id"
              :image-url="getImageUrl(img.thumbnail_path || img.main_path)"
              :image-id="img.id"
              :display-name="img.title || 'Gambar'"
              :status="img.status"
              :selectable="multiple && !isExcluded(img) && img.status === 'COMPLETED'"
              :selected="isPicked(img)"
              :show-overlay="false"
              @click="selectImage(img)"
              class="transition-all"
              :class="[
                isExcluded(img)
                  ? 'opacity-50 cursor-not-allowed'
                  : 'cursor-pointer hover:ring-2 hover:ring-primary',
                isPicked(img) ? 'ring-2 ring-primary' : ''
              ]"
            >
              <template #badges>
                <div
                  v-if="isExcluded(img)"
                  class="absolute top-2 left-2 bg-secondary text-text text-[10px] font-bold px-2 py-0.5 rounded shadow-sm z-10 border border-secondary/40"
                >
                  Sudah Tertaut
                </div>
                <div
                  v-else-if="img.status === 'PENDING'"
                  class="absolute top-2 right-2 bg-warning text-text text-[10px] font-bold px-2 py-0.5 rounded shadow-sm z-10 flex items-center gap-1"
                >
                  <font-awesome-icon icon="fa-solid fa-spinner" spin /> Proses
                </div>
              </template>
            </MediaCard>
          </div>

          <div v-if="hasMore" class="flex justify-center mt-4">
            <button
              @click="loadMore"
              :disabled="fetching"
              class="px-4 py-2 rounded-lg bg-secondary/20 border border-secondary/30 text-text text-xs font-bold hover:bg-secondary/40 transition-colors flex items-center gap-2"
            >
              <font-awesome-icon v-if="fetching" icon="fa-solid fa-spinner" spin />
              <span>Muat Lebih Banyak</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <template v-if="multiple" #footer>
      <div class="flex items-center justify-between w-full gap-3">
        <span class="text-xs text-text/70 font-semibold">
          {{ pickedMediaMap.size }} media dipilih
        </span>
        <div class="flex gap-2">
          <button
            @click="$emit('close')"
            class="px-4 py-2 rounded-lg border border-secondary text-text text-sm hover:bg-secondary/20 transition-colors"
          >
            Batal
          </button>
          <button
            @click="confirmMultipleSelection"
            :disabled="pickedMediaMap.size === 0"
            class="px-5 py-2 rounded-lg bg-primary text-background font-bold text-sm hover:bg-accent transition-colors disabled:opacity-50"
          >
            Sematkan ({{ pickedMediaMap.size }})
          </button>
        </div>
      </div>
    </template>
  </BaseModal>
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
