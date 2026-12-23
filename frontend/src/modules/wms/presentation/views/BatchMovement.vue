<script setup>
import { ref, onMounted, computed, watch, defineAsyncComponent } from 'vue'
import { useMagicKeys, useLocalStorage } from '@vueuse/core'
import { useToast } from '@/core/presentation/composables/useToast'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { userApi } from '@/modules/settings/infrastructure/user.api'
import { useMasterDataStore } from '@/modules/master_data/application/masterData.store'
import { cue } from '@/core/presentation/composables/useCue'
import { useBatchClipboard } from '@/modules/wms/presentation/composables/useBatchClipboard'
import BatchMovementHeader from '@/modules/wms/presentation/components/transfer/BatchMovementHeader.vue'
import ProductSearchAddForm from '@/modules/wms/presentation/components/transfer/ProductSearchAddForm.vue'
import BatchItemList from '@/modules/wms/presentation/components/transfer/BatchItemList.vue'
import MultiLocationTransferTab from '@/modules/wms/presentation/components/transfer/MultiLocationTransferTab.vue'
import BatchInboundModal from '@/modules/wms/presentation/components/stock/BatchInboundModal.vue'
import { stockApi } from '@/modules/wms/infrastructure/stock.api'

const masterData = useMasterDataStore()
const { t } = useI18n()
const { copyBatchToClipboard } = useBatchClipboard()
const StickerGeneratorModal = defineAsyncComponent(
  () => import('@/modules/master_data/presentation/components/stickers/StickerGeneratorModal.vue')
)
const { toast } = useToast()

// --- STATE UTAMA ---
const myLocations = ref([])
const allLocations = ref([])
const isLoading = ref(false)
const activeTab = useLocalStorage('draft-bm-tab', 'TRANSFER') // Tab default
const batchList = useLocalStorage('draft-bm-batch', [])
const isBatchInboundModalOpen = ref(false)
const isStickerModalOpen = ref(false)
const stickerBatchItems = ref([])
const detailedTransferTabRef = ref(null)

function openBatchStickers() {
  stickerBatchItems.value = batchList.value
  isStickerModalOpen.value = true
}

function openSingleSticker(item) {
  if (!item) return
  stickerBatchItems.value = [
    {
      ...item,
      quantity: Math.max(1, Math.abs(Number(item.quantity) || 1))
    }
  ]
  isStickerModalOpen.value = true
}

function closeStickerModal() {
  isStickerModalOpen.value = false
  stickerBatchItems.value = []
}

const { Alt_S } = useMagicKeys()

watch(Alt_S, pressed => {
  if (pressed) {
    if (isBatchInboundModalOpen.value || isStickerModalOpen.value) return

    if (activeTab.value === 'DETAILED_TRANSFER') {
      if (detailedTransferTabRef.value) {
        detailedTransferTabRef.value.submitDetailedBatch()
      }
    } else {
      if (isBatchLocationSelected.value && batchList.value.length > 0 && !isLoading.value) {
        submitBatch()
      }
    }
  }
})

// --- STATE FORM BATCH (untuk header) ---
const objectSerializer = {
  read: v => {
    try {
      return v === 'null' || !v ? null : JSON.parse(v)
    } catch {
      return null
    }
  },
  write: v => JSON.stringify(v)
}

const fromLocation = useLocalStorage('draft-bm-from', null, { serializer: objectSerializer })
const toLocation = useLocalStorage('draft-bm-to', null, { serializer: objectSerializer })
const notes = useLocalStorage('draft-bm-notes', '')

// Ambil data lokasi
onMounted(async () => {
  isLoading.value = true
  try {
    const [myLocs, allLocs] = await Promise.all([userApi.fetchMyLocations(), masterData.getLocations(true)])
    myLocations.value = myLocs
    allLocations.value = allLocs
  } catch (e) {
    console.error(e)
  } finally {
    isLoading.value = false
  }
})

