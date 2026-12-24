<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useToast } from '@/core/presentation/composables/useToast'
import { shiftApi } from '@/modules/hr/infrastructure/shift.api'
import { useMasterDataStore } from '@/modules/master_data/application/masterData.store'
import BatchScheduleImportModal from '@/modules/hr/presentation/components/shifts/BatchScheduleImportModal.vue'
import { useShift } from '@/modules/hr/application/useShift'
import { useEventListener, useResizeObserver, onClickOutside } from '@vueuse/core'
import BaseSelect from '@/core/presentation/components/ui/BaseSelect.vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'
import { useMobile } from '@/core/presentation/composables/useMobile'
import { useFloating, offset, flip, shift, autoUpdate } from '@floating-ui/vue'
import { useI18n } from '@/core/presentation/composables/useI18n'

const { t, d } = useI18n()
const { isMobile } = useMobile()
const masterData = useMasterDataStore()
const { fetchSchedules, createSchedule, deleteSchedule } = useShift()

// State
const users = ref([])
const shifts = ref([])
const schedules = ref([])
const selectedUserId = ref('')
const loading = ref(false)
const isImportModalOpen = ref(false)

const userOptions = computed(() => {
  return users.value.map(u => ({ id: u.id, label: u.nama || u.username }))
})

// Calendar State
const currentDate = ref(new Date())
const weekDays = computed(() => [
  t('common.day.sun'),
  t('common.day.mon'),
  t('common.day.tue'),
  t('common.day.wed'),
  t('common.day.thu'),
  t('common.day.fri'),
  t('common.day.sat')
])
const weekDaysShort = computed(() => [
  t('common.day.short_sun'),
  t('common.day.short_mon'),
  t('common.day.short_tue'),
  t('common.day.short_wed'),
  t('common.day.short_thu'),
  t('common.day.short_fri'),
  t('common.day.short_sat')
])

// Popover State
const popover = ref({
  visible: false,
  top: 0,
  left: 0,
  dateStr: '',
  dateObj: null,
  currentShiftId: null
})
const isProcessing = ref(false)

const referenceRef = ref(null)
const floatingRef = ref(null)
const { floatingStyles } = useFloating(referenceRef, floatingRef, {
  placement: 'bottom',
  middleware: [offset(5), flip(), shift({ padding: 10 })],
  whileElementsMounted: autoUpdate
})

onClickOutside(
  floatingRef,
  event => {
    // Ignore if clicking a calendar day (handled by openPopover logic)
    if (event.target.closest('.group')) return
    closePopover()
  },
  { ignore: [referenceRef] }
)

const { toast } = useToast()

// --- Computed Props for Calendar ---
const currentMonthLabel = computed(() => {
  return d(currentDate.value, { month: 'long', year: 'numeric' })
})

const calendarDays = computed(() => {
  const year = currentDate.value.getFullYear()
  const month = currentDate.value.getMonth()

  const firstDayOfMonth = new Date(year, month, 1)
  const lastDayOfMonth = new Date(year, month + 1, 0)

  const startOffset = firstDayOfMonth.getDay()
  const totalDays = lastDayOfMonth.getDate()

  const days = []
  for (let i = 0; i < startOffset; i++) {
    days.push({ day: '', isPadding: true })
  }

  for (let i = 1; i <= totalDays; i++) {
    const d = new Date(year, month, i)
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    const dateStr = `${y}-${m}-${day}`

    const schedule = (Array.isArray(schedules.value) ? schedules.value : []).find(s => {
      return s.date.startsWith(dateStr)
    })

    days.push({
      day: i,
      date: d,
      dateStr,
      isPadding: false,
      schedule,
      isToday: new Date().toDateString() === d.toDateString()
    })
  }

  return days
})

const loadInitialData = async () => {
  loading.value = true
  try {
    const [usersData, shiftsData] = await Promise.all([masterData.getUsers(true), shiftApi.fetchShifts()])
    users.value = usersData
    shifts.value = shiftsData
  } catch (e) {
    console.error(e)
  } finally {
    loading.value = false
  }
}

const loadSchedules = async () => {
  if (!selectedUserId.value) {
    schedules.value = []
    return
  }

  loading.value = true
  try {
    const year = currentDate.value.getFullYear()
    const month = currentDate.value.getMonth()
    const startDate = `${year}-${String(month + 1).padStart(2, '0')}-01`
    const lastDay = new Date(year, month + 1, 0).getDate()
    const endDate = `${year}-${String(month + 1).padStart(2, '0')}-${lastDay}`

    const data = await fetchSchedules(selectedUserId.value, startDate, endDate)
    schedules.value = Array.isArray(data) ? data : []
  } catch (e) {
    console.error(e)
  } finally {
    loading.value = false
  }
}

