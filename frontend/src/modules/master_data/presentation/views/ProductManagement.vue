<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { useFirebaseSync } from '@/core/presentation/composables/useFirebaseSync'
import { useMagicKeys } from '@vueuse/core'
import { useToast } from '@/core/presentation/composables/useToast'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useProducts } from '../../application/useProducts'
import { productApi } from '@/modules/master_data/infrastructure/product.api'
import debounce from 'lodash/debounce'
import { useDownloadStore } from '@/core/presentation/stores/downloadStore'
import { useUploadStore } from '@/core/presentation/stores/uploadStore'
import { useMasterDataStore } from '@/modules/master_data/application/masterData.store'
import BatchEditModal from '@/modules/master_data/presentation/components/products/BatchEditModal.vue'
import ProductFormModal from '@/modules/wms/presentation/components/shared/ProductFormModal.vue'
import ConnectionStatus from '@/modules/wms/presentation/components/shared/ConnectionStatus.vue'
import BaseFilterPanel from '@/core/presentation/components/ui/BaseFilterPanel.vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'
import BasePagination from '@/core/presentation/components/ui/BasePagination.vue'
import PageContainer from '@/core/presentation/components/ui/PageContainer.vue'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'
import { usePagination } from '@/core/presentation/composables/usePagination'
import SearchInput from '@/core/presentation/components/ui/SearchInput.vue'
import { useInlineSave } from '@/core/presentation/composables/useInlineSave'
import TriStateSelect from '@/core/presentation/components/ui/TriStateSelect.vue'
import ProductTable from '@/modules/master_data/presentation/components/products/ProductTable.vue'
import ProductImageModal from '@/modules/master_data/presentation/components/products/ProductImageModal.vue'
import HistoryModal from '@/modules/wms/presentation/components/shared/HistoryModal.vue'
import { defineAsyncComponent } from 'vue'

const StickerGeneratorModal = defineAsyncComponent(
  () => import('@/modules/master_data/presentation/components/stickers/StickerGeneratorModal.vue')
)
import FilterToggle from '@/core/presentation/components/ui/FilterToggle.vue'
import SegmentedControl from '@/core/presentation/components/ui/SegmentedControl.vue'
import BaseSwitch from '@/core/presentation/components/ui/BaseSwitch.vue'
import { useCatalogManagement } from '../composables/useCatalogManagement'

const { toast } = useToast()
const { t } = useI18n()
const masterStore = useMasterDataStore()

// --- CATALOG COMPOSABLE ---
const {
  selectedIds,
  selectionCount,
  isProcessingBulk,
  showBatchEditModal,
  showProductForm,
  productFormMode,
  selectedProduct,
  initialFormTab,
  tableKey,
  searchQuery,
  searchBy,
  filterStatus,
  sortBy,
  sortOrder,
  toggleSelection,
  toggleSelectAll: baseToggleSelectAll,
  openAddModal,
  openEditModal,
  openDuplicateModal,
  handleDelete,
  handleRestore,
  performBulkAction: executeCatalogBulkAction,
  handleSort
} = useCatalogManagement({
  entityLabel: () => t('master_data.catalog.entity_product'),
  initialSortBy: 'sku',
  initialSortOrder: 'desc',
  onArchiveItem: id => apiDeleteProduct(id),
  onRestoreItem: (id, item) => productApi.updateProduct(id, { sku: item?.sku, is_active: true }),
  onRefetch: () => fetchProducts()
})

const toggleSelectAll = () => baseToggleSelectAll(products.value)

// --- STATE ---
const products = ref([])
// loading state is now handled by Vue Query
const filterType = ref('all')
const filterTypeTabs = computed(() => [
  { value: 'all', label: t('common.filter.all'), icon: 'fa-layer-group' },
  { value: 'single', label: t('master_data.product.unit_single'), icon: 'fa-box' },
  { value: 'package', label: t('common.label.package'), icon: 'fa-boxes-stacked' }
])

const categoryOptions = ref([])
const filterCategory = ref({ include: [], exclude: [] })
const showFilters = ref(false)

const searchByOptions = computed(() => [
  { value: 'name', label: t('common.label.name') },
  { value: 'sku', label: t('common.label.sku') }
])

// Product-specific Modal State
const showImageModal = ref(false)
const selectedImageProduct = ref(null)
const showHistoryModal = ref(false)
const showStickerModal = ref(false)
const printBatchList = ref([])

// Pagination State
const totalProducts = ref(0)
const isExporting = ref(false)
const isImporting = ref(false)
const downloadStore = useDownloadStore()
const uploadStore = useUploadStore()

