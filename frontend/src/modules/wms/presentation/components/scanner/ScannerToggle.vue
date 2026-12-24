<template>
  <BaseButton
    :variant="modelValue ? 'soft' : 'outline'"
    :tone="modelValue ? 'primary' : 'neutral'"
    size="md"
    :active="modelValue"
    icon="fa-solid fa-barcode"
    class="shrink-0"
    :title="modelValue ? t('wms.scanner.mode_active') : t('wms.scanner.mode_manual')"
    @click="$emit('update:modelValue', !modelValue)"
  >
    {{ modelValue ? t('wms.scanner.scanner') : t('wms.scanner.manual') }}
  </BaseButton>
</template>

<script setup>
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import { useI18n } from '@/core/presentation/composables/useI18n'

const { t } = useI18n()

defineProps({
  modelValue: {
    type: Boolean,
    default: false
  }
})

defineEmits(['update:modelValue'])
</script>
