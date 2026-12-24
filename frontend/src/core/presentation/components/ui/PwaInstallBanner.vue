<script setup>
import { usePwaInstall } from '@/core/presentation/composables/usePwaInstall'
import { useI18n } from '@/core/presentation/composables/useI18n'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'

const { isInstallable, isBannerDismissed, isIos, installPwa, dismissPrompt } = usePwaInstall()
const { t } = useI18n()
</script>

<template>
  <Transition name="pwa-install-slide">
    <div v-if="isInstallable && !isBannerDismissed" id="pwa-install-banner"
      class="fixed bottom-20 sm:bottom-4 left-1/2 -translate-x-1/2 z-40 w-[90%] max-w-md bg-surface border border-border rounded-xl shadow-2xl px-5 py-4">
      <!-- iOS Safari: Instruksi manual -->
      <div v-if="isIos" class="flex flex-col gap-3">
        <div class="flex items-start gap-3">
          <div class="flex-shrink-0 bg-secondary/20 p-2 rounded-lg">
            <font-awesome-icon icon="fa-solid fa-mobile-screen-button" class="text-primary text-2xl" />
          </div>
          <div class="flex-1 min-w-0">
            <p class="text-text text-sm font-semibold">{{ t('common.pwa.install_title') }}</p>
            <p class="text-muted text-xs mt-1 leading-relaxed">
              {{ t('common.pwa.ios_instructions') }}
            </p>
          </div>
          <BaseIconButton
            size="xs"
            variant="ghost"
            tone="neutral"
            icon="fa-solid fa-xmark"
            :aria-label="t('common.btn.close')"
            class="flex-shrink-0"
            @click="dismissPrompt"
          />
        </div>

        <div class="flex items-center gap-3 bg-secondary/20 rounded-lg px-3 py-2.5 text-xs text-text/80">
          <span class="font-medium">1.</span>
          <span>{{ t('common.pwa.ios_step_1') }}</span>
          <font-awesome-icon icon="fa-solid fa-arrow-up-from-bracket" class="text-primary text-sm" />
        </div>
        <div class="flex items-center gap-3 bg-secondary/20 rounded-lg px-3 py-2.5 text-xs text-text/80">
          <span class="font-medium">2.</span>
          <span>{{ t('common.pwa.ios_step_2') }}</span>
          <font-awesome-icon icon="fa-solid fa-plus-square" class="text-primary text-sm" />
        </div>
      </div>

      <!-- Chrome/Edge: Tombol install native -->
      <div v-else class="flex items-center gap-4">
        <div class="flex-shrink-0 bg-secondary/20 p-2 rounded-lg">
          <font-awesome-icon icon="fa-solid fa-mobile-screen-button" class="text-primary text-2xl" />
        </div>
        <div class="flex-1 min-w-0">
          <p class="text-text text-sm font-semibold">{{ t('common.pwa.install_title') }}</p>
          <p class="text-muted text-xs mt-0.5">{{ t('common.pwa.desc') }}</p>
        </div>
        <div class="flex flex-col items-stretch gap-1.5 flex-shrink-0">
          <BaseButton size="xs" variant="solid" tone="primary" :block="true" @click="installPwa">
            {{ t('common.pwa.btn_install') }}
          </BaseButton>
          <BaseButton size="xs" variant="ghost" tone="neutral" :block="true" @click="dismissPrompt">
            {{ t('common.pwa.btn_later') }}
          </BaseButton>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.pwa-install-slide-enter-active,
.pwa-install-slide-leave-active {
  transition: all 0.4s cubic-bezier(0.16, 1, 0.3, 1);
}

.pwa-install-slide-enter-from,
.pwa-install-slide-leave-to {
  transform: translateX(-50%) translateY(120%);
  opacity: 0;
}
</style>
