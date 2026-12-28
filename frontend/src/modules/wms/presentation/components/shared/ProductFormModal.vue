<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useMagicKeys } from '@vueuse/core'
import { useToast } from '@/core/presentation/composables/useToast'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useMobile } from '@/core/presentation/composables/useMobile'
import { productApi } from '@/modules/master_data/infrastructure/product.api'
import { categoryApi } from '@/modules/master_data/infrastructure/category.api'
import debounce from 'lodash/debounce'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import BaseSelect from '@/core/presentation/components/ui/BaseSelect.vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'
import ProductHistoryList from '@/modules/master_data/presentation/components/products/ProductHistoryList.vue'
import SegmentedControl from '@/core/presentation/components/ui/SegmentedControl.vue'
import ContextualHelpBanner from '@/core/presentation/components/ui/ContextualHelpBanner.vue'
import ContextualHelpTip from '@/core/presentation/components/ui/ContextualHelpTip.vue'
import { useMasterDataStore } from '@/modules/master_data/application/masterData.store'
import { createProductSchema } from '@/modules/master_data/domain/product.validator'

const { t } = useI18n()
const { isMobile } = useMobile()
const productSchema = computed(() => createProductSchema(t))

const packageTypeOptions = computed(() => [
  { label: t('wms.product_form.type_single'), value: false, icon: 'fa-solid fa-box' },
  { label: t('wms.product_form.type_package'), value: true, icon: 'fa-solid fa-boxes-stacked' }
])

const props = defineProps({
  show: Boolean,
  mode: {
    type: String,
    default: 'create',
    validator: v => ['create', 'edit', 'duplicate'].includes(v)
  },
  productData: Object,
  initialTab: {
    type: String,
    default: 'info'
  }
})

const emit = defineEmits(['close', 'refresh'])
const { toast } = useToast()
const masterStore = useMasterDataStore()

const form = ref({
  sku: '',
  name: '',
  category_id: null,
  price: 0,
  weight: 0,
  is_package: false
})

const components = ref([]) // Array of { id, sku, name, quantity }
const componentSearch = ref('')
const searchResults = ref([])
const isSearching = ref(false)
const loading = ref(false)
const fetchLoading = ref(false)

const categories = ref([])
async function fetchCategories() {
  try {
    categories.value = await masterStore.getCategories()
  } catch (err) {
    console.error('Failed to fetch categories', err)
  }
}

const categorySearchQuery = ref('')
function handleCategorySearchChange(query) {
  categorySearchQuery.value = query
}

const isCreatingCategory = ref(false)
async function handleCreateCategory() {
  if (!categorySearchQuery.value.trim() || isCreatingCategory.value) return
  isCreatingCategory.value = true
  try {
    const data = await categoryApi.createCategory({
      name: categorySearchQuery.value.trim()
    })
    toast(t('wms.product_form.toast_category_added'), 'success')
    await fetchCategories()

    const newCatId = data?.data?.id || data?.id || data?.insertId
    if (newCatId) {
      form.value.category_id = newCatId
    } else {
      const found = categories.value.find(
        c => c.name.toLowerCase() === categorySearchQuery.value.trim().toLowerCase()
      )
      if (found) form.value.category_id = found.id
    }
    categorySearchQuery.value = ''
  } catch (err) {
    console.error(err)
  } finally {
    isCreatingCategory.value = false
  }
}

onMounted(() => {
  fetchCategories()
})

// Duplicate Check State
const duplicateStatus = ref({
  sku: { checking: false, exists: false },
  name: { checking: false, exists: false, similar: [] }
})
const debouncedDuplicateCheck = {
  sku: debounce(async value => {
    await _executeDuplicateCheck('sku', value)
  }, 500),
  name: debounce(async value => {
    await _executeDuplicateCheck('name', value)
  }, 500)
}

