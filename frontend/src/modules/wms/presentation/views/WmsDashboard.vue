<script setup>
import { cue } from '@/core/presentation/composables/useCue'
import { productApi } from '@/modules/master_data/infrastructure/product.api'
import { ref, watch, computed, onMounted } from 'vue'
import { useToast } from '@/core/presentation/composables/useToast'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useWms } from '@/modules/wms/application/useWMS'

import { useMagicKeys } from '@vueuse/core'
import { useMovement } from '../../application/useMovement'
import { useAdjustment } from '../../application/useAdjustment'
import { useMasterDataStore } from '@/modules/master_data/application/masterData.store'
import { useMobile } from '@/core/presentation/composables/useMobile'
import { useClipboard } from '@/core/presentation/composables/useClipboard'
import WmsProductTable from '@/modules/wms/presentation/components/shared/ProductTable.vue'
import WmsControlPanel from '@/modules/wms/presentation/components/shared/WmsControlPanel.vue'
import WmsAdjustModal from '@/modules/wms/presentation/components/shared/AdjustModal.vue'
import WmsTransferModal from '@/modules/wms/presentation/components/transfer/TransferModal.vue'
import WmsHistoryModal from '@/modules/wms/presentation/components/shared/HistoryModal.vue'
import WmsProductFormModal from '@/modules/wms/presentation/components/shared/ProductFormModal.vue'
import ProductImageModal from '@/modules/master_data/presentation/components/products/ProductImageModal.vue'
import BasePagination from '@/core/presentation/components/ui/BasePagination.vue'
import SlottingModal from '@/modules/wms/presentation/components/slotting/SlottingModal.vue'
import { defineAsyncComponent } from 'vue'

const StickerGeneratorModal = defineAsyncComponent(() => import('@/modules/master_data/presentation/components/stickers/StickerGeneratorModal.vue'))

const { createMovement } = useMovement()
const { createAdjustment } = useAdjustment()

const { isMobile } = useMobile()
const {
  activeView,
  displayedProducts,
  loading,
  isBackgroundLoading,
  recentlyUpdatedProducts,
  silentUpdateCount,
  error,
  loader,
  searchBy,
  stockStatusFilter,
  slottingStatusFilter,
  productTypeFilter,
  hasMoreData,
  searchPlaceholder,
  handleSearchInput,
  selectedBuilding,
  selectedFloor,
  selectedCategory,
  sortBy,
  sortOrder,
  handleSort,
  allLocations,
  isAutoRefetching,
  toggleAutoRefetch,
  visibleColumns,
  availableColumns,
  toggleColumn,
  resetAndRefetch,
  viewMode,
  currentPage,
  totalPages,
  totalProducts,
  pageSize,
  goToPage,
  changePageSize
} = useWms()

const { toast } = useToast()
const { t } = useI18n()
const { copyToClipboard } = useClipboard()
const isHistoryModalOpen = ref(false)
const isTransferModalOpen = ref(false)
const isSlottingModalOpen = ref(false)
const selectedSlottingLocationId = ref(null)
const isUploadModalOpen = ref(false)
const isAdjustModalOpen = ref(false)
const selectedProduct = ref(null)
const transferAmount = ref(1)
const adjustAmount = ref(0)
const adjustReason = ref('')
const searchTerm = ref('')
const isProductFormOpen = ref(false)
const productFormMode = ref('edit')
const isStickerModalOpen = ref(false)
const selectedStickerProduct = ref(null)
const mobileLayout = ref(isMobile.value ? 'card' : 'compact')
const categoryOptions = ref([])
const masterData = useMasterDataStore()
const isImageModalOpen = ref(false)
const selectedImageProduct = ref(null)

async function loadCategories() {
  try {
    const categories = await masterData.getCategories()
    categoryOptions.value = categories.map(c => ({ id: c.id, label: c.name }))
  } catch {
    toast(t('wms.dashboard.categories_failed'), 'error')
  }
}

watch(isMobile, mobile => {
  mobileLayout.value = mobile ? 'card' : 'compact'
})

