<script setup lang="ts">
import { computed, ref } from 'vue'
import { useContextualHelp } from '@/core/presentation/composables/useContextualHelp'
import { useI18n } from '@/core/presentation/composables/useI18n'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'

export type ContextualHelpBannerTone = 'muted' | 'surface' | 'info' | 'warning' | 'plain'
export type ContextualHelpBannerSize = 'xs' | 'sm'
export type ContextualHelpBannerRounded = 'lg' | 'xl' | 'full'
export type ContextualHelpBannerAlign = 'center' | 'start'

export interface ContextualHelpBannerProps {
  /** Stable unique identifier used to persist dismissal in `localStorage`. */
  hintId: string
  /** FontAwesome icon class rendered before the content. Pass empty string to hide. */
  icon?: string
  /** Optional class override for the leading icon. */
  iconClass?: string
  /** Visual surface preset matching existing inline hint styles. */
  tone?: ContextualHelpBannerTone
  /** Text size preset (`sm` = 12px, `xs` = 11px). */
  size?: ContextualHelpBannerSize
  /** Corner radius preset. */
  rounded?: ContextualHelpBannerRounded
  /** Vertical alignment of icon, text, and close button. */
  align?: ContextualHelpBannerAlign
  /** Whether closing persists across reloads via `useContextualHelp`. */
  persist?: boolean
  /** Optional inline layout (e.g., compact pills). */
  inline?: boolean
  /** Optional class override for the inner content wrapper. */
  contentClass?: string
}

const TONE_CLASSES: Record<ContextualHelpBannerTone, string> = {
  muted: 'border border-border/70 bg-secondary/15 text-muted',
  surface: 'border border-border/70 bg-surface/70 text-muted',
  info: 'border border-primary/20 bg-primary/5 text-text/80',
  warning: 'border border-warning/30 bg-surface text-text/80',
  plain: 'text-text/65'
}

const ICON_TONE_CLASSES: Record<ContextualHelpBannerTone, string> = {
  muted: 'text-primary',
  surface: 'text-primary',
  info: 'text-primary',
  warning: 'text-warning',
  plain: 'text-primary'
}

const ROUNDED_CLASSES: Record<ContextualHelpBannerRounded, string> = {
  lg: 'rounded-lg',
  xl: 'rounded-xl',
  full: 'rounded-full'
}

const props = withDefaults(defineProps<ContextualHelpBannerProps>(), {
  icon: 'fa-solid fa-info-circle',
  iconClass: '',
  tone: 'muted',
  size: 'sm',
  rounded: 'lg',
  align: 'center',
  persist: true,
  inline: false,
  contentClass: ''
})

const emit = defineEmits<{
  dismiss: [hintId: string]
}>()

const { t } = useI18n()
const { shouldShowHint, dismissHint } = useContextualHelp()
const isLocalDismissed = ref(false)

const isVisible = computed<boolean>(() => {
  if (props.persist) {
    return shouldShowHint(props.hintId)
  }
  return !isLocalDismissed.value
})

const containerClasses = computed<string[]>(() => {
  const classes: string[] = [
    props.inline ? 'inline-flex' : 'flex',
    'justify-between gap-2 leading-relaxed',
    props.align === 'start' ? 'items-start' : 'items-center',
    props.size === 'xs' ? 'text-[11px]' : 'text-xs',
    TONE_CLASSES[props.tone]
  ]

  if (props.tone !== 'plain') {
    classes.push(ROUNDED_CLASSES[props.rounded])
    if (props.rounded === 'full') {
      classes.push('pl-3 pr-1.5 py-1')
    } else if (props.rounded === 'xl') {
      classes.push('pl-3.5 pr-2 py-2')
    } else {
      classes.push('pl-3 pr-1.5 py-1.5')
    }
  }

  return classes
})

const resolvedIconClass = computed<string>(() => {
  const base = props.iconClass || ICON_TONE_CLASSES[props.tone]
  return props.align === 'start' ? `${base} mt-0.5 shrink-0` : `${base} shrink-0`
})

const closeButtonClass = computed<string>(() =>
  props.align === 'start' ? 'shrink-0 -mt-0.5' : 'shrink-0'
)

function handleDismiss(): void {
  if (props.persist) {
    dismissHint(props.hintId)
  } else {
    isLocalDismissed.value = true
  }
  emit('dismiss', props.hintId)
}
</script>

<template>
  <div v-if="isVisible" :class="containerClasses">
    <div
      class="flex min-w-0 flex-1 gap-2"
      :class="[align === 'start' ? 'items-start' : 'items-center', contentClass]"
    >
      <font-awesome-icon v-if="icon" :icon="icon" :class="resolvedIconClass" aria-hidden="true" />
      <div class="min-w-0 flex-1">
        <slot />
      </div>
    </div>

    <div class="flex shrink-0 items-center gap-1" :class="align === 'start' ? '-mt-0.5' : ''">
      <slot name="trailing" />
      <BaseIconButton
        size="xs"
        variant="ghost"
        tone="neutral"
        icon="fa-solid fa-xmark"
        :aria-label="t('common.btn.close')"
        :class="closeButtonClass"
        @click.stop="handleDismiss"
      />
    </div>
  </div>
</template>
