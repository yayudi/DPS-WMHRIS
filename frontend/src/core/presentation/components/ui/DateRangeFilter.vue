<script setup>
import { ref, computed, nextTick } from 'vue'
import { dayjs } from '@/core/utils/time'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useScopedPopover } from '@/core/presentation/composables/useScopedPopover'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'

const { t, d } = useI18n()

const props = defineProps({
  startDate: { type: String, default: null },
  endDate: { type: String, default: null },
  align: { type: String, default: 'left' },
})

const emit = defineEmits(['update:startDate', 'update:endDate', 'change'])

const isOpen = ref(false)
const containerRef = ref(null)
const dropdownRef = ref(null)

import { useFloating, offset, flip, shift, autoUpdate } from '@floating-ui/vue'
import { onClickOutside } from '@vueuse/core'

const { floatingStyles, update } = useFloating(containerRef, dropdownRef, {
  placement: props.align === 'right' ? 'bottom-end' : 'bottom-start',
  middleware: [offset(8), flip(), shift({ padding: 16 })],
  whileElementsMounted: autoUpdate
})

// Local state for the picker
const tempStart = ref('')
const tempEnd = ref('')

const presets = computed(() => [
  { label: t('common.time.today'), getValue: () => [new Date(), new Date()] },
  { label: t('common.time.yesterday'), getValue: () => [dayjs().subtract(1, 'day').toDate(), dayjs().subtract(1, 'day').toDate()] },
  { label: t('common.time.last_7_days'), getValue: () => [dayjs().subtract(6, 'day').toDate(), new Date()] },
  { label: t('common.time.last_30_days'), getValue: () => [dayjs().subtract(29, 'day').toDate(), new Date()] },
  { label: t('common.time.this_month'), getValue: () => [dayjs().startOf('month').toDate(), new Date()] },
])

// Formatting helper
const formatDateYMD = (date) => dayjs(date).format('YYYY-MM-DD')
const formatDateDisplay = (dateStr) => {
  if (!dateStr) return ''
  const parsed = dayjs(dateStr)
  if (!parsed.isValid()) return dateStr
  return d(new Date(Date.UTC(parsed.year(), parsed.month(), parsed.date())), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  })
}

// Button label display
const displayLabel = computed(() => {
  if (!props.startDate && !props.endDate) return t('common.filter.date_filter')
  if (props.startDate && !props.endDate) return `${formatDateDisplay(props.startDate)} - ...`
  if (!props.startDate && props.endDate) return `... - ${formatDateDisplay(props.endDate)}`

  if (props.startDate === props.endDate) {
    return formatDateDisplay(props.startDate)
  }
  return `${formatDateDisplay(props.startDate)} - ${formatDateDisplay(props.endDate)}`
})

// Removed manual updatePosition

const toggleDropdown = async () => {
  if (!isOpen.value) {
    tempStart.value = props.startDate || ''
    tempEnd.value = props.endDate || ''
    isOpen.value = true
    await nextTick()
    update()
  } else {
    isOpen.value = false
  }
}

const selectPreset = (preset) => {
  const [start, end] = preset.getValue()
  tempStart.value = formatDateYMD(start)
  tempEnd.value = formatDateYMD(end)
}

const applyFilter = () => {
  emit('update:startDate', tempStart.value || undefined)
  emit('update:endDate', tempEnd.value || undefined)
  emit('change', { startDate: tempStart.value || undefined, endDate: tempEnd.value || undefined })
  isOpen.value = false
}

const clearFilter = () => {
  tempStart.value = ''
  tempEnd.value = ''
  applyFilter()
}

const closeDropdown = () => {
  isOpen.value = false
}

const { zIndex, hasBlockingLayerAbove } = useScopedPopover(isOpen, closeDropdown)

onClickOutside(
  dropdownRef,
  (event) => {
    if (!isOpen.value || hasBlockingLayerAbove()) return
    if (containerRef.value && containerRef.value.contains(event.target)) return
    closeDropdown()
  },
  { ignore: [containerRef], capture: false }
)
</script>