// Bulk Edit / Inline Edit State (from composable)
const {
  dirtyProducts,
  isSavingInline,
  hasDirtyProducts,
  handleInlineEditChange,
  handleCancelInlineEdit,
  handleBulkSaveInline
} = useInlineSave({
  saveItem: (id, payload) => productApi.updateProduct(id, payload),
  fetchProducts: () => fetchProducts(),
  tableKeyRef: tableKey
})

// --- API ACTIONS (TanStack Vue Query) ---

const {
  meta: paginationState,
  changePage: handlePageChange,
  changePageSize: handleLimitChange
} = usePagination({
  totalItems: totalProducts,
  storageKey: 'wms_product_pagination',
  initialLimit: 50
})

const searchParams = computed(() => ({
  page: paginationState.value.page,
  limit: paginationState.value.limit,
  search: searchQuery.value,
  searchBy: searchBy.value,
  sortBy: sortBy.value,
  sortOrder: sortOrder.value,
  is_package: filterType.value === 'all' ? undefined : filterType.value === 'package',
  status: filterStatus.value,
  categoryInclude: JSON.stringify(filterCategory.value.include.map(String)),
  categoryExclude: JSON.stringify(filterCategory.value.exclude.map(String))
}))

const { useProductSearchQuery, deleteProduct: apiDeleteProduct, bulkAction: apiBulkAction } = useProducts()
const { data: productsData, isLoading: loading, refetch: fetchProducts } = useProductSearchQuery(searchParams)

watch(
  productsData,
  resData => {
    if (Array.isArray(resData)) {
      products.value = resData
      totalProducts.value = resData.length
    } else if (resData) {
      products.value = resData.data || resData.products || []
      totalProducts.value = resData.meta?.total ?? resData.total ?? products.value.length
    } else {
      products.value = []
      totalProducts.value = 0
    }
  },
  { immediate: true }
)

// --- HANDLERS (Dioper ke Child Components) ---

// Search & Filter (Debounce)
const handleFilterChange = debounce(() => {
  selectedIds.value.clear()
  handlePageChange(1) // Reset ke halaman 1 saat filter diubah
}, 300)

watch(
  [
    searchQuery,
    searchBy,
    filterType,
    filterStatus,
    () => filterCategory.value.include,
    () => filterCategory.value.exclude
  ],
  handleFilterChange,
  { deep: true }
)

// Product-specific Modals
const openHistoryModal = (p: any) => {
  selectedProduct.value = p
  showHistoryModal.value = true
}

const openImageModal = (p: any) => {
  selectedImageProduct.value = p
  showImageModal.value = true
}

// Bulk Actions (O(1) Map-based execution via useCatalogManagement)
const performBulkAction = (actionType: 'archive' | 'restore') => {
  return executeCatalogBulkAction(actionType, products.value, {
    archiveFn: id => productApi.deleteProduct(id),
    restoreFn: (id, item) => productApi.updateProduct(id, { sku: item?.sku, is_active: true })
  })
}

const handleBulkPrintLabel = () => {
  const sourceProducts =
    selectedIds.value.size > 0 ? products.value.filter(p => selectedIds.value.has(p.id)) : products.value

  printBatchList.value = sourceProducts.map(p => ({
    sku: p.sku,
    name: p.name,
    price: p.price,
    quantity: 1
  }))
  showStickerModal.value = true
}

const handleSingleSticker = product => {
  printBatchList.value = [{ sku: product.sku, name: product.name, price: product.price, quantity: 1 }]
  showStickerModal.value = true
}

// Batch Edit (Export & Import)
const handleExport = async ({ format, includeImages, columns }) => {
  isExporting.value = true
  try {
    const params = {
      search: searchQuery.value,
      searchBy: searchBy.value,
      sortBy: sortBy.value,
      sortOrder: sortOrder.value,
      is_package: filterType.value === 'all' ? undefined : filterType.value === 'package',
      status: filterStatus.value,
      categoryInclude: JSON.stringify(filterCategory.value.include),
      categoryExclude: JSON.stringify(filterCategory.value.exclude),
      format: format, // 'xlsx' or 'csv'
      includeImages: includeImages,
      columns: JSON.stringify(columns)
    }

    // Request Job Creation
    const response = await productApi.exportProducts(params)

    if (response?.success) {
      toast(response?.message || t('common.status.success'), 'success')
      downloadStore.notifyNewJob()
    }
  } catch (err) {
    console.error(err)
  } finally {
    isExporting.value = false
  }
}

const executeBulkSaveInline = () => {
  handleBulkSaveInline(products.value)
}

const handleImport = async formData => {
  // Logic from old PriceUpdateModal/ProductImportModal
  isImporting.value = true
  try {
    await productApi.uploadPriceUpdate(formData)
    toast(t('master_data.product.upload_info'), 'info')
    uploadStore.notifyNewJob()
    showBatchEditModal.value = false
    fetchProducts()
  } catch (err) {
    console.error(err)
  } finally {
    isImporting.value = false
  }
}