async function _executeDuplicateCheck(field, value) {
  try {
    const data = await productApi.getProducts({ search: value, searchBy: field, limit: 20 })
    const list = Array.isArray(data) ? data : data?.data || []
    const currentProductId = props.productData?.id
    const targetVal = (value ?? '').toString().toLowerCase()

    const isDuplicate = list.some(p => {
      if (!p) return false
      if (props.mode === 'edit' && currentProductId != null && p.id === currentProductId) return false
      return (p[field] ?? '').toString().toLowerCase() === targetVal
    })

    let similarItems = []
    if (field === 'name' && !isDuplicate) {
      similarItems = list
        .filter(p => {
          if (!p) return false
          if (props.mode === 'edit' && currentProductId != null && p.id === currentProductId) return false
          return (p[field] ?? '').toString().toLowerCase() !== targetVal
        })
        .slice(0, 5) // Tampilkan max 5 produk mirip
    }

    if (field === 'name') {
      duplicateStatus.value[field] = { checking: false, exists: isDuplicate, similar: similarItems }
    } else {
      duplicateStatus.value[field] = { checking: false, exists: isDuplicate }
    }
  } catch (error) {
    console.error(error)
    duplicateStatus.value[field].checking = false
  }
}

function checkDuplicate(field, value) {
  debouncedDuplicateCheck[field].cancel()

  // SKU di mode edit disabled, jadi tidak perlu cek
  if (field === 'sku' && props.mode === 'edit') return
  if (!value) {
    if (field === 'name') {
        duplicateStatus.value[field] = { checking: false, exists: false, similar: [] }
    } else {
        duplicateStatus.value[field] = { checking: false, exists: false }
    }
    return
  }

  // Set checking state
  duplicateStatus.value[field].checking = true
  duplicateStatus.value[field].exists = false // Reset dulu
  if (field === 'name') duplicateStatus.value[field].similar = []
  debouncedDuplicateCheck[field](value)
}

// Watchers untuk auto-check
watch(
  () => form.value.sku,
  val => checkDuplicate('sku', val)
)
watch(
  () => form.value.name,
  val => checkDuplicate('name', val)
)



const copiedMediaIds = ref([])

// Reset/Populate Form saat modal dibuka
watch(
  () => props.show,
  async isOpen => {
    if (!isOpen) {
      debouncedDuplicateCheck.sku.cancel()
      debouncedDuplicateCheck.name.cancel()
      debouncedComponentSearch.cancel()
      return
    }
    if (isOpen) {
      // Reset state
      componentSearch.value = ''
      searchResults.value = []
      copiedMediaIds.value = []

      const generateNextSKU = async () => {
        try {
          const data = await productApi.getProducts({ sortBy: 'sku', sortOrder: 'desc', limit: 1 })
          const list = Array.isArray(data) ? data : data?.data || []
          if (list.length > 0) {
            const lastSku = list[0].sku || ''
            const match = lastSku.match(/^([A-Za-z]+)(\d+)$/)
            if (match) {
              const prefix = match[1]
              const number = match[2]
              const nextNumber = (parseInt(number) + 1).toString().padStart(number.length, '0')
              form.value.sku = `${prefix}${nextNumber}`
            }
          }
        } catch (error) {
          console.error('Failed to auto-generate SKU', error)
        }
      }

      if (['edit', 'duplicate'].includes(props.mode) && props.productData?.id) {
        // MODE EDIT / DUPLICATE: Fetch data lengkap dari server
        fetchLoading.value = true
        try {
          const data = await productApi.fetchProductById(props.productData.id)
          const prod = data?.data || data
          if (prod) {
            form.value = {
              sku: prod.sku,
              name: prod.name,
              category_id: prod.category_id || null,
              price: prod.price || 0,
              weight: prod.weight || 0,
              length: prod.length || 0,
              width: prod.width || 0,
              height: prod.height || 0,
              is_package: Boolean(prod.is_package)
            }
            // Mapping komponen jika ada (normalisasi component_product_id -> id)
            components.value = (prod.components || []).map(c => ({
              id: c.component_product_id ?? c.id,
              component_product_id: c.component_product_id ?? c.id,
              sku: c.sku,
              name: c.name,
              quantity: c.quantity ?? 1
            }))

            // Set existing image if any
            if (Array.isArray(prod.images) && prod.images.length > 0) {
              if (props.mode === 'duplicate') {
                copiedMediaIds.value = prod.images.map(img => img.media_id).filter(id => id != null)
              }
            }

            // Penyesuaian untuk mode duplikat
            if (props.mode === 'duplicate') {
              form.value.name = form.value.name + ' (Copy)'
              form.value.sku = ''
              await generateNextSKU()
            }
          }
        } catch (err) {
          console.error(err)
          emit('close')
        } finally {
          fetchLoading.value = false
        }
      } else {
        // MODE CREATE: Kosongkan form
        form.value = {
          sku: '',
          name: '',
          category_id: null,
          price: 0,
          weight: 0,
          length: 0,
          width: 0,
          height: 0,
          is_package: false
        }
        components.value = []

        // Auto-Generate Next SKU
        fetchLoading.value = true
        await generateNextSKU()
        fetchLoading.value = false
      }
    }
  }
)

