<template>
  <div class="investigation-page p-6 bg-background min-h-screen text-text">
    <div class="w-full mx-auto">
      <!-- Header -->

      <!-- Filter Card -->
      <div class="bg-secondary/35 rounded-xl shadow-sm border border-secondary/20 p-5 mb-6">
        <h2 class="text-lg font-semibold text-text mb-4 border-b border-secondary/20 pb-2">{{ t('wms.investigation.filter_title') }}</h2>

        <form
          @submit.prevent="fetchData"
          class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4"
        >
          <!-- Start Date -->
          <div>
            <label class="block text-sm font-medium text-text/80 mb-1">{{ t('wms.investigation.start_date') }}</label>
            <input
              type="date"
              v-model="filters.startDate"
              class="w-full px-3 py-2 bg-background border border-secondary/30 text-text rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
            />
          </div>

          <!-- End Date -->
          <div>
            <label class="block text-sm font-medium text-text/80 mb-1">{{ t('wms.investigation.end_date') }}</label>
            <input
              type="date"
              v-model="filters.endDate"
              class="w-full px-3 py-2 bg-background border border-secondary/30 text-text rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
            />
          </div>

          <!-- Movement Type -->
          <div class="z-50">
            <label class="block text-sm font-medium text-text/80 mb-1">{{ t('wms.investigation.type_label') }}</label>
            <TriStateSelect
              v-model="filters.movementType"
              :options="movementTypeOptions"
              :placeholder="t('wms.investigation.type_placeholder')"
              label="label"
              track-by="id"
              class="w-full"
              :class="[
                filters.movementType?.include?.length > 0 || filters.movementType?.exclude?.length > 0
                  ? 'bg-accent/5 border-accent text-accent'
                  : 'bg-background border-secondary/30 text-text/60 hover:text-text'
              ]"
            />
          </div>

          <!-- Include Notes -->
          <div>
            <label class="flex items-center gap-1.5 text-sm font-medium text-text/80 mb-1">
              <span>{{ t('wms.investigation.search_query') }}</span>
              <ContextualHelpTip metric-id="investigation_notes_regex" />
            </label>
            <input
              type="text"
              v-model="filters.includeNotes"
              :placeholder="t('wms.investigation.ref_placeholder')"
              class="w-full px-3 py-2 bg-background border border-secondary/30 text-text rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
            />
            <div class="mt-2 flex flex-wrap gap-2">
              <span class="text-xs text-text/60 mt-0.5">{{ t('wms.investigation.preset_label') }}</span>
              <button
                type="button"
                @click="filters.includeNotes = 'Sale Ref'"
                class="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded hover:bg-primary/20"
              >
                Sale Ref
              </button>

              <button
                type="button"
                @click="filters.includeNotes = 'Opname'"
                class="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded hover:bg-primary/20"
              >
                Opname
              </button>
            </div>
            <p class="text-xs text-text/50 mt-1">
              {{ t('wms.investigation.regex_hint_prefix') }}
              <code class="bg-secondary/50 px-1 rounded">Sale.*Item</code>)
            </p>
          </div>

          <!-- Exclude Notes -->
          <div>
            <label class="block text-sm font-medium text-text/80 mb-1">{{ t('wms.investigation.search_query') }} {{ t('wms.investigation.exclude_suffix') }}</label>
            <input
              type="text"
              v-model="filters.excludeNotes"
              :placeholder="t('wms.investigation.search_placeholder')"
              class="w-full px-3 py-2 bg-background border border-secondary/30 text-text rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
            />
            <div class="mt-2 flex flex-wrap gap-2">
              <span class="text-xs text-text/60 mt-0.5">{{ t('wms.investigation.preset_label') }}</span>
              <button
                type="button"
                @click="filters.excludeNotes = 'Cancelled'"
                class="text-xs bg-accent/10 text-accent px-2 py-0.5 rounded hover:bg-accent/20"
              >
                Cancelled
              </button>
              <button
                type="button"
                @click="filters.excludeNotes = 'Void'"
                class="text-xs bg-accent/10 text-accent px-2 py-0.5 rounded hover:bg-accent/20"
              >
                Void
              </button>
            </div>
          </div>

          <!-- Kode Lokasi -->
          <div>
            <label class="block text-sm font-medium text-text/80 mb-1">{{ t('wms.investigation.source_loc') }}</label>
            <select
              v-model="filters.location"
              class="w-full px-3 py-2 bg-background border border-secondary/30 text-text rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
            >
              <option value="">{{ t('common.label.all_locations') }}</option>
              <option v-for="loc in locationOptions" :key="loc.id" :value="loc.code">
                {{ loc.code }} {{ loc.name ? '- ' + loc.name : '' }}
              </option>
            </select>
          </div>

          <!-- Barang -->
          <div>
            <label class="block text-sm font-medium text-text/80 mb-1">{{ t('wms.investigation.sku_label') }}</label>
            <input
              type="text"
              v-model="filters.productName"
              :placeholder="t('wms.investigation.sku_placeholder')"
              class="w-full px-3 py-2 bg-background border border-secondary/30 text-text rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
            />
          </div>

          <!-- User -->
          <div>
            <label class="block text-sm font-medium text-text/80 mb-1">{{ t('wms.investigation.user_label') }}</label>
            <input
              type="text"
              v-model="filters.username"
              :placeholder="t('wms.investigation.user_placeholder')"
              class="w-full px-3 py-2 bg-background border border-secondary/30 text-text rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
            />
          </div>

          <!-- PL Source -->
          <div class="z-40">
            <label class="block text-sm font-medium text-text/80 mb-1">{{ t('wms.investigation.order_source') }}</label>
            <TriStateSelect
              v-model="filters.plSource"
              :options="[
                { id: 'Tokopedia', label: 'Tokopedia' },
                { id: 'Shopee', label: 'Shopee' },
                { id: 'Offline', label: 'Offline' }
              ]"
              :placeholder="t('wms.investigation.order_source_placeholder')"
              label="label"
              track-by="id"
              class="w-full"
              :class="[
                filters.plSource?.include?.length > 0 || filters.plSource?.exclude?.length > 0
                  ? 'bg-accent/5 border-accent text-accent'
                  : 'bg-background border-secondary/30 text-text/60 hover:text-text'
              ]"
            />
          </div>

          <!-- PL Status -->
          <div class="z-30">
            <label class="block text-sm font-medium text-text/80 mb-1">{{ t('wms.investigation.order_status') }}</label>
            <TriStateSelect
              v-model="filters.plStatus"
              :options="[
                { id: 'PENDING', label: 'PENDING' },
                { id: 'VALIDATED', label: 'VALIDATED' },
                { id: 'COMPLETED', label: 'COMPLETED' },
                { id: 'CANCELLED', label: 'CANCELLED' }
              ]"
              :placeholder="t('wms.investigation.order_status_placeholder')"
              label="label"
              track-by="id"
              class="w-full"
              :class="[
                filters.plStatus?.include?.length > 0 || filters.plStatus?.exclude?.length > 0
                  ? 'bg-accent/5 border-accent text-accent'
                  : 'bg-background border-secondary/30 text-text/60 hover:text-text'
              ]"
            />
          </div>

          <!-- PL Marketplace Status -->
          <div>
            <label class="block text-sm font-medium text-text/80 mb-1">{{ t('wms.investigation.marketplace_status') }}</label>
            <input
              type="text"
              v-model="filters.plMarketplaceStatus"
              :placeholder="t('wms.investigation.marketplace_placeholder')"
              class="w-full px-3 py-2 bg-background border border-secondary/30 text-text rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
            />
          </div>

          <!-- PL Customer -->
          <div>
            <label class="block text-sm font-medium text-text/80 mb-1">{{ t('wms.investigation.buyer_name') }}</label>
            <input
              type="text"
              v-model="filters.plCustomer"
              :placeholder="t('wms.investigation.buyer_placeholder')"
              class="w-full px-3 py-2 bg-background border border-secondary/30 text-text rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
            />
          </div>

          <!-- Revert Status -->
          <div class="z-20">
            <label class="block text-sm font-medium text-text/80 mb-1">{{ t('wms.investigation.revert_status') }}</label>
            <TriStateSelect
              v-model="filters.revertStatus"
              :options="revertStatusOptions"
              :placeholder="t('wms.investigation.revert_status')"
              label="label"
              track-by="id"
              class="w-full"
              :class="[
                filters.revertStatus?.include?.length > 0 || filters.revertStatus?.exclude?.length > 0
                  ? 'bg-accent/5 border-accent text-accent'
                  : 'bg-background border-secondary/30 text-text/60 hover:text-text'
              ]"
            />
          </div>

          <!-- Total Transaksi (Occurrences) -->
          <div>
            <label class="block text-sm font-medium text-text/80 mb-1">{{ t('wms.investigation.trx_count_range') }}</label>
            <div class="flex space-x-2">
              <input
                type="number"
                v-model="filters.minOccurrences"
                :placeholder="t('common.label.min')"
                min="1"
                class="w-1/2 px-3 py-2 bg-background border border-secondary/30 text-text rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
              />
              <input
                type="number"
                v-model="filters.maxOccurrences"
                :placeholder="t('common.label.max')"
                min="1"
                class="w-1/2 px-3 py-2 bg-background border border-secondary/30 text-text rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
              />
            </div>
          </div>

          <!-- Total SKU -->
          <div>
            <label class="block text-sm font-medium text-text/80 mb-1">Total SKU</label>
            <div class="flex space-x-2">
              <input
                type="number"
                v-model="filters.minSku"
                :placeholder="t('common.label.min')"
                min="1"
                class="w-1/2 px-3 py-2 bg-background border border-secondary/30 text-text rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
              />
              <input
                type="number"
                v-model="filters.maxSku"
                :placeholder="t('common.label.max')"
                min="1"
                class="w-1/2 px-3 py-2 bg-background border border-secondary/30 text-text rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
              />
            </div>
          </div>

          <!-- Sort By -->
          <div class="col-span-1 md:col-span-2 lg:col-span-2">
            <SegmentedControl
              :label="t('wms.investigation.sort_by')"
              v-model="filters.sortBy"
              :options="sortByOptions"
            />
          </div>

          <!-- Sort Direction -->
          <div class="col-span-1">
            <SegmentedControl
              :label="t('wms.investigation.sort_direction')"
              v-model="filters.sortDirection"
              :options="sortDirectionOptions"
            />
          </div>

          <!-- Exact Quantity Toggle -->
          <div class="flex items-center mt-6">
            <input
              type="checkbox"
              id="exactQtyCheck"
              v-model="filters.exactQuantity"
              class="w-4 h-4 text-primary bg-background border-secondary/30 rounded focus:ring-primary focus:ring-2"
            />
            <label for="exactQtyCheck" class="ml-2 text-sm font-medium text-text/80">
              {{ t('wms.investigation.exact_qty_label') }}
            </label>
          </div>

          <!-- Max Time Gap -->
          <div class="mt-4">
            <label class="block text-sm font-medium text-text/80 mb-1">{{
              t('wms.investigation.max_time_gap_label')
            }}</label>
            <input
              type="number"
              v-model="filters.maxTimeGap"
              :placeholder="t('wms.investigation.max_time_gap_placeholder')"
              min="1"
              class="w-full md:w-1/2 px-3 py-2 bg-background border border-secondary/30 text-text rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
            />
            <p class="text-xs text-text/50 mt-1">
              {{ t('wms.investigation.max_time_gap_hint') }}
            </p>
          </div>

          <!-- Buttons -->
          <div class="col-span-full flex justify-end space-x-3 mt-2 border-t border-secondary/20 pt-4">
            <button
              type="button"
              @click="exportToCSV"
              :disabled="loading || results.length === 0"
              class="px-4 py-2 border border-secondary/50 text-text rounded-lg hover:bg-secondary/20 transition-colors flex items-center disabled:opacity-50"
            >
              <font-awesome-icon icon="fa-solid fa-file-csv" class="mr-2" />
              {{ t('wms.investigation.btn_export') }}
            </button>
            <button
              type="button"
              @click="resetFilters"
              class="px-4 py-2 border border-secondary/50 text-text rounded-lg hover:bg-secondary/20 transition-colors"
            >
              {{ t('common.action.reset_filter') }}
            </button>
            <button
              type="submit"
              class="px-4 py-2 bg-primary text-on-primary rounded-lg hover:bg-primary/90 transition-colors flex items-center"
              :disabled="loading"
            >
              <font-awesome-icon v-if="loading" icon="fa-solid fa-spinner" class="animate-spin -ml-1 mr-2 h-4 w-4" />
              {{ t('wms.investigation.btn_search') }}
            </button>
          </div>
        </form>
      </div>

      <!-- Results Data -->
      <div class="bg-secondary/50 rounded-xl shadow-sm border border-secondary/20 overflow-hidden">
        <div class="p-5 border-b border-secondary/20 flex justify-between items-center bg-primary/10">
          <h2 class="text-lg font-semibold text-text">{{ t('wms.investigation.results_title') }}</h2>
          <span class="text-sm text-text/70">
            {{ t('wms.investigation.found_groups', { count: totalGroups || 0 }) }}
          </span>
        </div>

        <div v-if="loading" class="p-10 text-center text-text/50">
          <font-awesome-icon icon="fa-solid fa-spinner" class="animate-spin text-primary text-2xl mb-2" />
          <p>{{ t('common.status.loading') }}</p>
        </div>

        <div v-else-if="results.length === 0" class="p-10 text-center text-text/50">
          <font-awesome-icon icon="fa-solid fa-search" class="mx-auto h-10 w-10 text-text/30 mb-3" />
          <p>{{ t('wms.investigation.no_results') }}</p>
        </div>

        <div v-else class="overflow-x-auto">
          <div v-for="(group, idx) in results" :key="idx" class="border-b border-secondary/20 last:border-b-0">
            <div
              @click="toggleGroup(idx)"
              class="p-4 flex flex-col sm:flex-row sm:items-center justify-between cursor-pointer hover:bg-accent/10 transition-colors"
              :class="{ 'bg-accent/10': openGroups.includes(idx) }"
            >
              <div class="flex-1">
                <h3 class="font-medium text-text mt-2 break-words">{{ group.baseNote }}</h3>
                <div class="text-sm text-text/60 mt-1 flex flex-wrap gap-3">
                  <span><strong>{{ t('wms.investigation.total_qty_movement') }}:</strong> {{ group.totalQuantity }}</span>
                  <span class="text-text/40"> | </span>
                  <span><strong>{{ t('wms.investigation.total_transactions') }}:</strong> {{ group.occurrences }}</span>
                  <span class="text-text/40"> | </span>
                  <span><strong>Total SKU:</strong> {{ group.uniqueItemsCount }}</span>
                </div>
              </div>

              <div class="text-xs flex space-x-2">
                <span
                  class="px-2 py-1 bg-background rounded border border-secondary/30 text-text/80 text-sm font-medium"
                >
                  {{ group.movementType }}
                </span>
              </div>

              <div
                class="mt-3 sm:mt-0 ml-0 sm:ml-4 flex items-center justify-center h-8 w-8 rounded-full bg-background shadow-sm border border-secondary/30"
              >
                <font-awesome-icon
                  icon="fa-solid fa-chevron-down"
                  class="text-text/60 transform transition-transform"
                  :class="{ 'rotate-180': openGroups.includes(idx) }"
                />
              </div>
            </div>

            <div
              v-show="openGroups.includes(idx)"
              class="bg-secondary/10 p-4 border-t border-secondary/20 inset-shadow"
            >


              <h4 class="font-semibold text-text text-sm mb-3 border-b border-secondary/20 pb-2">
                {{ t('wms.investigation.history_title') }}
              </h4>
              <table class="min-w-full divide-y divide-secondary/20 text-sm">
                <thead>
                  <tr
                    class="text-left bg-primary/5 border-b border-secondary text-xs font-medium text-text/60 uppercase tracking-wider"
                  >
                    <th class="px-4 py-2">{{ t('wms.investigation.col_executed_at') }}</th>
                    <th class="px-4 py-2">{{ t('common.label.location') }}</th>
                    <th class="px-4 py-2">{{ t('common.label.qty') }}</th>
                    <th class="px-4 py-2">{{ t('common.label.user') }}</th>
                    <th class="px-4 py-2 text-right">{{ t('wms.investigation.col_trx_id') }}</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-secondary/10 bg-background rounded-lg">
                  <template v-for="skuGroup in groupTransactionsBySku(group.transactions)" :key="skuGroup.sku">
                    <!-- SKU Group Header -->
                    <tr class="bg-secondary/10 border-y border-secondary">
                      <td colspan="5" class="px-4 py-2">
                        <div class="flex items-center justify-between">
                          <div>
                            <font-awesome-icon icon="fa-solid fa-layer-group" class="mr-2 text-text/40" />
                            <span class="font-semibold text-text">{{ skuGroup.sku }}</span>
                            <span class="text-xs text-text/60 ml-2">{{ skuGroup.productName }}</span>
                          </div>
                          <!-- Root Cause Flag -->
                          <div
                            v-if="skuGroup.issueFlag === 'WORKER_DOUBLE'"
                            class="px-2 py-0.5 text-[10px] font-bold rounded bg-danger/10 text-danger border border-danger/20 flex items-center"
                            :title="t('wms.investigation.root_cause_worker')"
                          >
                            <font-awesome-icon icon="fa-solid fa-triangle-exclamation" class="mr-1.5" />
                            WORKER DOUBLE EXECUTION
                          </div>
                          <div
                            v-else-if="skuGroup.issueFlag === 'CART_BUG'"
                            class="px-2 py-0.5 text-[10px] font-bold rounded bg-warning/10 text-warning border border-warning/20 flex items-center"
                            :title="t('wms.investigation.root_cause_basket')"
                          >
                            <font-awesome-icon icon="fa-solid fa-cart-arrow-down" class="mr-1.5" />
                            CART / WEBHOOK BUG
                          </div>
                        </div>
                      </td>
                    </tr>
                    <!-- Transaction Rows -->
                    <template v-for="trx in skuGroup.records" :key="trx.id">
                      <tr
                        @click="toggleTrx(trx.id)"
                        class="hover:bg-secondary/20 text-text cursor-pointer transition-colors"
                      >
                        <td class="px-4 py-2 whitespace-nowrap pl-8">
                          <font-awesome-icon
                            icon="fa-solid fa-chevron-right"
                            class="mr-2 text-text/40 transition-transform inline-block"
                            :class="{ 'rotate-90': openTrx.includes(trx.id) }"
                          />
                          {{ formatDate(trx.createdAt) }}
                        </td>
                        <td class="px-4 py-2">
                          <div class="flex items-center text-text/80">
                            <span class="truncate w-16" :title="t('common.label.from_location')">{{ trx.fromLocationCode || '-' }}</span>
                            <font-awesome-icon
                              icon="fa-solid fa-arrow-right"
                              class="w-3 h-3 mx-1 text-text/40 flex-shrink-0"
                            />
                            <span class="truncate w-16" :title="t('common.label.to_location')">{{ trx.toLocationCode || '-' }}</span>
                          </div>
                        </td>
                        <td
                          class="px-4 py-2 whitespace-nowrap font-medium"
                          :class="trx.quantity < 0 ? 'text-accent' : 'text-success'"
                        >
                          {{ trx.quantity }}
                        </td>
                        <td class="px-4 py-2 whitespace-nowrap">
                          {{ trx.username || `ID: ${trx.userId}` }}
                        </td>
                        <td class="px-4 py-2 whitespace-nowrap font-mono text-text/40 text-right text-xs">
                          #{{ trx.id }}
                        </td>
                      </tr>

                      <!-- Collapsible Trx Details (Item ID & Notes) -->
                      <tr v-if="openTrx.includes(trx.id)">
                        <td colspan="5" class="p-0 border-t border-secondary/10 bg-secondary/20 inset-shadow">
                          <div class="px-8 py-3 text-sm flex items-start justify-between border-l-2 border-primary/30">
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1">

                              <div>
                                <span class="text-xs text-text/50 block mb-1">{{
                                  t('wms.investigation.original_system_notes')
                                }}</span>
                                <span
                                  class="text-text/80 italic text-xs block break-words border-l-2 border-secondary/30 pl-2"
                                >
                                  {{ trx.notes || '-' }}
                                </span>
                              </div>
                            </div>

                            <!-- Revert Action -->
                            <div class="ml-4 flex-shrink-0 self-center">
                              <button
                                @click="confirmRevert(trx)"
                                :disabled="isTrxReverted(trx)"
                                :class="[
                                  'px-3 py-1.5 rounded border text-xs font-semibold transition-colors flex items-center',
                                  isTrxReverted(trx)
                                    ? 'bg-secondary/20 text-text/40 border-secondary/20 cursor-not-allowed'
                                    : 'bg-accent/10 text-accent hover:bg-accent hover:text-on-accent border-accent/30'
                                ]"
                              >
                                <font-awesome-icon icon="fa-solid fa-rotate-left" class="mr-1.5" />
                                {{
                                  isTrxReverted(trx)
                                    ? t('wms.investigation.already_reverted')
                                    : t('wms.investigation.btn_revert')
                                }}
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    </template>
                  </template>
                </tbody>
              </table>
            </div>
          </div>

          <BasePagination
            v-if="paginationMeta.totalPages > 1"
            :pagination="paginationMeta"
            @changePage="changePage"
            @update:limit="changePageSize"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { cue } from '@/core/presentation/composables/useCue'