const handleProductSaved = () => {
  fetchProducts()
}

const handleImageSaved = () => {
  fetchProducts()
}

const fetchCategories = async () => {
  try {
    const categories = await masterStore.getCategories()
    categoryOptions.value = Array.isArray(categories) ? categories.map(c => ({ id: c.id, label: c.name })) : []
  } catch (err) {
    console.error('Gagal memuat kategori', err)
  }
}

// Init
onMounted(() => {
  fetchCategories()
  fetchProducts()
})

useFirebaseSync('MASTER_DATA', 'REFRESH_PRODUCTS', () => fetchProducts())

// --- LOCAL HOTKEYS ---
const { Alt_N, Alt_A, Alt_R, Slash } = useMagicKeys()

watch(Alt_N, pressed => {
  if (pressed && !showProductForm.value && !showImageModal.value && !showBatchEditModal.value) {
    openAddModal()
  }
})

watch(Alt_A, pressed => {
  if (pressed && !showProductForm.value && !showImageModal.value && !showBatchEditModal.value) {
    toggleSelectAll()
  }
})

watch(Alt_R, pressed => {
  if (pressed && !showProductForm.value && !showImageModal.value && !showBatchEditModal.value) {
    fetchProducts()
  }
})

watch(Slash, pressed => {
  if (pressed && !showProductForm.value && !showImageModal.value && !showBatchEditModal.value) {
    setTimeout(() => {
      const el = document.getElementById('global-search-input')
      if (el) el.focus()
    }, 10)
  }
})
</script>

