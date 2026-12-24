<script setup lang="ts">
import { useOfflineSync } from '../../../application/useOfflineSync'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import { useI18n } from '@/core/presentation/composables/useI18n'

const { t } = useI18n()
const {
  isOnline,
  isSyncing,
  pendingCount,
  syncError,
  syncPendingScans
} = useOfflineSync()

const handleManualSync = async () => {
  await syncPendingScans()
}
</script>

<template>
  <div
    v-if="pendingCount > 0 || !isOnline"
    class="w-full mb-4 px-4 py-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-sm transition-all"
    :class="[
      !isOnline
        ? 'bg-warning/10 border-warning/30 text-warning-ink'
        : 'bg-primary/10 border-primary/30 text-primary-ink'
    ]"
  >
    <div class="flex items-center gap-3">
      <div
        class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
        :class="!isOnline ? 'bg-warning/20' : 'bg-primary/20'"
      >
        <font-awesome-icon
          :icon="!isOnline ? 'fa-solid fa-cloud-arrow-down' : 'fa-solid fa-arrows-rotate'"
          :class="{ 'animate-spin': isSyncing }"
        />
      </div>

      <div>
        <div class="font-semibold flex items-center gap-2">
          <span>{{ !isOnline ? t('wms.offline.hallway_mode') : t('wms.offline.buffer_sync') }}</span>
          <span
            v-if="pendingCount > 0"
            class="px-2 py-0.5 text-xs font-bold rounded-full bg-warning/20 text-warning-ink"
          >
            {{ t('wms.offline.pending_count_badge', { count: pendingCount }) }}
          </span>
        </div>
        <p class="text-xs opacity-80 mt-0.5">
          <span v-if="!isOnline">
            {{ t('wms.offline.disconnected_hint') }}
          </span>
          <span v-else-if="isSyncing">
            {{ t('wms.offline.syncing_hint') }}
          </span>
          <span v-else-if="pendingCount > 0">
            {{ t('wms.offline.online_hint') }}
          </span>
          <span v-else>
            {{ t('wms.offline.synced_hint') }}
          </span>
        </p>
        <p v-if="syncError" class="text-xs text-danger-ink mt-1 font-medium">
          {{ syncError }}
        </p>
      </div>
    </div>

    <div v-if="isOnline && pendingCount > 0" class="shrink-0">
      <BaseButton
        size="xs"
        variant="solid"
        tone="primary"
        icon="fa-solid fa-rotate"
        :loading="isSyncing"
        :loading-text="t('wms.offline.syncing_btn')"
        @click="handleManualSync"
      >
        {{ t('wms.offline.sync_now_btn') }}
      </BaseButton>
    </div>
  </div>
</template>
