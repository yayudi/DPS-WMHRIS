<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { productApi } from '@/modules/master_data/infrastructure/product.api'
import { useOfflineSync } from '../../../application/useOfflineSync'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import { useI18n } from '@/core/presentation/composables/useI18n'

const { t } = useI18n()
const isOnline = ref(true)
const isBackendReachable = ref(true)
const lastCheck = ref(new Date())
const { pendingCount, isSyncing, syncPendingScans } = useOfflineSync()

let intervalId: any = null

const checkConnection = async () => {
  isOnline.value = navigator.onLine

  if (isOnline.value) {
    try {
      await productApi.getProducts({ limit: 1 })
      isBackendReachable.value = true
    } catch (error: any) {
      if (error?.response && (error.response.status === 401 || error.response.status === 403)) {
        isBackendReachable.value = true
      } else {
        isBackendReachable.value = false
      }
    }
  } else {
    isBackendReachable.value = false
  }

  lastCheck.value = new Date()
}

onMounted(() => {
  checkConnection()
  intervalId = setInterval(checkConnection, 30000)

  window.addEventListener('online', checkConnection)
  window.addEventListener('offline', checkConnection)
})

onUnmounted(() => {
  if (intervalId) clearInterval(intervalId)
  window.removeEventListener('online', checkConnection)
  window.removeEventListener('offline', checkConnection)
})
</script>

<template>
  <div
    v-if="!isOnline || !isBackendReachable || pendingCount > 0"
    class="fixed bottom-4 right-4 z-[9999] bg-surface shadow-xl border rounded-xl p-4 flex items-center gap-3"
    :class="[!isOnline || !isBackendReachable ? 'border-danger animate-pulse' : 'border-warning']"
  >
    <div
      class="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
      :class="[
        !isOnline || !isBackendReachable
          ? 'bg-danger/10 text-danger'
          : 'bg-warning/10 text-warning'
      ]"
    >
      <font-awesome-icon
        :icon="!isOnline || !isBackendReachable ? 'fa-solid fa-wifi' : 'fa-solid fa-cloud-arrow-down'"
        class="text-xl"
        :class="{ 'animate-spin': isSyncing }"
      />
    </div>

    <div>
      <h4
        class="font-bold text-sm"
        :class="!isOnline || !isBackendReachable ? 'text-danger-ink' : 'text-warning-ink'"
      >
        <span v-if="!isOnline || !isBackendReachable">{{ t('wms.offline.disconnected') }}</span>
        <span v-else>{{ t('wms.offline.buffer_active') }}</span>
      </h4>
      <p class="text-xs opacity-70">
        <span v-if="!isOnline">{{ t('wms.offline.hallway_scans_saved', { count: pendingCount }) }}</span>
        <span v-else-if="!isBackendReachable">{{ t('wms.offline.server_unreachable_saved', { count: pendingCount }) }}</span>
        <span v-else>{{ t('wms.offline.ready_to_sync', { count: pendingCount }) }}</span>
      </p>
    </div>

    <div v-if="isOnline && isBackendReachable && pendingCount > 0" class="ml-2">
      <BaseButton
        size="xs"
        variant="solid"
        tone="warning"
        :loading="isSyncing"
        :loading-text="t('wms.offline.syncing_btn')"
        @click="syncPendingScans"
      >
        {{ t('wms.offline.btn_sync') }}
      </BaseButton>
    </div>
  </div>
</template>
