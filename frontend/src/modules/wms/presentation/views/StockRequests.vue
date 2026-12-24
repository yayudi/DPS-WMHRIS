<script setup>
import { cue } from '@/core/presentation/composables/useCue'
import { ref, onMounted, computed } from 'vue'
import { useToast } from '@/core/presentation/composables/useToast'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { stockRequestApi } from '@/modules/wms/infrastructure/stockRequest.api'
import StockRequestModal from '@/modules/wms/presentation/components/StockRequestModal.vue'
import BasePagination from '@/core/presentation/components/ui/BasePagination.vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'
import PageContainer from '@/core/presentation/components/ui/PageContainer.vue'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import { usePagination } from '@/core/presentation/composables/usePagination'
import { useFirebaseSync } from '@/core/presentation/composables/useFirebaseSync'
import ContextualHelpTip from '@/core/presentation/components/ui/ContextualHelpTip.vue'

const authStore = useAuthStore()
const currentUser = computed(() => authStore.user)

const { toast } = useToast()
const { t, d } = useI18n()

const requests = ref([])
const isLoading = ref(false)
const isModalOpen = ref(false)
const currentFilter = ref('ALL')
const selectedIds = ref([])
const totalRequests = ref(0)
const {
  currentPage,
  currentLimit,
  meta: paginationState,
  changePage: handlePageChange,
  changePageSize: handleLimitChange
} = usePagination({
  totalItems: totalRequests,
  initialLimit: 15,
  storageKey: 'stockRequestsLimit',
  onPageChange: () => loadRequests()
})

async function loadRequests(silent = false) {
  if (!silent) isLoading.value = true
  try {
    const params = {
      page: currentPage.value,
      limit: currentLimit.value
    }
    if (currentFilter.value !== 'ALL') {
      params.status = currentFilter.value
    }
    const res = await stockRequestApi.fetchStockRequests(params)
    requests.value = res.data || []
    if (res.pagination) {
      totalRequests.value = res.pagination.total
    }
  } catch (error) {
    console.error(error)
    if (!silent) toast(error.message || t('wms.stock_requests.load_failed'), 'error')
  } finally {
    if (!silent) isLoading.value = false
    selectedIds.value = [] // Reset selection on reload
  }
}

// Firebase Real-time Event Listener for Stock Requests
onMounted(() => loadRequests())
useFirebaseSync('STOCK_REQUESTS', 'REFRESH_REQUESTS', () => loadRequests(true))

const filteredRequests = computed(() => requests.value)

async function handleApprove(id) {
  if (!(await cue.confirm(t('wms.stock_requests.confirm_approve')))) return
  try {
    const res = await stockRequestApi.approveStockRequest(id)
    toast(res?.message || t('common.status.success'), 'success')
    loadRequests()
  } catch (e) {
    console.error(e) // Auto-added to prevent unused var
  }
}

async function handleReject(id) {
  if (!(await cue.confirm({ title: t('wms.stock_requests.confirm_reject'), variant: 'danger' }))) return
  try {
    const res = await stockRequestApi.rejectStockRequest(id)
    toast(res?.message || t('common.status.success'), 'success')
    loadRequests()
  } catch (e) {
    console.error(e) // Auto-added to prevent unused var
  }
}

async function handleDispatch(id) {
  if (!(await cue.confirm(t('wms.stock_requests.confirm_send')))) return
  try {
    const res = await stockRequestApi.dispatchStockRequest(id)
    toast(res?.message || t('common.status.success'), 'success')
    loadRequests()
  } catch (e) {
    console.error(e)
  }
}

async function handleComplete(id, items) {
  if (!(await cue.confirm(t('wms.stock_requests.confirm_receive')))) return
  try {
    const safeItems = Array.isArray(items) ? items : []
    const receivedItems = safeItems.map(item => ({
      productId: item.product_id,
      receivedQuantity: item.input_received !== undefined ? Number(item.input_received) : item.quantity
    }))

    const res = await stockRequestApi.completeStockRequest(id, receivedItems)
    toast(res?.message || t('common.status.success'), 'success')
    loadRequests()
  } catch (e) {
    console.error(e) // Auto-added to prevent unused var
  }
}