onMounted(() => {
  loadCategories()
})

const warehouseViews = computed(() => [
  { label: t('common.filter.all'), value: 'all' },
  { label: t('wms.view.gudang'), value: 'gudang' },
  { label: t('wms.view.pajangan'), value: 'pajangan' },
  { label: 'LTC', value: 'ltc' }
])

const searchTabs = computed(() => [
  { label: t('common.label.name'), value: 'name' },
  { label: t('common.label.sku'), value: 'sku' }
])

const buildingFilterOptions = computed(() => {
  const buildings = allLocations.value.map(l => l.building).filter(Boolean)
  return [...new Set(buildings)].sort().map(b => ({ label: b, value: b }))
})

const floorFilterOptions = computed(() => {
  const floors = allLocations.value.map(l => l.floor).filter(f => f !== null && f !== undefined)
  return [...new Set(floors)].sort((a, b) => a - b).map(f => ({ label: String(f), value: String(f) }))
})

function openTransferModal(product) {
  selectedProduct.value = product
  isTransferModalOpen.value = true
  transferAmount.value = 1
}

function openAdjustModal(product) {
  selectedProduct.value = product
  isAdjustModalOpen.value = true
  adjustAmount.value = 0
  adjustReason.value = ''
}

function openHistoryModal(product) {
  selectedProduct.value = product
  isHistoryModalOpen.value = true
}

function openStickerModal(product = null) {
  selectedStickerProduct.value = product
  isStickerModalOpen.value = true
}

// Master Data Functions
function openEditProductModal(product) {
  productFormMode.value = 'edit'
  selectedProduct.value = product
  isProductFormOpen.value = true
}

async function handleDeleteProduct(product) {
  if (!(await cue.confirm({ title: t('wms.dashboard.confirm_delete_product', { name: product.name }), variant: 'danger' }))) return
  try {
    const response = await productApi.deleteProduct(product.id)
    if (response.success) {
      toast(response?.message || t('common.status.success'), 'success')
      resetAndRefetch() // Refresh list
    }
  } catch (err) {
    console.error(err) // Auto-added to prevent unused var
  }
}

function openImageModal(product) {
  selectedImageProduct.value = product
  isImageModalOpen.value = true
}

function handleProductSaved() {
  resetAndRefetch() // Refresh list after create/edit
}

function openSlottingModal(product, locationId = null) {
  selectedProduct.value = product
  selectedSlottingLocationId.value = locationId ? Number(locationId) : null
  isSlottingModalOpen.value = true
}

function closeModal() {
  isHistoryModalOpen.value = false
  isTransferModalOpen.value = false
  isSlottingModalOpen.value = false
  isUploadModalOpen.value = false
  isAdjustModalOpen.value = false
  isProductFormOpen.value = false
  isImageModalOpen.value = false
  isStickerModalOpen.value = false
  selectedProduct.value = null
  selectedSlottingLocationId.value = null
  selectedStickerProduct.value = null
}

async function handleTransferConfirm(payload) {
  try {
    toast(t('wms.dashboard.transfer_processing'), 'info')
    await createMovement(payload)
  } catch (err) {
    console.error(err) // Auto-added to prevent unused var
  } finally {
    closeModal()
  }
}

async function handleAdjustConfirm(payload) {
  try {
    toast(t('wms.dashboard.adjust_processing'), 'info')
    await createAdjustment(payload)
  } catch (err) {
    console.error(err) // Auto-added to prevent unused var
  } finally {
    closeModal()
  }
}

const { Slash, Escape } = useMagicKeys()

const anyModalOpen = computed(() => {
  return (
    isHistoryModalOpen.value ||
    isTransferModalOpen.value ||
    isSlottingModalOpen.value ||
    isUploadModalOpen.value ||
    isAdjustModalOpen.value ||
    isProductFormOpen.value ||
    isImageModalOpen.value ||
    isStickerModalOpen.value
  )
})

watch(Slash, pressed => {
  if (pressed && !anyModalOpen.value && !cue.isOpen()) {
    setTimeout(() => {
      const el = document.getElementById('global-search-input')
      if (el) el.focus()
    }, 10)
  }
})

