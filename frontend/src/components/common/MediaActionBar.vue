<script setup>
import { useImageActions } from '@/composables/useImageActions'

defineProps({
  imageUrl: { type: String, default: null },
  filename: { type: String, default: null },
  showInfo: { type: Boolean, default: false },
  showDelete: { type: Boolean, default: false },
  disableDelete: { type: Boolean, default: false },
})

defineEmits(['info', 'delete'])

const { copyLinkToClipboard, copyImageToClipboard, downloadImage } = useImageActions()

const baseBtnClass =
  'w-8 h-8 inline-flex items-center justify-center rounded-lg border text-xs transition-all duration-150 hover:scale-105 active:scale-95 shadow-sm disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:scale-100'
</script>
<template>
  <div class="flex flex-wrap items-center justify-center gap-1.5">
    <button
      v-if="imageUrl"
      @click.stop="downloadImage(imageUrl, filename)"
      :class="[
        baseBtnClass,
        'bg-primary/15 border-primary/40 text-primary hover:bg-primary hover:text-background hover:border-primary',
      ]"
      title="Unduh Gambar"
    >
      <font-awesome-icon icon="fa-solid fa-download" />
    </button>
    <button
      v-if="imageUrl"
      @click.stop="copyLinkToClipboard(imageUrl)"
      :class="[
        baseBtnClass,
        'bg-success/15 border-success/40 text-success hover:bg-success hover:text-background hover:border-success',
      ]"
      title="Salin Tautan"
    >
      <font-awesome-icon icon="fa-solid fa-link" />
    </button>
    <button
      v-if="imageUrl"
      @click.stop="copyImageToClipboard(imageUrl)"
      :class="[
        baseBtnClass,
        'bg-warning/15 border-warning/40 text-warning hover:bg-warning hover:text-background hover:border-warning',
      ]"
      title="Salin Gambar"
    >
      <font-awesome-icon icon="fa-solid fa-copy" />
    </button>
    <button
      v-if="showInfo"
      @click.stop="$emit('info')"
      :class="[
        baseBtnClass,
        'bg-accent/15 border-accent/40 text-accent hover:bg-accent hover:text-background hover:border-accent',
      ]"
      title="Info & Editor Tag"
    >
      <font-awesome-icon icon="fa-solid fa-tags" />
    </button>
    <button
      v-if="showDelete"
      @click.stop="$emit('delete')"
      :class="[
        baseBtnClass,
        'bg-danger/15 border-danger/40 text-danger hover:bg-danger hover:text-background hover:border-danger',
      ]"
      title="Hapus Media"
      :disabled="disableDelete"
    >
      <font-awesome-icon icon="fa-solid fa-trash" />
    </button>
    <!-- Extra actions from parent -->
    <slot />
  </div>
</template>
