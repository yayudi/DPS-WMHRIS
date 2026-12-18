<script setup lang="ts">
import { ref, watch, onMounted } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import { useToast } from '@/core/presentation/composables/useToast'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { userApi } from '@/modules/settings/infrastructure/user.api'
import { useMasterDataStore } from '@/modules/master_data/application/masterData.store'
import { stockRequestApi } from '@/modules/wms/infrastructure/stockRequest.api'
import ProductSearchAddForm from '@/modules/wms/presentation/components/transfer/ProductSearchAddForm.vue'
import BatchItemList, { type BatchItemRow } from '@/modules/wms/presentation/components/transfer/BatchItemList.vue'
import { cue } from '@/core/presentation/composables/useCue'

interface StockRequestLocation {
  id: number
  code?: string
  name?: string
}

interface StockRequestProductInput {
  id: number
  sku: string
  name: string
  current_stock?: number
}

type StockRequestType = 'TRANSFER' | 'STOCK_OPNAME'

interface StockRequestBatchItem extends BatchItemRow {
  productId: number
}

defineProps<{
  isOpen: boolean
}>()

const emit = defineEmits<{
  close: []
  'request-created': []
}>()

const { toast } = useToast()
const { t } = useI18n()
const isLoading = ref(false)
const myLocations = ref<StockRequestLocation[]>([])
const allLocations = ref<StockRequestLocation[]>([])
const fromLocationId = useLocalStorage<number | null>('draft-sr-from', null)
const toLocationId = useLocalStorage<number | null>('draft-sr-to', null)
const notes = useLocalStorage<string>('draft-sr-notes', '')
const type = useLocalStorage<StockRequestType>('draft-sr-type', 'TRANSFER')
const batchList = useLocalStorage<StockRequestBatchItem[]>('draft-sr-batch', [])

onMounted(async () => {
  try {
    const masterData = useMasterDataStore()
    const [myLocs, allLocs] = await Promise.all([userApi.fetchMyLocations(), masterData.getLocations()])
    myLocations.value = Array.isArray(myLocs) ? (myLocs as StockRequestLocation[]) : []
    allLocations.value = Array.isArray(allLocs) ? (allLocs as StockRequestLocation[]) : []
  } catch (error) {
    console.error(error)
  }
})

// Auto-select toLocation if user only has 1 location
watch(
  () => myLocations.value,
  newLocs => {
    if (newLocs.length === 1 && !toLocationId.value) {
      toLocationId.value = newLocs[0].id
    }
  }
)

let isRevertingFromLoc = false
watch(fromLocationId, async (newVal, oldVal) => {
  if (isRevertingFromLoc) {
    isRevertingFromLoc = false
    return
  }
  if (batchList.value.length > 0 && newVal && oldVal && newVal !== oldVal) {
    const isConfirmed = await cue.confirm(
      t('wms.common.reset_product_list_title'),
      t('wms.stock_req.confirm_reset_desc_from'),
      t('common.btn.confirm_reset'),
      t('common.btn.cancel')
    )
    if (isConfirmed) {
      batchList.value = []
    } else {
      isRevertingFromLoc = true
      fromLocationId.value = oldVal
    }
  }
})

let isRevertingToLoc = false
watch(toLocationId, async (newVal, oldVal) => {
  if (isRevertingToLoc) {
    isRevertingToLoc = false
    return
  }
  if (batchList.value.length > 0 && newVal && oldVal && newVal !== oldVal) {
    const isConfirmed = await cue.confirm(
      t('wms.common.reset_product_list_title'),
      t('wms.batch_move_view.reset_to_loc_msg'),
      t('common.btn.confirm_reset'),
      t('common.btn.cancel')
    )
    if (isConfirmed) {
      batchList.value = []
    } else {
      isRevertingToLoc = true
      toLocationId.value = oldVal
    }
  }
})

