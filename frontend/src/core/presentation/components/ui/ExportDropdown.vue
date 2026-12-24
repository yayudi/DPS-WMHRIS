<script setup>
import { ref } from 'vue'
import { useI18n } from '@/core/presentation/composables/useI18n'

const { t } = useI18n()

const props = defineProps({
  options: {
    type: Array,
    default: () => [
      { key: 'xlsx', label: 'Excel (.xlsx)', icon: 'fa-file-excel', iconClass: 'text-success' },
      { key: 'csv', label: 'CSV (.csv)', icon: 'fa-file-csv', iconClass: 'text-primary' }
    ]
  },
  loading: {
    type: Boolean,
    default: false
  },
  disabled: {
    type: Boolean,
    default: false
  },
  text: {
    type: String,
    default: 'Export'
  },
  buttonClass: {
    type: String,
    default: 'inline-flex items-center rounded-md bg-surface px-3 py-2 text-sm font-semibold text-text shadow-sm ring-1 ring-inset ring-border hover:bg-secondary/10 transition-colors'
  }
})

const emit = defineEmits(['select'])

const showMenu = ref(false)

const handleSelect = (option) => {
  showMenu.value = false
  emit('select', option.key)
}

const handleClick = () => {
  if (props.options.length === 1) {
    emit('select', props.options[0].key)
  } else {
    showMenu.value = !showMenu.value
  }
}
</script>

<template>
  <div
    class="relative inline-block text-left"
    @focusout.capture="
      e => {
        if (!e.currentTarget.contains(e.relatedTarget)) showMenu = false
      }
    "
    tabindex="-1"
  >
    <button
      @click="handleClick"
      type="button"
      :aria-haspopup="options.length > 1 ? 'menu' : undefined"
      :aria-expanded="options.length > 1 ? showMenu : undefined"
      :disabled="loading || disabled"
      :class="[
        buttonClass,
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-1 focus-visible:ring-offset-background',
        loading || disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer active:scale-[0.98]'
      ]"
    >
      <font-awesome-icon v-if="loading" icon="fa-solid fa-circle-notch" spin class="-ml-0.5 mr-1.5" aria-hidden="true" />
      <font-awesome-icon v-else-if="options.length === 1 && options[0].icon" :icon="`fa-solid ${options[0].icon}`" :class="['-ml-0.5 mr-1.5', options[0].iconClass]" aria-hidden="true" />
      <font-awesome-icon v-else icon="fa-solid fa-file-export" class="-ml-0.5 mr-1.5 text-primary" aria-hidden="true" />
      
      {{ loading ? t('common.status.preparing') : (text === 'Export' ? t('common.btn.export') : text) }}
      
      <font-awesome-icon v-if="options.length > 1" icon="fa-solid fa-chevron-down" class="ml-2 -mr-1 h-4 w-4 text-muted transition-transform duration-150" :class="{ 'rotate-180': showMenu }" aria-hidden="true" />
    </button>
    <div
      v-if="showMenu && options.length > 1"
      role="menu"
      class="absolute right-0 z-10 mt-2 w-48 origin-top-right rounded-lg bg-surface shadow-lg border border-border focus:outline-none overflow-hidden"
    >
      <div class="py-1">
        <button
          v-for="opt in options"
          :key="opt.key"
          type="button"
          role="menuitem"
          @click="handleSelect(opt)"
          class="text-text w-full px-4 py-2 text-left text-sm hover:bg-secondary/40 focus-visible:outline-none focus-visible:bg-secondary/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50 transition-colors flex items-center gap-2 cursor-pointer"
        >
          <font-awesome-icon v-if="opt.icon" :icon="`fa-solid ${opt.icon}`" :class="opt.iconClass" aria-hidden="true" />
          {{ opt.label }}
        </button>
      </div>
    </div>
  </div>
</template>
