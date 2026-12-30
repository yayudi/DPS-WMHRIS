<!-- frontend\src\components\WMSTransferModal.vue -->
<script setup>
import { ref, watch, computed } from 'vue'
import BaseModal from '@/components/ui/BaseModal.vue'
import BaseSelect from '@/components/ui/BaseSelect.vue'

const props = defineProps({
  show: Boolean,
  product: Object,
  locations: Array,
  fromLocations: Array,
  toLocations: Array,
})

const resolvedFromLocations = computed(() => props.fromLocations || props.locations || [])
const resolvedToLocations = computed(() => props.toLocations || props.locations || [])

const emit = defineEmits(['close', 'confirm'])

const fromLocationId = ref(null)
const toLocationId = ref(null)
const quantity = ref(1)
const error = ref('')

// Reset state saat modal dibuka atau produk berubah
watch(
  () => props.product,
  (newProduct) => {
    if (newProduct) {
      fromLocationId.value = null
      toLocationId.value = null
      quantity.value = 1
      error.value = ''
    }
  },
)

function handleConfirm() {
  if (!fromLocationId.value || !toLocationId.value) {
    error.value = 'Lokasi asal dan tujuan harus dipilih.'
    return
  }
  if (fromLocationId.value.id === toLocationId.value.id) {
    error.value = 'Lokasi asal dan tujuan tidak boleh sama.'
    return
  }
  if (quantity.value <= 0) {
    error.value = 'Kuantitas harus lebih dari 0.'
    return
  }

  emit('confirm', {
    productId: props.product.id,
    fromLocationId: fromLocationId.value.id,
    toLocationId: toLocationId.value.id,
    quantity: quantity.value,
  })
}
</script>

<template>
  <BaseModal :show="show" @close="emit('close')" title="Transfer Stok">
    <div v-if="product" class="space-y-4">
      <p class="text-sm text-text/80">
        Anda akan mentransfer produk: <strong class="text-text">{{ product.name }}</strong>
      </p>

      <!-- From Location -->
      <div>
        <label class="block text-sm font-medium text-text/90 mb-1">Dari Lokasi</label>
        <BaseSelect v-model="fromLocationId" :options="resolvedFromLocations" placeholder="Pilih lokasi asal" label="code"
          track-by="id" />
      </div>

      <!-- To Location -->
      <div>
        <label class="block text-sm font-medium text-text/90 mb-1">Ke Lokasi</label>
        <BaseSelect v-model="toLocationId" :options="resolvedToLocations" placeholder="Pilih lokasi tujuan" label="code"
          track-by="id">
          <template #option="{ option }">
            <div class="flex justify-between items-center w-full">
              <span class="font-medium font-mono text-xs">{{ option.code }}</span>
              <span class="text-[10px] px-1.5 py-0.5 rounded border"
                :class="option.quantity === 0 ? 'bg-danger/10 text-danger border-danger/20' : 'bg-success/10 text-success border-success/20'">
                Stok: {{ option.quantity }}
              </span>
            </div>
          </template>
        </BaseSelect>
      </div>

      <!-- Quantity -->
      <div>
        <label class="block text-sm font-medium text-text/90 mb-1">Jumlah</label>
        <input v-model.number="quantity" type="number" min="1"
          class="w-full px-3 py-2 bg-background border border-secondary/50 text-text rounded-lg" />
      </div>

      <p v-if="error" class="text-accent text-sm">{{ error }}</p>
    </div>

    <template #footer>
      <button @click="emit('close')" class="px-4 py-2 bg-secondary/20 text-text/80 rounded-lg">
        Batal
      </button>
      <button @click="handleConfirm" class="px-4 py-2 bg-primary text-secondary rounded-lg">
        Konfirmasi Transfer
      </button>
    </template>
  </BaseModal>
</template>