<template>
  <PageContainer mode="viewport">
    <SurfaceCard variant="table" fill-height toolbar-class="space-y-2" body-class="flex flex-col flex-1 min-h-0">
      <template #toolbar>
        <div class="flex flex-wrap gap-2 flex-row items-center justify-end">
          <FilterToggle v-model="showFilters" />
          <BaseButton
            v-if="hasDirtyProducts"
            variant="solid"
            tone="danger"
            icon="fa-solid fa-times"
            :disabled="isSavingInline"
            @click="handleCancelInlineEdit"
          >
            <span class="hidden sm:inline">{{ t('common.btn.cancel') }}</span>
          </BaseButton>
          <BaseButton
            v-if="dirtyProducts.size > 0"
            variant="solid"
            tone="accent"
            icon="fa-solid fa-save"
            :loading="isSavingInline"
            @click="executeBulkSaveInline"
          >
            {{ t('common.btn.save') }} ({{ dirtyProducts.size }})
          </BaseButton>
          <BaseButton
            variant="outline"
            tone="neutral"
            icon="fa-solid fa-pen-to-square"
            :title="t('master_data.product.bulk_edit_tooltip')"
            @click="showBatchEditModal = true"
          >
            <span class="hidden sm:inline">{{ t('common.btn.batch_edit') }}</span>
          </BaseButton>
          <BaseButton
            variant="soft"
            tone="accent"
            icon="fa-solid fa-print"
            :title="t('master_data.product.print_label_tooltip')"
            @click="handleBulkPrintLabel"
          >
            <span class="hidden sm:inline">{{ t('master_data.product.btn_print_label') }}</span>
          </BaseButton>
          <BaseButton
            variant="solid"
            tone="primary"
            icon="fa-solid fa-plus"
            @click="openAddModal"
          >
            {{ t('common.btn.add') }}
          </BaseButton>
        </div>

        <!-- FILTER BAR COMPONENT -->
        <div v-show="showFilters" class="animate-fade-in-down pt-2 border-t border-border/70">
          <BaseFilterPanel>
            <template #filters>
              <div class="flex flex-col lg:flex-row flex-wrap gap-3 items-center w-full">
                <!-- Filter Tipe Produk -->
                <SegmentedControl v-model="filterType" :options="filterTypeTabs" class="w-full lg:w-auto shrink-0" />

                <!-- Filter Status -->
                <div class="shrink-0 flex items-center">
                  <BaseSwitch
                    :model-value="filterStatus === 'archived'"
                    @update:model-value="val => (filterStatus = val ? 'archived' : 'active')"
                    :left-label="t('common.status.active')"
                    :right-label="t('common.status.archived')"
                  />
                </div>

                <!-- Filter Kategori -->
                <div class="shrink-0 w-full sm:w-48">
                  <TriStateSelect
                    v-model="filterCategory"
                    :options="categoryOptions"
                    label="label"
                    track="id"
                    :placeholder="t('common.filter.all_categories')"
                    :searchable="true"
                  />
                </div>

                <!-- Search Group -->
                <div class="flex-1 w-full lg:w-auto lg:ml-auto min-w-[240px]">
                  <SearchInput
                    v-model="searchQuery"
                    v-model:search-by="searchBy"
                    :search-by-options="searchByOptions"
                    input-id="global-search-input"
                    :placeholder="
                      t('wms.control.search_placeholder_by', {
                        field: searchBy === 'sku' ? t('common.label.sku') : t('common.label.product_name')
                      })
                    "
                  />
                </div>
              </div>
            </template>
          </BaseFilterPanel>
        </div>
      </template>

      <!-- TABLE COMPONENT -->
      <ProductTable
        :key="tableKey"
        :products="products"
        :categoryOptions="categoryOptions"
        :loading="loading"
        :selectedIds="selectedIds"
        :sortBy="sortBy"
        :sortOrder="sortOrder"
        :dirtyProducts="dirtyProducts"
        :isSaving="isSavingInline"
        :isFetchingNextPage="false"
        :hasNextPage="false"
        @sort="handleSort"
        @toggleSelection="toggleSelection"
        @toggleSelectAll="toggleSelectAll"
        @edit="openEditModal"
        @duplicate="openDuplicateModal"
        @view-history="openHistoryModal"
        @open-sticker="handleSingleSticker"
        @restore="handleRestore"
        @delete="handleDelete"
        @view-image="openImageModal"
        @cell-edit="handleInlineEditChange"
      />

      <!-- PAGINATION -->
      <template #footer>
        <BasePagination
          :pagination="paginationState"
          :docked="true"
          @changePage="handlePageChange"
          @update:limit="handleLimitChange"
        />
      </template>
    </SurfaceCard>

    <!-- FLOATING ACTION BAR -->
    <Transition name="slide-up">
      <div
        v-if="selectedIds.size > 0"
        class="fixed bottom-6 left-1/2 -translate-x-1/2 bg-surface border border-border shadow-2xl rounded-2xl px-6 py-3 flex items-center gap-6 z-40 text-sm"
      >
        <div class="flex items-center gap-2 text-text font-bold border-r border-secondary/10 pr-6">
          <span class="bg-primary/10 text-primary p-2 flex items-center justify-center rounded-full text-xs">{{
            selectionCount
          }}</span>
          <span>{{ t('master_data.product.selected_count') }}</span>
        </div>
        <div class="flex items-center gap-3">
          <BaseButton
            size="sm"
            variant="ghost"
            tone="neutral"
            icon="fa-solid fa-print"
            @click="handleBulkPrintLabel"
          >
            {{ t('master_data.product.btn_print_label') }}
          </BaseButton>
          <BaseButton
            v-if="filterStatus === 'archived'"
            size="sm"
            variant="ghost"
            tone="success"
            icon="fa-solid fa-rotate-left"
            :loading="isProcessingBulk"
            @click="performBulkAction('restore')"
          >
            {{ t('master_data.context_menu.restore_product') }}
          </BaseButton>
          <BaseButton
            v-else
            size="sm"
            variant="ghost"
            tone="danger"
            icon="fa-solid fa-box-archive"
            :loading="isProcessingBulk"
            @click="performBulkAction('archive')"
          >
            {{ t('master_data.context_menu.archive_product') }}
          </BaseButton>
        </div>
        <BaseIconButton
          size="xs"
          shape="pill"
          variant="ghost"
          tone="neutral"
          icon="fa-solid fa-times"
          class="ml-2"
          :title="t('common.btn.cancel')"
          :aria-label="t('common.btn.cancel')"
          @click="selectedIds.clear()"
        />
      </div>
    </Transition>

    <!-- MODALS -->
    <ProductFormModal
      :show="showProductForm"
      :mode="productFormMode"
      :product-data="selectedProduct"
      :initial-tab="initialFormTab"
      @close="showProductForm = false"
      @refresh="handleProductSaved"
    />

    <ProductImageModal
      :show="showImageModal"
      :product-data="selectedImageProduct"
      @close="showImageModal = false"
      @refresh="handleImageSaved"
    />

    <HistoryModal :show="showHistoryModal" :product="selectedProduct" @close="showHistoryModal = false" />

    <!-- Batch Edit Modal -->
    <BatchEditModal
      :is-open="showBatchEditModal"
      :is-exporting="isExporting"
      :is-importing="isImporting"
      @close="showBatchEditModal = false"
      @export="handleExport"
      @import="handleImport"
    />

    <!-- Sticker Generator Modal -->
    <StickerGeneratorModal :show="showStickerModal" @close="showStickerModal = false" :initial-batch="printBatchList" />
  </PageContainer>

  <!-- GLOBAL COMPONENTS -->
  <ConnectionStatus />
</template>

<style scoped>
.slide-up-enter-active,
.slide-up-leave-active {
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
}

.slide-up-enter-from,
.slide-up-leave-to {
  opacity: 0;
  transform: translate(-50%, 20px);
}
</style>