// Bulk Actions
const isAllSelected = computed({
  get() {
    const selectable = filteredRequests.value.filter(
      req => req.status === 'PENDING' && req.requester_id !== currentUser.value?.id
    )
    return selectable.length > 0 && selectedIds.value.length === selectable.length
  },
  set(val) {
    if (val) {
      const selectable = filteredRequests.value.filter(
        req => req.status === 'PENDING' && req.requester_id !== currentUser.value?.id
      )
      selectedIds.value = selectable.map(req => req.id)
    } else {
      selectedIds.value = []
    }
  }
})

function canSelectRequest(req) {
  return req.status === 'PENDING' && req.requester_id !== currentUser.value?.id
}

// handlePageChange and handleLimitChange are provided by usePagination

async function handleBulkAction(action) {
  if (selectedIds.value.length === 0) return

  const actionText =
    action === 'APPROVE'
      ? t('wms.stock_requests.action_approve').toLowerCase()
      : t('wms.stock_requests.action_reject').toLowerCase()
  if (
    !(await cue.confirm({
      title: t('wms.stock_requests.confirm_bulk_action', { action: actionText, count: selectedIds.value.length }),
      variant: action === 'REJECT' ? 'danger' : 'primary'
    }))
  )
    return

  try {
    const res = await stockRequestApi.bulkActionStockRequests(action, selectedIds.value)
    if (res.data?.failedCount > 0) {
      toast(
        t('wms.stock_requests.bulk_result', { success: res.data.successCount, failed: res.data.failedCount }),
        'warning'
      )
    } else {
      toast(t('wms.stock_requests.bulk_success', { action: actionText, count: res.data.successCount }), 'success')
    }
    loadRequests()
  } catch (e) {
    console.error(e)
    toast(t('wms.stock_requests.bulk_failed'), 'error')
  }
}

function getFilterLabel(filter) {
  if (filter === 'SHIPPED') return t('wms.stock_requests.filter_in_transit')
  return t(`wms.stock_requests.filter_${filter.toLowerCase()}`)
}

function getStatusBadgeClass(status) {
  switch (status) {
    case 'PENDING':
      return 'bg-warning/20 text-warning-ink border-warning/30'
    case 'APPROVED':
      return 'bg-primary/20 text-primary border-primary/30'
    case 'SHIPPED':
      return 'bg-accent/20 text-accent border-accent/30'
    case 'REJECTED':
      return 'bg-danger/20 text-danger border-danger/30'
    case 'COMPLETED':
      return 'bg-success/20 text-success-ink border-success/30'
    default:
      return 'bg-secondary/20 text-text border-secondary/30'
  }
}

// Fitur Expand Row
const expandedRows = ref([])
function toggleRow(id, forceOpen = false) {
  if (forceOpen) {
    if (!expandedRows.value.includes(id)) expandedRows.value.push(id)
    return
  }
  if (expandedRows.value.includes(id)) {
    expandedRows.value = expandedRows.value.filter(r => r !== id)
  } else {
    expandedRows.value.push(id)
  }
}

