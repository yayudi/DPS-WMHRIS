<script setup lang="ts">
import { useToast, type ToastType } from '@/core/presentation/composables/useToast'
import { useOptionalI18n } from '@/core/presentation/composables/useI18n'

const { toasts, dismissToast, pauseToast, resumeToast } = useToast()
const { t } = useOptionalI18n()

const toastToneMap: Record<
  ToastType,
  { bg: string; text: string; close: string; bar: string }
> = {
  success: {
    bg: 'bg-success',
    text: 'text-on-success',
    close: 'hover:bg-on-success/15 text-on-success/80 hover:text-on-success',
    bar: 'bg-on-success/35'
  },
  error: {
    bg: 'bg-danger',
    text: 'text-on-danger',
    close: 'hover:bg-on-danger/15 text-on-danger/80 hover:text-on-danger',
    bar: 'bg-on-danger/35'
  },
  warning: {
    bg: 'bg-warning',
    text: 'text-on-warning',
    close: 'hover:bg-on-warning/15 text-on-warning/80 hover:text-on-warning',
    bar: 'bg-on-warning/35'
  },
  info: {
    bg: 'bg-primary',
    text: 'text-on-primary',
    close: 'hover:bg-on-primary/15 text-on-primary/80 hover:text-on-primary',
    bar: 'bg-on-primary/35'
  }
}

const iconMap: Record<ToastType, string> = {
  success: 'fa-solid fa-circle-check',
  error: 'fa-solid fa-circle-xmark',
  warning: 'fa-solid fa-exclamation-triangle',
  info: 'fa-solid fa-info-circle'
}
</script>

<template>
  <Teleport to="body">
    <div
      role="region"
      :aria-label="t('settings.notifications.title')"
      class="fixed top-4 right-4 z-[var(--z-toast)] flex flex-col gap-2.5 w-[min(calc(100vw-2rem),24rem)] pointer-events-none"
    >
      <TransitionGroup name="toast-stack">
        <div
          v-for="item in toasts"
          :key="item.id"
          :role="item.type === 'error' ? 'alert' : 'status'"
          :aria-live="item.type === 'error' ? 'assertive' : 'polite'"
          data-testid="toast-item"
          :data-toast-type="item.type"
          :class="[toastToneMap[item.type].bg, toastToneMap[item.type].text]"
          class="pointer-events-auto relative overflow-hidden rounded-lg shadow-xl px-4 py-3 flex items-start gap-3 select-none"
          @mouseenter="pauseToast(item.id)"
          @mouseleave="resumeToast(item.id)"
        >
          <font-awesome-icon :icon="iconMap[item.type]" class="text-base shrink-0 mt-0.5" />
          <p class="flex-1 text-sm font-medium leading-snug break-words">{{ item.message }}</p>
          <button
            type="button"
            :aria-label="t('common.a11y.close_notification')"
            data-testid="toast-close"
            :class="toastToneMap[item.type].close"
            class="shrink-0 -mr-1 -mt-0.5 inline-flex items-center justify-center w-6 h-6 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current/60 active:scale-[0.96]"
            @click="dismissToast(item.id)"
          >
            <font-awesome-icon icon="fa-solid fa-xmark" class="text-xs" aria-hidden="true" />
          </button>

          <div
            v-if="item.duration > 0"
            :class="toastToneMap[item.type].bar"
            class="toast-progress-bar absolute bottom-0 left-0 right-0 h-1 origin-left"
            :style="{
              animationDuration: `${item.duration}ms`,
              animationPlayState: item.paused ? 'paused' : 'running'
            }"
          />
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<style scoped>
.toast-stack-enter-active,
.toast-stack-leave-active {
  transition: all 0.22s ease;
}

.toast-stack-enter-from {
  opacity: 0;
  transform: translateX(1.5rem);
}

.toast-stack-leave-to {
  opacity: 0;
  transform: translateX(1.5rem);
}

.toast-stack-move {
  transition: transform 0.22s ease;
}

.toast-progress-bar {
  animation-name: toast-shrink;
  animation-timing-function: linear;
  animation-fill-mode: forwards;
}

@keyframes toast-shrink {
  from {
    transform: scaleX(1);
  }
  to {
    transform: scaleX(0);
  }
}
</style>
