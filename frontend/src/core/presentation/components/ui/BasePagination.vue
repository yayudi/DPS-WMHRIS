<script setup>
import { computed } from 'vue'
import BaseSelect from '@/core/presentation/components/ui/BaseSelect.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'
import { useMobile } from '@/core/presentation/composables/useMobile'
import { useI18n } from '@/core/presentation/composables/useI18n'

const { isMobile } = useMobile()
const { t } = useI18n()

const props = defineProps({
  pagination: {
    type: Object,
    required: true
    // Expected format: { page: Number, limit: Number, total: Number, totalPages: Number }
  },
  limitOptions: {
    type: Array,
    default: () => [10, 20, 50, 100]
  },
  showLimitPicker: {
    type: Boolean,
    default: true
  },
  docked: {
    type: Boolean,
    default: false
  }
})

const rangeStart = computed(() => {
  if (!props.pagination || !props.pagination.total) return 0
  return (props.pagination.page - 1) * props.pagination.limit + 1
})

const rangeEnd = computed(() => {
  if (!props.pagination || !props.pagination.total) return 0
  return Math.min(props.pagination.page * props.pagination.limit, props.pagination.total)
})

const emit = defineEmits(['changePage', 'update:limit'])

// Logic Pagination Visible Pages
const visiblePages = computed(() => {
  if (!props.pagination) return []
  const { page, totalPages } = props.pagination
  const delta = 2
  const range = []
  const rangeWithDots = []
  let l

  for (let i = 1; i <= totalPages; i++) {
    if (i === 1 || i === totalPages || (i >= page - delta && i <= page + delta)) {
      range.push(i)
    }
  }

  range.forEach(i => {
    if (l) {
      if (i - l === 2) rangeWithDots.push(l + 1)
      else if (i - l !== 1) rangeWithDots.push('...')
    }
    rangeWithDots.push(i)
    l = i
  })
  return rangeWithDots
})

const changePage = p => {
  if (p !== '...' && p >= 1 && props.pagination && p <= props.pagination.totalPages) {
    emit('changePage', p)
  }
}

const handleJumpPage = e => {
  const val = parseInt(e.target.value)
  if (!isNaN(val)) changePage(val)
  e.target.value = ''
}
</script>

<template>
  <div
    class="shrink-0 px-4 sm:px-6 py-3 flex flex-col sm:flex-row items-center justify-between gap-4 select-none w-full"
    :class="docked ? 'bg-secondary/15 rounded-none' : 'bg-surface border border-border rounded-xl shadow-sm'"
  >
    <!-- Info & Limit Picker -->
    <div class="flex items-center gap-4 text-xs text-text/70" v-if="pagination.total !== undefined">
      <div v-if="showLimitPicker" class="flex items-center gap-2">
        <span>{{ t('common.pagination.limit') }}</span>
        <BaseSelect
          :model-value="pagination.limit || limitOptions[0]"
          @update:modelValue="v => emit('update:limit', parseInt(v))"
          :options="limitOptions"
          :searchable="false"
          class="min-w-[70px]"
        />
      </div>
      <div v-if="showLimitPicker" class="h-4 w-px bg-border/60 hidden sm:block"></div>
      <span>
        {{ t('common.pagination.showing') }} <b>{{ rangeStart }}</b> -
        <b>{{ rangeEnd }}</b> {{ t('common.pagination.of') }}
        <b>{{ pagination.total }}</b> {{ t('common.pagination.entries') }}
      </span>
    </div>

    <div v-else class="flex items-center gap-4 text-xs text-text/70">
      <span class="text-sm font-medium opacity-70">
        {{ pagination.page }} / {{ pagination.totalPages }}
      </span>
    </div>

    <!-- Navigation Buttons -->
    <div class="flex items-center gap-1" v-if="pagination.totalPages > 1">
      <BaseIconButton
        size="xs"
        variant="outline"
        tone="neutral"
        icon="fa-solid fa-angles-left"
        :disabled="pagination.page === 1"
        :aria-label="t('common.pagination.first_page')"
        :title="t('common.pagination.first_page')"
        class="w-8 h-8"
        @click="changePage(1)"
      />
      <BaseIconButton
        size="xs"
        variant="outline"
        tone="neutral"
        icon="fa-solid fa-angle-left"
        :disabled="pagination.page === 1"
        :aria-label="t('common.pagination.prev_page')"
        :title="t('common.pagination.prev_page')"
        class="w-8 h-8"
        @click="changePage(pagination.page - 1)"
      />

      <div class="flex items-center gap-1 mx-1" v-if="!isMobile">
        <template v-for="(p, i) in visiblePages" :key="i">
          <div v-if="p === '...'" class="relative w-8 h-8 group">
            <input
              type="number"
              class="w-full h-full text-center text-xs font-bold bg-surface border border-border rounded-md focus-visible:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/40 remove-arrow transition-colors"
              placeholder="..."
              @keydown.enter="handleJumpPage"
            />
          </div>
          <button
            v-else
            type="button"
            :aria-current="p === pagination.page ? 'page' : undefined"
            @click="changePage(p)"
            class="w-8 h-8 inline-flex items-center justify-center rounded-md text-xs font-bold tabular-nums transition-[background-color,border-color,color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-1 focus-visible:ring-offset-background active:scale-[0.96]"
            :class="[
              p === pagination.page
                ? 'bg-primary text-on-primary shadow-sm border border-transparent'
                : 'border border-border bg-surface text-text/80 hover:bg-secondary/40 hover:text-text'
            ]"
          >
            {{ p }}
          </button>
        </template>
      </div>

      <div class="flex items-center gap-2 mx-1" v-else>
        <div class="relative w-12 h-8 group">
          <input
            type="number"
            class="w-full h-full text-center text-xs font-bold bg-surface border border-border rounded-md focus-visible:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/40 remove-arrow transition-colors"
            :value="pagination.page"
            @keydown.enter="handleJumpPage"
            @blur="handleJumpPage"
          />
        </div>
        <span class="text-xs text-muted font-bold">/ {{ pagination.totalPages }}</span>
      </div>

      <BaseIconButton
        size="xs"
        variant="outline"
        tone="neutral"
        icon="fa-solid fa-angle-right"
        :disabled="pagination.page === pagination.totalPages"
        :aria-label="t('common.pagination.next_page')"
        :title="t('common.pagination.next_page')"
        class="w-8 h-8"
        @click="changePage(pagination.page + 1)"
      />
      <BaseIconButton
        size="xs"
        variant="outline"
        tone="neutral"
        icon="fa-solid fa-angles-right"
        :disabled="pagination.page === pagination.totalPages"
        :aria-label="t('common.pagination.last_page')"
        :title="t('common.pagination.last_page')"
        class="w-8 h-8"
        @click="changePage(pagination.totalPages)"
      />
    </div>
  </div>
</template>

<style scoped>
.remove-arrow::-webkit-outer-spin-button,
.remove-arrow::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

.remove-arrow {
  appearance: textfield;
  -moz-appearance: textfield;
}
</style>