// Logika Pencarian Komponen Paket
const debouncedComponentSearch = debounce(async query => {
  try {
    const data = await productApi.searchProducts({ q: query })

    // Extract array depending on response format
    const resultsArray = Array.isArray(data) ? data : data?.data || []

    // Filter: Jangan tampilkan produk yang sudah dipilih atau produk itu sendiri (jika edit)
    searchResults.value = resultsArray.filter(
      p => !components.value.some(c => c.id === p.id) && (props.mode === 'create' || p.id !== props.productData?.id)
    )
  } catch (err) {
    console.error(err)
  } finally {
    isSearching.value = false
  }
}, 300)

function handleSearch(e) {
  const query = e.target.value

  if (!query || query.length < 2) {
    searchResults.value = []
    debouncedComponentSearch.cancel()
    return
  }

  isSearching.value = true
  debouncedComponentSearch(query)
}

function addComponent(product) {
  components.value.push({
    id: product.id,
    component_product_id: product.id,
    sku: product.sku,
    name: product.name,
    quantity: 1 // Default qty 1
  })
  componentSearch.value = ''
  searchResults.value = []
}

function removeComponent(index) {
  components.value.splice(index, 1)
}



async function handleSubmit() {
  // Validasi Paket
  if (form.value.is_package && components.value.length === 0) {
    toast(t('wms.product_form.err_package_min_component'), 'error')
    return
  }

  // Zod Validation
  const result = productSchema.value.safeParse(form.value)
  if (!result.success) {
    const errorMessages = result.error.issues.map(e => e.message).join('\n')
    toast(errorMessages, 'warning')
    return
  }

  loading.value = true
  try {
    // Siapkan payload
    const payload = {
      ...form.value,
      // Kirim array komponen hanya jika is_package true
      components: form.value.is_package
        ? components.value.map(c => ({
            component_product_id: c.component_product_id ?? c.id,
            quantity: Number(c.quantity) || 1
          }))
        : []
    }

    // Submit Data Produk (JSON murni)
    let mediaIds = []
    if (props.mode === 'duplicate' && copiedMediaIds.value.length > 0) {
      mediaIds = copiedMediaIds.value
    }

    const finalPayload = {
      ...payload,
      ...(mediaIds.length > 0 && { mediaIds })
    }

    if (props.mode === 'create' || props.mode === 'duplicate') {
      await productApi.createProduct(finalPayload)
    } else if (props.productData?.id) {
      await productApi.updateProduct(props.productData.id, finalPayload)
    }

    const actionLabel = props.mode === 'edit' ? t('common.label.updated') : t('common.label.created')
    toast(t('wms.product_form.toast_saved', { action: actionLabel }), 'success')
    emit('refresh') // Memberitahu parent untuk refresh tabel
    emit('close')
  } catch (err) {
    console.error(err)
    //     const msg = err.response?.data?.message || 'Terjadi kesalahan saat menyimpan.' // Disabled due to unused var
  } finally {
    loading.value = false
  }
}

