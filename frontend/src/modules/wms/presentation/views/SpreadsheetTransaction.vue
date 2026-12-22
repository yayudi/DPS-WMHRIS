<script setup>
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useToast } from '@/core/presentation/composables/useToast'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { cue } from '@/core/presentation/composables/useCue'
import SmartSpreadsheet from '@/modules/wms/presentation/components/transfer/SmartSpreadsheet.vue'
import { useMasterDataStore } from '@/modules/master_data/application/masterData.store'
import { stockApi } from '@/modules/wms/infrastructure/stock.api'
import HotkeyBanner from '@/core/presentation/components/ui/HotkeyBanner.vue'
import BaseTabs from '@/core/presentation/components/ui/BaseTabs.vue'
import { useContextualHelp } from '@/core/presentation/composables/useContextualHelp'

const { activeTourId, shouldShowTourPrompt, dismissPrompt, startTour } = useContextualHelp()
const showTourPrompt = computed(() => shouldShowTourPrompt('wms_spreadsheet') && !activeTourId.value)

const modeHintKey = computed(() => {
  if (transactionType.value === 'INBOUND') return 'wms.spreadsheet_view.hint_inbound'
  if (transactionType.value === 'OUTBOUND') return 'wms.spreadsheet_view.hint_outbound'
  return 'wms.spreadsheet_view.hint_transfer'
})

const { toast } = useToast()
const { t } = useI18n()
const masterData = useMasterDataStore()
const spreadsheetRef = ref(null)
const allLocations = ref([])
const isLoading = ref(false)
const isSubmitting = ref(false)
const transactionType = ref('TRANSFER_MULTI')

const tabs = computed(() => [
  { label: t('common.label.inbound'), value: 'INBOUND' },
  { label: t('common.label.transfer'), value: 'TRANSFER_MULTI' },
  { label: t('wms.spreadsheet_view.tab_outbound'), value: 'OUTBOUND' }
])

async function loadLocations() {
  isLoading.value = true
  try {
    const locations = await masterData.getLocations(true)
    if (locations) {
      allLocations.value = locations.map(l => ({
        id: l.id,
        code: l.code,
        name: l.name,
        type: l.type
      }))
    }
  } catch (err) {
    toast(t('wms.spreadsheet_view.load_locations_failed'), 'error')
    console.error(err)
  } finally {
    isLoading.value = false
  }
}

// Global hotkeys (Alt+S for Submit, Alt+R for Reset)
const handleGlobalKeydown = async e => {
  if (cue.isOpen()) return
  if (e.altKey && e.key.toLowerCase() === 's') {
    e.preventDefault()
    if (!isSubmitting.value && spreadsheetRef.value) {
      spreadsheetRef.value.handleSubmit()
    }
  }
  if (e.altKey && e.key.toLowerCase() === 'r') {
    e.preventDefault()
    if (spreadsheetRef.value) {
      const isConfirmed = await cue.confirm(t('wms.spreadsheet_view.confirm_reset'))
      if (isConfirmed) {
        spreadsheetRef.value.resetRows()
      }
    }
  }
}

onMounted(() => {
  loadLocations()
  window.addEventListener('keydown', handleGlobalKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleGlobalKeydown)
})

const submitTransaction = async validRows => {
  if (validRows.length === 0) return
  isSubmitting.value = true

  try {
    const payload = {
      type: transactionType.value,
      notes: t('wms.spreadsheet_view.default_notes'),
      movements: validRows.map(r => ({
        sku: r.sku,
        fromLocationId: transactionType.value === 'INBOUND' ? null : r.fromLocationId,
        toLocationId: transactionType.value === 'OUTBOUND' ? null : r.toLocationId,
        quantity: r.quantity,
        notes: r.notes || null
      }))
    }

    const response = await stockApi.processBatchMovement(payload)
    if (response.success) {
      toast(t('wms.spreadsheet_view.save_success'), 'success')
      if (spreadsheetRef.value) {
        spreadsheetRef.value.resetRows()
      }
    }
  } catch (error) {
    console.error(error)
  } finally {
    isSubmitting.value = false
  }
}

