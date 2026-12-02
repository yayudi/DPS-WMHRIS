import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import ReplenishmentQueue from '@/modules/wms/presentation/views/ReplenishmentQueue.vue'
import {
  buildGroupedPickList,
  calculateDeadlineSla,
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
    const readyRow = wrapper.get('[data-testid="sku-row-SKU-READY-01"]')
    expect(readyRow.text()).toContain('SKU-READY-01')
    expect(readyRow.text()).toContain('A12')
    expect(readyRow.text()).toContain('2 Order')
    expect(readyRow.text()).toContain('Terlewat 34h')
    expect(readyRow.text()).not.toContain('815j')
    expect(readyRow.text()).toContain('Display 2')
    expect(readyRow.text()).toContain('Butuh 15')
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
    expect(zeroRow.text()).toContain('Lihat Detail')
    expect(zeroRow.text()).not.toContain('Pindah Stok')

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

  it('separates co-item blocked SKUs into Blocked tab, disables reconcile button, and excludes them from onHoldCount', async () => {
    const wrapper = mountReplenishment()
    await flushPromises()

    const { onHoldCount } = useReplenishment()
    expect(onHoldCount.value).toBe(3)

    await wrapper.get('[data-testid="tab-blocked"]').trigger('click')
    await flushPromises()

    const blockedRow = wrapper.get('[data-testid="sku-row-SKU-BLOCKED"]')
    expect(blockedRow.text()).toContain('Blocked by other SKU')
    expect(blockedRow.text()).toContain('Pemblokir: SKU-READY-01')

    expect(wrapper.find('[data-testid="reconcile-btn-SKU-BLOCKED"]').exists()).toBe(false)
    const disabledBtn = wrapper.get('[data-testid="reconcile-disabled-btn-SKU-BLOCKED"]')
    expect((disabledBtn.element as HTMLButtonElement).disabled).toBe(true)

    await wrapper.get('[data-testid="expand-orders-SKU-BLOCKED"]').trigger('click')
    await flushPromises()

    const expanded = wrapper.get('[data-testid="expanded-orders-SKU-BLOCKED"]')
    expect(expanded.text()).toContain('INV/2026/006')
    expect(expanded.text()).toContain('Pemblokir: SKU-READY-01')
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
    expect(expandMulti.classes()).toContain('focus:outline-none')
    expect(expandMulti.classes()).toContain('focus-visible:ring-2')
    expect(expandMulti.classes()).toContain('focus-visible:ring-blue-500/40')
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
})
