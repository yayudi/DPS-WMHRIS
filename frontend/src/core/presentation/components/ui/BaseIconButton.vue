<script setup lang="ts">
import { computed, ref, type ComponentPublicInstance } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import {
  BUTTON_DOT_TONE_CLASSES,
  resolveButtonClasses,
  resolveLinkRel,
  type ButtonDotTone,
  type ButtonHtmlType,
  type ButtonIcon,
  type ButtonShape,
  type ButtonSize,
  type ButtonTone,
  type ButtonVariant
} from './buttonStyles'

export interface BaseIconButtonProps {
  /** Required accessible label describing the icon-only action for screen readers. */
  ariaLabel: string
  icon?: ButtonIcon
  variant?: ButtonVariant
  tone?: ButtonTone
  size?: ButtonSize
  shape?: ButtonShape
  type?: ButtonHtmlType
  loading?: boolean
  disabled?: boolean
  active?: boolean
  dot?: boolean
  dotTone?: ButtonDotTone
  dotTestId?: string
  title?: string
  iconClass?: string
  to?: RouteLocationRaw
  href?: string
  target?: string
  rel?: string
}

const props = withDefaults(defineProps<BaseIconButtonProps>(), {
  icon: undefined,
  variant: 'ghost',
  tone: 'neutral',
  size: 'md',
  shape: 'default',
  type: 'button',
  loading: false,
  disabled: false,
  active: undefined,
  dot: false,
  dotTone: 'primary',
  dotTestId: 'base-icon-button-dot',
  title: undefined,
  iconClass: '',
  to: undefined,
  href: undefined,
  target: undefined,
  rel: undefined
})

const emit = defineEmits<{
  click: [event: MouseEvent]
}>()

const rootRef = ref<HTMLElement | ComponentPublicInstance | null>(null)

const isDisabled = computed<boolean>(() => props.disabled || props.loading)
const isRouterLink = computed<boolean>(() => props.to !== undefined)
const isAnchor = computed<boolean>(() => !isRouterLink.value && props.href !== undefined)
const isNativeButton = computed<boolean>(() => !isRouterLink.value && !isAnchor.value)

const componentTag = computed(() => {
  if (isRouterLink.value) {
    return isDisabled.value ? 'span' : RouterLink
  }
  if (isAnchor.value) {
    return 'a'
  }
  return 'button'
})

const buttonClasses = computed<string[]>(() =>
  resolveButtonClasses({
    variant: props.variant,
    tone: props.tone,
    size: props.size,
    shape: props.shape,
    isDisabled: isDisabled.value,
    active: props.active === true,
    iconOnly: true
  })
)

const resolvedRel = computed<string | undefined>(() => resolveLinkRel(props.target, props.rel))
const dotClass = computed<string[]>(() => [
  BUTTON_DOT_TONE_CLASSES[props.dotTone],
  props.size === 'xs' || props.size === 'sm' ? 'top-1 right-1' : 'top-1.5 right-1.5'
])

const elementProps = computed<Record<string, unknown>>(() => {
  const common: Record<string, unknown> = {
    'aria-label': props.ariaLabel,
    title: props.title,
    'aria-busy': props.loading ? 'true' : undefined
  }

  if (isNativeButton.value) {
    return {
      ...common,
      type: props.type,
      disabled: isDisabled.value,
      'aria-pressed': props.active !== undefined ? String(props.active) : undefined
    }
  }

  if (isRouterLink.value) {
    if (isDisabled.value) {
      return {
        ...common,
        role: 'link',
        'aria-disabled': 'true',
        tabindex: -1
      }
    }
    return {
      ...common,
      to: props.to,
      target: props.target,
      rel: resolvedRel.value
    }
  }

  return {
    ...common,
    href: isDisabled.value ? undefined : props.href,
    role: isDisabled.value ? 'link' : undefined,
    'aria-disabled': isDisabled.value ? 'true' : undefined,
    tabindex: isDisabled.value ? -1 : undefined,
    target: isDisabled.value ? undefined : props.target,
    rel: isDisabled.value ? undefined : resolvedRel.value
  }
})

const el = computed<HTMLElement | null>(() => {
  const current = rootRef.value
  if (!current) return null
  if (current instanceof HTMLElement) return current
  const candidate = current.$el
  return candidate instanceof HTMLElement ? candidate : null
})

function focus(options?: FocusOptions): void {
  el.value?.focus(options)
}

function handleClick(event: MouseEvent): void {
  if (isDisabled.value) {
    event.preventDefault()
    event.stopPropagation()
    return
  }
  emit('click', event)
}

defineExpose({
  el,
  focus
})
</script>

<template>
  <component
    :is="componentTag"
    ref="rootRef"
    v-bind="elementProps"
    :class="buttonClasses"
    @click="handleClick"
  >
    <font-awesome-icon
      v-if="loading"
      data-testid="base-icon-button-spinner"
      icon="fa-solid fa-circle-notch"
      class="animate-spin shrink-0"
      :class="iconClass"
      aria-hidden="true"
    />
    <slot v-else-if="$slots.default" />
    <font-awesome-icon
      v-else-if="icon"
      :icon="icon"
      class="shrink-0"
      :class="iconClass"
      aria-hidden="true"
    />

    <span
      v-if="dot"
      :data-testid="dotTestId"
      class="absolute h-2 w-2 rounded-full ring-2 ring-background pointer-events-none"
      :class="dotClass"
      aria-hidden="true"
    />
  </component>
</template>
