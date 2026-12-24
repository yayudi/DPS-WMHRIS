<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from '@/core/presentation/composables/useI18n'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'
import BaseQrScanner from '@/core/presentation/components/ui/BaseQrScanner.vue'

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
  <div class="min-h-screen bg-background flex flex-col md:max-w-md md:mx-auto border-x border-secondary/30 relative">
    <!-- Header Mobile -->
    <header class="sticky top-0 z-50 bg-background/90 backdrop-blur-md border-b border-secondary/50 p-4 flex items-center gap-3">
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
    </header>

    <!-- Main Content -->
    <main class="flex-1 flex flex-col p-4">

      <div class="text-center text-sm text-text/70 mb-6 px-4">
        {{ t('wms.scanner_test.instruction') }}
      </div>

      <!-- Scanner Component -->
      <BaseQrScanner
        :paused="isPaused"
        :interval="400"
        @detect="handleDetect"
      />

      <!-- Result Card (Bottom Sheet style on Mobile) -->
      <div
        v-if="scanResult"
        class="mt-auto pt-8 pb-4"
      >
        <div class="bg-background border border-primary/20 p-5 rounded-2xl shadow-[0_-4px_20px_rgba(0,0,0,0.1)]">
          <div class="flex items-center gap-3 text-success mb-3">
            <font-awesome-icon icon="fa-solid fa-circle-check" class="text-2xl" />
            <span class="font-bold text-lg">{{ t('wms.scanner_test.scanned_success') }}</span>
          </div>

          <div class="bg-background border border-secondary/30 p-3 rounded-lg break-all font-mono text-base text-text mb-6">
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
        </div>
      </div>

    </main>
  </div>
</template>
