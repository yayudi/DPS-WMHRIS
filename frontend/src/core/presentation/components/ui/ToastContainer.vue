<script setup lang="ts">
import { useToast, type ToastType } from '@/core/presentation/composables/useToast'
import { useOptionalI18n } from '@/core/presentation/composables/useI18n'

const { toasts, dismissToast, pauseToast, resumeToast } = useToast()
const { t } = useOptionalI18n()

const colorVarMap: Record<ToastType, string> = {
  success: 'success',
  error: 'danger',
  warning: 'warning',
  info: 'primary'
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
          :style="{ background: `hsl(var(--color-${colorVarMap[item.type]}))` }"
          :class="item.type === 'warning' ? 'text-slate-950' : 'text-white'"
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
            :class="
              item.type === 'warning'
                ? 'hover:bg-black/10 text-slate-950/80 hover:text-slate-950'
                : 'hover:bg-black/15 text-white/85 hover:text-white'
            "
            class="shrink-0 -mr-1 -mt-0.5 p-1 rounded transition-colors"
            @click="dismissToast(item.id)"
          >
            <font-awesome-icon icon="fa-solid fa-xmark" class="text-xs" />
          </button>

          <div
            v-if="item.duration > 0"
            :class="item.type === 'warning' ? 'bg-slate-950/30' : 'bg-white/35'"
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