function handleAddProduct({ product, quantity }: { product: StockRequestProductInput | null; quantity: number }): void {
  if (!product || !quantity || quantity <= 0) {
    toast(t('wms.stock_req.invalid_qty'), 'warning')
    return
  }
  const finiteStock =
    typeof product.current_stock === 'number' && Number.isFinite(product.current_stock)
      ? product.current_stock
      : undefined
  const existing = batchList.value.find(item => item.sku === product.sku)
  if (existing) {
    existing.quantity += quantity
    if (finiteStock !== undefined) {
      existing.current_stock = finiteStock
    }
  } else {
    batchList.value.push({
      _id: Date.now() + Math.random(),
      productId: product.id,
      sku: product.sku,
      name: product.name,
      current_stock: finiteStock,
      quantity
    })
  }
}

function removeFromBatch(index: number): void {
  batchList.value.splice(index, 1)
}

function duplicateFromBatch(index: number): void {
  const item = batchList.value[index]
  if (item) {
    batchList.value.splice(index + 1, 0, { ...item, _id: Date.now() + Math.random() })
  }
}

async function submitRequest(): Promise<void> {
  if (type.value === 'TRANSFER') {
    if (!fromLocationId.value || !toLocationId.value) return
    if (fromLocationId.value === toLocationId.value) return
  } else if (type.value === 'STOCK_OPNAME') {
    if (!toLocationId.value) return
  }
  if (batchList.value.length === 0) {
    return
  }

  isLoading.value = true
  try {
    const payload = {
      type: type.value,
      fromLocationId: type.value === 'TRANSFER' && fromLocationId.value ? Number(fromLocationId.value) : null,
      toLocationId: toLocationId.value ? Number(toLocationId.value) : null,
      notes: notes.value,
      items: batchList.value.map(i => ({
        productId: Number(i.productId),
        quantity: Number(i.quantity)
      }))
    }

    const res = await stockRequestApi.createStockRequest(payload)
    toast(res?.message || t('common.status.success'), 'success')
    emit('request-created')
    clearDraft()
    emit('close')
  } catch (error) {
    console.error(error)
  } finally {
    isLoading.value = false
  }
}

function clearDraft(): void {
  fromLocationId.value = null
  notes.value = ''
  type.value = 'TRANSFER'
  batchList.value = []
  if (myLocations.value.length > 1) {
    toLocationId.value = null
  }
}

let isClosingConfirmOpen = false
async function closeModal(): Promise<void> {
  if (isClosingConfirmOpen) return
  if (batchList.value.length > 0 || notes.value.trim() !== '') {
    isClosingConfirmOpen = true
    try {
      const choice = await cue.choice({
        title: t('wms.stock_req.confirm_close_title'),
        text: t('wms.stock_req.confirm_close_desc'),
        icon: 'question',
        confirmText: t('wms.stock_req.save_draft'),
        denyText: t('wms.stock_req.clear_fields'),
        cancelText: t('common.btn.cancel')
      })

      if (choice === 'confirm') {
        emit('close')
      } else if (choice === 'deny') {
        clearDraft()
        emit('close')
      }
    } finally {
      isClosingConfirmOpen = false
    }
  } else {
    emit('close')
  }
}
</script>

