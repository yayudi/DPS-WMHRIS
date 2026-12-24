<!-- components\SummaryDetailModal.vue -->
<script setup>
import { computed, ref, watch } from 'vue';
import { formatJamMenit } from "@/core/utils/time";
import { formatCurrency } from "@/core/utils/formatters";
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue';
import { useI18n } from '@/core/presentation/composables/useI18n';

const { t } = useI18n();

const props = defineProps({
  summary: { type: Object, required: true },
  year: { type: Number, required: true },
  month: { type: Number, required: true },
});

const emit = defineEmits(['close']);

// Computed property untuk mengelompokkan semua data harian per minggu
const weeklyDetails = computed(() => {
  const weeks = {};

  const getWeekOfMonth = (date) => {
    const firstDayOfMonth = new Date(date.getFullYear(), date.getMonth(), 1).getDay();
    const adjustedFirstDay = firstDayOfMonth === 0 ? 6 : firstDayOfMonth - 1;
    return Math.ceil((date.getDate() + adjustedFirstDay) / 7);
  }

  const ensureWeek = (weekNumber) => {
    if (!weeks[weekNumber]) {
      weeks[weekNumber] = { late: [], overtime: [], earlyOut: [], absent: [] };
    }
  };

  (props.summary.dendaPerHari || []).forEach(item => {
    const date = new Date(props.year, props.month - 1, item.tanggal);
    const weekNumber = getWeekOfMonth(date);
    ensureWeek(weekNumber);
    weeks[weekNumber].late.push(item);
  });

  (props.summary.lemburPerHari || []).forEach(item => {
    const date = new Date(props.year, props.month - 1, item.tanggal);
    const weekNumber = getWeekOfMonth(date);
    ensureWeek(weekNumber);
    weeks[weekNumber].overtime.push(item);
  });

  (props.summary.earlyOutPerHari || []).forEach(item => {
    const date = new Date(props.year, props.month - 1, item.tanggal);
    const weekNumber = getWeekOfMonth(date);
    ensureWeek(weekNumber);
    weeks[weekNumber].earlyOut.push(item);
  });

  (props.summary.absenPerHari || []).forEach(tanggal => {
    const date = new Date(props.year, props.month - 1, tanggal);
    const weekNumber = getWeekOfMonth(date);
    ensureWeek(weekNumber);
    weeks[weekNumber].absent.push(tanggal);
  });

  const sortedWeeks = Object.keys(weeks).sort((a, b) => a - b);
  const sortedWeeklyDetails = {};
  for (const week of sortedWeeks) {
      sortedWeeklyDetails[week] = weeks[week];
  }

  return sortedWeeklyDetails;
});

// State untuk melacak tab minggu yang aktif
const activeWeek = ref(null);

// Fungsi untuk mengubah tab minggu yang aktif
function selectWeek(weekNumber) {
  activeWeek.value = weekNumber;
}

// Watcher untuk secara otomatis memilih tab minggu pertama saat data siap
watch(weeklyDetails, (newDetails) => {
  const firstWeek = Object.keys(newDetails)[0];
  if (firstWeek) {
    activeWeek.value = firstWeek;
  }
}, { immediate: true });

</script>

