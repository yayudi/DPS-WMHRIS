<script setup lang="ts">
import { onBeforeUnmount, onDeactivated, ref } from 'vue'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useImageActions } from '@/modules/media/presentation/composables/useImageActions'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'
import FloatingTooltip from '@/core/presentation/components/ui/FloatingTooltip.vue'

withDefaults(
  defineProps<{
    imageUrl?: string | null
    filename?: string | null
    showInfo?: boolean
    showDelete?: boolean
    disableDelete?: boolean
  }>(),
  {
    imageUrl: null,
    filename: null,
    showInfo: false,
    showDelete: false,
    disableDelete: false
  }
)

defineEmits<{
  info: []
  delete: []
}>()

const { t } = useI18n()
const { copyLinkToClipboard, copyImageToClipboard, downloadImage } = useImageActions()

const hoveredEl = ref<HTMLElement | null>(null)
const tooltipText = ref('')

const resolveActionElement = (target: EventTarget | null): HTMLElement | null => {
  if (!(target instanceof Element)) return null
  return target.closest<HTMLElement>('button, a')
}

const clearTooltip = (): void => {
  hoveredEl.value = null
  tooltipText.value = ''
}

const showTooltipFor = (target: EventTarget | null): void => {
  const el = resolveActionElement(target)
  if (!el) return
  const label = el.getAttribute('data-tooltip') || el.getAttribute('aria-label') || el.getAttribute('title') || ''
  if (!label) {
    clearTooltip()
    return
  }
  if (el === hoveredEl.value && label === tooltipText.value) return
  hoveredEl.value = el
  tooltipText.value = label
}

const handleMouseOver = (event: MouseEvent): void => {
  showTooltipFor(event.target)
}

const handleMouseOut = (event: MouseEvent): void => {
  const next = resolveActionElement(event.relatedTarget)
  if (next && next === hoveredEl.value) return
  clearTooltip()
}

const handleFocusIn = (event: FocusEvent): void => {
  showTooltipFor(event.target)
}

const handleFocusOut = (event: FocusEvent): void => {
  const next = resolveActionElement(event.relatedTarget)
  if (next && next === hoveredEl.value) return
  clearTooltip()
}

onBeforeUnmount(clearTooltip)
onDeactivated(clearTooltip)
</script>
<template>
  <div
    class="grid grid-cols-3 items-center justify-items-center gap-1.5"
    @mouseover="handleMouseOver"
    @mouseout="handleMouseOut"
    @mouseleave="clearTooltip"
    @focusin="handleFocusIn"
    @focusout="handleFocusOut"
    @click.capture="clearTooltip"
  >
    <BaseIconButton
      v-if="showDelete"
      size="sm"
      variant="soft"
      tone="danger"
      icon="fa-solid fa-trash"
      :aria-label="t('core.media.delete_media')"
      :title="disableDelete ? t('core.media.delete_media') : undefined"
      :disabled="disableDelete"
      @click.stop="$emit('delete')"
    />
    <BaseIconButton
      v-if="showInfo"
      size="sm"
      variant="soft"
      tone="accent"
      icon="fa-solid fa-tags"
      :aria-label="t('core.media.tag_editor')"
      @click.stop="$emit('info')"
    />
    <BaseIconButton
      v-if="imageUrl"
      size="sm"
      variant="soft"
      tone="primary"
      icon="fa-solid fa-download"
      :aria-label="t('core.media.download_image')"
      @click.stop="downloadImage(imageUrl, filename ?? undefined)"
    />
    <BaseIconButton
      v-if="imageUrl"
      size="sm"
      variant="soft"
      tone="success"
      icon="fa-solid fa-link"
      :aria-label="t('core.media.copy_link')"
      @click.stop="copyLinkToClipboard(imageUrl)"
    />
    <BaseIconButton
      v-if="imageUrl"
      size="sm"
      variant="soft"
      tone="warning"
      icon="fa-solid fa-copy"
      :aria-label="t('core.media.copy_image')"
      @click.stop="copyImageToClipboard(imageUrl)"
    />
    <!-- Extra actions from parent -->
    <slot />

    <FloatingTooltip
      :show="hoveredEl !== null && tooltipText.length > 0"
      :reference-el="hoveredEl"
      placement="top"
      variant="compact"
    >
      <span class="whitespace-nowrap">{{ tooltipText }}</span>
    </FloatingTooltip>
  </div>
</template>