function openReceiveForm(req) {
  req.items.forEach(item => {
    if (item.input_received === undefined) {
      item.input_received = item.quantity
    }
  })
  toggleRow(req.id, true)
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function printRequest(req) {
  const printWindow = window.open('', '_blank')
  if (!printWindow) return

  const dateStr = d(req.created_at, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  })

  const itemsHtml = (req.items || [])
    .map(
      (item, index) => `
    <tr>
      <td style="border: 1px solid #ccc; padding: 8px; text-align: center;">${index + 1}</td>
      <td style="border: 1px solid #ccc; padding: 8px;">${escapeHtml(item.sku)}</td>
      <td style="border: 1px solid #ccc; padding: 8px;">${escapeHtml(item.product_name)}</td>
      <td style="border: 1px solid #ccc; padding: 8px; text-align: right;">${escapeHtml(item.quantity)}</td>
    </tr>
  `
    )
    .join('')

  const docTitle =
    req.status === 'SHIPPED' || req.status === 'COMPLETED'
      ? t('wms.stock_requests.print_title_delivery')
      : t('wms.stock_requests.print_title_request')

  const notesHtml = req.notes
    ? `<div class="notes" style="margin: 30px 0;"><p><strong>${escapeHtml(t('common.label.notes'))}:</strong> ${escapeHtml(req.notes)}</p></div>`
    : ''

  const html = `
    <html>
      <head>
        <title>${escapeHtml(docTitle)} - ${escapeHtml(req.request_number)}</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 20px; color: #333; }
          .header { text-align: center; border-bottom: 2px solid #333; padding-bottom: 10px; margin-bottom: 20px; }
          .title { font-size: 24px; font-weight: bold; margin: 0; }
          .subtitle { font-size: 14px; color: #666; margin: 2px 0; }
          .info-table { width: 100%; margin-bottom: 20px; }
          .info-table td { padding: 4px; vertical-align: top; }
          .info-table .label { font-weight: bold; width: 150px; }
          .item-table { width: 100%; border-collapse: collapse; margin-bottom: 30px; }
          .item-table th { border: 1px solid #ccc; padding: 10px; background-color: #f5f5f5; text-align: left; }
          .signature-section { display: flex; justify-content: space-between; margin-top: 50px; }
          .signature-box { text-align: center; width: 200px; }
          .signature-line { border-bottom: 1px solid #333; margin-top: 120px; margin-bottom: 5px; }
          @media print {
            body { padding: 0; }
            @page { margin: 1cm; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h1 class="title">${escapeHtml(docTitle)}</h1>
          <p class="subtitle">${escapeHtml(t('wms.stock_requests.print_doc_number'))}: ${escapeHtml(req.request_number)}</p>
          <p class="subtitle">${escapeHtml(dateStr)}</p>
        </div>

        <table class="info-table">
          <tr>
            <td class="label">${escapeHtml(t('common.label.status'))}</td>
            <td>: <strong>${escapeHtml(getFilterLabel(req.status))}</strong></td>
            <td class="label">${escapeHtml(t('wms.stock_requests.th_requester'))}</td>
            <td>: ${escapeHtml(req.requester_name)}</td>
          </tr>
          <tr>
            <td class="label">${escapeHtml(t('common.label.from_location'))}</td>
            <td>: ${escapeHtml(req.from_location_code)}</td>
            <td class="label">${escapeHtml(t('common.label.to_location'))}</td>
            <td>: ${escapeHtml(req.to_location_code)}</td>
          </tr>
        </table>

        <table class="item-table">
          <thead>
            <tr>
              <th style="width: 50px; text-align: center;">No</th>
              <th style="width: 150px;">${escapeHtml(t('common.label.sku'))}</th>
              <th>${escapeHtml(t('common.label.product_name'))}</th>
              <th style="width: 100px; text-align: right;">${escapeHtml(t('common.label.quantity'))}</th>
            </tr>
          </thead>
          <tbody>
            ${itemsHtml}
          </tbody>
        </table>

        ${notesHtml}

        <div class="signature-section">
          <div class="signature-box">
            <p>${escapeHtml(t('wms.stock_requests.print_created_by'))}</p>
            <div class="signature-line"></div>
            <p>(${escapeHtml(req.requester_name)})</p>
          </div>
          <div class="signature-box">
            <p>${escapeHtml(t('wms.stock_requests.print_approved_by'))}</p>
            <div class="signature-line"></div>
            <p>(...................................)</p>
          </div>
          <div class="signature-box">
            <p>${escapeHtml(t('wms.stock_requests.print_received_by'))}</p>
            <div class="signature-line"></div>
            <p>(...................................)</p>
          </div>
        </div>
      </body>
    </html>
  `
  printWindow.document.write(html)
  printWindow.document.close()

  setTimeout(() => {
    printWindow.focus()
    printWindow.print()
  }, 250)
}
</script>

