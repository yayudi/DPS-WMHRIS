<script setup>
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useImageActions } from '@/modules/media/presentation/composables/useImageActions'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'

defineProps({
  imageUrl: { type: String, default: null },
  filename: { type: String, default: null },
  showInfo: { type: Boolean, default: false },
  showDelete: { type: Boolean, default: false },
  disableDelete: { type: Boolean, default: false }
})

defineEmits(['info', 'delete'])

const { t } = useI18n()
const { copyLinkToClipboard, copyImageToClipboard, downloadImage } = useImageActions()
</script>
<template>
  <div class="grid grid-cols-3 items-center justify-items-center gap-1.5">
    <BaseIconButton
      v-if="showDelete"
      size="sm"
      variant="soft"
      tone="danger"
      icon="fa-solid fa-trash"
      :aria-label="t('core.media.delete_media')"
      :title="t('core.media.delete_media')"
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
      :title="t('core.media.tag_editor')"
      @click.stop="$emit('info')"
    />
    <BaseIconButton
      v-if="imageUrl"
      size="sm"
      variant="soft"
      tone="primary"
      icon="fa-solid fa-download"
      :aria-label="t('core.media.download_image')"
      :title="t('core.media.download_image')"
      @click.stop="downloadImage(imageUrl, filename)"
    />
    <BaseIconButton
      v-if="imageUrl"
      size="sm"
      variant="soft"
      tone="success"
      icon="fa-solid fa-link"
      :aria-label="t('core.media.copy_link')"
      :title="t('core.media.copy_link')"
      @click.stop="copyLinkToClipboard(imageUrl)"
    />
    <BaseIconButton
      v-if="imageUrl"
      size="sm"
      variant="soft"
      tone="warning"
      icon="fa-solid fa-copy"
      :aria-label="t('core.media.copy_image')"
      :title="t('core.media.copy_image')"
      @click.stop="copyImageToClipboard(imageUrl)"
    />
    <!-- Extra actions from parent -->
    <slot />
  </div>
</template>
