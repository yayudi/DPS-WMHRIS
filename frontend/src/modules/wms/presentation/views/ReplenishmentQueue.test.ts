import { mount, flushPromises, enableAutoUnmount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

enableAutoUnmount(afterEach)
import ReplenishmentQueue from '@/modules/wms/presentation/views/ReplenishmentQueue.vue'
import {
  buildGroupedPickList,
  calculateDeadlineSla,
  sortReplenishmentByColumn,
  sortReplenishmentItems,
  useReplenishment
} from '@/modules/wms/application/useReplenishment'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import { wmsApi } from '@/modules/wms/infrastructure/wms.api'
import { stockApi } from '@/modules/wms/infrastructure/stock.api'
import type {
  ReplenishmentQueueQuery,
  ReplenishmentQueueResponse,
  ReplenishmentSKUItem,
  WarehouseLocationOption
} from '@/modules/wms/domain/replenishment.entity'

const { mockToast } = vi.hoisted(() => ({
  mockToast: vi.fn()
}))

vi.mock('@/core/presentation/composables/useToast', () => ({
  useToast: () => ({
    toast: mockToast
  })
}))

vi.mock('@/core/presentation/composables/useFirebaseSync', () => ({
  useFirebaseSync: vi.fn()
}))

vi.mock('@/modules/wms/infrastructure/wms.api', () => ({
  wmsApi: {
    fetchReplenishmentQueue: vi.fn(),
    executeReplenishmentTransfer: vi.fn(),
    reconcileReplenishmentAnomalies: vi.fn()
  }
}))

vi.mock('@/modules/wms/infrastructure/stock.api', () => ({
  stockApi: {
    fetchAllLocations: vi.fn()
  }
}))

function buildSampleSKUItems(): ReplenishmentSKUItem[] {
  const now = Date.now()
  const dayMs = 24 * 60 * 60 * 1000
  const hourMs = 60 * 60 * 1000

  return [
    {
      key: '10::A12',
      product_id: 10,
      sku: 'SKU-READY-01',
      product_name: 'Pneumatic Control Valve Brass',
      target_warehouse: 'A12',
      total_held_qty: 15,
      display_available_qty: 2,
      deficit_qty: 13,
      total_storage_qty: 1000,
      status: 'ready',
      is_partial: false,
      affected_order_count: 2,
      earliest_created_at: new Date(now - 35 * dayMs).toISOString(),
      earliest_deadline: new Date(now - 34 * dayMs - hourMs).toISOString(), // Overdue 34 days -> "Terlewat 34h"
      affected_orders: [
        {
          transaction_id: 1,
          transaction_no: 'TRX-001',
          reference_type: 'SHOPEE',
          reference_id: 'INV/2026/001',
          qty: 10,
          status: 'HOLD_REPLENISHMENT',
          created_at: new Date(now - 35 * dayMs).toISOString(),
          deadline: new Date(now - 34 * dayMs - hourMs).toISOString()
        },
        {
          transaction_id: 2,
          transaction_no: 'TRX-002',
          reference_type: 'TOKOPEDIA',
          reference_id: 'INV/2026/002',
          qty: 5,
          status: 'HOLD_REPLENISHMENT',
          created_at: new Date(now - 5 * hourMs).toISOString(),
          deadline: new Date(now + 19 * hourMs).toISOString()
        }
      ],
      storage_sources: [
        {
          location_id: 201,
          location_code: 'DUTA - 4',
          building: 'DUTA',
          floor: 4,
          purpose: 'WAREHOUSE',
          available_quantity: 1000,
          primary_coordinate: 'R.UTAMA - B02 - T1'
        }
      ],
      display_targets: [
        {
          location_id: 101,
          location_code: 'A12-DSP',
          building: 'A12',
          floor: 1,
          purpose: 'DISPLAY',
          available_quantity: 2,
          primary_coordinate: 'R.DISPLAY - A1 - T1'
        }
      ]
    },
    {
      key: '20::B05',
      product_id: 20,
      sku: 'SKU-READY-02',
      product_name: 'Flexible Air Hose 10m',
      target_warehouse: 'B05',
      total_held_qty: 6,
      display_available_qty: 0,
      deficit_qty: 6,
      total_storage_qty: 40,
      status: 'ready',
      is_partial: false,
      affected_order_count: 1,
      earliest_created_at: new Date(now - 23 * hourMs).toISOString(),
      earliest_deadline: new Date(now + 45 * 60 * 1000).toISOString(), // 45 mins left -> "< 2j"
      affected_orders: [
        {
          transaction_id: 3,
          transaction_no: 'TRX-003',
          reference_type: 'LAZADA',
          reference_id: 'INV/2026/003',
          qty: 6,
          status: 'HOLD_REPLENISHMENT',
          created_at: new Date(now - 23 * hourMs).toISOString(),
          deadline: new Date(now + 45 * 60 * 1000).toISOString()
        }
      ],
      storage_sources: [
        {
          location_id: 201,
          location_code: 'DUTA - 4',
          building: 'DUTA',
          floor: 4,
          purpose: 'WAREHOUSE',
          available_quantity: 40,
          primary_coordinate: 'R.UTAMA - C01 - T2'
        }
      ],
      display_targets: [
        {
          location_id: 102,
          location_code: 'B05-DSP',
          building: 'B05',
          floor: 1,
          purpose: 'DISPLAY',
          available_quantity: 0
        }
      ]
    },
    {
      key: '30::A12',
      product_id: 30,
      sku: 'SKU-SHORT-ZERO',
      product_name: 'Empty Storage Solenoid',
      target_warehouse: 'A12',
      total_held_qty: 5,
      display_available_qty: 1,
      deficit_qty: 4,
      total_storage_qty: 0,
      status: 'shortage',
      is_partial: false,
      affected_order_count: 1,
      earliest_created_at: new Date(now - 10 * hourMs).toISOString(),
      earliest_deadline: new Date(now + 14 * hourMs).toISOString(),
      affected_orders: [
        {
          transaction_id: 4,
          transaction_no: 'TRX-004',
          reference_type: 'SHOPEE',
          reference_id: 'INV/2026/004',
          qty: 5,
          status: 'OUT_OF_STOCK',
          created_at: new Date(now - 10 * hourMs).toISOString(),
          deadline: new Date(now + 14 * hourMs).toISOString()
        }
      ],
      storage_sources: [],
      display_targets: []
    },
    {
      key: '40::A12',
      product_id: 40,
      sku: 'SKU-ANOMALY',
      product_name: 'Legacy Covered Item',
      target_warehouse: 'A12',
      total_held_qty: 3,
      display_available_qty: 8,
      deficit_qty: 0,
      total_storage_qty: 10,
      status: 'anomaly',
      is_partial: false,
      affected_order_count: 1,
      earliest_created_at: new Date(now - 2 * hourMs).toISOString(),
      earliest_deadline: new Date(now + 22 * hourMs).toISOString(),
      affected_orders: [
        {
          transaction_id: 5,
          transaction_no: 'TRX-005',
          reference_type: 'SHOPEE',
          reference_id: 'INV/2026/005',
          qty: 3,
          status: 'HOLD_REPLENISHMENT',
          created_at: new Date(now - 2 * hourMs).toISOString(),
          deadline: new Date(now + 22 * hourMs).toISOString()
        }
      ],
      storage_sources: [
        {
          location_id: 201,
          location_code: 'DUTA - 4',
          building: 'DUTA',
          floor: 4,
          purpose: 'WAREHOUSE',
          available_quantity: 10
        }
      ],
      display_targets: [
        {
          location_id: 101,
          location_code: 'A12-DSP',
          building: 'A12',
          floor: 1,
          purpose: 'DISPLAY',
          available_quantity: 8
        }
      ]
    },
    {
      key: '50::A12',
      product_id: 50,
      sku: 'SKU-BLOCKED',
      product_name: 'Display Ready But Blocked By Co-Item',
      target_warehouse: 'A12',
      total_held_qty: 2,
      display_available_qty: 400,
      deficit_qty: 0,
      total_storage_qty: 50,
      status: 'blocked',
      is_partial: false,
      is_blocked_only: true,
      blocked_order_count: 1,
      blocking_skus: ['SKU-READY-01'],
      blocking_sku_details: [
        {
          sku: 'SKU-READY-01',
          status: 'ready',
          deficit_qty: 13,
          total_storage_qty: 1000
        }
      ],
      affected_order_count: 1,
      earliest_created_at: new Date(now - 3 * hourMs).toISOString(),
      earliest_deadline: new Date(now + 18 * hourMs).toISOString(),
      affected_orders: [
        {
          transaction_id: 6,
          transaction_no: 'TRX-006',
          reference_type: 'SHOPEE',
          reference_id: 'INV/2026/006',
          qty: 2,
          status: 'HOLD_REPLENISHMENT',
          created_at: new Date(now - 3 * hourMs).toISOString(),
          deadline: new Date(now + 18 * hourMs).toISOString(),
          is_blocked_by_other_sku: true,
          blocking_skus: ['SKU-READY-01']
        }
      ],
      storage_sources: [
        {
          location_id: 201,
          location_code: 'DUTA - 4',
          building: 'DUTA',
          floor: 4,
          purpose: 'WAREHOUSE',
          available_quantity: 50
        }
      ],
      display_targets: [
        {
          location_id: 101,
          location_code: 'A12-DSP',
          building: 'A12',
          floor: 1,
          purpose: 'DISPLAY',
          available_quantity: 400
        }
      ]
    }
  ]
}

function buildQueueMockResponse(query?: ReplenishmentQueueQuery): ReplenishmentQueueResponse {
  const all = buildSampleSKUItems()
  const nonTabFiltered = all.filter(item => {
    if (query?.building && item.target_warehouse !== query.building) return false
    if (query?.source_floor) {
      const hasFloor = item.storage_sources.some(
        src => `${src.building}|${src.floor ?? ''}` === query.source_floor
      )
      if (!hasFloor) return false
    }
    if (query?.search) {
      const q = query.search.toLowerCase()
      const matches =
        item.sku.toLowerCase().includes(q) ||
        item.product_name.toLowerCase().includes(q) ||
        item.affected_orders.some(o => o.reference_id.toLowerCase().includes(q))
      if (!matches) return false
    }
    return true
  })

  const tab = query?.tab || 'ready'
  const items =
    tab === 'all' ? nonTabFiltered : nonTabFiltered.filter(item => item.status === tab)

  return {
    items,
    counts: {
      ready: nonTabFiltered.filter(i => i.status === 'ready').length,
      shortage: nonTabFiltered.filter(i => i.status === 'shortage').length,
      anomaly: nonTabFiltered.filter(i => i.status === 'anomaly').length,
      blocked: nonTabFiltered.filter(i => i.status === 'blocked').length,
      actionable_skus: nonTabFiltered.filter(i => i.status !== 'anomaly' && i.status !== 'blocked').length,
      actionable_orders: 4
    },
    target_buildings: ['A12', 'B05'],
    source_floors: [
      { key: 'DUTA|4', building: 'DUTA', floor: 4, label: 'DUTA - Lt. 4' }
    ]
  }
}

function mountReplenishment() {
  return mount(ReplenishmentQueue, {
    global: {
      stubs: {
        FontAwesomeIcon: true,
        Teleport: true
      }
    }
  })
}

describe('ReplenishmentQueue.vue (SKU-Centric Anti-Slop)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()

    const repl = useReplenishment()
    repl.activeTab.value = 'ready'
    repl.resetFilters()
    repl.closeTransferDrawer()

    vi.mocked(wmsApi.fetchReplenishmentQueue).mockImplementation(async query =>
      buildQueueMockResponse(query)
    )

    const sampleLocs: WarehouseLocationOption[] = [
      { id: 101, code: 'A12-DSP', building: 'A12', purpose: 'DISPLAY', is_fulfillment_source: true },
      { id: 102, code: 'B05-DSP', building: 'B05', purpose: 'DISPLAY', is_fulfillment_source: true },
      { id: 201, code: 'DUTA - 4', building: 'DUTA', floor: 4, purpose: 'WAREHOUSE', is_fulfillment_source: false }
    ]
    vi.mocked(stockApi.fetchAllLocations).mockResolvedValue(sampleLocs as never)
  })

  it('merender tabel SKU padat, tab fungsional + count, filter tanpa select native, serta bebas slop/card invoice', async () => {
    const wrapper = mountReplenishment()
    await flushPromises()

    // Anti-slop structural assertions
    expect(wrapper.find('select').exists()).toBe(false)
    expect(wrapper.find('table').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('Verifikasi & Release Order')
    expect(wrapper.text()).not.toContain('Total Pesanan Hold')
    expect(wrapper.text()).not.toContain('-0 pcs')

    // Functional tabs with counts
    expect(wrapper.get('[data-testid="tab-ready"]').text()).toContain('Siap Pindah')
    expect(wrapper.get('[data-testid="tab-ready"]').text()).toContain('2')
    expect(wrapper.get('[data-testid="tab-shortage"]').text()).toContain('Stok Kurang')
    expect(wrapper.get('[data-testid="tab-shortage"]').text()).toContain('1')
    expect(wrapper.get('[data-testid="tab-anomaly"]').text()).toContain('Anomali Alokasi')
    expect(wrapper.get('[data-testid="tab-blocked"]').text()).toContain('Tertahan SKU Lain')
    expect(wrapper.get('[data-testid="tab-blocked"]').text()).toContain('1')

    // High-density SKU row content + humanized SLA
    expect(wrapper.get('[data-testid="th-orders"]').text()).toBe('Order')
    expect(wrapper.get('[data-testid="th-nearest-sla"]').text()).toBe('SLA Terdekat')
    expect(wrapper.get('[data-testid="th-display-demand"]').text()).toBe('Display / Butuh')
    expect(wrapper.get('[data-testid="th-deficit-status"]').text()).toBe('Defisit')
    const readyRow = wrapper.get('[data-testid="sku-row-SKU-READY-01"]')
    expect(readyRow.text()).toContain('SKU-READY-01')
    expect(readyRow.text()).toContain('A12')
    expect(readyRow.get('[data-testid="expand-orders-SKU-READY-01"]').text()).toBe('2 Order')
    expect(readyRow.get('[data-testid="sla-badge-SKU-READY-01"]').text()).toBe('Terlewat 34h')
    expect(readyRow.text()).not.toContain('815j')
    const stockRatio = readyRow.get('[data-testid="stock-ratio-SKU-READY-01"]')
    expect(stockRatio.text().replace(/\s+/g, '')).toBe('2/15')
    expect(stockRatio.attributes('title')).toBe('Display 2 • Butuh 15')
    expect(readyRow.text()).toContain('Kurang 13 pcs')
    expect(readyRow.text()).toContain('DUTA - 4')
    expect(readyRow.text()).toContain('Pindah Stok')

    const urgentRow = wrapper.get('[data-testid="sku-row-SKU-READY-02"]')
    expect(urgentRow.text()).toContain('< 2j')

    // Preserved global badge contract for GlobalSidebar & OverviewDashboard
    const { onHoldCount } = useReplenishment()
    expect(onHoldCount.value).toBe(3)
  })

  it('memformat SLA manusiawi di calculateDeadlineSla', () => {
    const now = Date.now()
    const overdue34d = calculateDeadlineSla(new Date(now - (34 * 24 + 2) * 3600 * 1000).toISOString())
    expect(overdue34d.formattedText).toBe('Terlewat 34h')
    expect(overdue34d.level).toBe('CRITICAL')

    const underTwoHours = calculateDeadlineSla(new Date(now + 45 * 60 * 1000).toISOString())
    expect(underTwoHours.formattedText).toBe('< 2j')
    expect(underTwoHours.level).toBe('CRITICAL')
  })

  it('membuka expandable row daftar invoice saat jumlah order diklik', async () => {
    const wrapper = mountReplenishment()
    await flushPromises()

    expect(wrapper.find('[data-testid="expanded-orders-SKU-READY-01"]').exists()).toBe(false)
    await wrapper.get('[data-testid="expand-orders-SKU-READY-01"]').trigger('click')
    await flushPromises()

    const expanded = wrapper.get('[data-testid="expanded-orders-SKU-READY-01"]')
    expect(expanded.text()).toContain('INV/2026/001')
    expect(expanded.text()).toContain('INV/2026/002')
    expect(expanded.text()).toContain('10 pcs')
    expect(expanded.text()).toContain('5 pcs')
  })

  it('berpindah tab operasional dan memfilter gudang tujuan serta lantai sumber ke backend', async () => {
    const wrapper = mountReplenishment()
    await flushPromises()

    await wrapper.get('[data-testid="tab-shortage"]').trigger('click')
    await flushPromises()

    expect(wmsApi.fetchReplenishmentQueue).toHaveBeenLastCalledWith(
      expect.objectContaining({ tab: 'shortage' })
    )
    const zeroRow = wrapper.get('[data-testid="sku-row-SKU-SHORT-ZERO"]')
    expect(zeroRow.text()).toContain('Stok Storage 0 pcs')
    expect(zeroRow.text()).not.toContain('Lihat Detail')
    expect(zeroRow.text()).not.toContain('Pindah Stok')
    expect(wrapper.find('[data-testid="th-actions"]').exists()).toBe(false)

    await wrapper.get('[data-testid="tab-ready"]').trigger('click')
    await flushPromises()

    const { selectedTargetBuilding, selectedSourceFloor } = useReplenishment()
    selectedTargetBuilding.value = 'A12'
    selectedSourceFloor.value = 'DUTA|4'
    await flushPromises()

    expect(wmsApi.fetchReplenishmentQueue).toHaveBeenLastCalledWith(
      expect.objectContaining({
        tab: 'ready',
        building: 'A12',
        source_floor: 'DUTA|4'
      })
    )
    expect(wrapper.find('[data-testid="sku-row-SKU-READY-01"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="sku-row-SKU-READY-02"]').exists()).toBe(false)

    await wrapper.get('[data-testid="reset-filters-btn"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="sku-row-SKU-READY-02"]').exists()).toBe(true)
  })

  it('mengelompokkan pilihan checkbox per lokasi sumber untuk bulk print daftar ambil', async () => {
    const wrapper = mountReplenishment()
    await flushPromises()

    const checkboxes = wrapper.findAll('tbody input[type="checkbox"]')
    expect(checkboxes.length).toBe(2)

    await checkboxes[0].setValue(true)
    await checkboxes[1].setValue(true)
    await flushPromises()

    const bulkBtn = wrapper.get('[data-testid="bulk-print-btn"]')
    expect(bulkBtn.text()).toContain('2')

    const { selectedItems } = useReplenishment()
    const grouped = buildGroupedPickList(selectedItems.value)
    expect(grouped).toHaveLength(1)
    expect(grouped[0].sourceCode).toBe('DUTA - 4')
    expect(grouped[0].items.map(i => i.sku)).toEqual(['SKU-READY-01', 'SKU-READY-02'])
  })

  it('membuka drawer Pindah Stok, mengizinkan buffer qty > deficit_qty, mengirim single-step transfer, dan menampilkan toast auto-release', async () => {
    vi.mocked(wmsApi.executeReplenishmentTransfer).mockResolvedValue({
      product_id: 10,
      sku: 'SKU-READY-01',
      moved_qty: 20,
      target_warehouse: 'A12',
      from_location_code: 'DUTA - 4',
      to_location_code: 'A12-DSP',
      released_order_count: 2,
      remaining_held_count: 0,
      released_orders: ['TRX-001', 'TRX-002']
    })

    const wrapper = mountReplenishment()
    await flushPromises()

    await wrapper.get('[data-testid="move-stock-btn-SKU-READY-01"]').trigger('click')
    await flushPromises()

    const qtyInput = wrapper.get('[data-testid="transfer-qty-input"]')
    expect((qtyInput.element as HTMLInputElement).value).toBe('13')

    // Exceeding source stock (1000) should trigger inline validation error
    await qtyInput.setValue('1500')
    await wrapper.get('[data-testid="confirm-transfer-btn"]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Qty melebihi stok tersedia di lokasi sumber (1000 pcs).')
    expect(wmsApi.executeReplenishmentTransfer).not.toHaveBeenCalled()

    // Buffer qty (20 > deficit 13, <= 1000 source stock) succeeds
    await qtyInput.setValue('20')
    await wrapper.get('[data-testid="confirm-transfer-btn"]').trigger('click')
    await flushPromises()

    expect(wmsApi.executeReplenishmentTransfer).toHaveBeenCalledWith(
      expect.objectContaining({
        product_id: 10,
        from_location_id: 201,
        to_location_id: 101,
        quantity: 20,
        target_warehouse: 'A12'
      })
    )
    expect(mockToast).toHaveBeenCalledWith(
      '20 pcs SKU-READY-01 dipindahkan ke A12. 2 order otomatis dirilis.',
      'success'
    )
  })

  it('menjalankan rekonsiliasi otomatis pada tab Anomali Alokasi', async () => {
    vi.mocked(wmsApi.reconcileReplenishmentAnomalies).mockResolvedValue({
      released_order_count: 1,
      remaining_held_count: 0,
      released_orders: ['TRX-005']
    })

    const wrapper = mountReplenishment()
    await flushPromises()

    await wrapper.get('[data-testid="tab-anomaly"]').trigger('click')
    await flushPromises()

    await wrapper.get('[data-testid="reconcile-btn-SKU-ANOMALY"]').trigger('click')
    await flushPromises()

    expect(wmsApi.reconcileReplenishmentAnomalies).toHaveBeenCalledWith({
      product_id: 40,
      target_warehouse: 'A12'
    })
    expect(mockToast).toHaveBeenCalledWith('1 order berhasil direkonsiliasi dan dirilis.', 'success')
  })

  it('separates co-item blocked SKUs into Blocked tab, hides Actions column, and excludes them from onHoldCount', async () => {
    const wrapper = mountReplenishment()
    await flushPromises()

    const { onHoldCount } = useReplenishment()
    expect(onHoldCount.value).toBe(3)

    await wrapper.get('[data-testid="tab-blocked"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="th-actions"]').exists()).toBe(false)
    expect(wrapper.findAll('thead th')).toHaveLength(7)
    expect(wrapper.get('[data-testid="th-deficit-status"]').text()).toBe('SKU Pemblokir')

    const blockedRow = wrapper.get('[data-testid="sku-row-SKU-BLOCKED"]')
    expect(blockedRow.text()).not.toContain('Blocked by other SKU')
    expect(blockedRow.text()).not.toContain('Pemblokir:')

    expect(wrapper.find('[data-testid="reconcile-btn-SKU-BLOCKED"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="reconcile-disabled-btn-SKU-BLOCKED"]').exists()).toBe(false)

    const chip = blockedRow.get('[data-testid="blocker-chip-SKU-BLOCKED-SKU-READY-01"]')
    expect(chip.text()).toBe('SKU-READY-01')
    expect(chip.classes()).toContain('text-primary-ink')

    await wrapper.get('[data-testid="expand-orders-SKU-BLOCKED"]').trigger('click')
    await flushPromises()

    const expanded = wrapper.get('[data-testid="expanded-orders-SKU-BLOCKED"]')
    expect(expanded.text()).toContain('INV/2026/006')
    expect(expanded.text()).toContain('Pemblokir:')
    expect(expanded.get('[data-testid="order-blocker-chip-6-SKU-READY-01"]').text()).toBe('SKU-READY-01')
  })

  it('shows partial warning toast with blocking SKUs when reconcile releases some orders and skips blocked orders', async () => {
    vi.mocked(wmsApi.reconcileReplenishmentAnomalies).mockResolvedValue({
      released_order_count: 1,
      skipped_blocked_order_count: 2,
      remaining_held_count: 2,
      released_orders: ['TRX-005'],
      blocking_skus: ['LPT0002', 'SKU-SHORT-ZERO']
    })

    const wrapper = mountReplenishment()
    await flushPromises()

    await wrapper.get('[data-testid="tab-anomaly"]').trigger('click')
    await flushPromises()

    await wrapper.get('[data-testid="reconcile-btn-SKU-ANOMALY"]').trigger('click')
    await flushPromises()

    expect(mockToast).toHaveBeenCalledWith(
      '1 order dirilis. 2 order tertahan SKU lain (LPT0002, SKU-SHORT-ZERO).',
      'warning'
    )
  })

  it('updates header summary counter dynamically per tab with proper English pluralization and clean focus-visible expand styling', async () => {
    const localeStore = useLocaleStore()
    localeStore.currentLocale = 'en-US'
    localeStore.dictionary = { ...getBaselineDictionary('en-US') }

    const wrapper = mountReplenishment()
    await flushPromises()

    const headerSummary = wrapper.get('[data-testid="header-active-summary"]')
    expect(headerSummary.text()).toContain('2 SKUs')
    expect(headerSummary.text()).toContain('3 Orders')

    const expandMulti = wrapper.get('[data-testid="expand-orders-SKU-READY-01"]')
    expect(expandMulti.text()).toContain('2 Orders')
    expect(expandMulti.classes()).toContain('focus-visible:outline-none')
    expect(expandMulti.classes()).toContain('focus-visible:ring-2')
    expect(expandMulti.classes()).toContain('focus-visible:ring-primary/50')
    expect(expandMulti.classes()).toContain('focus-visible:ring-offset-1')

    expect(wrapper.get('[data-testid="expand-orders-SKU-READY-02"]').text()).toContain('1 Order')

    await wrapper.get('[data-testid="tab-shortage"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="header-active-summary"]').text()).toContain('1 SKU')
    expect(wrapper.get('[data-testid="header-active-summary"]').text()).toContain('1 Order')
  })

  it('hides dead selection checkboxes on non-ready tabs and disables empty source floor filter on zero-storage shortage tab', async () => {
    const wrapper = mountReplenishment()
    await flushPromises()

    expect(wrapper.findAll('table input[type="checkbox"]').length).toBeGreaterThan(0)
    expect(wrapper.get('[data-testid="source-floor-filter"]').attributes('title')).toBeUndefined()

    await wrapper.get('[data-testid="tab-shortage"]').trigger('click')
    await flushPromises()

    expect(wrapper.findAll('table input[type="checkbox"]')).toHaveLength(0)
    const sourceFilter = wrapper.get('[data-testid="source-floor-filter"]')
    expect(sourceFilter.attributes('title')).toBe('Tidak ada SKU pada tab ini yang memiliki stok storage')
    expect(sourceFilter.text()).toContain('Tidak ada lokasi storage')
    expect(sourceFilter.html()).toContain('cursor-not-allowed')

    await wrapper.get('[data-testid="tab-anomaly"]').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('table input[type="checkbox"]')).toHaveLength(0)

    await wrapper.get('[data-testid="tab-blocked"]').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('table input[type="checkbox"]')).toHaveLength(0)
  })

  it('requires confirmation before Reconcile All and guards confirm button against double-submit while loading', async () => {
    let resolveReconcile!: (val: {
      released_order_count: number
      remaining_held_count: number
      released_orders: string[]
    }) => void
    const pendingReconcile = new Promise<{
      released_order_count: number
      remaining_held_count: number
      released_orders: string[]
    }>(resolve => {
      resolveReconcile = resolve
    })
    vi.mocked(wmsApi.reconcileReplenishmentAnomalies).mockReturnValueOnce(pendingReconcile)

    const wrapper = mountReplenishment()
    await flushPromises()

    await wrapper.get('[data-testid="tab-anomaly"]').trigger('click')
    await flushPromises()

    await wrapper.get('[data-testid="reconcile-all-btn"]').trigger('click')
    await flushPromises()

    expect(wmsApi.reconcileReplenishmentAnomalies).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="reconcile-confirm-message"]').text()).toContain('1 SKU (1 Order)')

    const confirmBtn = wrapper.get('[data-testid="confirm-reconcile-all-btn"]')
    const cancelBtn = wrapper.get('[data-testid="cancel-reconcile-confirm-btn"]')
    await confirmBtn.trigger('click')
    await flushPromises()

    expect((confirmBtn.element as HTMLButtonElement).disabled).toBe(true)
    expect((cancelBtn.element as HTMLButtonElement).disabled).toBe(true)
    expect(wmsApi.reconcileReplenishmentAnomalies).toHaveBeenCalledTimes(1)

    resolveReconcile({
      released_order_count: 1,
      remaining_held_count: 0,
      released_orders: ['TRX-005']
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="confirm-reconcile-all-btn"]').exists()).toBe(false)
    expect(mockToast).toHaveBeenCalledWith('1 order berhasil direkonsiliasi dan dirilis.', 'success')
  })

  it('preserves expanded row state across queue refresh and sorts ties deterministically by SLA -> demand DESC -> SKU ASC', async () => {
    const wrapper = mountReplenishment()
    await flushPromises()

    await wrapper.get('[data-testid="expand-orders-SKU-READY-01"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="expanded-orders-SKU-READY-01"]').exists()).toBe(true)

    await wrapper.get('[data-testid="refresh-queue-btn"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="expanded-orders-SKU-READY-01"]').exists()).toBe(true)

    const nowMs = Date.now()
    const dayMs = 24 * 60 * 60 * 1000
    const hourMs = 60 * 60 * 1000
    const baseItem = buildSampleSKUItems()[0]

    const shortageTies: ReplenishmentSKUItem[] = [
      {
        ...baseItem,
        key: '104::A12',
        sku: 'LPT0004',
        status: 'shortage',
        deficit_qty: 2,
        total_held_qty: 2,
        earliest_deadline: new Date(nowMs - 40 * dayMs - 5 * hourMs).toISOString()
      },
      {
        ...baseItem,
        key: '103::A12',
        sku: 'LPT0003',
        status: 'shortage',
        deficit_qty: 5,
        total_held_qty: 5,
        earliest_deadline: new Date(nowMs - 40 * dayMs - 2 * hourMs).toISOString()
      },
      {
        ...baseItem,
        key: '105::A12',
        sku: 'LPT0005',
        status: 'shortage',
        deficit_qty: 2,
        total_held_qty: 2,
        earliest_deadline: new Date(nowMs - 40 * dayMs - 1 * hourMs).toISOString()
      },
      {
        ...baseItem,
        key: '109::A12',
        sku: 'LPT0009',
        status: 'shortage',
        deficit_qty: 1,
        total_held_qty: 1,
        earliest_deadline: new Date(nowMs - 41 * dayMs - 1 * hourMs).toISOString()
      }
    ]
    expect(sortReplenishmentItems(shortageTies, nowMs).map(i => i.sku)).toEqual([
      'LPT0009',
      'LPT0003',
      'LPT0004',
      'LPT0005'
    ])

    const anomalyTies: ReplenishmentSKUItem[] = [
      {
        ...baseItem,
        key: '202::A12',
        sku: 'LNT0002',
        status: 'anomaly',
        deficit_qty: 0,
        total_held_qty: 4,
        earliest_deadline: new Date(nowMs - 40 * dayMs - 4 * hourMs).toISOString()
      },
      {
        ...baseItem,
        key: '201::A12',
        sku: 'LNT0001',
        status: 'anomaly',
        deficit_qty: 0,
        total_held_qty: 12,
        earliest_deadline: new Date(nowMs - 40 * dayMs - 1 * hourMs).toISOString()
      },
      {
        ...baseItem,
        key: '203::A12',
        sku: 'LNT0003',
        status: 'anomaly',
        deficit_qty: 0,
        total_held_qty: 4,
        earliest_deadline: new Date(nowMs - 40 * dayMs - 3 * hourMs).toISOString()
      }
    ]
    expect(sortReplenishmentItems(anomalyTies, nowMs).map(i => i.sku)).toEqual([
      'LNT0001',
      'LNT0002',
      'LNT0003'
    ])
  })

  it('deduplicates multi-SKU invoices in header order counter instead of double-counting across SKU rows', async () => {
    const baseItem = buildSampleSKUItems()[0]
    const sharedOrder = { ...baseItem.affected_orders[0], transaction_id: 999, transaction_no: 'TRX-SHARED' }
    vi.mocked(wmsApi.fetchReplenishmentQueue).mockResolvedValueOnce({
      items: [
        { ...baseItem, key: '10::A12', sku: 'SKU-MULTI-A', affected_order_count: 1, affected_orders: [sharedOrder] },
        { ...baseItem, key: '11::A12', product_id: 11, sku: 'SKU-MULTI-B', affected_order_count: 1, affected_orders: [sharedOrder] }
      ],
      counts: { ready: 2, shortage: 0, anomaly: 0, blocked: 0, actionable_skus: 2, actionable_orders: 1 },
      target_buildings: ['A12'],
      source_floors: []
    })

    const localeStore = useLocaleStore()
    localeStore.currentLocale = 'en-US'
    localeStore.dictionary = { ...getBaselineDictionary('en-US') }

    const wrapper = mountReplenishment()
    await flushPromises()

    const summary = wrapper.get('[data-testid="header-active-summary"]').text()
    expect(summary).toContain('2 SKUs')
    expect(summary).toContain('1 Order')
    expect(summary).not.toContain('2 Orders')
  })

  it('scopes Reconcile All to active target_warehouse filter and rejects decimal transfer qty < 1', async () => {
    vi.mocked(wmsApi.reconcileReplenishmentAnomalies).mockResolvedValueOnce({
      released_order_count: 1,
      remaining_held_count: 0,
      released_orders: ['TRX-005']
    })

    const wrapper = mountReplenishment()
    await flushPromises()

    // Decimal quantity 0.5 must be rejected client-side instead of flooring to 0
    await wrapper.get('[data-testid="move-stock-btn-SKU-READY-01"]').trigger('click')
    await flushPromises()

    const qtyInput = wrapper.get('[data-testid="transfer-qty-input"]')
    await qtyInput.setValue('0.5')
    await wrapper.get('[data-testid="confirm-transfer-btn"]').trigger('click')
    await flushPromises()
    expect(wmsApi.executeReplenishmentTransfer).not.toHaveBeenCalled()

    // Close drawer, switch to anomaly with target building A12 selected, verify Reconcile All scopes to A12
    const repl = useReplenishment()
    repl.closeTransferDrawer()
    repl.selectedTargetBuilding.value = 'A12'
    await flushPromises()

    await wrapper.get('[data-testid="tab-anomaly"]').trigger('click')
    await flushPromises()

    await wrapper.get('[data-testid="reconcile-all-btn"]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-testid="confirm-reconcile-all-btn"]').trigger('click')
    await flushPromises()

    expect(wmsApi.reconcileReplenishmentAnomalies).toHaveBeenCalledWith({
      target_warehouse: 'A12'
    })
  })

  it('shows blocked-SKU warning toast after transfer when sibling SKUs keep orders held and clears stale source floor on shortage tab', async () => {
    vi.mocked(wmsApi.executeReplenishmentTransfer).mockResolvedValueOnce({
      product_id: 10,
      sku: 'SKU-READY-01',
      moved_qty: 13,
      target_warehouse: 'A12',
      from_location_code: 'DUTA - 4',
      to_location_code: 'A12-DSP',
      released_order_count: 0,
      skipped_blocked_order_count: 2,
      remaining_held_count: 2,
      released_orders: [],
      blocking_skus: ['LPT0001']
    })

    const wrapper = mountReplenishment()
    await flushPromises()

    await wrapper.get('[data-testid="move-stock-btn-SKU-READY-01"]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-testid="confirm-transfer-btn"]').trigger('click')
    await flushPromises()

    expect(mockToast).toHaveBeenCalledWith(
      '13 pcs SKU-READY-01 dipindahkan ke A12. 0 order dirilis; 2 tertahan SKU lain (LPT0001).',
      'warning'
    )

    const repl = useReplenishment()
    repl.selectedSourceFloor.value = 'DUTA|4'
    await flushPromises()

    await wrapper.get('[data-testid="tab-shortage"]').trigger('click')
    await flushPromises()
    expect(repl.selectedSourceFloor.value).toBe('')
  })

  it('expands and collapses on full row click while ignoring action buttons, checkboxes, and text selection', async () => {
    const wrapper = mountReplenishment()
    await flushPromises()

    const row = wrapper.get('[data-testid="sku-row-SKU-READY-01"]')
    const expandBtn = wrapper.get('[data-testid="expand-orders-SKU-READY-01"]')

    expect(wrapper.find('[data-testid="expanded-orders-SKU-READY-01"]').exists()).toBe(false)
    expect(expandBtn.attributes('aria-expanded')).toBe('false')

    // Clicking the row toggles expand open
    await row.trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="expanded-orders-SKU-READY-01"]').exists()).toBe(true)
    expect(expandBtn.attributes('aria-expanded')).toBe('true')

    // Clicking the semantic expand button toggles cleanly once (no double-toggle)
    await expandBtn.trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="expanded-orders-SKU-READY-01"]').exists()).toBe(false)

    // Clicking checkbox must not expand row
    const checkbox = row.get('input[type="checkbox"]')
    await checkbox.trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="expanded-orders-SKU-READY-01"]').exists()).toBe(false)

    // Clicking Move Stock action button must not expand row
    await wrapper.get('[data-testid="move-stock-btn-SKU-READY-01"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="expanded-orders-SKU-READY-01"]').exists()).toBe(false)

    // Selecting/highlighting SKU text must not expand row
    const getSelectionSpy = vi.spyOn(window, 'getSelection').mockReturnValue({
      toString: () => 'SKU-READY-01'
    } as Selection)
    await row.trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="expanded-orders-SKU-READY-01"]').exists()).toBe(false)
    getSelectionSpy.mockRestore()
  })

  it('copies SKU and expanded invoice number to clipboard without toggling row expansion', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true })
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true
    })

    const wrapper = mountReplenishment()
    await flushPromises()

    // Copy SKU from main row must copy SKU and NOT expand the row
    await wrapper.get('[data-testid="copy-sku-SKU-READY-01"]').trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith('SKU-READY-01')
    expect(wrapper.find('[data-testid="expanded-orders-SKU-READY-01"]').exists()).toBe(false)
    expect(mockToast).toHaveBeenCalledWith('SKU SKU-READY-01 berhasil disalin ke clipboard!', 'success')

    // Expand row, then copy invoice number from expanded order card
    await wrapper.get('[data-testid="sku-row-SKU-READY-01"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="expanded-orders-SKU-READY-01"]').exists()).toBe(true)

    await wrapper.get('[data-testid="copy-invoice-1"]').trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith('INV/2026/001')
    expect(wrapper.find('[data-testid="expanded-orders-SKU-READY-01"]').exists()).toBe(true)
    expect(mockToast).toHaveBeenCalledWith('INV/2026/001 berhasil disalin ke clipboard!', 'success')
  })

  it('hides Actions column on zero-storage shortage tab and shows muted placeholder for zero-storage rows on mixed shortage tab', async () => {
    const wrapper = mountReplenishment()
    await flushPromises()

    // Ready tab shows Actions header
    expect(wrapper.find('[data-testid="th-actions"]').exists()).toBe(true)

    // Default shortage tab only has SKU-SHORT-ZERO (total_storage_qty = 0) -> Actions column hidden
    await wrapper.get('[data-testid="tab-shortage"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="th-actions"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="detail-btn-SKU-SHORT-ZERO"]').exists()).toBe(false)
    expect(wrapper.findAll('thead th')).toHaveLength(7)
    expect(wrapper.get('[data-testid="th-deficit-status"]').text()).toBe('Defisit')

    // Clicking the row expands orders with colspan matching the 7 visible columns
    await wrapper.get('[data-testid="sku-row-SKU-SHORT-ZERO"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="expanded-orders-SKU-SHORT-ZERO"] td').attributes('colspan')).toBe('7')

    // Mixed shortage response: one partial-storage SKU (Move Stock) + one zero-storage SKU (muted placeholder)
    const zeroShortage = buildSampleSKUItems().find(item => item.sku === 'SKU-SHORT-ZERO')!
    const partialShortage: ReplenishmentSKUItem = {
      ...zeroShortage,
      key: '31::A12',
      product_id: 31,
      sku: 'SKU-SHORT-PARTIAL',
      product_name: 'Partial Storage Valve',
      total_storage_qty: 2,
      is_partial: true,
      storage_sources: [
        {
          location_id: 201,
          location_code: 'A12-S2',
          building: 'A12',
          floor: 2,
          purpose: 'WAREHOUSE',
          available_quantity: 2,
          primary_coordinate: 'R1 - B2 - T1'
        }
      ]
    }
    await wrapper.get('[data-testid="tab-ready"]').trigger('click')
    await flushPromises()

    vi.mocked(wmsApi.fetchReplenishmentQueue).mockResolvedValueOnce({
      items: [partialShortage, zeroShortage],
      counts: { ready: 2, shortage: 2, anomaly: 1, blocked: 1, actionable_skus: 4, actionable_orders: 4 },
      facets: {
        target_buildings: ['A12'],
        source_floors: [{ key: 'A12::2', label: 'A12 • Lt 2', building: 'A12', floor: 2 }]
      }
    })

    await wrapper.get('[data-testid="tab-shortage"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="th-actions"]').exists()).toBe(true)
    expect(wrapper.findAll('thead th')).toHaveLength(8)
    expect(wrapper.find('[data-testid="move-stock-btn-SKU-SHORT-PARTIAL"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="detail-btn-SKU-SHORT-ZERO"]').exists()).toBe(false)

    // Clicking the muted placeholder cell on zero-storage row still expands the row
    const noActionMarker = wrapper.get('[data-testid="no-action-SKU-SHORT-ZERO"]')
    expect(noActionMarker.text()).toBe('—')
    await noActionMarker.trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="expanded-orders-SKU-SHORT-ZERO"]').exists()).toBe(true)
  })

  it('displays explicit releasable and blocked order split instead of misleading +N blocked badge on partially blocked anomaly SKUs', async () => {
    const baseAnomaly = buildSampleSKUItems().find(item => item.sku === 'SKU-ANOMALY')!
    const partialAnomaly: ReplenishmentSKUItem = {
      ...baseAnomaly,
      key: '41::A12',
      product_id: 41,
      sku: 'LNT0011',
      product_name: 'Valve Partial Anomaly',
      affected_order_count: 7,
      releasable_order_count: 4,
      blocked_order_count: 3,
      blocking_skus: ['SKU-SHORT-01']
    }

    const wrapper = mountReplenishment()
    await flushPromises()

    vi.mocked(wmsApi.fetchReplenishmentQueue).mockResolvedValueOnce({
      items: [partialAnomaly, baseAnomaly],
      counts: { ready: 2, shortage: 1, anomaly: 2, blocked: 1, actionable_skus: 3, actionable_orders: 3 },
      facets: { target_buildings: ['A12'], source_floors: [] }
    })

    await wrapper.get('[data-testid="tab-anomaly"]').trigger('click')
    await flushPromises()

    const partialRow = wrapper.get('[data-testid="sku-row-LNT0011"]')
    expect(partialRow.text()).toContain('7 Order')
    expect(partialRow.get('[data-testid="releasable-count-LNT0011"]').text()).toBe('4 siap rilis')
    expect(partialRow.get('[data-testid="blocked-count-LNT0011"]').text()).toBe('3 tertahan')
    expect(partialRow.text()).not.toContain('+3')

    const cleanRow = wrapper.get('[data-testid="sku-row-SKU-ANOMALY"]')
    expect(cleanRow.text()).toContain('Stok Display Cukup')
    expect(cleanRow.find('[data-testid="blocked-count-SKU-ANOMALY"]').exists()).toBe(false)
  })

  it('renders status-colored blocker chips with inline +N overflow cap and full chips in expanded order card', async () => {
    const baseBlocked = buildSampleSKUItems().find(item => item.sku === 'SKU-BLOCKED')!
    const multiBlockerItem: ReplenishmentSKUItem = {
      ...baseBlocked,
      key: '51::A12',
      product_id: 51,
      sku: 'SKU-MULTI-BLK',
      blocking_skus: ['BLK-PARTIAL', 'BLK-READY', 'BLK-ZERO-1', 'BLK-ZERO-2'],
      blocking_sku_details: [
        { sku: 'BLK-READY', status: 'ready', deficit_qty: 4, total_storage_qty: 20 },
        { sku: 'BLK-PARTIAL', status: 'shortage', deficit_qty: 5, total_storage_qty: 2 },
        { sku: 'BLK-ZERO-1', status: 'shortage', deficit_qty: 3, total_storage_qty: 0 },
        { sku: 'BLK-ZERO-2', status: 'shortage', deficit_qty: 1, total_storage_qty: 0 }
      ],
      affected_orders: [
        {
          ...baseBlocked.affected_orders[0],
          transaction_id: 51,
          blocking_skus: ['BLK-READY', 'BLK-PARTIAL', 'BLK-ZERO-1', 'BLK-ZERO-2']
        }
      ]
    }

    const wrapper = mountReplenishment()
    await flushPromises()

    vi.mocked(wmsApi.fetchReplenishmentQueue).mockResolvedValueOnce({
      items: [multiBlockerItem],
      counts: { ready: 2, shortage: 1, anomaly: 1, blocked: 1, actionable_skus: 3, actionable_orders: 3 },
      target_buildings: ['A12'],
      source_floors: []
    })

    await wrapper.get('[data-testid="tab-blocked"]').trigger('click')
    await flushPromises()

    const row = wrapper.get('[data-testid="sku-row-SKU-MULTI-BLK"]')
    expect(row.get('[data-testid="blocker-chip-SKU-MULTI-BLK-BLK-READY"]').classes()).toContain('text-primary-ink')
    expect(row.get('[data-testid="blocker-chip-SKU-MULTI-BLK-BLK-PARTIAL"]').classes()).toContain('text-warning-ink')
    expect(row.get('[data-testid="blocker-chip-SKU-MULTI-BLK-BLK-ZERO-1"]').classes()).toContain('text-danger-ink')
    expect(row.find('[data-testid="blocker-chip-SKU-MULTI-BLK-BLK-ZERO-2"]').exists()).toBe(false)
    expect(row.get('[data-testid="blocker-overflow-SKU-MULTI-BLK"]').text()).toBe('+1')

    await row.trigger('click')
    await flushPromises()

    const expanded = wrapper.get('[data-testid="expanded-orders-SKU-MULTI-BLK"]')
    expect(expanded.find('[data-testid="order-blocker-chip-51-BLK-READY"]').exists()).toBe(true)
    expect(expanded.find('[data-testid="order-blocker-chip-51-BLK-PARTIAL"]').exists()).toBe(true)
    expect(expanded.find('[data-testid="order-blocker-chip-51-BLK-ZERO-1"]').exists()).toBe(true)
    expect(expanded.find('[data-testid="order-blocker-chip-51-BLK-ZERO-2"]').exists()).toBe(true)
  })

  it('auto-routes to blocker SKU tab with highlight, return breadcrumb, and stale-blocker handling without double fetching', async () => {
    const wrapper = mountReplenishment()
    await flushPromises()

    await wrapper.get('[data-testid="tab-blocked"]').trigger('click')
    await flushPromises()

    const callsBeforeJump = vi.mocked(wmsApi.fetchReplenishmentQueue).mock.calls.length

    // 1. Click blocker chip SKU-READY-01 -> queries tab: 'all' once, routes to ready tab, highlights row
    await wrapper.get('[data-testid="blocker-chip-SKU-BLOCKED-SKU-READY-01"]').trigger('click')
    await flushPromises()
    await new Promise(resolve => setTimeout(resolve, 260))
    await flushPromises()

    expect(vi.mocked(wmsApi.fetchReplenishmentQueue).mock.calls.length).toBe(callsBeforeJump + 1)
    expect(wmsApi.fetchReplenishmentQueue).toHaveBeenLastCalledWith({
      tab: 'all',
      search: 'SKU-READY-01',
      building: 'A12'
    })

    const { activeTab, searchQuery, selectedTargetBuilding, selectedSourceFloor } = useReplenishment()
    expect(activeTab.value).toBe('ready')
    expect(searchQuery.value).toBe('SKU-READY-01')
    expect(selectedTargetBuilding.value).toBe('A12')
    expect(wrapper.get('[data-testid="sku-row-SKU-READY-01"]').classes()).toContain('ring-primary/50')
    expect(wrapper.get('[data-testid="blocker-jump-banner"]').text()).toContain('SKU-READY-01')
    expect(wrapper.get('[data-testid="blocker-jump-banner"]').text()).toContain('SKU-BLOCKED')

    // Click return button -> restores blocked tab and clears jump search/building without double fetch
    const callsBeforeReturn = vi.mocked(wmsApi.fetchReplenishmentQueue).mock.calls.length
    await wrapper.get('[data-testid="blocker-jump-back-btn"]').trigger('click')
    await flushPromises()
    await new Promise(resolve => setTimeout(resolve, 260))
    await flushPromises()

    expect(vi.mocked(wmsApi.fetchReplenishmentQueue).mock.calls.length).toBe(callsBeforeReturn + 1)
    expect(activeTab.value).toBe('blocked')
    expect(searchQuery.value).toBe('')
    expect(selectedTargetBuilding.value).toBe('')
    expect(wrapper.find('[data-testid="blocker-jump-banner"]').exists()).toBe(false)

    // 2. Click blocker chip whose live status is shortage -> auto-routes to shortage tab & clears source floor
    const baseBlocked = buildSampleSKUItems().find(item => item.sku === 'SKU-BLOCKED')!
    const blockedByShortage: ReplenishmentSKUItem = {
      ...baseBlocked,
      key: '52::A12',
      product_id: 52,
      sku: 'SKU-BLK-SHORT',
      blocking_skus: ['SKU-SHORT-ZERO', 'SKU-GONE'],
      blocking_sku_details: [
        { sku: 'SKU-SHORT-ZERO', status: 'shortage', deficit_qty: 4, total_storage_qty: 0 },
        { sku: 'SKU-GONE', status: 'shortage', deficit_qty: 2, total_storage_qty: 0 }
      ]
    }
    vi.mocked(wmsApi.fetchReplenishmentQueue).mockResolvedValueOnce({
      items: [blockedByShortage],
      counts: { ready: 2, shortage: 1, anomaly: 1, blocked: 1, actionable_skus: 3, actionable_orders: 3 },
      target_buildings: ['A12'],
      source_floors: [{ key: 'DUTA|4', building: 'DUTA', floor: 4, label: 'DUTA - Lt. 4' }]
    })
    selectedSourceFloor.value = 'DUTA|4'
    await flushPromises()

    await wrapper.get('[data-testid="blocker-chip-SKU-BLK-SHORT-SKU-SHORT-ZERO"]').trigger('click')
    await flushPromises()

    expect(activeTab.value).toBe('shortage')
    expect(selectedSourceFloor.value).toBe('')
    expect(wrapper.get('[data-testid="sku-row-SKU-SHORT-ZERO"]').classes()).toContain('ring-primary/50')

    // Return, then click resolved blocker SKU-GONE (no longer in queue) -> shows info toast and stays on blocked tab
    await wrapper.get('[data-testid="blocker-jump-back-btn"]').trigger('click')
    await flushPromises()

    vi.mocked(wmsApi.fetchReplenishmentQueue).mockResolvedValueOnce({
      items: [blockedByShortage],
      counts: { ready: 2, shortage: 1, anomaly: 1, blocked: 1, actionable_skus: 3, actionable_orders: 3 },
      target_buildings: ['A12'],
      source_floors: []
    })
    await wrapper.get('[data-testid="refresh-queue-btn"]').trigger('click')
    await flushPromises()

    await wrapper.get('[data-testid="blocker-chip-SKU-BLK-SHORT-SKU-GONE"]').trigger('click')
    await flushPromises()

    expect(mockToast).toHaveBeenCalledWith(
      'SKU SKU-GONE sudah tidak lagi memblokir order. Antrean diperbarui.',
      'info'
    )
    expect(activeTab.value).toBe('blocked')
    expect(wrapper.find('[data-testid="blocker-jump-banner"]').exists()).toBe(false)
  })

  it('supports 3-state client-side sortable columns, resets sort on tab change, and exposes pure column sort helpers', async () => {
    const wrapper = mountReplenishment()
    await flushPromises()

    const rowSkus = () =>
      wrapper
        .findAll('tbody tr[data-testid^="sku-row-"]')
        .map(row => row.attributes('data-testid')?.replace('sku-row-', ''))

    // Default SLA order: SKU-READY-01 (overdue 34d) before SKU-READY-02 (< 2h)
    expect(rowSkus()).toEqual(['SKU-READY-01', 'SKU-READY-02'])
    expect(wrapper.get('[data-testid="th-orders"]').attributes('aria-sort')).toBe('none')

    // Click Orders: desc -> asc -> none
    await wrapper.get('[data-testid="sort-orders"]').trigger('click')
    expect(wrapper.get('[data-testid="th-orders"]').attributes('aria-sort')).toBe('descending')
    expect(rowSkus()).toEqual(['SKU-READY-01', 'SKU-READY-02'])

    await wrapper.get('[data-testid="sort-orders"]').trigger('click')
    expect(wrapper.get('[data-testid="th-orders"]').attributes('aria-sort')).toBe('ascending')
    expect(rowSkus()).toEqual(['SKU-READY-02', 'SKU-READY-01'])

    await wrapper.get('[data-testid="sort-orders"]').trigger('click')
    expect(wrapper.get('[data-testid="th-orders"]').attributes('aria-sort')).toBe('none')
    expect(rowSkus()).toEqual(['SKU-READY-01', 'SKU-READY-02'])

    // Click SKU: asc -> desc -> none
    await wrapper.get('[data-testid="sort-sku"]').trigger('click')
    expect(wrapper.get('[data-testid="th-sku"]').attributes('aria-sort')).toBe('ascending')
    expect(rowSkus()).toEqual(['SKU-READY-01', 'SKU-READY-02'])

    await wrapper.get('[data-testid="sort-sku"]').trigger('click')
    expect(wrapper.get('[data-testid="th-sku"]').attributes('aria-sort')).toBe('descending')
    expect(rowSkus()).toEqual(['SKU-READY-02', 'SKU-READY-01'])

    await wrapper.get('[data-testid="sort-sku"]').trigger('click')
    expect(wrapper.get('[data-testid="th-sku"]').attributes('aria-sort')).toBe('none')

    // Sort by Deficit on Ready tab, then switch to Anomaly -> sort resets and header changes to Status
    await wrapper.get('[data-testid="sort-status_metric"]').trigger('click')
    expect(wrapper.get('[data-testid="th-deficit-status"]').attributes('aria-sort')).toBe('descending')

    const baseAnomaly = buildSampleSKUItems().find(item => item.sku === 'SKU-ANOMALY')!
    const anomalyLowReleasable: ReplenishmentSKUItem = {
      ...baseAnomaly,
      key: '42::A12',
      product_id: 42,
      sku: 'ANOM-LOW',
      affected_order_count: 5,
      releasable_order_count: 1,
      blocked_order_count: 4
    }
    const anomalyHighReleasable: ReplenishmentSKUItem = {
      ...baseAnomaly,
      key: '43::A12',
      product_id: 43,
      sku: 'ANOM-HIGH',
      affected_order_count: 5,
      releasable_order_count: 4,
      blocked_order_count: 1
    }
    vi.mocked(wmsApi.fetchReplenishmentQueue).mockResolvedValueOnce({
      items: [anomalyLowReleasable, anomalyHighReleasable],
      counts: { ready: 2, shortage: 1, anomaly: 2, blocked: 1, actionable_skus: 3, actionable_orders: 10 },
      target_buildings: ['A12'],
      source_floors: []
    })

    await wrapper.get('[data-testid="tab-anomaly"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="th-deficit-status"]').text()).toBe('Status')
    expect(wrapper.get('[data-testid="th-deficit-status"]').attributes('aria-sort')).toBe('none')

    await wrapper.get('[data-testid="sort-status_metric"]').trigger('click')
    expect(wrapper.get('[data-testid="th-deficit-status"]').attributes('aria-sort')).toBe('descending')
    expect(rowSkus()).toEqual(['ANOM-HIGH', 'ANOM-LOW'])

    // Pure column sort checks for demand, storage, and sla
    const sample = buildSampleSKUItems()
    const readyOnly = sample.filter(i => i.status === 'ready')
    expect(sortReplenishmentByColumn(readyOnly, 'demand', 'asc').map(i => i.sku)).toEqual([
      'SKU-READY-02',
      'SKU-READY-01'
    ])
    expect(sortReplenishmentByColumn(sample, 'storage', 'desc')[0].total_storage_qty).toBe(1000)
    expect(sortReplenishmentByColumn(readyOnly, 'sla', 'desc').map(i => i.sku)).toEqual([
      'SKU-READY-02',
      'SKU-READY-01'
    ])

    // Blocked tab sorts by blocker count (with ready-blocker count tie-breaker) rather than duplicating order count
    const baseBlocked = sample.find(i => i.sku === 'SKU-BLOCKED')!
    const blkOneZero: ReplenishmentSKUItem = {
      ...baseBlocked,
      key: '61::A12',
      sku: 'BLK-1-ZERO',
      affected_order_count: 10,
      blocked_order_count: 10,
      blocking_skus: ['Z1'],
      blocking_sku_details: [{ sku: 'Z1', status: 'shortage', deficit_qty: 2, total_storage_qty: 0 }]
    }
    const blkOneReady: ReplenishmentSKUItem = {
      ...baseBlocked,
      key: '62::A12',
      sku: 'BLK-1-READY',
      affected_order_count: 1,
      blocked_order_count: 1,
      blocking_skus: ['R1'],
      blocking_sku_details: [{ sku: 'R1', status: 'ready', deficit_qty: 2, total_storage_qty: 10 }]
    }
    const blkTwoMixed: ReplenishmentSKUItem = {
      ...baseBlocked,
      key: '63::A12',
      sku: 'BLK-2-MIXED',
      affected_order_count: 2,
      blocked_order_count: 2,
      blocking_skus: ['R1', 'Z1'],
      blocking_sku_details: [
        { sku: 'R1', status: 'ready', deficit_qty: 2, total_storage_qty: 10 },
        { sku: 'Z1', status: 'shortage', deficit_qty: 2, total_storage_qty: 0 }
      ]
    }
    expect(
      sortReplenishmentByColumn([blkOneZero, blkOneReady, blkTwoMixed], 'status_metric', 'desc').map(i => i.sku)
    ).toEqual(['BLK-2-MIXED', 'BLK-1-READY', 'BLK-1-ZERO'])
  })

  it('renders uniform 2-row expanded order cards with summary counts, releasable-first sorting, accessible contrast, and no duplicate TRX', async () => {
    const sample = buildSampleSKUItems()
    const readyItem = sample.find(i => i.sku === 'SKU-READY-01')!
    const baseAnomaly = sample.find(i => i.sku === 'SKU-ANOMALY')!

    const now = Date.now()
    const hourMs = 60 * 60 * 1000
    const mixedAnomaly: ReplenishmentSKUItem = {
      ...baseAnomaly,
      key: '44::A12',
      product_id: 44,
      sku: 'LNT0012',
      affected_order_count: 3,
      releasable_order_count: 2,
      blocked_order_count: 1,
      blocking_skus: ['LPT0004'],
      blocking_sku_details: [{ sku: 'LPT0004', status: 'shortage', deficit_qty: 2, total_storage_qty: 0 }],
      affected_orders: [
        {
          transaction_id: 901,
          transaction_no: 'TRX-BLOCKED-FIRST',
          reference_type: 'SHOPEE',
          reference_id: 'INV/2026/901',
          qty: 2,
          status: 'HOLD_REPLENISHMENT',
          created_at: new Date(now - 5 * hourMs).toISOString(),
          deadline: new Date(now - 4 * hourMs).toISOString(),
          is_releasable: false,
          is_blocked_by_other_sku: true,
          blocking_skus: ['LPT0004']
        },
        {
          transaction_id: 902,
          transaction_no: 'TRX-RELEASABLE-NO-REF',
          reference_type: 'SHOPEE',
          reference_id: '',
          qty: 3,
          status: 'HOLD_REPLENISHMENT',
          created_at: new Date(now - 3 * hourMs).toISOString(),
          deadline: new Date(now + 10 * hourMs).toISOString(),
          is_releasable: true,
          is_blocked_by_other_sku: false,
          blocking_skus: []
        },
        {
          transaction_id: 903,
          transaction_no: 'TRX-RELEASABLE-EARLIER',
          reference_type: 'TOKOPEDIA',
          reference_id: 'INV/2026/903',
          qty: 4,
          status: 'HOLD_REPLENISHMENT',
          created_at: new Date(now - 4 * hourMs).toISOString(),
          deadline: new Date(now + 2 * hourMs).toISOString(),
          is_releasable: true,
          is_blocked_by_other_sku: false,
          blocking_skus: []
        }
      ]
    }

    const wrapper = mountReplenishment()
    await flushPromises()

    // Ready tab order card shows waiting_sku state
    await wrapper.get('[data-testid="expand-orders-SKU-READY-01"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="order-status-waiting-1"]').text()).toBe('Menunggu SKU ini')

    // Switch to anomaly tab with mixed releasable + blocked orders
    vi.mocked(wmsApi.fetchReplenishmentQueue).mockResolvedValueOnce({
      items: [mixedAnomaly, readyItem],
      counts: { ready: 1, shortage: 0, anomaly: 1, blocked: 0, actionable_skus: 2, actionable_orders: 4 },
      target_buildings: ['A12'],
      source_floors: []
    })

    await wrapper.get('[data-testid="tab-anomaly"]').trigger('click')
    await flushPromises()

    await wrapper.get('[data-testid="expand-orders-LNT0012"]').trigger('click')
    await flushPromises()

    const summary = wrapper.get('[data-testid="expanded-orders-summary-LNT0012"]')
    expect(summary.text()).toContain('3 Order')
    expect(summary.text()).toContain('9 pcs')
    expect(summary.text()).toContain('2 siap rilis')
    expect(summary.text()).toContain('1 tertahan')

    const expanded = wrapper.get('[data-testid="expanded-orders-LNT0012"]')
    const viewportWrapper = expanded.get('[data-testid="expanded-orders-viewport-LNT0012"]')
    expect(viewportWrapper.classes()).toContain('sticky')
    expect(viewportWrapper.classes()).toContain('left-0')
    expect(viewportWrapper.classes()).toContain('max-w-[100cqi]')

    const cards = expanded.findAll('[data-testid^="expanded-order-card-"]')
    expect(cards.map(c => c.attributes('data-testid'))).toEqual([
      'expanded-order-card-903',
      'expanded-order-card-902',
      'expanded-order-card-901'
    ])

    // Releasable card has emerald accent, status pill, and touch-visible copy button
    const releasableCard = wrapper.get('[data-testid="expanded-order-card-903"]')
    expect(releasableCard.classes()).toContain('border-l-success/75')
    expect(releasableCard.get('[data-testid="order-status-releasable-903"]').text()).toBe('Siap rilis')
    const copyBtn = releasableCard.get('[data-testid="copy-invoice-903"]')
    expect(copyBtn.classes()).toContain('opacity-100')
    expect(copyBtn.classes()).toContain('sm:opacity-0')

    // Card without reference_id does not duplicate transaction_no on line 2
    const noRefCard = wrapper.get('[data-testid="expanded-order-card-902"]')
    const trxOccurrences = noRefCard.text().match(/TRX-RELEASABLE-NO-REF/g) ?? []
    expect(trxOccurrences).toHaveLength(1)

    // Blocked card uses accessible neutral contrast label and preserves exact blocker chip text
    const blockedCard = wrapper.get('[data-testid="expanded-order-card-901"]')
    expect(blockedCard.text()).toContain('Pemblokir:')
    expect(blockedCard.find('span.text-warning').exists()).toBe(false)
    expect(blockedCard.find('span.text-warning-ink').exists()).toBe(false)
    expect(blockedCard.find('span.text-text\\/60').text()).toContain('Pemblokir:')
    expect(blockedCard.get('[data-testid="order-blocker-chip-901-LPT0004"]').text()).toBe('LPT0004')
  })

  it('renders mobile parent SKU cards (< 1024px) with inline expanded orders, select-all, and accessible reconcile action', async () => {
    const originalMatchMedia = window.matchMedia
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn()
    }))

    try {
      vi.mocked(wmsApi.reconcileReplenishmentAnomalies).mockResolvedValueOnce({
        released_order_count: 1,
        remaining_held_count: 0,
        released_orders: ['TRX-005']
      })

      const wrapper = mountReplenishment()
      await flushPromises()

      expect(wrapper.find('[data-testid="mobile-sku-list"]').exists()).toBe(true)
      expect(wrapper.find('table').exists()).toBe(false)
      expect(wrapper.find('select').exists()).toBe(false)

      const readyCard = wrapper.get('[data-testid="sku-card-SKU-READY-01"]')
      expect(readyCard.text()).toContain('SKU-READY-01')
      expect(readyCard.text()).toContain('A12')
      expect(readyCard.get('[data-testid="sla-badge-SKU-READY-01"]').text()).toBe('Terlewat 34h')
      expect(readyCard.get('[data-testid="stock-ratio-SKU-READY-01"]').text().replace(/\s+/g, '')).toBe('2/15')
      expect(readyCard.text()).toContain('Kurang 13 pcs')
      expect(readyCard.text()).toContain('DUTA - 4')
      expect(readyCard.find('[data-testid="move-stock-btn-SKU-READY-01"]').exists()).toBe(true)

      // Expand orders inline inside the mobile card via AffectedOrdersPanel
      await readyCard.get('[data-testid="expand-orders-SKU-READY-01"]').trigger('click')
      await flushPromises()
      const expanded = readyCard.get('[data-testid="expanded-orders-SKU-READY-01"]')
      expect(expanded.find('[data-testid="expanded-order-card-1"]').exists()).toBe(true)
      expect(expanded.text()).toContain('INV/2026/001')

      // Select all on mobile enables Bulk Print button
      await wrapper.get('[data-testid="mobile-select-all"]').setValue(true)
      await flushPromises()
      expect(wrapper.get('[data-testid="bulk-print-btn"]').text()).toContain('2')

      // Switch to anomaly tab and verify Reconcile button works directly on mobile card
      await wrapper.get('[data-testid="tab-anomaly"]').trigger('click')
      await flushPromises()

      const anomalyCard = wrapper.get('[data-testid="sku-card-SKU-ANOMALY"]')
      await anomalyCard.get('[data-testid="reconcile-btn-SKU-ANOMALY"]').trigger('click')
      await flushPromises()

      expect(wmsApi.reconcileReplenishmentAnomalies).toHaveBeenCalledWith({
        product_id: 40,
        target_warehouse: 'A12'
      })
      expect(mockToast).toHaveBeenCalledWith('1 order berhasil direkonsiliasi dan dirilis.', 'success')
    } finally {
      window.matchMedia = originalMatchMedia
    }
  })

  it('renders UNASSIGNED badge, Home Display confidence tags, destination floor/coordinate, and pick-list drop-off targets', async () => {
    const baseReady = buildSampleSKUItems().find(item => item.sku === 'SKU-READY-01')!
    const slottedItem: ReplenishmentSKUItem = {
      ...baseReady,
      key: '71',
      product_id: 71,
      sku: 'SKU-A20-SLOTTED',
      target_warehouse: 'A20',
      home_display_confidence: 'SLOTTED',
      recommended_display_location_id: 210,
      display_targets: [
        {
          location_id: 210,
          location_code: 'A20 - 2',
          building: 'A20',
          floor: 2,
          purpose: 'DISPLAY',
          available_quantity: 2,
          is_slotted: true,
          primary_coordinate: 'R.VALVE - D-01 - T1'
        }
      ]
    }
    const inferredItem: ReplenishmentSKUItem = {
      ...baseReady,
      key: '72',
      product_id: 72,
      sku: 'SKU-A19-INFERRED',
      target_warehouse: 'A19',
      home_display_confidence: 'INFERRED',
      recommended_display_location_id: 211,
      display_targets: [
        {
          location_id: 211,
          location_code: 'A19 - 1',
          building: 'A19',
          floor: 1,
          purpose: 'DISPLAY',
          available_quantity: 1
        }
      ]
    }
    const unassignedItem: ReplenishmentSKUItem = {
      ...baseReady,
      key: '73',
      product_id: 73,
      sku: 'SKU-UNASSIGNED',
      target_warehouse: 'UNASSIGNED',
      home_display_confidence: 'UNASSIGNED',
      recommended_display_location_id: undefined,
      display_targets: [
        {
          location_id: 211,
          location_code: 'A19 - 1',
          building: 'A19',
          floor: 1,
          purpose: 'DISPLAY',
          available_quantity: 0
        },
        {
          location_id: 210,
          location_code: 'A20 - 2',
          building: 'A20',
          floor: 2,
          purpose: 'DISPLAY',
          available_quantity: 0
        }
      ]
    }

    vi.mocked(wmsApi.fetchReplenishmentQueue).mockResolvedValueOnce({
      items: [slottedItem, inferredItem, unassignedItem],
      counts: { ready: 3, shortage: 0, anomaly: 0, blocked: 0, actionable_skus: 3, actionable_orders: 3 },
      target_buildings: ['A19', 'A20', 'UNASSIGNED'],
      source_floors: [{ key: 'DUTA|4', building: 'DUTA', floor: 4, label: 'DUTA - Lt. 4' }]
    })

    const wrapper = mountReplenishment()
    await flushPromises()

    // SLOTTED row shows building badge, Terslot confidence tag, and floor + coordinate
    expect(wrapper.get('[data-testid="target-badge-SKU-A20-SLOTTED"]').text()).toBe('A20')
    expect(wrapper.get('[data-testid="target-confidence-SKU-A20-SLOTTED"]').text()).toBe('Terslot')
    const slottedDetail = wrapper.get('[data-testid="target-display-detail-SKU-A20-SLOTTED"]')
    expect(slottedDetail.text()).toContain('A20 - 2')
    expect(slottedDetail.text()).toContain('R.VALVE - D-01 - T1')

    // INFERRED row shows building badge, Riwayat tag, and floor code
    expect(wrapper.get('[data-testid="target-badge-SKU-A19-INFERRED"]').text()).toBe('A19')
    expect(wrapper.get('[data-testid="target-confidence-SKU-A19-INFERRED"]').text()).toBe('Riwayat')
    expect(wrapper.get('[data-testid="target-display-detail-SKU-A19-INFERRED"]').text()).toContain('A19 - 1')

    // UNASSIGNED row shows dashed warning badge and hides confidence/destination detail
    const unassignedBadge = wrapper.get('[data-testid="target-badge-SKU-UNASSIGNED"]')
    expect(unassignedBadge.text()).toBe('Belum Dislot')
    expect(unassignedBadge.classes()).toContain('border-dashed')
    expect(wrapper.find('[data-testid="target-confidence-SKU-UNASSIGNED"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="target-display-detail-SKU-UNASSIGNED"]').exists()).toBe(false)

    // Grouped pick list includes Display drop-off floor + coordinate for slotted SKUs and omits for UNASSIGNED
    const pickList = buildGroupedPickList([slottedItem, unassignedItem])
    expect(pickList).toHaveLength(1)
    const slottedPick = pickList[0].items.find(i => i.sku === 'SKU-A20-SLOTTED')
    const unassignedPick = pickList[0].items.find(i => i.sku === 'SKU-UNASSIGNED')
    expect(slottedPick?.targetDisplayCode).toBe('A20 - 2')
    expect(slottedPick?.targetDisplayCoordinate).toBe('R.VALVE - D-01 - T1')
    expect(unassignedPick?.targetDisplayCode).toBe('')
    expect(unassignedPick?.targetDisplayCoordinate).toBe('')
  })

  it('enforces anti-dumping destination guard for UNASSIGNED SKUs and submits validated inline Slot-on-Touch coordinates', async () => {
    const baseReady = buildSampleSKUItems().find(item => item.sku === 'SKU-READY-01')!
    const unassignedItem: ReplenishmentSKUItem = {
      ...baseReady,
      key: '73',
      product_id: 73,
      sku: 'SKU-UNASSIGNED',
      target_warehouse: 'UNASSIGNED',
      home_display_confidence: 'UNASSIGNED',
      recommended_display_location_id: undefined,
      display_targets: [
        {
          location_id: 211,
          location_code: 'A19 - 1',
          building: 'A19',
          floor: 1,
          purpose: 'DISPLAY',
          available_quantity: 0
        },
        {
          location_id: 210,
          location_code: 'A20 - 2',
          building: 'A20',
          floor: 2,
          purpose: 'DISPLAY',
          available_quantity: 0
        }
      ]
    }

    vi.mocked(stockApi.fetchAllLocations).mockResolvedValue([
      { id: 211, code: 'A19 - 1', building: 'A19', floor: 1, purpose: 'DISPLAY', is_fulfillment_source: true },
      { id: 210, code: 'A20 - 2', building: 'A20', floor: 2, purpose: 'DISPLAY', is_fulfillment_source: true },
      { id: 201, code: 'DUTA - 4', building: 'DUTA', floor: 4, purpose: 'WAREHOUSE', is_fulfillment_source: false }
    ] as never)

    vi.mocked(wmsApi.fetchReplenishmentQueue).mockResolvedValueOnce({
      items: [unassignedItem],
      counts: { ready: 1, shortage: 0, anomaly: 0, blocked: 0, actionable_skus: 1, actionable_orders: 2 },
      target_buildings: ['UNASSIGNED'],
      source_floors: [{ key: 'DUTA|4', building: 'DUTA', floor: 4, label: 'DUTA - Lt. 4' }]
    })

    vi.mocked(wmsApi.executeReplenishmentTransfer).mockResolvedValueOnce({
      product_id: 73,
      sku: 'SKU-UNASSIGNED',
      moved_qty: 13,
      target_warehouse: 'A20',
      from_location_code: 'DUTA - 4',
      to_location_code: 'A20 - 2',
      released_order_count: 2,
      remaining_held_count: 0,
      released_orders: ['TRX-001', 'TRX-002']
    })

    const wrapper = mountReplenishment()
    await flushPromises()

    await wrapper.get('[data-testid="move-stock-btn-SKU-UNASSIGNED"]').trigger('click')
    await flushPromises()

    // Destination must NOT be pre-selected; hint is visible and submit is blocked
    expect(wrapper.find('[data-testid="unassigned-dest-hint"]').exists()).toBe(true)
    await wrapper.get('[data-testid="confirm-transfer-btn"]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Silakan pilih lantai tujuan (DISPLAY).')
    expect(wmsApi.executeReplenishmentTransfer).not.toHaveBeenCalled()

    // Select A20 - 2 via barcode scan input -> clears hint and enables inline Slot-on-Touch toggle
    const scanInput = wrapper.get('[data-testid="barcode-scan-input"]')
    await scanInput.setValue('A20 - 2')
    await scanInput.trigger('keyup.enter')
    await flushPromises()

    expect(wrapper.find('[data-testid="unassigned-dest-hint"]').exists()).toBe(false)
    await wrapper.get('[data-testid="inline-slot-toggle-btn"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="inline-slot-form"]').exists()).toBe(true)

    // Filling room without rack triggers validation error
    await wrapper.get('[data-testid="inline-slot-room-input"]').setValue('R.BARU')
    await wrapper.get('[data-testid="confirm-transfer-btn"]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Rak wajib diisi jika menetapkan koordinat rak Display.')
    expect(wmsApi.executeReplenishmentTransfer).not.toHaveBeenCalled()

    // Complete rack + tier -> preview updates and transfer forwards inline slot fields
    await wrapper.get('[data-testid="inline-slot-rack-input"]').setValue('C-04')
    await wrapper.get('[data-testid="inline-slot-tier-input"]').setValue('T2')
    await flushPromises()
    expect(wrapper.get('[data-testid="inline-slot-form"]').text()).toContain('R.BARU - C-04 - T2')

    await wrapper.get('[data-testid="confirm-transfer-btn"]').trigger('click')
    await flushPromises()

    expect(wmsApi.executeReplenishmentTransfer).toHaveBeenCalledWith(
      expect.objectContaining({
        product_id: 73,
        from_location_id: 201,
        to_location_id: 210,
        quantity: 13,
        target_warehouse: 'A20',
        slot_room: 'R.BARU',
        slot_rack: 'C-04',
        slot_tier: 'T2'
      })
    )
  })

  it('shows destination primary coordinate and non-blocking drift warning when operator overrides recommended Display floor', async () => {
    const baseReady = buildSampleSKUItems().find(item => item.sku === 'SKU-READY-01')!
    const slottedItem: ReplenishmentSKUItem = {
      ...baseReady,
      key: '71',
      product_id: 71,
      sku: 'SKU-A20-SLOTTED',
      target_warehouse: 'A20',
      home_display_confidence: 'SLOTTED',
      recommended_display_location_id: 210,
      display_targets: [
        {
          location_id: 210,
          location_code: 'A20 - 2',
          building: 'A20',
          floor: 2,
          purpose: 'DISPLAY',
          available_quantity: 2,
          is_slotted: true,
          primary_coordinate: 'R.VALVE - D-01 - T1'
        },
        {
          location_id: 211,
          location_code: 'A19 - 1',
          building: 'A19',
          floor: 1,
          purpose: 'DISPLAY',
          available_quantity: 0
        }
      ]
    }

    vi.mocked(stockApi.fetchAllLocations).mockResolvedValue([
      { id: 210, code: 'A20 - 2', building: 'A20', floor: 2, purpose: 'DISPLAY', is_fulfillment_source: true },
      { id: 211, code: 'A19 - 1', building: 'A19', floor: 1, purpose: 'DISPLAY', is_fulfillment_source: true },
      { id: 201, code: 'DUTA - 4', building: 'DUTA', floor: 4, purpose: 'WAREHOUSE', is_fulfillment_source: false }
    ] as never)

    vi.mocked(wmsApi.fetchReplenishmentQueue).mockResolvedValueOnce({
      items: [slottedItem],
      counts: { ready: 1, shortage: 0, anomaly: 0, blocked: 0, actionable_skus: 1, actionable_orders: 2 },
      target_buildings: ['A20'],
      source_floors: [{ key: 'DUTA|4', building: 'DUTA', floor: 4, label: 'DUTA - Lt. 4' }]
    })

    vi.mocked(wmsApi.executeReplenishmentTransfer).mockResolvedValueOnce({
      product_id: 71,
      sku: 'SKU-A20-SLOTTED',
      moved_qty: 13,
      target_warehouse: 'A19',
      from_location_code: 'DUTA - 4',
      to_location_code: 'A19 - 1',
      released_order_count: 2,
      remaining_held_count: 0,
      released_orders: ['TRX-001', 'TRX-002']
    })

    const wrapper = mountReplenishment()
    await flushPromises()

    await wrapper.get('[data-testid="move-stock-btn-SKU-A20-SLOTTED"]').trigger('click')
    await flushPromises()

    // Recommended slotted floor is auto-selected with coordinate visible and no drift warning
    expect(wrapper.get('[data-testid="dest-primary-coord"]').text()).toContain('R.VALVE - D-01 - T1')
    expect(wrapper.find('[data-testid="display-drift-warning"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="inline-slot-toggle-btn"]').exists()).toBe(false)

    // Override destination to A19 - 1 -> non-blocking amber drift warning appears
    const scanInput = wrapper.get('[data-testid="barcode-scan-input"]')
    await scanInput.setValue('A19 - 1')
    await scanInput.trigger('keyup.enter')
    await flushPromises()

    const driftWarning = wrapper.get('[data-testid="display-drift-warning"]')
    expect(driftWarning.text()).toContain('A20 - 2 (R.VALVE - D-01 - T1)')
    expect(driftWarning.text()).toContain('A19 - 1')
    expect(wrapper.find('[data-testid="inline-slot-toggle-btn"]').exists()).toBe(true)

    // Confirm remains non-blocking and submits to A19 - 1 without inline slot fields
    await wrapper.get('[data-testid="confirm-transfer-btn"]').trigger('click')
    await flushPromises()

    const submittedPayload = vi.mocked(wmsApi.executeReplenishmentTransfer).mock.calls[0]?.[0]
    expect(submittedPayload).toMatchObject({
      product_id: 71,
      from_location_id: 201,
      to_location_id: 211,
      quantity: 13,
      target_warehouse: 'A19'
    })
    expect(submittedPayload?.slot_room).toBeUndefined()
  })

  it('falls back to cross-building search in jumpToBlockerSKU when blocker SKU lives in another Display building', async () => {
    const sample = buildSampleSKUItems()
    const baseReady = sample.find(item => item.sku === 'SKU-READY-01')!
    const baseBlocked = sample.find(item => item.sku === 'SKU-BLOCKED')!

    const readyInA20: ReplenishmentSKUItem = {
      ...baseReady,
      key: '81',
      product_id: 81,
      sku: 'SKU-RDY-A20',
      target_warehouse: 'A20',
      home_display_confidence: 'SLOTTED'
    }
    const blockedInA19: ReplenishmentSKUItem = {
      ...baseBlocked,
      key: '82',
      product_id: 82,
      sku: 'SKU-BLK-A19',
      target_warehouse: 'A19',
      home_display_confidence: 'SLOTTED',
      blocking_skus: ['SKU-RDY-A20'],
      blocking_sku_details: [
        { sku: 'SKU-RDY-A20', status: 'ready', deficit_qty: 13, total_storage_qty: 1000 }
      ]
    }

    vi.mocked(wmsApi.fetchReplenishmentQueue).mockImplementation(async query => {
      const pool = [readyInA20, blockedInA19]
      const filtered = pool.filter(item => {
        if (query?.building && item.target_warehouse !== query.building) return false
        if (query?.search && !item.sku.toLowerCase().includes(query.search.toLowerCase())) return false
        return true
      })
      const tab = query?.tab || 'ready'
      const items = tab === 'all' ? filtered : filtered.filter(i => i.status === tab)
      return {
        items,
        counts: { ready: 1, shortage: 0, anomaly: 0, blocked: 1, actionable_skus: 1, actionable_orders: 2 },
        target_buildings: ['A19', 'A20'],
        source_floors: []
      }
    })

    const wrapper = mountReplenishment()
    await flushPromises()

    await wrapper.get('[data-testid="tab-blocked"]').trigger('click')
    await flushPromises()

    await wrapper.get('[data-testid="blocker-chip-SKU-BLK-A19-SKU-RDY-A20"]').trigger('click')
    await flushPromises()

    // First queries A19, gets 0 exact matches, then retries without building filter and resolves A20
    expect(wmsApi.fetchReplenishmentQueue).toHaveBeenLastCalledWith({
      tab: 'all',
      search: 'SKU-RDY-A20'
    })

    const { activeTab, selectedTargetBuilding } = useReplenishment()
    expect(activeTab.value).toBe('ready')
    expect(selectedTargetBuilding.value).toBe('')
    expect(wrapper.get('[data-testid="sku-row-SKU-RDY-A20"]').classes()).toContain('ring-primary/50')
    expect(wrapper.get('[data-testid="blocker-jump-banner"]').text()).toContain('SKU-RDY-A20')
  })

  it('mounts replenishment_display_confidence ContextualHelpTip in the Target column header', async () => {
    const wrapper = mountReplenishment()
    await flushPromises()

    expect(wrapper.find('[data-testid="th-target"] button[aria-haspopup="dialog"]').exists()).toBe(true)
  })
})
