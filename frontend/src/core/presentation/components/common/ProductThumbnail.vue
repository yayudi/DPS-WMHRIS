<script setup lang="ts">
import { useOptionalI18n } from '@/core/presentation/composables/useI18n'

withDefaults(
  defineProps<{
    imageUrl?: string | null
    size?: 'sm' | 'md'
    ariaLabel?: string
  }>(),
  {
    imageUrl: null,
    size: 'md',
    ariaLabel: ''
  }
)

defineEmits<{
  click: []
}>()

const { t } = useOptionalI18n()

const sizeClasses: Record<'sm' | 'md', string> = {
  sm: 'w-8 h-8 rounded-md',
  md: 'w-10 h-10 rounded-lg'
}
</script>

<template>
  <button
    type="button"
    :aria-label="ariaLabel || t('common.label.image')"
    @click.stop="$emit('click')"
    class="bg-secondary/15 border border-border/70 overflow-hidden shrink-0 inline-flex items-center justify-center cursor-pointer hover:border-primary/60 hover:ring-2 hover:ring-primary/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 active:scale-[0.97] transition-all relative group/img"
    :class="sizeClasses[size] || sizeClasses.md"
  >
    <img v-if="imageUrl" :src="imageUrl" :alt="ariaLabel || t('common.label.image')" class="w-full h-full object-cover" loading="lazy" />
    <font-awesome-icon v-else icon="fa-solid fa-image" class="text-text/25 text-sm" aria-hidden="true" />

    <div
      class="absolute inset-0 bg-black/40 opacity-0 group-hover/img:opacity-100 group-focus-visible/img:opacity-100 flex items-center justify-center transition-opacity"
      aria-hidden="true"
    >
      <font-awesome-icon icon="fa-solid fa-expand" class="text-white text-xs drop-shadow-md" />
    </div>
  </button>
</template>
