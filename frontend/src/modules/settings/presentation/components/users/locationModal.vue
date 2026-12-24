<script setup>
import { ref, watch } from 'vue'
import { useMagicKeys } from '@vueuse/core'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import { userApi } from '@/modules/settings/infrastructure/user.api'
import { useMasterDataStore } from '@/modules/master_data/application/masterData.store'
import { useToast } from '@/core/presentation/composables/useToast'
import { useI18n } from '@/core/infrastructure/localization'

const masterData = useMasterDataStore()
const { toast } = useToast()
const { t } = useI18n()

const props = defineProps({
  show: Boolean,
  user: Object,
})

const emit = defineEmits(['close', 'updated'])

const allLocations = ref([])
const selectedLocationIds = ref([])
const isLoading = ref(false)

watch(
  () => props.user,
  async (newUser) => {
    if (newUser) {
      isLoading.value = true
      try {
        // Ambil semua data yang dibutuhkan secara paralel untuk efisiensi
        const [allLocs, userLocIds] = await Promise.all([
          masterData.getLocations(),
          userApi.fetchUserLocationIds(newUser.id),
        ])
        allLocations.value = allLocs
        selectedLocationIds.value = userLocIds
      } catch {
        // Menggunakan toast yang sudah diganti namanya
      } finally {
        isLoading.value = false
      }
    }
  },
)

// Fungsi ini dipanggil saat tombol "Simpan" diklik.
async function handleSave() {
  if (!props.user) return
  isLoading.value = true
  try {
    const res = await userApi.updateUserLocations(props.user.id, selectedLocationIds.value)
    toast(res?.message || t('common.status.success'), 'success')
    emit('updated') // Beri tahu komponen induk bahwa data telah berubah
    emit('close')
  } catch (error) {
    console.error(error) // Auto-added to prevent unused var
  } finally {
    isLoading.value = false
  }
}

// --- LOCAL HOTKEYS ---
const { Alt_S } = useMagicKeys()

watch(Alt_S, (pressed) => {
  if (pressed && props.show && !isLoading.value) {
    handleSave()
  }
})
</script>

<template>
  <BaseModal :show="show" @close="emit('close')" :title="t('settings.user.location_perm_title', { username: user?.username || '' })">
    <div v-if="isLoading" class="text-center p-8">
      <font-awesome-icon icon="fa-solid fa-spinner" class="animate-spin text-primary text-xl" />
      <p class="mt-2 text-sm text-text/70">{{ t('common.status.loading') }}</p>
    </div>
    <div v-else class="space-y-4 max-h-[60vh] overflow-y-auto">
      <p class="text-sm text-text/80">
        {{ t('settings.user.location_perm_desc') }}
      </p>

      <!-- Daftar Lokasi dengan Checkbox -->
      <div class="grid grid-cols-3 md:grid-cols-4 gap-4">
        <div
          v-for="location in allLocations"
          :key="location.id"
          class="flex items-center p-2 rounded-md hover:bg-secondary/10"
        >
          <input
            type="checkbox"
            :id="`loc-${location.id}`"
            :value="location.id"
            v-model="selectedLocationIds"
            class="h-4 w-4 rounded border-secondary/30 text-primary focus:ring-primary"
          />
          <label
            :for="`loc-${location.id}`"
            class="ml-2 block text-sm text-text font-mono cursor-pointer"
            >{{ location.code }}</label
          >
        </div>
      </div>
    </div>

    <template #footer>
      <BaseButton variant="soft" tone="neutral" @click="emit('close')">
        {{ t('common.btn.cancel') }}
      </BaseButton>
      <BaseButton
        variant="solid"
        tone="primary"
        :loading="isLoading"
        :loading-text="t('common.status.saving')"
        @click="handleSave"
      >
        {{ t('common.btn.save_changes') }}
      </BaseButton>
    </template>
  </BaseModal>
</template>
