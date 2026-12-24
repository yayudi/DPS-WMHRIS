<script setup lang="ts">
import { ref, watch, computed, onMounted } from 'vue'
import { useFirebaseSync } from '@/core/presentation/composables/useFirebaseSync'
import { useMagicKeys, refDebounced } from '@vueuse/core'
import { useToast } from '@/core/presentation/composables/useToast'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { usePackages } from '../../application/usePackages'
import { useProducts } from '../../application/useProducts'
import { productApi } from '@/modules/master_data/infrastructure/product.api'
import ProductFormModal from '@/modules/wms/presentation/components/shared/ProductFormModal.vue'
import ConnectionStatus from '@/modules/wms/presentation/components/shared/ConnectionStatus.vue'
import PackageTable from '@/modules/master_data/presentation/components/products/PackageTable.vue'
import PackageBatchEditModal from '@/modules/master_data/presentation/components/products/PackageBatchEditModal.vue'
import BaseFilterPanel from '@/core/presentation/components/ui/BaseFilterPanel.vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'
import BaseSwitch from '@/core/presentation/components/ui/BaseSwitch.vue'
import SearchInput from '@/core/presentation/components/ui/SearchInput.vue'
import { useInlineSave } from '@/core/presentation/composables/useInlineSave'
import { useDownloadStore } from '@/core/presentation/stores/downloadStore'
import { useUploadStore } from '@/core/presentation/stores/uploadStore'
import BasePagination from '@/core/presentation/components/ui/BasePagination.vue'
import PageContainer from '@/core/presentation/components/ui/PageContainer.vue'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'
import { usePagination } from '@/core/presentation/composables/usePagination'
import { useCatalogManagement } from '../composables/useCatalogManagement'

const { toast } = useToast()
const { t } = useI18n()

// --- CATALOG COMPOSABLE ---
const {
  selectedIds,
  selectionCount,
  isProcessingBulk,
  showBatchEditModal,
  showProductForm,
  productFormMode,
  selectedProduct,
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
  entityLabel: () => t('master_data.catalog.entity_package'),
  initialSortBy: 'name',
  initialSortOrder: 'asc',
  onArchiveItem: id => apiDeleteProduct(id),
  onRestoreItem: id => productApi.updateProduct(id, { is_active: true, is_package: true }),
  onRefetch: () => fetchProducts()
})

const toggleSelectAll = () => baseToggleSelectAll(products.value)

// --- STATE ---
const products = ref([])
const debouncedSearchQuery = refDebounced(searchQuery, 300)
const packageTableRef = ref(null)

const searchByOptions = computed(() => [
  { value: 'name', label: t('common.label.name') },
  { value: 'sku', label: t('common.label.sku') }
])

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
  tableKeyRef: tableKey,
  afterSaveAction: () => packageTableRef.value?.clearComponentCache()
})

// Pagination State
const totalProducts = ref(0)

const {
  meta: paginationState,
  changePage: handlePageChange,
  changePageSize: handleLimitChange
} = usePagination({
  totalItems: totalProducts,
  storageKey: 'wms_package_pagination',
  initialLimit: 50
})

const searchParams = computed(() => ({
  page: paginationState.value.page,
  limit: paginationState.value.limit,
  search: debouncedSearchQuery.value,
  searchBy: searchBy.value,
  sortBy: sortBy.value,
  sortOrder: sortOrder.value,
  is_package: true,
  packageOnly: true,
  status: filterStatus.value,
  skipComponents: true
}))

const { usePackageSearchQuery, exportPackages, uploadPackageUpdate } = usePackages()
const { deleteProduct: apiDeleteProduct, bulkAction: apiBulkAction } = useProducts()
const { data: productsData, isLoading: loading, refetch: fetchProducts } = usePackageSearchQuery(searchParams)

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

const downloadStore = useDownloadStore()
const uploadStore = useUploadStore()
const isExporting = ref(false)
const isImporting = ref(false)

// --- HANDLERS ---

// Watch filter state changes to clear selection
// TanStack Query automatically refetches when searchParams (the query key) changes
watch([debouncedSearchQuery, searchBy, filterStatus], () => {
  selectedIds.value.clear()
  handlePageChange(1)
})

// Bulk Actions (O(1) Map-based execution via useCatalogManagement)
const performBulkAction = (actionType: 'archive' | 'restore') => {
  return executeCatalogBulkAction(actionType, products.value, {
    archiveFn: id => productApi.deleteProduct(id),
    restoreFn: id => productApi.updateProduct(id, { is_active: true, is_package: true })
  })
}

// Inline Edit logic is handled by useInlineSave
const executeBulkSaveInline = () => {
  handleBulkSaveInline(products.value)
}