<template>
  <div class="relative inline-block" ref="containerRef">
    <!-- Trigger Button -->
    <button
      type="button"
      :aria-expanded="isOpen"
      aria-haspopup="dialog"
      @click="toggleDropdown"
      class="w-full flex items-center gap-2 px-3.5 h-[42px] bg-surface border border-border rounded-lg shadow-sm hover:border-primary/50 hover:bg-secondary/20 transition-[background-color,border-color,color,transform] duration-150 text-sm font-medium text-text group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-1 focus-visible:ring-offset-background active:scale-[0.99]"
      :class="{ 'border-primary ring-1 ring-primary/25': isOpen || startDate }"
    >
      <font-awesome-icon
        icon="fa-solid fa-calendar"
        class="text-muted group-hover:text-primary transition-colors shrink-0"
      />
      <span class="truncate w-full text-left">{{ displayLabel }}</span>
      <font-awesome-icon
        icon="fa-solid fa-chevron-down"
        class="text-xs text-text/30 ml-1 transition-transform shrink-0"
        :class="{ 'rotate-180': isOpen }"
      />
    </button>

    <!-- Popover via Teleport -->
    <Teleport to="body">
      <div
        v-if="isOpen"
        ref="dropdownRef"
        class="date-range-popover fixed w-auto min-w-[320px] max-w-[calc(100vw-32px)] md:max-w-[600px] bg-surface border border-border shadow-xl rounded-xl overflow-hidden flex flex-col md:flex-row ml-[-5vw] md:m-0"
        :style="[floatingStyles, { zIndex }]"
      >
        <!-- Sidebar / Presets -->
        <div
          class="bg-secondary/5 border-b md:border-b-0 md:border-r border-border/60 p-2 grid grid-cols-2 gap-1 md:flex md:justify-start md:flex-col w-full md:w-[140px] overflow-x-auto md:overflow-visible"
        >
          <button
            v-for="(preset, idx) in presets"
            :key="idx"
            type="button"
            @click="selectPreset(preset)"
            class="px-3 py-2 text-left text-primary-ink text-xs font-medium rounded-md hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50 active:scale-[0.98] transition-colors whitespace-nowrap cursor-pointer"
          >
            {{ preset.label }}
          </button>
        </div>

        <!-- Custom Range Inputs -->
        <div class="p-4 flex-1">
          <div class="flex flex-col gap-3 mb-4">
            <div class="flex flex-col gap-1">
              <div class="flex items-center justify-between">
                <label class="text-[10px] uppercase text-muted font-semibold tracking-wider"
                  >{{ t('common.time.from') }}</label
                >
              </div>
              <input
                type="date"
                v-model="tempStart"
                class="w-full px-3 py-2 bg-surface border border-border rounded-lg text-xs focus:ring-2 focus:ring-primary focus:border-primary placeholder:text-muted/75 text-text"
              />
            </div>
            <div class="flex flex-col gap-1">
              <div class="flex items-center justify-between">
                <label class="text-[10px] uppercase text-muted font-semibold tracking-wider"
                  >{{ t('common.time.to') }}</label
                >
              </div>
              <input
                type="date"
                v-model="tempEnd"
                :min="tempStart"
                class="w-full px-3 py-2 bg-surface border border-border rounded-lg text-xs focus:ring-2 focus:ring-primary focus:border-primary placeholder:text-muted/75 text-text"
              />
            </div>
          </div>

          <!-- Action Buttons -->
          <div class="flex justify-between items-center pt-3 border-t border-border/60">
            <BaseButton size="xs" variant="ghost" tone="danger" @click="clearFilter">
              {{ t('common.btn.reset') }}
            </BaseButton>
            <div class="flex gap-2">
              <BaseButton size="xs" variant="ghost" tone="neutral" @click="closeDropdown">
                {{ t('common.btn.cancel') }}
              </BaseButton>
              <BaseButton size="xs" variant="solid" tone="primary" @click="applyFilter">
                {{ t('common.btn.apply') }}
              </BaseButton>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