<template>
  <PageContainer mode="viewport">
    <SurfaceCard variant="table" fill-height toolbar-class="space-y-3" body-class="flex flex-col flex-1 min-h-0">
      <template #toolbar>
        <!-- Filters -->
        <div class="flex items-center gap-2 overflow-x-auto custom-scrollbar">
          <BaseButton
            v-for="filter in ['ALL', 'PENDING', 'APPROVED', 'SHIPPED', 'COMPLETED', 'REJECTED']"
            :key="filter"
            size="sm"
            shape="pill"
            :variant="currentFilter === filter ? 'solid' : 'outline'"
            :tone="currentFilter === filter ? 'primary' : 'neutral'"
            @click="((currentFilter = filter), loadRequests())"
          >
            {{ getFilterLabel(filter) }}
          </BaseButton>

          <div class="flex-1 min-w-[1rem]"></div>

          <BaseIconButton
            size="sm"
            variant="outline"
            tone="neutral"
            icon="fa-solid fa-rotate"
            :loading="isLoading"
            :aria-label="t('wms.stock_requests.btn_reload')"
            :title="t('wms.stock_requests.btn_reload')"
            @click="loadRequests()"
          />

          <BaseButton
            size="sm"
            variant="soft"
            tone="primary"
            icon="fa-solid fa-plus"
            @click="isModalOpen = true"
          >
            <span class="hidden sm:inline">{{ t('wms.stock_requests.btn_new_request') }}</span>
          </BaseButton>
        </div>

        <!-- Inline Lifecycle Hint -->
        <div
          data-testid="stock-request-lifecycle-hint"
          class="rounded-lg border border-border/70 bg-surface/70 px-3 py-1.5 text-xs text-muted flex items-center gap-2"
        >
          <font-awesome-icon icon="fa-solid fa-info-circle" class="text-primary shrink-0" aria-hidden="true" />
          <span class="flex-1">{{ t('wms.stock_requests.lifecycle_hint') }}</span>
          <ContextualHelpTip metric-id="stock_request_lifecycle" placement="left" />
        </div>
      </template>

    <!-- FLOATING ACTION BAR -->
    <Teleport to="body">
      <transition name="slide-up">
        <div
          v-if="selectedIds.length > 0"
          class="fixed bottom-6 left-1/2 -translate-x-1/2 w-[98%] md:w-[85%] max-w-5xl bg-surface/95 border border-border backdrop-blur-xl p-3 rounded-2xl shadow-2xl z-[200] flex flex-col gap-3 ring-1 ring-black/5"
        >
          <!-- ROW: ACTIONS -->
          <div class="flex flex-col md:flex-row items-center justify-between gap-3 w-full">
            <!-- Kontrol Seleksi -->
            <div class="flex items-center justify-between md:justify-start w-full md:w-auto gap-2 shrink-0">
              <BaseButton
                size="sm"
                variant="soft"
                tone="primary"
                icon="fa-solid fa-check-double"
                :title="t('wms.stock_requests.select_all')"
                class="flex-1 md:flex-none"
                @click="isAllSelected = true"
              >
                <span class="hidden sm:inline">{{ t('wms.stock_requests.select_all') }}</span>
              </BaseButton>

              <BaseButton
                size="sm"
                variant="outline"
                tone="neutral"
                icon="fa-solid fa-xmark"
                :title="t('wms.stock_requests.reset_selection')"
                class="flex-1 md:flex-none"
                @click="isAllSelected = false"
              >
                <span class="hidden sm:inline">{{ t('wms.stock_requests.reset_selection') }}</span>
              </BaseButton>
            </div>

            <!--Info (Jika ada yang dipilih) -->
            <div class="flex items-center justify-center gap-3 px-2 w-full md:w-auto">
              <div class="flex flex-col items-center leading-none min-w-[50px]">
                <span class="font-black text-lg text-text">{{ selectedIds.length }}</span>
                <span class="text-[9px] font-bold text-text/50 uppercase tracking-wider">{{
                  t('common.label.selected')
                }}</span>
              </div>
            </div>

            <!-- Tombol Eksekusi -->
            <div class="flex items-center gap-2 w-full md:w-auto shrink-0 mt-2 md:mt-0">
              <BaseButton
                size="sm"
                variant="soft"
                tone="danger"
                icon="fa-solid fa-xmark"
                :disabled="isLoading"
                class="flex-1 sm:flex-none"
                @click="handleBulkAction('REJECT')"
              >
                {{ t('wms.stock_requests.action_reject') }}
              </BaseButton>
              <BaseButton
                size="sm"
                variant="solid"
                tone="primary"
                icon="fa-solid fa-check"
                :disabled="isLoading"
                class="flex-1 sm:flex-none"
                @click="handleBulkAction('APPROVE')"
              >
                {{ t('wms.stock_requests.action_approve') }}
              </BaseButton>
            </div>
          </div>
        </div>
      </transition>
    </Teleport>

    <!-- Table -->
    <div class="flex-1 min-h-[260px] overflow-auto custom-scrollbar relative bg-surface">
      <table class="w-full text-left border-collapse">
        <thead class="bg-surface border-b border-border sticky top-0 z-10">
          <tr>
            <th class="p-3 w-10 text-center">
              <input
                type="checkbox"
                v-model="isAllSelected"
                class="rounded border-border text-primary focus:ring-primary cursor-pointer w-4 h-4"
              />
            </th>
            <th class="p-3 text-[11px] font-bold text-muted uppercase tracking-wider">{{ t('wms.stock_requests.th_req_no') }}</th>
            <th class="p-3 text-[11px] font-bold text-muted uppercase tracking-wider">{{ t('common.label.date') }}</th>
            <th class="p-3 text-[11px] font-bold text-muted uppercase tracking-wider">{{ t('wms.stock_requests.th_route') }}</th>
            <th class="p-3 text-[11px] font-bold text-muted uppercase tracking-wider">{{ t('wms.stock_requests.th_requester') }}</th>
            <th class="p-3 text-[11px] font-bold text-muted uppercase tracking-wider">{{ t('common.label.status') }}</th>
            <th class="p-3 text-[11px] font-bold text-muted uppercase tracking-wider text-center">
              {{ t('common.label.action') }}
            </th>
          </tr>
        </thead>
        <tbody class="divide-y divide-border/50 bg-surface">
          <tr v-if="isLoading">
            <td colspan="7" class="p-8 text-center text-text/50">
              <font-awesome-icon icon="fa-solid fa-spinner" class="animate-spin text-2xl mb-2" />
              <p>{{ t('common.status.loading') }}</p>
            </td>
          </tr>
          <tr v-else-if="filteredRequests.length === 0">
            <td colspan="7" class="p-8 text-center text-text/50 italic">{{ t('wms.stock_requests.empty') }}</td>
          </tr>
          <template v-for="req in filteredRequests" :key="req.id">
            <tr class="hover:bg-secondary/5 transition-colors group">
              <td class="p-3 text-center">
                <input
                  v-if="canSelectRequest(req)"
                  type="checkbox"
                  :value="req.id"
                  v-model="selectedIds"
                  class="rounded border-secondary/30 text-primary focus:ring-primary cursor-pointer w-4 h-4"
                />
                <span
                  v-else-if="req.status === 'PENDING'"
                  :title="t('wms.stock_requests.cannot_process')"
                  class="text-text/30"
                >
                  <font-awesome-icon icon="fa-solid fa-ban" class="text-[10px]" />
                </span>
              </td>
              <td class="p-3">
                <button
                  type="button"
                  :aria-expanded="expandedRows.includes(req.id)"
                  @click="toggleRow(req.id)"
                  class="text-primary-ink font-bold hover:underline flex items-center gap-2 rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                >
                  <font-awesome-icon
                    :icon="expandedRows.includes(req.id) ? 'fa-solid fa-chevron-down' : 'fa-solid fa-chevron-right'"
                    class="text-xs"
                  />
                  {{ req.request_number }}
                  <span
                    v-if="req.type"
                    class="ml-2 px-1.5 py-0.5 rounded text-[9px] font-bold border"
                    :class="
                      req.type === 'STOCK_OPNAME'
                        ? 'bg-primary/20 text-primary border-primary/30'
                        : 'bg-secondary/30 text-text/60 border-secondary/40'
                    "
                  >
                    {{ req.type === 'STOCK_OPNAME' ? 'OPNAME' : 'TRANSFER' }}
                  </span>
                </button>
              </td>
              <td class="p-3 text-sm">{{ d(req.created_at) }}</td>
              <td class="p-3 text-sm">
                <div class="font-bold">
                  <template v-if="req.type === 'STOCK_OPNAME'">
                    {{ req.to_location_code }}
                  </template>
                  <template v-else>
                    {{ req.from_location_code }}
                    <font-awesome-icon icon="fa-solid fa-arrow-right" class="text-text/40 text-xs mx-1" />
                    {{ req.to_location_code }}
                  </template>
                </div>
              </td>
              <td class="p-3 text-sm">{{ req.requester_name }}</td>
              <td class="p-3">
                <span
                  :class="['px-2.5 py-1 rounded-full text-[10px] font-bold border', getStatusBadgeClass(req.status)]"
                >
                  {{ req.status }}
                </span>
              </td>
              <td class="p-3 flex justify-center gap-2">
                <template v-if="req.status === 'PENDING'">
                  <BaseIconButton
                    size="xs"
                    variant="solid"
                    tone="primary"
                    icon="fa-solid fa-check"
                    :aria-label="t('wms.stock_requests.action_approve')"
                    :title="t('wms.stock_requests.action_approve')"
                    @click="handleApprove(req.id)"
                  />
                  <BaseIconButton
                    size="xs"
                    variant="solid"
                    tone="danger"
                    icon="fa-solid fa-xmark"
                    :aria-label="t('wms.stock_requests.action_reject')"
                    :title="t('wms.stock_requests.action_reject')"
                    @click="handleReject(req.id)"
                  />
                </template>
                <template v-if="req.status === 'APPROVED'">
                  <BaseButton
                    size="xs"
                    variant="solid"
                    tone="accent"
                    icon="fa-solid fa-truck"
                    :title="t('wms.stock_requests.action_send')"
                    @click="handleDispatch(req.id)"
                  >
                    {{ t('wms.stock_requests.action_send') }}
                  </BaseButton>
                </template>
                <template v-if="req.status === 'SHIPPED'">
                  <BaseButton
                    size="xs"
                    variant="solid"
                    tone="success"
                    icon="fa-solid fa-box-open"
                    :title="t('wms.stock_requests.action_receive')"
                    @click="openReceiveForm(req)"
                  >
                    {{ t('wms.stock_requests.action_receive') }}
                  </BaseButton>
                </template>
              </td>
            </tr>
            <!-- Expanded Items Row -->
            <tr v-if="expandedRows.includes(req.id)" class="bg-secondary/15 border-t-0">
              <td colspan="7" class="p-4">
                <div class="bg-surface rounded-lg border border-border/80 p-4">
                  <div class="flex justify-between items-center mb-2">
                    <p class="text-sm font-bold">
                      {{ t('wms.stock_requests.item_list') }}
                      <span class="text-text/60 font-normal">({{ t('common.label.notes') }}: {{ req.notes || '-' }})</span>
                    </p>
                    <BaseButton
                      size="xs"
                      variant="soft"
                      tone="primary"
                      icon="fa-solid fa-print"
                      :title="t('wms.stock_requests.action_print')"
                      @click="printRequest(req)"
                    >
                      {{ t('wms.stock_requests.action_print') }}
                    </BaseButton>
                  </div>
                  <table class="w-full text-left text-sm border-collapse">
                    <thead>
                      <tr class="border-b border-secondary/20 text-text/60">
                        <th class="py-1">{{ t('common.label.sku') }}</th>
                        <th class="py-1">{{ t('common.label.product_name') }}</th>
                        <th class="py-1 text-right">
                          {{
                            req.type === 'STOCK_OPNAME'
                              ? t('wms.stock_requests.col_recorded')
                              : t('wms.stock_requests.col_requested')
                          }}
                        </th>
                        <th class="py-1 text-right">
                          {{
                            req.type === 'STOCK_OPNAME'
                              ? t('wms.stock_requests.col_physical')
                              : t('wms.stock_requests.col_received')
                          }}
                        </th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-secondary/10">
                      <tr v-for="item in req.items" :key="item.id">
                        <td class="py-2 font-mono text-xs">{{ item.sku }}</td>
                        <td class="py-2">{{ item.product_name }}</td>
                        <td class="py-2 text-right font-bold">{{ item.quantity }}</td>
                        <td class="py-2 text-right">
                          <input
                            v-if="req.status === 'SHIPPED'"
                            type="number"
                            min="0"
                            :max="item.quantity"
                            v-model="item.input_received"
                            class="w-20 p-1 text-right bg-surface border border-border rounded focus:ring-1 focus:ring-primary outline-none"
                          />
                          <span v-else class="text-text/60">{{ item.received_quantity }}</span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <div v-if="req.status === 'SHIPPED'" class="mt-4 flex justify-end">
                    <BaseButton
                      size="sm"
                      variant="solid"
                      tone="success"
                      icon="fa-solid fa-check-double"
                      @click="handleComplete(req.id, req.items)"
                    >
                      {{ t('wms.stock_requests.action_receive') }}
                    </BaseButton>
                  </div>
                </div>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>

      <!-- Pagination -->
      <template #footer>
        <BasePagination
          :pagination="paginationState"
          :limit-options="[15, 30, 50, 100]"
          :docked="true"
          @changePage="handlePageChange"
          @update:limit="handleLimitChange"
        />
      </template>
    </SurfaceCard>

    <!-- Modal Form -->
    <StockRequestModal :is-open="isModalOpen" @close="isModalOpen = false" @request-created="loadRequests" />
  </PageContainer>
</template>
