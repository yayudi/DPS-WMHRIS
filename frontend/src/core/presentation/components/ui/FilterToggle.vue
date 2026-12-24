<script setup>
import { useI18n } from '@/core/presentation/composables/useI18n'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'

const { t } = useI18n()

defineProps({
  modelValue: {
    type: Boolean,
    required: true
  }
})

defineEmits(['update:modelValue'])
</script>

<template>
  <BaseButton
    variant="outline"
    tone="neutral"
    size="md"
    :active="modelValue"
    :icon="modelValue ? 'fa-solid fa-filter-circle-xmark' : 'fa-solid fa-filter'"
    @click="$emit('update:modelValue', !modelValue)"
  >
    <slot>{{ t('common.filter.toggle') }}</slot>
  </BaseButton>
</template>