const handleReset = async () => {
  const isConfirmed = await cue.confirm(t('wms.spreadsheet_view.confirm_reset'))
  if (isConfirmed) {
    spreadsheetRef.value?.resetRows()
  }
}
</script>

<template>
  <div class="h-full flex flex-col space-y-4 animate-fade-in relative">
    <!-- Dismissible First-Visit Tour Prompt -->
    <div
      v-if="showTourPrompt"
      data-testid="spreadsheet-tour-prompt"
      class="flex items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/5 px-4 py-2 text-xs text-text/80"
    >
      <button
        type="button"
        class="inline-flex items-center gap-2 font-semibold text-primary hover:underline text-left"
        @click="startTour('wms_spreadsheet')"
      >
        <font-awesome-icon icon="fa-solid fa-play-circle" class="text-sm shrink-0" aria-hidden="true" />
        <span>{{ t('wms.spreadsheet_view.tour_prompt') }}</span>
      </button>
      <button
        type="button"
        class="shrink-0 rounded-lg p-1 text-text/45 hover:bg-secondary/20 hover:text-text transition-colors"
        :aria-label="t('common.btn.close')"
        @click="dismissPrompt('wms_spreadsheet')"
      >
        <font-awesome-icon icon="fa-solid fa-xmark" class="text-xs" aria-hidden="true" />
      </button>
    </div>

    <div data-help-tour="spreadsheet-mode" class="space-y-2">
      <BaseTabs :tabs="tabs" v-model:model-value="transactionType" />
      <p
        data-testid="spreadsheet-mode-hint"
        class="rounded-lg border border-secondary/30 bg-secondary/10 px-3 py-1.5 text-xs text-text/75 flex items-center gap-2"
      >
        <font-awesome-icon icon="fa-solid fa-info-circle" class="text-primary shrink-0" aria-hidden="true" />
        <span>{{ t(modeHintKey) }}</span>
      </p>
    </div>

    <!-- Spreadsheet Component -->
    <div
      data-help-tour="spreadsheet-grid"
      class="flex-1 bg-background border border-secondary/20 rounded-xl p-4 shadow-sm flex flex-col relative z-20"
    >
      <SmartSpreadsheet
        ref="spreadsheetRef"
        :mode="transactionType"
        :all-locations="allLocations"
        :is-loading-locations="isLoading"
        @submit="submitTransaction"
      />
    </div>

    <HotkeyBanner class="relative z-10" />

    <!-- Action Buttons Floating Overlay -->
    <div data-help-tour="spreadsheet-actions" class="flex justify-end pt-4 pb-1 sticky bottom-4 z-30 gap-3">
      <button
        class="bg-danger text-secondary px-6 py-2.5 rounded-lg font-bold hover:bg-error/10 hover:text-error transition-all flex items-center gap-2"
        :disabled="isSubmitting"
        @click="handleReset"
      >
        <font-awesome-icon icon="fa-solid fa-trash" />
        <span>{{ t('wms.spreadsheet_view.btn_reset') }}</span>
      </button>

      <button
        class="bg-primary text-background px-6 py-2.5 rounded-lg font-bold shadow-md hover:bg-primary/90 hover:shadow-lg transition-all flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
        :disabled="isSubmitting"
        @click="spreadsheetRef?.handleSubmit()"
      >
        <font-awesome-icon v-if="isSubmitting" icon="fa-solid fa-spinner" class="animate-spin" />
        <font-awesome-icon v-else icon="fa-solid fa-save" />
        <span>{{ isSubmitting ? t('common.status.saving') : t('wms.spreadsheet_view.btn_save') }}</span>
      </button>
    </div>
  </div>
</template>