import { ref, computed, onMounted } from 'vue'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { investigationApi } from '../../infrastructure/investigation.api'
import { useToast } from '@/core/presentation/composables/useToast'
import BasePagination from '@/core/presentation/components/ui/BasePagination.vue'
import TriStateSelect from '@/core/presentation/components/ui/TriStateSelect.vue'
import SegmentedControl from '@/core/presentation/components/ui/SegmentedControl.vue'
import ContextualHelpTip from '@/core/presentation/components/ui/ContextualHelpTip.vue'
import { useMasterDataStore } from '@/modules/master_data/application/masterData.store'
import { useInvestigationFilters } from '@/modules/wms/presentation/composables/useInvestigationFilters'
import { useInvestigationLogic } from '@/modules/wms/presentation/composables/useInvestigationLogic'
import { stockApi } from '../../infrastructure/stock.api'

const { toast } = useToast()
const { t } = useI18n()
const locationOptions = ref([])
const movementTypeOptions = ref([])

const {
  filters,
  paginationMeta,
  results,
  loading,
  totalGroups,
  openGroups,
  openTrx,
  resetFilters,
  toggleGroup,
  toggleTrx,
  fetchData,
  changePage,
  changePageSize,
  downloadBlob
} = useInvestigationFilters()

// 2. Logic via Composable
const { formatDate, groupTransactionsBySku } = useInvestigationLogic()

