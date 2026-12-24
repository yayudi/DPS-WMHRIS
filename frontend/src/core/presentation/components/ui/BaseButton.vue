<script setup lang="ts">
import { computed, ref, useSlots, type ComponentPublicInstance } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import {
  BUTTON_ICON_SIZE_CLASSES,
  resolveButtonClasses,
  resolveLinkRel,
  type ButtonHtmlType,
  type ButtonIcon,
  type ButtonShape,
  type ButtonSize,
  type ButtonTone,
  type ButtonVariant
} from './buttonStyles'

export interface BaseButtonProps {
  variant?: ButtonVariant
  tone?: ButtonTone
  size?: ButtonSize
  shape?: ButtonShape
  type?: ButtonHtmlType
  loading?: boolean
  loadingText?: string
  spinnerTestId?: string
  disabled?: boolean
  active?: boolean
  block?: boolean
  icon?: ButtonIcon
  trailingIcon?: ButtonIcon
  iconClass?: string
  trailingIconClass?: string
  to?: RouteLocationRaw
  href?: string
  target?: string
  rel?: string
}

const props = withDefaults(defineProps<BaseButtonProps>(), {
  variant: 'solid',
  tone: 'primary',
  size: 'md',
  shape: 'default',
  type: 'button',
  loading: false,
  loadingText: undefined,
  spinnerTestId: 'base-button-spinner',
  disabled: false,
  active: undefined,
  block: false,
  icon: undefined,
  trailingIcon: undefined,
  iconClass: '',
  trailingIconClass: '',
  to: undefined,
  href: undefined,
  target: undefined,
  rel: undefined
})

const emit = defineEmits<{
  click: [event: MouseEvent]
}>()

const slots = useSlots()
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

const hasLeadingIcon = computed<boolean>(() => Boolean(props.icon || slots.icon))
const useOverlaySpinner = computed<boolean>(
  () => props.loading && !props.loadingText && !hasLeadingIcon.value
)

const buttonClasses = computed<string[]>(() =>
  resolveButtonClasses({
    variant: props.variant,
    tone: props.tone,
    size: props.size,
    shape: props.shape,
    isDisabled: isDisabled.value,
    active: props.active === true,
    block: props.block
  })
)

const iconSizeClass = computed<string>(() => BUTTON_ICON_SIZE_CLASSES[props.size])
const resolvedRel = computed<string | undefined>(() => resolveLinkRel(props.target, props.rel))

const elementProps = computed<Record<string, unknown>>(() => {
  const common: Record<string, unknown> = {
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
    <!-- Centered spinner overlay for text-only buttons so loading never causes width shift -->
    <span
      v-if="useOverlaySpinner"
      :data-testid="spinnerTestId"
      class="absolute inset-0 flex items-center justify-center"
      aria-hidden="true"
    >
      <font-awesome-icon icon="fa-solid fa-circle-notch" class="animate-spin" :class="iconSizeClass" />
    </span>

    <!-- Leading spinner when replacing an icon slot or paired with explicit loadingText -->
    <font-awesome-icon
      v-else-if="loading"
      :data-testid="spinnerTestId"
      icon="fa-solid fa-circle-notch"
      class="animate-spin shrink-0"
      :class="[iconSizeClass, iconClass]"
      aria-hidden="true"
    />

    <!-- Leading icon slot / prop -->
    <slot v-else-if="$slots.icon" name="icon" />
    <font-awesome-icon
      v-else-if="icon"
      :icon="icon"
      class="shrink-0"
      :class="[iconSizeClass, iconClass]"
      aria-hidden="true"
    />

    <!-- Label content -->
    <span
      v-if="loading && loadingText"
      data-testid="base-button-loading-text"
      class="inline-flex items-center gap-1.5"
    >
      {{ loadingText }}
    </span>
    <span
      v-else-if="$slots.default"
      class="inline-flex items-center gap-1.5"
      :class="useOverlaySpinner ? 'opacity-0' : ''"
      :aria-hidden="useOverlaySpinner ? 'true' : undefined"
    >
      <slot />
    </span>

    <!-- Trailing icon slot / prop -->
    <template v-if="!loading">
      <slot v-if="$slots.trailing" name="trailing" />
      <font-awesome-icon
        v-else-if="trailingIcon"
        :icon="trailingIcon"
        class="shrink-0"
        :class="[iconSizeClass, trailingIconClass]"
        aria-hidden="true"
      />
    </template>
  </component>
</template>