<template>
  <BaseModal :show="true" @close="emit('close')" maxWidth="max-w-lg">
    <template #title>
      <div class="-mt-1">
        <h3 class="text-xl font-bold text-text">{{ summary.nama }}</h3>
        <p class="text-sm text-text/70 font-normal mt-1">{{ t('hris.summary.attendance_details') }}</p>
      </div>
    </template>

    <div class="space-y-5 text-sm">
        <!-- Rincian Uang Lembur (Tetap di atas) -->
        <section>
          <h4 class="font-semibold mb-2 text-text/90">{{ t('hris.summary.overtime_details') }}</h4>
          <div class="text-xs space-y-1 text-text/80 bg-secondary/10 p-3 rounded-md">
            <p class="flex justify-between"><span>{{ t('hris.summary.gross_overtime') }}</span> <span class="font-mono">{{ formatCurrency(summary.uangLemburKotor) }}</span></p>
            <p class="flex justify-between"><span>{{ t('hris.summary.late_penalty_deduction') }}</span> <span class="font-mono text-accent">- {{ formatCurrency(summary.dendaTelat) }}</span></p>
            <p class="font-bold border-t border-secondary/20 pt-2 mt-2 flex justify-between text-text"><span>{{ t('hris.summary.net_overtime') }}</span> <span class="font-mono text-primary">{{ formatCurrency(summary.uangLembur) }}</span></p>
          </div>
        </section>

        <section>
          <!-- Navigasi Tab Mingguan -->
          <div class="border-b border-secondary/20 flex space-x-4" role="tablist">
            <button
              v-for="weekNumber in Object.keys(weeklyDetails)"
              :key="weekNumber"
              type="button"
              role="tab"
              :aria-selected="activeWeek === weekNumber"
              @click="selectWeek(weekNumber)"
              :class="[
                'pb-2 text-sm font-semibold border-b-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
                activeWeek === weekNumber
                  ? 'border-primary text-primary'
                  : 'border-transparent text-text/60 hover:border-secondary hover:text-text'
              ]"
            >
              {{ t('hris.summary.week_number', { number: weekNumber }) }}
            </button>
          </div>

          <!-- Konten untuk Tab yang Aktif -->
          <div v-if="activeWeek && weeklyDetails[activeWeek]" class="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4 mt-4">

            <!-- Kolom Kiri: Absen & Pulang Cepat -->
            <div class="space-y-4">
              <div v-if="weeklyDetails[activeWeek].overtime.length > 0">
                <h5 class="text-xs font-bold text-text/80 mb-1">{{ t('hris.summary.overtime_days', { count: weeklyDetails[activeWeek].overtime.length }) }}</h5>
                <ul class="text-xs space-y-1 list-disc pl-4 text-text/80">
                  <li v-for="item in weeklyDetails[activeWeek].overtime" :key="item.tanggal">
                    {{ t('hris.summary.date_prefix', { date: item.tanggal }) }} <span class="font-mono font-semibold">{{ formatJamMenit(item.lembur) }}</span>
                  </li>
                </ul>
              </div>
              <div v-if="weeklyDetails[activeWeek].late.length > 0">
                <h5 class="text-xs font-bold text-text/80 mb-1">{{ t('hris.summary.late_days', { count: weeklyDetails[activeWeek].late.length }) }}</h5>
                <ul class="text-xs space-y-1 list-disc pl-4 text-text/80">
                  <li v-for="item in weeklyDetails[activeWeek].late" :key="item.tanggal">
                    {{ t('hris.summary.date_prefix', { date: item.tanggal }) }} <span class="font-mono font-semibold">{{ item.telat }} {{ t('hris.summary.minutes_abbr') }}</span> {{ t('hris.summary.penalty_prefix', { penalty: formatCurrency(item.denda) }) }}
                  </li>
                </ul>
              </div>
            </div>


            <!-- Kolom Kanan: Lembur & Telat -->
            <div class="space-y-4">
              <div v-if="weeklyDetails[activeWeek].absent.length > 0">
                <h5 class="text-xs font-bold text-text/80 mb-1">{{ t('hris.summary.absent_days', { count: weeklyDetails[activeWeek].absent.length }) }}</h5>
                <p class="text-xs text-text/80 bg-secondary/10 p-2 rounded-md">{{ t('common.label.date') }}: <span class="font-mono">{{ weeklyDetails[activeWeek].absent.join(', ') }}</span></p>
              </div>
              <div v-if="weeklyDetails[activeWeek].earlyOut.length > 0">
                <h5 class="text-xs font-bold text-text/80 mb-1">{{ t('hris.summary.early_out_days', { count: weeklyDetails[activeWeek].earlyOut.length }) }}</h5>
                <ul class="text-xs space-y-1 list-disc pl-4 text-text/80">
                  <li v-for="item in weeklyDetails[activeWeek].earlyOut" :key="item.tanggal">
                    {{ t('hris.summary.date_prefix', { date: item.tanggal }) }} <span class="font-mono font-semibold">{{ formatJamMenit(item.jamKeluar) }}</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>
      </div>
  </BaseModal>
</template>