<template>
  <Teleport to="body">
    <BaseModal :show="isOpen" maxWidth="max-w-4xl" @close="closeModal">
      <template #title>
        <span class="flex items-center gap-2">
          <font-awesome-icon icon="fa-solid fa-file-invoice" class="text-primary" />
          {{ t('wms.stock_req.modal_title') }}
        </span>
      </template>

      <div class="pt-1 space-y-4 md:space-y-5">
          <!-- Lokasi & Notes -->
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4 bg-secondary/5 p-4 rounded-xl border border-secondary/20">
            <div class="space-y-4">
              <div>
                <label class="block text-xs font-bold text-text/60 uppercase mb-1.5">{{ t('wms.stock_req.type_label') }}</label>
                <select
                  v-model="type"
                  class="w-full p-2.5 bg-background border border-secondary/30 rounded-lg text-sm text-text focus:ring-1 focus:ring-primary outline-none"
                >
                  <option value="TRANSFER">{{ t('wms.stock_req.type_transfer') }}</option>
                  <option value="STOCK_OPNAME">{{ t('wms.stock_req.type_stock_opname') }}</option>
                </select>
              </div>

              <div v-if="type === 'TRANSFER'">
                <label class="block text-xs font-bold text-text/60 uppercase mb-1.5">{{ t('wms.stock_req.from_location_label') }}</label>
                <select
                  v-model="fromLocationId"
                  class="w-full p-2.5 bg-background border border-secondary/30 rounded-lg text-sm text-text focus:ring-1 focus:ring-primary outline-none"
                >
                  <option :value="null" disabled>{{ t('common.label.select_origin_location') }}</option>
                  <option v-for="loc in allLocations" :key="loc.id" :value="loc.id">
                    {{ loc.code }} - {{ loc.name }}
                  </option>
                </select>
              </div>

              <div>
                <label class="block text-xs font-bold text-text/60 uppercase mb-1.5">
                  {{ type === 'TRANSFER' ? t('wms.stock_req.to_location_transfer') : t('wms.stock_req.to_location_opname') }}
                </label>
                <select
                  v-model="toLocationId"
                  class="w-full p-2.5 bg-background border border-secondary/30 rounded-lg text-sm text-text focus:ring-1 focus:ring-primary outline-none"
                >
                  <option :value="null" disabled>{{ t('common.label.select_location') }}</option>
                  <!-- Untuk opname, operator bebas pilih semua lokasi -->
                  <option v-for="loc in type === 'TRANSFER' ? myLocations : allLocations" :key="loc.id" :value="loc.id">
                    {{ loc.code }} - {{ loc.name }}
                  </option>
                </select>
              </div>
            </div>

            <div>
              <label class="block text-xs font-bold text-text/60 uppercase mb-1.5">{{ t('common.label.notes_reason') }}</label>
              <textarea
                v-model="notes"
                rows="3"
                class="w-full p-3 bg-background border border-secondary/30 rounded-lg text-sm text-text focus:ring-1 focus:ring-primary outline-none resize-none placeholder:text-text/30"
                :placeholder="t('wms.stock_req.notes_placeholder')"
              ></textarea>
            </div>
          </div>

          <div class="border-t border-secondary/20 pt-4">
            <h4 class="text-sm font-bold text-text/80 uppercase mb-3">{{ t('wms.stock_req.product_list_title') }}</h4>

            <!-- Pakai komponen yg sama dgn Batch Adjustment -->
            <ProductSearchAddForm
              :active-tab="type"
              :search-location-id="type === 'TRANSFER' ? fromLocationId : toLocationId"
              :disabled="type === 'TRANSFER' ? !fromLocationId || isLoading : !toLocationId || isLoading"
              @add-product="handleAddProduct"
            />

            <BatchItemList
              class="mt-3"
              :items="batchList"
              :active-tab="type"
              @remove-item="removeFromBatch"
              @duplicate-item="duplicateFromBatch"
            />
          </div>
      </div>

      <template #footer>
        <button
          type="button"
          @click="closeModal"
          class="px-5 py-2.5 rounded-lg text-sm font-bold text-text/70 bg-background border border-secondary/30 hover:bg-secondary/10 transition-colors"
        >
          {{ t('common.btn.cancel') }}
        </button>
        <button
          type="button"
          @click="submitRequest"
          :disabled="isLoading || batchList.length === 0 || !toLocationId || (type === 'TRANSFER' && !fromLocationId)"
          class="px-5 py-2.5 bg-primary text-secondary rounded-lg text-sm font-bold disabled:opacity-50 flex items-center gap-2 hover:bg-primary/90 transition-colors"
        >
          <font-awesome-icon v-if="isLoading" icon="fa-solid fa-spinner" class="animate-spin" />
          <font-awesome-icon v-else icon="fa-solid fa-paper-plane" />
          {{ t('wms.stock_req.btn_send_request') }}
        </button>
      </template>
    </BaseModal>
  </Teleport>
</template>
