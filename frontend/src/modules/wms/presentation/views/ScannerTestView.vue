<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from '@/core/presentation/composables/useI18n'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'
import BaseQrScanner from '@/core/presentation/components/ui/BaseQrScanner.vue'
import PageContainer from '@/core/presentation/components/ui/PageContainer.vue'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'

const router = useRouter()
const { t } = useI18n()
const scanResult = ref('')
const isPaused = ref(false)

const handleDetect = (code) => {
  scanResult.value = code
  isPaused.value = true
}

const handleReset = () => {
  scanResult.value = ''
  isPaused.value = false
}

const handleBack = () => {
  router.push({ name: 'WMS' })
}
</script>

<template>
  <PageContainer mode="scroll" class="max-w-md mx-auto">
    <SurfaceCard variant="table" fill-height>
      <template #header>
        <div class="flex items-center gap-3">
          <BaseIconButton
            variant="ghost"
            tone="neutral"
            shape="pill"
            size="md"
            icon="fa-solid fa-arrow-left"
            :aria-label="t('common.btn.back')"
            @click="handleBack"
          />
          <h1 class="text-lg font-bold text-text">{{ t('wms.scanner_test.title') }}</h1>
        </div>
      </template>

      <div class="flex-1 flex flex-col p-4">
        <div class="text-center text-sm text-muted mb-6 px-4">
          {{ t('wms.scanner_test.instruction') }}
        </div>

        <!-- Scanner Component -->
        <BaseQrScanner
          :paused="isPaused"
          :interval="400"
          @detect="handleDetect"
        />

        <!-- Result Card -->
        <div v-if="scanResult" class="mt-6">
          <SurfaceCard variant="recessed" padding="md">
            <div class="flex items-center gap-3 text-success-ink mb-3">
              <font-awesome-icon icon="fa-solid fa-circle-check" class="text-2xl" />
              <span class="font-bold text-lg">{{ t('wms.scanner_test.scanned_success') }}</span>
            </div>

            <div class="bg-surface border border-border p-3 rounded-lg break-all font-mono text-base text-text mb-6">
              {{ scanResult }}
            </div>

            <BaseButton
              variant="solid"
              tone="primary"
              size="lg"
              block
              icon="fa-solid fa-qrcode"
              @click="handleReset"
            >
              {{ t('wms.scanner_test.scan_another') }}
            </BaseButton>
          </SurfaceCard>
        </div>
      </div>
    </SurfaceCard>
  </PageContainer>
</template>