const changeMonth = delta => {
  currentDate.value = new Date(currentDate.value.getFullYear(), currentDate.value.getMonth() + delta, 1)
  loadSchedules()
}

const openPopover = (event, dayObj) => {
  if (dayObj.isPadding) return
  if (!selectedUserId.value) {
    toast(t('hris.shift.select_employee_warning'), 'warning')
    return
  }

  referenceRef.value = event.currentTarget

  popover.value = {
    visible: true,
    dateStr: dayObj.dateStr,
    dateObj: dayObj,
    currentShiftId: dayObj.schedule?.shift_id || null
  }
}

const closePopover = () => {
  popover.value.visible = false
}

const selectShift = async shiftId => {
  isProcessing.value = true
  try {
    const res = await createSchedule({
      userId: selectedUserId.value,
      shiftId: shiftId,
      date: popover.value.dateStr
    })
    closePopover()
    await loadSchedules() // Reload to reflect changes
    toast(res?.message || t('common.status.success'), 'success')
  } catch (e) {
    console.error(e)
  } finally {
    isProcessing.value = false
  }
}

const clearSchedule = async () => {
  if (!popover.value.currentShiftId) return

  isProcessing.value = true
  try {
    const res = await deleteSchedule(selectedUserId.value, popover.value.dateStr)
    closePopover()
    await loadSchedules()
    toast(res?.message || t('common.status.success'), 'success')
  } catch (e) {
    console.error(e)
  } finally {
    isProcessing.value = false
  }
}

// Watchers
watch(selectedUserId, () => {
  loadSchedules()
  closePopover()
})

watch(currentDate, () => {
  closePopover()
})

onMounted(loadInitialData)
// Auto-close popover when scrolling or resizing to prevent detached floating elements
useEventListener(document, 'scroll', closePopover, true)
useResizeObserver(document.body, () => {
  if (popover.value.visible) closePopover()
})
</script>