watch(Escape, pressed => {
  if (pressed && !cue.isOpen()) {
    closeModal()
  }
})
</script>

<template>
  <div class="flex flex-col h-full overflow-hidden">
    <!-- Panel Kontrol Utama -->
    <div
      class="bg-secondary/35 rounded-xl shadow-lg border border-secondary/20 p-2 lg:px-6 lg:pb-6 flex flex-col flex-1 min-h-0 w-full overflow-hidden"
    >
      <WmsControlPanel
        class="shrink-0 z-20 mb-2"
        :search-placeholder="searchPlaceholder"
        :search-tabs="searchTabs"
        :warehouse-views="warehouseViews"
        :building-filter-options="buildingFilterOptions"
        :floor-filter-options="floorFilterOptions"
        :category-filter-options="categoryOptions"
        :is-auto-refetching="isAutoRefetching"
        @search="handleSearchInput"
        @toggle-refetch="toggleAutoRefetch"
        v-model:search-by="searchBy"
        v-model:searchValue="searchTerm"
        :active-view="activeView"
        @update:active-view="
          val => {
            activeView = val
            selectedBuilding = { include: [], exclude: [] }
            selectedFloor = { include: [], exclude: [] }
          }
        "
        v-model:stock-status-filter="stockStatusFilter"
        v-model:slotting-status-filter="slottingStatusFilter"
        v-model:product-type-filter="productTypeFilter"
        :selected-building="selectedBuilding"
        @update:selected-building="
          val => {
            selectedBuilding = val
            selectedFloor = { include: [], exclude: [] }
          }
        "
        v-model:selected-floor="selectedFloor"
        v-model:selected-category="selectedCategory"
        v-model:mobileLayout="mobileLayout"
        v-model:viewMode="viewMode"
        :available-columns="availableColumns"
        :visible-columns="visibleColumns"
        @toggle-column="toggleColumn"
      />

      <div v-if="loading" class="text-center py-16">
        <font-awesome-icon icon="fa-solid fa-spinner" class="animate-spin text-primary text-3xl" />
        <p class="text-text/70 text-sm">{{ t('wms.dashboard.loading_products') }}</p>
      </div>

      <div v-else-if="error" class="text-center py-16">
        <font-awesome-icon icon="fa-solid fa-exclamation-triangle" class="text-accent text-3xl" />
        <p class="font-semibold text-text">{{ t('wms.dashboard.load_failed') }}</p>
        <p class="text-sm text-text/70">{{ error }}</p>
      </div>

      <div v-else class="flex-1 overflow-x-auto overflow-y-auto custom-scrollbar">
        <WmsProductTable
          :products="displayedProducts"
          :active-view="activeView"
          :sort-by="sortBy"
          :sort-order="sortOrder"
          :recently-updated-products="recentlyUpdatedProducts"
          :loading="loading"
          :mobile-layout="mobileLayout"
          @copy="copyToClipboard"
          @openTransfer="openTransferModal"
          @openSlotting="openSlottingModal"
          @openAdjust="openAdjustModal"
          @openHistory="openHistoryModal"
          @openEdit="openEditProductModal"
          @delete="handleDeleteProduct"
          @sort="handleSort"
          :visible-columns="visibleColumns"
          @view-image="openImageModal"
          @openSticker="openStickerModal"
        >
          <template #empty-action>
            <div class="flex items-center gap-2 flex-wrap justify-center">
              <button
                v-if="stockStatusFilter !== 'all'"
                type="button"
                @click="stockStatusFilter = 'all'"
                class="px-3 py-1.5 text-xs font-semibold rounded-lg border border-primary/30 text-primary bg-primary/5 hover:bg-primary/10 active:scale-95 transition-all flex items-center gap-1.5"
              >
                <font-awesome-icon icon="fa-solid fa-rotate-right" />
                <span>{{ t('wms.dashboard.show_all_stock_status') }}</span>
              </button>

              <button
                v-if="slottingStatusFilter !== 'all'"
                type="button"
                @click="slottingStatusFilter = 'all'"
                class="px-3 py-1.5 text-xs font-semibold rounded-lg border border-primary/30 text-primary bg-primary/5 hover:bg-primary/10 active:scale-95 transition-all flex items-center gap-1.5"
              >
                <font-awesome-icon icon="fa-solid fa-rotate-right" />
                <span>{{ t('wms.dashboard.show_all_slotting_status') }}</span>
              </button>
            </div>
          </template>
          <template #footer>
            <div
              v-if="viewMode === 'pagination'"
              class="border-t border-secondary/20 bg-background sticky bottom-0 z-40 left-0 min-w-max md:min-w-full"
            >
              <BasePagination
                :pagination="{
                  page: currentPage,
                  limit: pageSize,
                  total: totalProducts,
                  totalPages: totalPages
                }"
                :show-limit-picker="true"
                @changePage="goToPage"
                @update:limit="changePageSize"
                :limit-options="[25, 50, 75, 108]"
              />
            </div>
            <div v-else ref="loader" class="text-center pt-6 pb-2">
              <span v-if="displayedProducts.length === 0 && !loading" class="text-text/50 text-sm">
                {{ t('wms.dashboard.no_matching_products') }}
              </span>
              <span v-else-if="hasMoreData" class="text-text/50 text-sm">{{ t('wms.dashboard.loading_more') }}</span>
              <span v-else class="text-text/50 text-sm">{{ t('wms.dashboard.end_of_list') }}</span>
            </div>
          </template>
        </WmsProductTable>
      </div>
    </div>
  </div>

  <!-- Silent Update Indicator -->
  <transition name="fade">
    <div
      v-if="isBackgroundLoading || silentUpdateCount > 0"
      class="fixed bottom-6 right-6 z-50 bg-background/90 backdrop-blur-md border px-4 py-2 rounded-full text-xs font-bold shadow-xl flex items-center gap-2 pointer-events-none transition-colors"
      :class="isBackgroundLoading ? 'border-primary/20 text-primary' : 'border-success/30 text-success'"
    >
      <font-awesome-icon
        :icon="isBackgroundLoading ? 'fa-solid fa-sync' : 'fa-solid fa-check-circle'"
        :class="{ 'animate-spin': isBackgroundLoading }"
      />
      <span>
        {{
          isBackgroundLoading
            ? t('wms.dashboard.silent_updating')
            : t('wms.dashboard.silent_updated_count', { count: silentUpdateCount })
        }}
      </span>
    </div>
  </transition>

  <WmsTransferModal
    :show="isTransferModalOpen"
    :product="selectedProduct"
    :locations="allLocations"
    @close="closeModal"
    @confirm="handleTransferConfirm"
  />

  <WmsAdjustModal
    :show="isAdjustModalOpen"
    :product="selectedProduct"
    :locations="allLocations"
    @close="closeModal"
    @confirm="handleAdjustConfirm"
  />

  <WmsHistoryModal :show="isHistoryModalOpen" :product="selectedProduct" @close="closeModal" />

  <!-- Master Data Modal -->
  <WmsProductFormModal
    :show="isProductFormOpen"
    :mode="productFormMode"
    :product-data="selectedProduct"
    @close="closeModal"
    @refresh="handleProductSaved"
  />

  <!-- Image Modal -->
  <ProductImageModal
    :show="isImageModalOpen"
    :product-data="selectedImageProduct"
    @close="isImageModalOpen = false"
    @refresh="resetAndRefetch"
  />

  <StickerGeneratorModal :show="isStickerModalOpen" :initialProduct="selectedStickerProduct" @close="closeModal" />

  <SlottingModal
    :show="isSlottingModalOpen"
    :product="selectedProduct"
    :locations="allLocations"
    :initial-location-id="selectedSlottingLocationId"
    @close="closeModal"
    @saved="resetAndRefetch"
  />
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

.fade-enter-active,
.fade-leave-active {
  transition:
    opacity 0.3s ease,
    transform 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
  transform: translateY(10px);
}
</style>