// --- LOCAL HOTKEYS ---
const { Alt_S } = useMagicKeys()

watch(Alt_S, pressed => {
  if (
    pressed &&
    props.show &&
    !loading.value &&
    !fetchLoading.value &&
    !duplicateStatus.value.sku.exists &&
    !duplicateStatus.value.name.exists
  ) {
    handleSubmit()
  }
})
</script>

<template>
  <BaseModal :show="show" @close="$emit('close')" maxWidth="max-w-2xl">
    <template #title>
      {{
        mode === 'create'
          ? t('wms.product_form.create_title')
          : mode === 'duplicate'
            ? t('wms.product_form.duplicate_title')
            : t('wms.action.edit_product')
      }}
    </template>

    <div class="flex flex-col gap-4">
      <!-- Loading State saat fetch detail edit -->
      <div v-if="fetchLoading" class="text-center py-10">
        <font-awesome-icon icon="fa-solid fa-spinner" class="animate-spin text-3xl text-primary" />
        <p class="text-sm text-text/50 mt-2">{{ t('analytics.capacity.loading_details') }}</p>
      </div>

      <template v-else>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <!-- SKU Input -->
          <div class="col-span-1">
            <label class="block text-xs font-bold text-text/60 mb-1">{{ t('wms.product_form.sku_label') }}</label>
            <div class="relative">
              <input
                v-model="form.sku"
                type="text"
                :disabled="mode === 'edit'"
                class="w-full pl-9 pr-3 py-2 bg-secondary/10 border border-border rounded-lg font-mono uppercase focus:outline-none focus:border-primary disabled:opacity-50 disabled:cursor-not-allowed text-text transition-all"
                placeholder="PPxxxxxxx"
              />
              <font-awesome-icon icon="fa-solid fa-barcode" class="absolute left-3 top-2.5 text-text/40" />
            </div>
            <p v-if="mode === 'edit'" class="text-[10px] text-text/40 mt-1 italic">
              {{ t('wms.product_form.sku_fixed_hint') }}
            </p>
            <!-- Feedback Check SKU -->
            <div v-if="duplicateStatus.sku.checking" class="text-xs text-primary mt-1 animate-pulse">
              <font-awesome-icon icon="fa-solid fa-circle-notch" class="animate-spin mr-1" />
              {{ t('wms.product_form.sku_checking') }}
            </div>
            <div v-else-if="duplicateStatus.sku.exists" class="text-xs text-danger mt-1 font-bold">
              <font-awesome-icon icon="fa-solid fa-exclamation-circle" class="mr-1" />
              {{ t('wms.product_form.sku_exists') }}
            </div>
          </div>

          <!-- Harga Input -->
          <div class="col-span-1">
            <label class="block text-xs font-bold text-text/60 mb-1">{{ t('wms.product_form.price_label') }}</label>
            <div class="relative">
              <span class="absolute left-3 top-2 text-text/40 font-bold text-xs">Rp</span>
              <input
                v-model.number="form.price"
                type="number"
                min="0"
                class="w-full pl-8 pr-3 py-2 bg-secondary/10 border border-border rounded-lg font-mono focus:outline-none focus:border-primary text-text text-right transition-all"
              />
            </div>
          </div>
        </div>

        <!-- Nama Produk -->
        <div>
          <label class="block text-xs font-bold text-text/60 mb-1">{{ t('common.label.product_name') }}</label>
          <input
            v-model="form.name"
            type="text"
            class="w-full px-3 py-2 bg-secondary/10 border border-border rounded-lg focus:outline-none focus:border-primary text-text transition-all"
            :class="{ 'border-danger focus:border-danger': duplicateStatus.name.exists }"
            :placeholder="t('wms.product_form.name_placeholder')"
          />

          <!-- Feedback Check Name -->
          <div v-if="duplicateStatus.name.checking" class="text-xs text-primary mt-1 animate-pulse">
            <font-awesome-icon icon="fa-solid fa-circle-notch" class="animate-spin mr-1" />
            {{ t('wms.product_form.name_checking') }}
          </div>
          <div v-else-if="duplicateStatus.name.exists" class="text-xs text-danger mt-1 font-bold">
            <font-awesome-icon icon="fa-solid fa-exclamation-circle" class="mr-1" />
            {{ t('wms.product_form.name_exists') }}
          </div>
          <div
            v-else-if="duplicateStatus.name.similar && duplicateStatus.name.similar.length > 0"
            class="text-xs text-warning-ink mt-2 bg-warning/10 border border-warning/20 p-2 rounded-lg"
          >
            <div class="font-bold mb-1 text-warning/90">
              <font-awesome-icon icon="fa-solid fa-lightbulb" class="mr-1" />
              {{ t('wms.product_form.name_similar_title') }}
            </div>
            <ul class="list-disc list-inside space-y-0.5">
              <li v-for="sim in duplicateStatus.name.similar" :key="sim.id" class="text-text/70">
                <span class="font-mono text-text/50 mr-1">{{ sim.sku }}</span> {{ sim.name }}
              </li>
            </ul>
            <div class="mt-1 text-text/50 italic text-[10px]">{{ t('wms.product_form.name_similar_hint') }}</div>
          </div>
        </div>

        <!-- Kategori Produk -->
        <div>
          <label class="block text-xs font-bold text-text/60 mb-1">{{ t('common.label.category') }}</label>
          <BaseSelect
            v-model="form.category_id"
            :options="categories"
            track-by="id"
            label="name"
            emit-value
            :searchable="true"
            :placeholder="t('wms.product_form.category_placeholder')"
            @search-change="handleCategorySearchChange"
            class="w-full"
          >
            <!-- Add Category Button when searching -->
            <template #afterOptions>
              <li v-if="categorySearchQuery" class="px-2 py-2 border-t border-secondary/10 mt-1">
                <BaseButton
                  size="xs"
                  variant="soft"
                  tone="primary"
                  icon="fa-solid fa-plus"
                  :block="true"
                  :loading="isCreatingCategory"
                  @click.prevent.stop="handleCreateCategory"
                >
                  {{ t('wms.product_form.add_category_btn', { name: categorySearchQuery }) }}
                </BaseButton>
              </li>
            </template>
          </BaseSelect>
        </div>

        <!-- Dimensi & Berat Input Grid -->
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <!-- Berat -->
          <div>
            <div class="flex items-center gap-1 mb-1">
              <label class="block text-xs font-bold text-text/60">{{ t('wms.product_form.weight_label') }}</label>
              <ContextualHelpTip metric-id="catalog_product_dimensions" placement="top" icon-class="text-[11px]" />
            </div>
            <div class="relative">
              <input
                v-model.number="form.weight"
                type="number"
                min="0"
                class="w-full pl-3 pr-6 py-2 bg-secondary/10 border border-border rounded-lg font-mono focus:outline-none focus:border-primary text-text transition-all"
                placeholder="0"
              />
            </div>
          </div>
          <!-- Panjang -->
          <div>
            <label class="block text-xs font-bold text-text/60 mb-1">{{ t('master_data.batch_edit.col_length') }}</label>
            <div class="relative">
              <input
                v-model.number="form.length"
                type="number"
                min="0"
                class="w-full pl-3 pr-6 py-2 bg-secondary/10 border border-border rounded-lg font-mono focus:outline-none focus:border-primary text-text transition-all"
                placeholder="0"
              />
            </div>
          </div>
          <!-- Lebar -->
          <div>
            <label class="block text-xs font-bold text-text/60 mb-1">{{ t('master_data.batch_edit.col_width') }}</label>
            <div class="relative">
              <input
                v-model.number="form.width"
                type="number"
                min="0"
                class="w-full pl-3 pr-6 py-2 bg-secondary/10 border border-border rounded-lg font-mono focus:outline-none focus:border-primary text-text transition-all"
                placeholder="0"
              />
            </div>
          </div>
          <!-- Tinggi -->
          <div>
            <label class="block text-xs font-bold text-text/60 mb-1">{{ t('master_data.batch_edit.col_height') }}</label>
            <div class="relative">
              <input
                v-model.number="form.height"
                type="number"
                min="0"
                class="w-full pl-3 pr-6 py-2 bg-secondary/10 border border-border rounded-lg font-mono focus:outline-none focus:border-primary text-text transition-all"
                placeholder="0"
              />
            </div>
          </div>
        </div>

        <!-- Tipe Produk (Tunggal / Paket) -->
        <div class="pt-2 border-t border-secondary/10">
          <label class="block text-xs font-bold text-text/60 mb-2">{{ t('wms.control.product_type') }}</label>
          <SegmentedControl v-model="form.is_package" :options="packageTypeOptions" />
          <ContextualHelpBanner
            v-if="form.is_package"
            hint-id="wms.product_form.package_hint"
            data-testid="product-form-package-hint"
            tone="plain"
            size="sm"
            class="text-text/50 mt-2"
          >
            {{ t('wms.product_form.package_hint') }}
          </ContextualHelpBanner>
        </div>

        <!-- Bagian Komponen Paket (Hanya muncul jika dicentang) -->
        <div
          v-if="form.is_package"
          class="mt-2 p-4 bg-secondary/5 rounded-lg border border-secondary/20 animate-fade-in"
        >
          <h4 class="font-bold text-sm text-text mb-1 flex items-center gap-2">
            <font-awesome-icon icon="fa-solid fa-layer-group" class="text-primary" />
            {{ t('wms.product_form.components_title') }}
          </h4>
          <ContextualHelpBanner
            hint-id="wms.product_form.components_hint"
            data-testid="product-form-components-hint"
            icon=""
            tone="plain"
            size="xs"
            class="mb-3"
          >
            {{ t('wms.product_form.components_analysis_hint') }}
          </ContextualHelpBanner>

          <!-- Search Component -->
          <div class="relative mb-4">
            <label class="text-xs font-bold text-text/40 mb-1 block">{{
              t('wms.product_form.search_components_label')
            }}</label>
            <div class="relative">
              <input
                v-model="componentSearch"
                @input="handleSearch"
                type="text"
                :placeholder="t('analytics.timeline.search_product_placeholder')"
                class="w-full pl-9 pr-4 py-2 bg-surface border border-border rounded-lg text-sm focus:outline-none focus:border-primary text-text"
              />
              <font-awesome-icon
                v-if="isSearching"
                icon="fa-solid fa-circle-notch"
                class="absolute left-3 top-2.5 text-primary animate-spin"
              />
              <font-awesome-icon v-else icon="fa-solid fa-search" class="absolute left-3 top-2.5 text-text/40" />
            </div>

            <!-- Search Results Dropdown -->
            <div
              v-if="searchResults.length > 0"
              class="absolute z-10 w-full mt-1 bg-background border border-secondary/20 rounded-lg shadow-xl max-h-48 overflow-y-auto custom-scrollbar"
            >
              <button
                v-for="res in searchResults"
                :key="res.id"
                type="button"
                data-testid="component-search-result"
                @click="addComponent(res)"
                class="w-full text-left p-2.5 hover:bg-primary/10 focus-visible:outline-none focus-visible:bg-primary/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50 cursor-pointer flex justify-between items-center text-sm border-b border-secondary/10 last:border-0 group transition-colors"
              >
                <div class="flex flex-col">
                  <span class="font-medium text-text group-hover:text-primary">{{ res.name }}</span>
                  <span class="font-mono text-[10px] text-text/40">{{ res.sku }}</span>
                </div>
                <div
                  class="text-primary text-xs font-bold"
                  :class="isMobile ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'"
                >
                  {{ t('wms.product_form.add_component_action') }}
                </div>
              </button>
            </div>
          </div>

          <!-- List Components Table -->
          <div v-if="components.length > 0" class="space-y-1">
            <div class="grid grid-cols-12 gap-2 text-[10px] uppercase font-bold text-text/40 px-3 pb-1">
              <div class="col-span-7">{{ t('common.label.product_name') }}</div>
              <div class="col-span-3 text-center">{{ t('common.label.qty') }}</div>
              <div class="col-span-2 text-right">{{ t('common.btn.delete') }}</div>
            </div>

            <div
              v-for="(comp, idx) in components"
              :key="comp.id"
              class="grid grid-cols-12 gap-2 items-center bg-background p-2 rounded-lg border border-secondary/10 shadow-sm"
            >
              <div class="col-span-7 overflow-hidden">
                <div class="text-sm font-medium text-text truncate" :title="comp.name">
                  {{ comp.name }}
                </div>
                <div class="text-[10px] text-text/40 font-mono">{{ comp.sku }}</div>
              </div>
              <div class="col-span-3">
                <input
                  v-model.number="comp.quantity"
                  type="number"
                  min="1"
                  class="w-full px-1 py-1 text-center bg-secondary/10 rounded border border-border text-sm font-bold focus:border-primary focus:outline-none"
                />
              </div>
              <div class="col-span-2 text-right">
                <BaseIconButton
                  size="xs"
                  shape="pill"
                  variant="ghost"
                  tone="danger"
                  icon="fa-solid fa-trash-alt"
                  :aria-label="t('wms.product_form.delete_component_tooltip')"
                  :title="t('wms.product_form.delete_component_tooltip')"
                  @click="removeComponent(idx)"
                />
              </div>
            </div>
          </div>

          <!-- Empty State -->
          <div v-else class="text-center py-6 border-2 border-dashed border-secondary/10 rounded-lg">
            <font-awesome-icon icon="fa-solid fa-basket-shopping" class="text-2xl text-text/20 mb-2" />
            <p class="text-xs text-text/40">
              {{ t('wms.product_form.components_empty_title') }}<br />{{ t('wms.product_form.components_empty_desc') }}
            </p>
          </div>
        </div>

        <!-- Integrasi Riwayat Perubahan (Audit Log) -->
        <div v-if="mode === 'edit' && productData?.id">
          <ProductHistoryList :productId="productData.id" />
        </div>
      </template>
    </div>

    <!-- Footer -->
    <template #footer>
      <div class="flex justify-end gap-2">
        <BaseButton variant="ghost" tone="neutral" @click="$emit('close')">
          {{ t('common.btn.cancel') }}
        </BaseButton>
        <BaseButton
          variant="solid"
          tone="primary"
          icon="fa-solid fa-save"
          :loading="loading"
          :disabled="fetchLoading || duplicateStatus.sku.exists || duplicateStatus.name.exists"
          @click="handleSubmit"
        >
          {{ mode === 'create' ? t('wms.product_form.save_product_btn') : t('common.btn.save_changes') }}
        </BaseButton>
      </div>
    </template>
  </BaseModal>
</template>

<style scoped>
.modal-fade-enter-active,
.modal-fade-leave-active {
  transition: opacity 0.2s ease;
}

.modal-fade-enter-from,
.modal-fade-leave-to {
  opacity: 0;
}

.animate-fade-in {
  animation: fadeIn 0.3s ease-out forwards;
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(-5px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