// Exports / Imports (Package Phase 2)
const handleExport = async ({ format }) => {
  isExporting.value = true
  try {
    const params = {
      search: searchQuery.value,
      searchBy: searchBy.value,
      sortBy: sortBy.value,
      sortOrder: sortOrder.value,
      status: filterStatus.value,
      format: format // 'xlsx' or 'csv'
    }

    // Request Job Creation
    const response = await exportPackages(params)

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

const handleImport = async formData => {
  // Use new endpoint for packages
  isImporting.value = true
  try {
    await uploadPackageUpdate(formData)
    toast(t('master_data.package.upload_info'), 'info')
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
  packageTableRef.value?.clearComponentCache()
  fetchProducts()
}

// Init
onMounted(() => {
  fetchProducts()
})

useFirebaseSync('MASTER_DATA', 'REFRESH_PRODUCTS', () => {
  packageTableRef.value?.clearComponentCache()
  fetchProducts(true)
})

// --- LOCAL HOTKEYS ---
const { Alt_N, Alt_A, Alt_R, Slash } = useMagicKeys()

watch(Alt_N, pressed => {
  if (pressed && !showProductForm.value && !showBatchEditModal.value) {
    openAddModal()
  }
})

watch(Alt_A, pressed => {
  if (pressed && !showProductForm.value && !showBatchEditModal.value) {
    toggleSelectAll()
  }
})

watch(Alt_R, pressed => {
  if (pressed && !showProductForm.value && !showBatchEditModal.value) {
    fetchProducts()
  }
})

watch(Slash, pressed => {
  if (pressed && !showProductForm.value && !showBatchEditModal.value) {
    setTimeout(() => {
      const el = document.getElementById('global-search-input')
      if (el) el.focus()
    }, 10)
  }
})
</script>

<template>
  <PageContainer mode="viewport">
    <SurfaceCard variant="table" fill-height toolbar-class="space-y-3" body-class="flex flex-col flex-1 min-h-0">
      <template #toolbar>
        <p
          data-testid="package-management-inline-hint"
          class="flex items-center gap-2 rounded-lg border border-border/70 bg-surface/70 px-3 py-1.5 text-xs text-muted"
        >
          <font-awesome-icon icon="fa-solid fa-info-circle" class="text-primary shrink-0" aria-hidden="true" />
          <span>{{ t('master_data.package.inline_hint') }}</span>
        </p>
        <div class="flex flex-col sm:flex-row items-center justify-between gap-3 w-full">
          <BaseFilterPanel class="flex-1 w-full">
            <template #search>
              <div class="flex flex-col sm:flex-row items-center gap-3 w-full">
                <SearchInput
                  v-model="searchQuery"
                  v-model:search-by="searchBy"
                  :search-by-options="searchByOptions"
                  input-id="global-search-input"
                  :placeholder="`${t('common.btn.search')} ${searchBy === 'sku' ? t('master_data.package.sku') : t('common.label.package_name')}...`"
                  class="flex-1 w-full sm:min-w-[280px] lg:min-w-[380px]"
                />
                <div class="flex items-center gap-2 w-full sm:w-auto">
                  <BaseSwitch
                    :model-value="filterStatus === 'archived'"
                    @update:model-value="val => (filterStatus = val ? 'archived' : 'active')"
                    :left-label="t('common.status.active')"
                    :right-label="t('common.status.archived')"
                    class="w-full sm:w-auto"
                  />
                </div>
              </div>
            </template>
          </BaseFilterPanel>
          <div class="flex gap-2 shrink-0">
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
              :title="t('master_data.package.bulk_edit_tooltip')"
              @click="showBatchEditModal = true"
            >
              <span class="hidden sm:inline">{{ t('common.btn.batch_edit') }}</span>
            </BaseButton>

            <BaseButton
              variant="solid"
              tone="primary"
              icon="fa-solid fa-plus"
              @click="openAddModal"
            >
              {{ t('master_data.package.btn_create') }}
            </BaseButton>
          </div>
        </div>
      </template>

      <!-- TABLE COMPONENT -->
      <PackageTable
        ref="packageTableRef"
        :key="tableKey"
        :dirtyProducts="dirtyProducts"
        :isSaving="isSavingInline"
        :products="products"
        :loading="loading"
        :selectedIds="selectedIds"
        :sortBy="sortBy"
        :sortOrder="sortOrder"
        :isFetchingNextPage="false"
        :hasNextPage="false"
        @cell-edit="handleInlineEditChange"
        @sort="handleSort"
        @toggleSelection="toggleSelection"
        @toggleSelectAll="toggleSelectAll"
        @edit="openEditModal"
        @duplicate="openDuplicateModal"
        @view-history="openEditModal"
        @restore="handleRestore"
        @delete="handleDelete"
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
            <span class="bg-primary/10 text-primary w-6 h-6 flex items-center justify-center rounded-full text-xs">{{
              selectionCount
            }}</span>
            <span>{{ t('master_data.product.selected_count') }}</span>
          </div>
          <div class="flex items-center gap-3">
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
        @close="showProductForm = false"
        @refresh="handleProductSaved"
      />
      <!-- Phase 2 Batch Edit Modal -->
      <PackageBatchEditModal
        :is-open="showBatchEditModal"
        :is-exporting="isExporting"
        :is-importing="isImporting"
        @close="showBatchEditModal = false"
        @export="handleExport"
        @import="handleImport"
      />
    <ConnectionStatus />
  </PageContainer>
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
