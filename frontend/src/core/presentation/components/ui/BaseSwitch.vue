<script setup lang="ts">
import { computed, useId, useSlots } from 'vue'

/** Visual size scale for the compact toggle variant of `BaseSwitch`. */
export type BaseSwitchSize = 'sm' | 'md'

/** Semantic color tone applied to the active track and contrasting thumb. */
export type BaseSwitchTone = 'primary' | 'success' | 'danger'

/** Layout variant: `toggle` (compact switch) or `pill` (labeled two-state switch). */
export type BaseSwitchVariant = 'toggle' | 'pill'

interface BaseSwitchProps {
  /** Current boolean state of the switch. */
  modelValue?: boolean
  /** Left-side label (enables `pill` variant automatically when `variant` is omitted). */
  leftLabel?: string
  /** Right-side label (enables `pill` variant automatically when `variant` is omitted). */
  rightLabel?: string
  /** Optional visible label text placed beside the `toggle` button. */
  label?: string
  /** Accessible name when no visible label is rendered. */
  ariaLabel?: string
  /** Optional tooltip text on the switch control. */
  title?: string
  /** Disables interaction and applies muted styling. */
  disabled?: boolean
  /** Track and thumb size for the `toggle` variant. */
  size?: BaseSwitchSize
  /** Active track color tone for the `toggle` variant. */
  tone?: BaseSwitchTone
  /** Explicit visual variant override. */
  variant?: BaseSwitchVariant
}

const props = withDefaults(defineProps<BaseSwitchProps>(), {
  modelValue: false,
  leftLabel: '',
  rightLabel: '',
  label: '',
  ariaLabel: '',
  title: '',
  disabled: false,
  size: 'md',
  tone: 'primary'
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
}>()

const slots = useSlots()
const switchId = useId()

const isPill = computed<boolean>(
  () => props.variant === 'pill' || (!props.variant && Boolean(props.leftLabel || props.rightLabel))
)

const hasVisibleLabel = computed<boolean>(() => Boolean(props.label || slots.default))

const TRACK_ACTIVE_TONE_CLASS: Record<BaseSwitchTone, string> = {
  primary: 'bg-primary',
  success: 'bg-success',
  danger: 'bg-danger'
}

const THUMB_ACTIVE_TONE_CLASS: Record<BaseSwitchTone, string> = {
  primary: 'bg-on-primary',
  success: 'bg-on-success',
  danger: 'bg-on-danger'
}

const TRACK_SIZE_CLASS: Record<BaseSwitchSize, string> = {
  sm: 'h-5 w-9 p-0.5',
  md: 'h-6 w-11 p-0.5'
}

const THUMB_SIZE_CLASS: Record<BaseSwitchSize, string> = {
  sm: 'h-4 w-4',
  md: 'h-5 w-5'
}

const THUMB_TRANSLATE_CLASS: Record<BaseSwitchSize, string> = {
  sm: 'translate-x-4',
  md: 'translate-x-5'
}

const trackClass = computed<string>(() => [
  TRACK_SIZE_CLASS[props.size],
  props.modelValue ? TRACK_ACTIVE_TONE_CLASS[props.tone] : 'bg-secondary ring-1 ring-inset ring-border'
].join(' '))

const thumbClass = computed<string>(() => [
  THUMB_SIZE_CLASS[props.size],
  props.modelValue
    ? `${THUMB_TRANSLATE_CLASS[props.size]} ${THUMB_ACTIVE_TONE_CLASS[props.tone]}`
    : 'translate-x-0 bg-surface ring-1 ring-border'
].join(' '))

const pillAriaLabel = computed<string>(
  () => props.ariaLabel || (props.modelValue ? props.rightLabel || 'ON' : props.leftLabel || 'OFF')
)

const toggle = (): void => {
  if (props.disabled) return
  emit('update:modelValue', !props.modelValue)
}
</script>

<template>
  <!-- Labeled two-state pill switch (backwards-compatible with filter bars) -->
  <div v-if="isPill" class="inline-flex items-center justify-center h-[42px] select-none">
    <button
      :id="switchId"
      type="button"
      role="switch"
      :aria-checked="modelValue"
      :aria-label="pillAriaLabel"
      :title="title || undefined"
      :disabled="disabled"
      class="relative inline-grid items-center h-8 rounded-full transition-all duration-200 shadow-inner px-1.5 cursor-pointer hover:brightness-105 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-offset-background focus-visible:ring-primary/50"
      :class="modelValue ? 'bg-danger' : 'bg-primary'"
      @click="toggle"
    >
      <!-- Hidden spacer to size the switch based on the longest text + dot padding -->
      <span class="col-start-1 row-start-1 grid pl-8 pr-3 invisible pointer-events-none select-none h-0">
        <span class="text-[11px] font-bold tracking-wide whitespace-nowrap" style="grid-area: 1/1">
          {{ leftLabel || 'OFF' }}
        </span>
        <span class="text-[11px] font-bold tracking-wide whitespace-nowrap" style="grid-area: 1/1">
          {{ rightLabel || 'ON' }}
        </span>
      </span>

      <!-- Text when switch is ON (right label) -->
      <span
        aria-hidden="true"
        class="absolute left-3 text-[11px] font-bold tracking-wide text-on-danger select-none transition-opacity duration-200 z-0 whitespace-nowrap"
        :class="modelValue ? 'opacity-100' : 'opacity-0'"
      >
        {{ rightLabel || 'ON' }}
      </span>

      <!-- Text when switch is OFF (left label) -->
      <span
        aria-hidden="true"
        class="absolute right-3 text-[11px] font-bold tracking-wide text-on-primary select-none transition-opacity duration-200 z-0 whitespace-nowrap"
        :class="!modelValue ? 'opacity-100' : 'opacity-0'"
      >
        {{ leftLabel || 'OFF' }}
      </span>

      <span
        aria-hidden="true"
        class="dot absolute top-1 bg-surface w-6 h-6 rounded-full transition-all duration-200 shadow-sm ring-1 ring-black/10 z-10"
        :style="{ left: modelValue ? 'calc(100% - 28px)' : '4px' }"
      ></span>
    </button>
  </div>

  <!-- Compact toggle switch with optional adjacent label -->
  <div v-else-if="hasVisibleLabel" class="inline-flex items-center gap-3 select-none">
    <button
      :id="switchId"
      type="button"
      role="switch"
      :aria-checked="modelValue"
      :aria-label="ariaLabel || undefined"
      :title="title || undefined"
      :disabled="disabled"
      class="relative inline-flex shrink-0 items-center rounded-full transition-colors duration-200 ease-in-out cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      :class="trackClass"
      @click="toggle"
    >
      <span
        aria-hidden="true"
        class="pointer-events-none inline-block rounded-full shadow-sm transition-transform duration-200 ease-in-out"
        :class="thumbClass"
      ></span>
    </button>
    <label
      :for="switchId"
      class="text-sm font-medium text-text/80"
      :class="disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'"
    >
      <slot>{{ label }}</slot>
    </label>
  </div>

  <!-- Standalone compact toggle switch -->
  <button
    v-else
    :id="switchId"
    type="button"
    role="switch"
    :aria-checked="modelValue"
    :aria-label="ariaLabel || undefined"
    :title="title || undefined"
    :disabled="disabled"
    class="relative inline-flex shrink-0 items-center rounded-full transition-colors duration-200 ease-in-out cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    :class="trackClass"
    @click="toggle"
  >
    <span
      aria-hidden="true"
      class="pointer-events-none inline-block rounded-full shadow-sm transition-transform duration-200 ease-in-out"
      :class="thumbClass"
    ></span>
  </button>
</template>