let isRevertingTab = false
watch(activeTab, async (newVal, oldVal) => {
  if (isRevertingTab) {
    isRevertingTab = false
    return
  }

  let hasData = false
  if (oldVal === 'DETAILED_TRANSFER') {
    hasData = detailedTransferTabRef.value?.hasData() || false
  } else {
    hasData = batchList.value.length > 0
  }

  if (hasData && newVal && oldVal && newVal !== oldVal) {
    const isConfirmed = await cue.confirm(
      t('wms.batch_move_view.switch_tab_title'),
      t('wms.batch_move_view.switch_tab_msg'),
      t('wms.batch_move_view.switch_tab_confirm'),
      t('common.btn.cancel')
    )
    if (isConfirmed) {
      if (oldVal === 'DETAILED_TRANSFER' && detailedTransferTabRef.value) {
        detailedTransferTabRef.value.resetData()
      } else {
        batchList.value = []
      }
    } else {
      isRevertingTab = true
      activeTab.value = oldVal
    }
  }
})

let isRevertingFromLocation = false
watch(fromLocation, async (newVal, oldVal) => {
  if (isRevertingFromLocation) {
    isRevertingFromLocation = false
    return
  }
  if (batchList.value.length > 0 && newVal && oldVal && newVal.id !== oldVal.id) {
    const isConfirmed = await cue.confirm(
      t('wms.common.reset_product_list_title'),
      t('wms.batch_move_view.reset_from_loc_msg'),
      t('common.btn.confirm_reset'),
      t('common.btn.cancel')
    )
    if (isConfirmed) {
      batchList.value = []
    } else {
      isRevertingFromLocation = true
      fromLocation.value = oldVal
    }
  }
})

let isRevertingToLocation = false
watch(toLocation, async (newVal, oldVal) => {
  if (isRevertingToLocation) {
    isRevertingToLocation = false
    return
  }
  if (batchList.value.length > 0 && newVal && oldVal && newVal.id !== oldVal.id) {
    const isConfirmed = await cue.confirm(
      t('wms.common.reset_product_list_title'),
      t('wms.batch_move_view.reset_to_loc_msg'),
      t('common.btn.confirm_reset'),
      t('common.btn.cancel')
    )
    if (isConfirmed) {
      batchList.value = []
    } else {
      isRevertingToLocation = true
      toLocation.value = oldVal
    }
  }
})

// --- Computed & Handler ---
const isBatchLocationSelected = computed(() => {
  switch (activeTab.value) {
    case 'TRANSFER':
      return fromLocation.value && toLocation.value
    case 'INBOUND':
    case 'RETURN':
      return toLocation.value
    default:
      return false
  }
})

const batchSearchLocationId = computed(() => {
  if (activeTab.value === 'TRANSFER') return fromLocation.value?.id
  return null
})

function handleAddProduct({ product, quantity }) {
  if (!product || !quantity) {
    toast(t('wms.batch_adj_view.invalid_product_qty'), 'warning')
    return
  }

  const existing = batchList.value.find(item => item.sku === product.sku)
  if (existing) {
    existing.quantity += quantity
  } else {
    batchList.value.push({
      _id: Date.now() + Math.random(),
      sku: product.sku,
      name: product.name,
      current_stock: product.current_stock ?? 0,
      price: product.price,
      quantity: quantity
    })
  }
}

async function copyFromSku() {
  await copyBatchToClipboard(
    batchList.value,
    item =>
      `${item.sku}\t${item.name}\t${fromLocation.value?.code || ''}\t${toLocation.value?.code || ''}\t${item.quantity}`,
    t('wms.batch_move_view.copied_to_clipboard')
  )
}

function removeFromBatch(index) {
  batchList.value.splice(index, 1)
}

async function submitBatch() {
  if (!isBatchLocationSelected.value || batchList.value.length === 0) {
    return
  }

  isLoading.value = true
  try {
    const payload = {
      type: activeTab.value,
      fromLocationId: fromLocation.value?.id || null,
      toLocationId: toLocation.value?.id || null,
      notes: notes.value,
      movements: batchList.value.map(({ sku, quantity }) => ({ sku, quantity }))
    }

    const response = await stockApi.processBatchMovement(payload)

    if (response.success) {
      toast(response.message, 'success')
      // Reset form
      batchList.value = []
      fromLocation.value = null
      toLocation.value = null
      notes.value = ''
    }
  } catch (error) {
    console.error(error)
  } finally {
    isLoading.value = false
  }
}
</script>