const revertStatusOptions = computed(() => [{ id: 'REVERTED', label: t('wms.investigation.status_reverted') }])

const sortByOptions = computed(() => [
  { value: 'LATEST', label: t('common.label.time'), icon: 'fa-solid fa-clock' },
  { value: 'OCCURRENCES', label: t('wms.investigation.sort_transactions'), icon: 'fa-solid fa-list-ol' },
  { value: 'TOTAL_SKU', label: t('common.label.sku'), icon: 'fa-solid fa-boxes-stacked' },
  { value: 'TOTAL_QTY', label: t('common.label.qty'), icon: 'fa-solid fa-weight-hanging' }
])

const sortDirectionOptions = computed(() => [
  { value: 'DESC', label: t('wms.investigation.sort_desc'), icon: 'fa-solid fa-arrow-down-wide-short' },
  { value: 'ASC', label: t('wms.investigation.sort_asc'), icon: 'fa-solid fa-arrow-up-wide-short' }
])

const isTrxReverted = trx => Boolean(trx.notes && (trx.notes.includes('Reversal') || trx.notes.includes('[REVERTED]')))

const confirmRevert = async trx => {
  if (isTrxReverted(trx)) return

  const isConfirmed = await cue.confirm({
    title: `${t('wms.investigation.confirm_revert')}\n\n${t('wms.investigation.col_trx_id')}: #${trx.id}\n${t('common.label.sku')}: ${trx.sku}\n${t('common.label.qty')}: ${trx.quantity}`,
    variant: 'danger'
  })

  if (isConfirmed) {
    try {
      loading.value = true
      const res = await investigationApi.revertDuplicateTransaction(trx.id)
      toast(res?.message || t('common.status.success'), 'success')
      fetchData() // Refresh data
    } catch (error) {
      toast(error?.response?.data?.message || t('common.operation_failed'), 'error')
    } finally {
      loading.value = false
    }
  }
}

