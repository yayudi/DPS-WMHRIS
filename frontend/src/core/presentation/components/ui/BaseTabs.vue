<script setup lang="ts">
export interface BaseTabItem {
  value: string
  label: string
  icon?: string | string[]
  badge?: string | number
  testId?: string
}

defineProps<{
  tabs: BaseTabItem[]
  modelValue: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

function selectTab(value: string): void {
  emit('update:modelValue', value)
}
</script>

<template>
  <div
    role="tablist"
    class="inline-flex w-full md:w-auto max-w-full items-center gap-1 overflow-x-auto bg-secondary p-1 rounded-lg custom-scrollbar"
  >
    <button
      v-for="tab in tabs"
      :key="tab.value"
      type="button"
      role="tab"
      :aria-selected="modelValue === tab.value"
      :data-testid="tab.testId"
      class="h-[34px] flex-1 md:flex-initial shrink-0 px-3 py-1.5 text-xs sm:text-sm font-semibold rounded-md transition-all whitespace-nowrap inline-flex items-center justify-center gap-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
      :class="[
        modelValue === tab.value
          ? 'bg-primary text-background shadow-sm'
          : 'text-text/70 hover:bg-background/60 hover:text-text'
      ]"
      @click="selectTab(tab.value)"
    >
      <font-awesome-icon v-if="tab.icon" :icon="tab.icon" class="shrink-0" />
      <span>{{ tab.label }}</span>
      <span
        v-if="tab.badge !== undefined && tab.badge !== null"
        class="px-1.5 py-0.5 rounded text-[11px] font-bold leading-none tabular-nums"
        :class="modelValue === tab.value ? 'bg-background/20 text-background' : 'bg-background/80 text-text/75'"
      >
        {{ tab.badge }}
      </span>
    </button>
  </div>
</template>