<template>
  <!-- Overlay for Popover (Optional since onClickOutside is used, but keeping it for manual transparent backdrop if needed) -->
  <div v-if="popover.visible" class="fixed inset-0 z-40 bg-transparent" @click="closePopover"></div>

  <!-- Popover -->
  <div
    v-if="popover.visible"
    ref="floatingRef"
    :style="floatingStyles"
    class="fixed z-50 w-64 bg-background shadow-xl rounded-xl border border-secondary flex flex-col overflow-hidden animate-fade-in-up origin-top"
  >
    <div
      class="px-3 py-2 bg-secondary/20 border-b border-primary/10 text-xs font-bold text-text/70 flex justify-between items-center"
    >
      <span>{{
        d(popover.dateStr, {
          weekday: 'short',
          day: 'numeric',
          month: 'short'
        })
      }}</span>
      <BaseIconButton
        size="xs"
        variant="ghost"
        tone="neutral"
        icon="fa-solid fa-times"
        :aria-label="t('common.btn.close')"
        @click="closePopover"
      />
    </div>

    <div class="p-1 max-h-60 overflow-y-auto custom-scrollbar space-y-0.5">
      <button
        v-for="s in shifts"
        :key="s.id"
        type="button"
        @click="selectShift(s.id)"
        class="w-full text-left px-3 py-2 rounded-md text-sm transition-colors flex justify-between items-center group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50"
        :class="
          popover.currentShiftId === s.id ? 'bg-primary/10 text-primary font-bold' : 'text-text hover:bg-primary/20'
        "
      >
        <div>
          <div class="truncate">{{ s.name }}</div>
          <div class="text-[10px] opacity-70">{{ s.start_time.slice(0, 5) }} - {{ s.end_time.slice(0, 5) }}</div>
        </div>
        <font-awesome-icon v-if="popover.currentShiftId === s.id" icon="fa-solid fa-check" class="text-xs" />
      </button>
    </div>

    <div v-if="popover.currentShiftId" class="border-t border-secondary/20 p-1">
      <button
        type="button"
        @click="clearSchedule"
        class="w-full text-left px-3 py-2 rounded-md text-xs text-danger hover:bg-danger/10 transition-colors flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-danger/50"
      >
        <font-awesome-icon icon="fa-solid fa-trash" />
        <span>{{ t('hris.shift.reset_default') }}</span>
      </button>
    </div>
  </div>

  <!-- Header -->
  <div class="flex gap-3 flex-row items-center justify-end">
    <BaseButton
      size="md"
      variant="soft"
      tone="success"
      icon="fa-solid fa-file-excel"
      @click="isImportModalOpen = true"
    >
      {{ t('common.btn.import_excel') }}
    </BaseButton>

    <BaseSelect
      v-model="selectedUserId"
      :options="userOptions"
      track-by="id"
      emit-value
      :placeholder="t('hris.shift.select_employee_placeholder')"
      class="w-full md:w-[250px]"
    />
  </div>
  <!-- Calendar Controls -->
  <p
    v-if="selectedUserId"
    data-testid="shift-schedule-inline-hint"
    class="flex items-center gap-2 rounded-xl border border-secondary/25 bg-secondary/5 px-3.5 py-2 text-xs text-text/75"
  >
    <font-awesome-icon icon="fa-solid fa-info-circle" class="text-primary shrink-0" aria-hidden="true" />
    <span>{{ t('hris.shift.schedule_inline_hint') }}</span>
  </p>
  <div
    v-if="selectedUserId"
    class="bg-background border border-secondary/20 rounded-xl overflow-hidden shadow-sm selection-none"
  >
    <!-- Month Nav -->
    <div class="p-4 flex justify-between items-center bg-secondary/5 border-b border-secondary/10">
      <BaseIconButton
        size="sm"
        shape="pill"
        variant="ghost"
        tone="neutral"
        icon="fa-solid fa-chevron-left"
        aria-label="Previous month"
        @click="changeMonth(-1)"
      />
      <h3 class="text-lg font-bold text-text">{{ currentMonthLabel }}</h3>
      <BaseIconButton
        size="sm"
        shape="pill"
        variant="ghost"
        tone="neutral"
        icon="fa-solid fa-chevron-right"
        aria-label="Next month"
        @click="changeMonth(1)"
      />
    </div>

    <!-- Grid Header -->
    <div class="grid grid-cols-7 border-b border-secondary/10 bg-secondary/5">
      <div
        v-for="d in isMobile ? weekDaysShort : weekDays"
        :key="d"
        class="py-2 text-center text-xs font-semibold text-text/60 uppercase tracking-wide"
      >
        {{ d }}
      </div>
    </div>

    <!-- Days Grid -->
    <div class="grid grid-cols-7 auto-rows-fr">
      <div
        v-for="(day, idx) in calendarDays"
        :key="idx"
        :role="day.isPadding ? undefined : 'button'"
        :tabindex="day.isPadding ? -1 : 0"
        class="border-b border-r border-secondary/10 p-1 md:p-2 relative transition-colors group select-none"
        :class="[
          {
            'bg-secondary/5': day.isPadding,
            'hover:bg-primary/5 cursor-pointer active:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50': !day.isPadding,
            'bg-primary/5': day.isToday && !day.isPadding,
            'ring-2 ring-inset ring-primary/40': popover.visible && popover.dateStr === day.dateStr
          },
          isMobile ? 'min-h-[70px]' : 'min-h-[100px]'
        ]"
        @click="openPopover($event, day)"
        @keydown.enter.prevent="!day.isPadding && openPopover($event, day)"
        @keydown.space.prevent="!day.isPadding && openPopover($event, day)"
      >
        <div v-if="!day.isPadding">
          <span class="text-sm font-medium text-text/80 block mb-1" :class="{ 'text-primary font-bold': day.isToday }">
            {{ day.day }}
          </span>

          <!-- Shift Badge -->
          <div
            v-if="day.schedule"
            class="bg-primary/10 border border-primary/20 text-primary text-xs rounded p-1.5 break-words shadow-sm"
          >
            <div class="font-bold truncate" :class="isMobile ? 'text-[9px]' : ''">
              {{ day.schedule.shift_name }}
            </div>
            <div class="mt-0.5" :class="isMobile ? 'text-[8px]' : 'text-[10px]'">
              {{ day.schedule.start_time.slice(0, 5) }} - {{ day.schedule.end_time.slice(0, 5) }}
            </div>
          </div>

          <!-- Add Indicator (Hover only, if no schedule) -->
          <div
            v-else
            class="absolute inset-0 flex items-center justify-center text-primary/30 pointer-events-none"
            :class="isMobile ? 'opacity-50' : 'opacity-0 group-hover:opacity-100'"
          >
            <font-awesome-icon icon="fa-solid fa-plus" class="text-2xl" />
          </div>
        </div>
      </div>
    </div>
  </div>

  <div v-else class="text-center py-20 bg-secondary/5 rounded-xl border border-dashed border-secondary/30">
    <font-awesome-icon icon="fa-solid fa-user-clock" class="text-4xl text-text/20 mb-3" />
    <p class="text-text/60">{{ t('hris.shift.select_employee_hint') }}</p>
  </div>
  <!-- Popover -->
  <!-- (Existing Popover Code) -->

  <BatchScheduleImportModal :isOpen="isImportModalOpen" @close="isImportModalOpen = false" @success="loadSchedules" />
</template>

<style scoped>
/* Simple Fade In Up Animation for Popover */
@keyframes fadeInUp {
  from {
    opacity: 0;
    transform: translateY(5px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.animate-fade-in-up {
  animation: fadeInUp 0.2s ease-out forwards;
}

.selection-none {
  user-select: none;
}
</style>