<template>
  <div class="animate-fade-in text-text">
    <!-- Komponen Header (Tabs + Form Lokasi Batch) -->
    <BatchMovementHeader
      v-model:activeTab="activeTab"
      v-model:fromLocation="fromLocation"
      v-model:toLocation="toLocation"
      v-model:notes="notes"
      :my-locations="myLocations"
      :all-locations="allLocations"
      :is-loading="isLoading"
      :allow-adjustment="false"
    />

    <p
      data-testid="batch-movement-inline-hint"
      class="mt-4 flex items-center gap-2 rounded-xl border border-secondary/25 bg-secondary/5 px-3.5 py-2 text-xs text-text/75"
    >
      <font-awesome-icon icon="fa-solid fa-info-circle" class="text-primary shrink-0" aria-hidden="true" />
      <span>{{ t('wms.batch_move_view.inline_hint') }}</span>
    </p>

    <!-- Panel Konten -->
    <MultiLocationTransferTab
      v-if="activeTab === 'DETAILED_TRANSFER'"
      ref="detailedTransferTabRef"
      :all-locations="allLocations"
      :is-loading-locations="isLoading"
      @print-sticker="openSingleSticker"
    />

    <!-- Panel untuk semua mode 'BATCH' ('TRANSFER', 'INBOUND') -->
    <template v-else>
      <!-- Form Penambahan Item Batch -->
      <ProductSearchAddForm
        :active-tab="activeTab"
        :search-location-id="batchSearchLocationId"
        :disabled="!isBatchLocationSelected || isLoading"
        @add-product="handleAddProduct"
      />

      <!-- Tabel Daftar Batch -->
      <BatchItemList
        :items="batchList"
        :active-tab="activeTab"
        :allow-print-sticker="true"
        @remove-item="removeFromBatch"
        @print-sticker="openSingleSticker"
      />

      <!-- Tombol Aksi Final Batch -->
      <div class="flex justify-end pt-6 border-t border-secondary/20 gap-2">
        <button
          v-if="activeTab === 'INBOUND'"
          @click="isBatchInboundModalOpen = true"
          class="bg-success/5 text-success border border-success/30 px-4 py-2 rounded-lg font-semibold text-sm hover:bg-success hover:text-on-success flex items-center gap-2 transition-all"
        >
          <font-awesome-icon icon="fa-solid fa-file-import" />
          <span>{{ t('wms.batch_move_view.btn_bulk_import') }}</span>
        </button>
        <button
          v-if="activeTab === 'INBOUND'"
          @click="openBatchStickers"
          :disabled="batchList.length === 0"
          class="px-6 py-3 bg-secondary text-text rounded-lg font-bold disabled:opacity-50 border border-primary/20 hover:border-primary flex items-center gap-2"
        >
          <font-awesome-icon icon="fa-solid fa-print" />
          <span>{{ t('wms.batch_move_view.btn_print_inbound_label') }}</span>
        </button>
        <button
          @click="copyFromSku()"
          :disabled="isLoading || batchList.length === 0"
          class="px-6 py-3 bg-accent text-on-accent rounded-lg font-bold disabled:opacity-50"
        >
          <font-awesome-icon icon="fa-solid fa-copy" />
          <span>{{ t('wms.batch_move_view.btn_copy_list') }}</span>
        </button>
        <button
          @click="submitBatch"
          :disabled="!isBatchLocationSelected || batchList.length === 0 || isLoading"
          class="px-6 py-3 bg-primary text-on-primary rounded-lg font-bold disabled:opacity-50 flex items-center gap-2 group"
        >
          <font-awesome-icon v-if="isLoading" icon="fa-solid fa-spinner" class="animate-spin" />
          <span>{{ isLoading ? t('common.processing') : t('wms.batch_move_view.btn_submit_batch') }}</span>
          <kbd
            v-if="!isLoading"
            class="hidden md:inline-block ml-1 px-1.5 py-0.5 text-[10px] bg-on-primary/20 text-on-primary border border-on-primary/30 rounded font-mono shadow-sm group-hover:bg-on-primary/30 transition-colors"
            >Alt+S</kbd
          >
        </button>
      </div>
    </template>
  </div>

  <BatchInboundModal
    :isOpen="isBatchInboundModalOpen"
    @close="isBatchInboundModalOpen = false"
    @success="() => toast(t('wms.batch_move_view.batch_inbound_processed'), 'success')"
  />

  <StickerGeneratorModal :show="isStickerModalOpen" @close="closeStickerModal" :initial-batch="stickerBatchItems" />
</template>
