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
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'
import PageContainer from '@/core/presentation/components/ui/PageContainer.vue'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'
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
  <PageContainer mode="scroll" class="relative">
    <!-- Dismissible First-Visit Tour Prompt -->
    <div
      v-if="showTourPrompt"
      data-testid="spreadsheet-tour-prompt"
      class="flex items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/5 px-4 py-2 text-xs text-text/80"
    >
      <BaseButton
        size="xs"
        variant="link"
        tone="primary"
        icon="fa-solid fa-play-circle"
        class="text-left"
        @click="startTour('wms_spreadsheet')"
      >
        {{ t('wms.spreadsheet_view.tour_prompt') }}
      </BaseButton>
      <BaseIconButton
        size="xs"
        variant="ghost"
        tone="neutral"
        icon="fa-solid fa-xmark"
        :aria-label="t('common.btn.close')"
        @click="dismissPrompt('wms_spreadsheet')"
      />
    </div>

    <div data-help-tour="spreadsheet-mode" class="space-y-2">
      <BaseTabs :tabs="tabs" v-model:model-value="transactionType" />
      <p
        data-testid="spreadsheet-mode-hint"
        class="rounded-lg border border-border/70 bg-secondary/15 px-3 py-1.5 text-xs text-muted flex items-center gap-2"
      >
        <font-awesome-icon icon="fa-solid fa-info-circle" class="text-primary shrink-0" aria-hidden="true" />
        <span>{{ t(modeHintKey) }}</span>
      </p>
    </div>

    <!-- Spreadsheet Component -->
    <SurfaceCard
      data-help-tour="spreadsheet-grid"
      padding="sm"
      fill-height
      class="relative z-20"
    >
      <SmartSpreadsheet
        ref="spreadsheetRef"
        :mode="transactionType"
        :all-locations="allLocations"
        :is-loading-locations="isLoading"
        @submit="submitTransaction"
      />
    </SurfaceCard>

    <HotkeyBanner class="relative z-10" />

    <!-- Action Buttons Floating Overlay -->
    <div data-help-tour="spreadsheet-actions" class="flex justify-end pt-2 pb-1 sticky bottom-4 z-30 gap-2.5">
      <BaseButton
        variant="solid"
        tone="danger"
        icon="fa-solid fa-trash"
        :disabled="isSubmitting"
        @click="handleReset"
      >
        {{ t('wms.spreadsheet_view.btn_reset') }}
      </BaseButton>

      <BaseButton
        variant="solid"
        tone="primary"
        icon="fa-solid fa-save"
        :loading="isSubmitting"
        :loading-text="t('common.status.saving')"
        @click="spreadsheetRef?.handleSubmit()"
      >
        {{ t('wms.spreadsheet_view.btn_save') }}
      </BaseButton>
    </div>
  </PageContainer>
</template>
