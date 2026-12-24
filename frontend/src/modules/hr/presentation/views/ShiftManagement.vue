<script setup lang="ts">
import { cue } from '@/core/presentation/composables/useCue'
import { onMounted, watch, ref } from 'vue'
import { useMagicKeys } from '@vueuse/core'
import { useToast } from '@/core/presentation/composables/useToast'
import { useShift } from '@/modules/hr/application/useShift'
import ShiftFormModal from '@/modules/hr/presentation/components/shifts/ShiftFormModal.vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'
import PageContainer from '@/core/presentation/components/ui/PageContainer.vue'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'
import { useI18n } from '@/core/presentation/composables/useI18n'

const { t } = useI18n()
const { shifts, isLoading: loading, fetchShifts, deleteShift: removeShift } = useShift()
const isModalOpen = ref(false)
const selectedShift = ref<any>(null)

const { toast } = useToast()

const getShifts = async () => {
  await fetchShifts()
}

const openCreate = () => {
  selectedShift.value = null
  isModalOpen.value = true
}

const openEdit = (shift: any) => {
  selectedShift.value = shift
  isModalOpen.value = true
}

const deleteShiftHandler = async (id: number | string) => {
  if (!(await cue.confirm({ title: t('hris.shift.confirm_delete'), variant: 'danger' }))) return

  try {
    const res = await removeShift(id)
    toast(res?.message || t('common.status.success'), 'success')
    getShifts()
  } catch (e) {
    console.error(e)
  }
}

const getWorkDaysLabel = (daysStr: string) => {
  if (!daysStr) return '-'
  const days = daysStr.split(',')
  if (days.length === 5 && !days.includes('6') && !days.includes('7')) return t('hris.shift.mon_fri')
  if (days.length === 6 && !days.includes('7')) return t('hris.shift.mon_sat')
  return t('hris.shift.work_days_count', { count: days.length })
}

onMounted(getShifts)

// --- LOCAL HOTKEYS ---
const { Alt_N } = useMagicKeys()

watch(Alt_N, pressed => {
  if (pressed && !isModalOpen.value) {
    openCreate()
  }
})
</script>

<template>
  <PageContainer>
    <div class="flex justify-end">
      <BaseButton
        size="md"
        variant="solid"
        tone="primary"
        icon="fa-solid fa-plus"
        class="w-full md:w-auto"
        @click="openCreate"
      >
        {{ t('hris.shift.add_btn') }}
      </BaseButton>
    </div>

    <!-- Shift Cards Grid -->
    <div v-if="loading" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      <div v-for="n in 3" :key="n" class="h-36 bg-surface border border-border rounded-xl animate-pulse"></div>
    </div>

    <SurfaceCard v-else-if="shifts.length === 0" padding="lg" class="text-center py-16 text-muted italic">
      {{ t('hris.shift.no_shifts') }}
    </SurfaceCard>

    <div v-else class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      <SurfaceCard
        v-for="shift in shifts"
        :key="shift.id"
        padding="md"
        overflow="hidden"
        class="hover:shadow-md transition-shadow relative group"
      >
      <!-- Default Badge -->
      <div
        v-if="shift.is_default"
        class="absolute top-0 right-0 bg-primary/10 text-primary text-xs font-bold px-3 py-1 rounded-bl-lg"
      >
        {{ t('hris.shift.badge_default') }}
      </div>

      <div class="flex items-start justify-between mb-4">
        <div>
          <h3 class="text-xl font-bold text-text">{{ shift.name }}</h3>
          <p class="text-sm text-text/60 mt-1 flex items-center gap-2">
            <font-awesome-icon icon="fa-solid fa-calendar-day" />
            {{ getWorkDaysLabel(shift.work_days) }}
          </p>
        </div>

        <div class="flex gap-1">
          <BaseIconButton
            size="xs"
            variant="ghost"
            tone="primary"
            icon="fa-solid fa-pen"
            :aria-label="t('hris.shift.edit_title')"
            :title="t('hris.shift.edit_title')"
            @click="openEdit(shift)"
          />
          <BaseIconButton
            size="xs"
            variant="ghost"
            tone="danger"
            icon="fa-solid fa-trash"
            :aria-label="t('common.btn.delete')"
            :title="t('common.btn.delete')"
            @click="deleteShiftHandler(shift.id)"
          />
        </div>
      </div>

      <div class="flex items-center gap-4 bg-secondary/15 p-3 rounded-lg border border-border/70">
        <div class="text-center">
          <div class="text-xs text-text/60 uppercase font-semibold">{{ t('hris.shift.clock_in') }}</div>
          <div class="text-lg font-mono font-bold text-primary">
            {{ shift.start_time.slice(0, 5) }}
          </div>
        </div>
        <div class="h-8 w-px bg-secondary/20"></div>
        <div class="text-center">
          <div class="text-xs text-text/60 uppercase font-semibold">{{ t('hris.shift.clock_out') }}</div>
          <div class="text-lg font-mono font-bold text-primary">
            {{ shift.end_time.slice(0, 5) }}
          </div>
        </div>
        <div class="flex-1 text-right">
          <span
            v-if="shift.flexible_minutes > 0"
            class="text-xs font-medium text-success-ink bg-success/10 px-2 py-1 rounded"
          >
            {{ t('hris.shift.badge_flex', { minutes: shift.flexible_minutes }) }}
          </span>
          <span v-else class="text-xs font-medium text-muted bg-secondary/15 px-2 py-1 rounded">
            {{ t('hris.shift.badge_fixed') }}
          </span>
        </div>
      </div>
      </SurfaceCard>
    </div>
  </PageContainer>

  <!-- Modal -->
  <ShiftFormModal :show="isModalOpen" :shift="selectedShift" @close="isModalOpen = false" @updated="getShifts" />
</template>