const exportToCSV = () => {
  if (results.value.length === 0) {
    toast(t('common.empty.no_data_export'), 'warning')
    return
  }

  const headers = [
    t('wms.investigation.col_invoice_group'),
    t('common.label.sku'),
    t('common.label.product_name'),
    t('wms.investigation.col_executed_at'),
    t('common.label.from_location'),
    t('common.label.to_location'),
    t('common.label.qty'),
    t('common.label.user'),
    t('wms.investigation.col_trx_id'),
    t('wms.investigation.original_system_notes')
  ]
  const rows = [headers]

  results.value.forEach(group => {
    group.transactions.forEach(trx => {
      rows.push(
        [
          group.baseNote,

          trx.sku,
          trx.productName,
          formatDate(trx.createdAt).replace(/,/g, ''),
          trx.fromLocationCode || '-',
          trx.toLocationCode || '-',
          trx.quantity,
          trx.username || `ID: ${trx.userId}`,
          trx.id,

          trx.notes
        ].map(field => `"${String(field || '').replace(/"/g, '""')}"`)
      )
    })
  })

  const csvContent = rows.map(e => e.join(',')).join('\n')
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  downloadBlob(blob, `investigasi_stok_${new Date().toISOString().slice(0, 10)}.csv`)
}

onMounted(async () => {
  try {
    const masterData = useMasterDataStore()
    const locs = await masterData.getLocations()
    // ensure locs is an array
    if (Array.isArray(locs)) {
      locationOptions.value = locs
    }
  } catch (error) {
    console.error('Failed to fetch locations', error)
  }

  try {
    const types = await stockApi.fetchMovementTypes()
    movementTypeOptions.value = types.map(t => ({ id: t, label: t }))
  } catch (e) {
    console.error('Failed to load movement types', e)
  }

  // Set default dates to last 30 days
  resetFilters()
})
</script>

<style scoped>
/* Scoped styles to keep things contained */
.inset-shadow {
  box-shadow: inset 0 2px 4px 0 rgba(0, 0, 0, 0.03);
}
</style>

