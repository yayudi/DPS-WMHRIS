import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import { nextTick } from 'vue'
import HistoryModal from './HistoryModal.vue'
import { Z_LAYER } from '@/core/presentation/constants/zLayers'
import { clearCues } from '@/core/presentation/composables/useCue'
import { resetOverlayStack } from '@/core/presentation/composables/useOverlayStack'
import { stockApi } from '@/modules/wms/infrastructure/stock.api'

const { mockCopyToClipboard, mockGetLocations } = vi.hoisted(() => ({
  mockCopyToClipboard: vi.fn(),
  mockGetLocations: vi.fn()
}))

vi.mock('@/core/presentation/composables/useClipboard', () => ({
  useClipboard: () => ({ copyToClipboard: mockCopyToClipboard })
}))

vi.mock('@/modules/wms/infrastructure/stock.api', () => ({
  stockApi: {
    fetchStockHistory: vi.fn()
  }
}))

vi.mock('@/modules/master_data/application/masterData.store', () => ({
  useMasterDataStore: () => ({
    getLocations: mockGetLocations
  })
}))

const dispatchEscape = (): void => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
}

describe('HistoryModal.vue row context menu', () => {
  const mountedWrappers: VueWrapper[] = []

  const trackWrapper = <T extends VueWrapper>(wrapper: T): T => {
    mountedWrappers.push(wrapper)
    return wrapper
  }

  const mountModal = async () => {
    const wrapper = trackWrapper(
      mount(HistoryModal, {
        props: {
          show: false,
          product: { id: 99, name: 'Kabel HDMI 2M' }
        },
        attachTo: document.body,
        global: {
          plugins: [createTestingPinia({ createSpy: vi.fn })],
          stubs: {
            FontAwesomeIcon: {
              props: ['icon'],
              template: '<i :data-icon="String(icon)" />'
            },
            'font-awesome-icon': {
              props: ['icon'],
              template: '<i :data-icon="String(icon)" />'
            },
            DateRangeFilter: {
              template: '<div data-testid="date-range-filter-stub" />'
            }
          }
        }
      })
    )

    await wrapper.setProps({ show: true })
    await flushPromises()
    await nextTick()
    return wrapper
  }

  beforeEach(() => {
    vi.clearAllMocks()
    clearCues()
    resetOverlayStack()

    mockGetLocations.mockResolvedValue([
      { id: 10, code: 'GDG-UTAMA', name: 'Gudang Utama' },
      { id: 12, code: 'DSP-01', name: 'Display 01' }
    ])

    vi.mocked(stockApi.fetchStockHistory).mockResolvedValue({
      data: [
        {
          id: 501,
          created_at: '2026-12-17T08:00:00Z',
          movement_type: 'TRANSFER',
          quantity: 12,
          from_location: 'GDG-UTAMA',
          to_location: 'DSP-01',
          user: 'andi',
          notes: 'Replenish etalase depan'
        }
      ],
      pagination: {
        total: 1,
        page: 1,
        limit: 10,
        totalPages: 1
      }
    } as never)
  })

  afterEach(() => {
    while (mountedWrappers.length > 0) {
      mountedWrappers.pop()?.unmount()
    }
    vi.restoreAllMocks()
    clearCues()
    resetOverlayStack()
    document.body.innerHTML = ''
  })

  it('opens movement context menu at modal-scoped z-index, applies quick filters, copies notes, and dismisses Escape LIFO', async () => {
    const wrapper = await mountModal()
    const row = wrapper.find('[data-testid="history-movement-row"]')
    expect(row.exists()).toBe(true)

    // Right-click movement row
    await row.trigger('contextmenu', { clientX: 150, clientY: 180 })
    await nextTick()

    const menuEl = document.body.querySelector('[role="menu"]') as HTMLElement | null
    expect(menuEl).not.toBeNull()
    expect(menuEl?.style.zIndex).toBe(String(Z_LAYER.modal + Z_LAYER.modalChildOffset))
    expect(menuEl?.textContent).toContain('TRANSFER')

    const items = Array.from(menuEl?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])
    // Filter by Type, Filter by Location, Filter by User, Copy Notes, Copy User
    expect(items).toHaveLength(5)

    // First Escape closes only the context menu; HistoryModal remains open
    dispatchEscape()
    await nextTick()
    expect(document.body.querySelector('[role="menu"]')).toBeNull()
    expect(wrapper.emitted('close')).toBeFalsy()

    // Re-open via ellipsis button and trigger Filter by Type
    const menuBtn = wrapper.find('[data-testid="history-row-menu-btn"]')
    await menuBtn.trigger('click')
    await nextTick()
    const filterTypeItem = document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')[0]
    filterTypeItem.click()
    await flushPromises()
    await nextTick()

    expect(stockApi.fetchStockHistory).toHaveBeenLastCalledWith(99, 1, 'TRANSFER', '', '', 'all', '')

    // Re-open and trigger Filter by Location (matches DSP-01 -> id 12)
    await wrapper.find('[data-testid="history-row-menu-btn"]').trigger('click')
    await nextTick()
    const filterLocationItem = document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')[1]
    filterLocationItem.click()
    await flushPromises()
    await nextTick()

    expect(stockApi.fetchStockHistory).toHaveBeenLastCalledWith(99, 1, 'TRANSFER', '', '', 12, '')

    // Re-open and trigger Copy Notes
    await wrapper.find('[data-testid="history-row-menu-btn"]').trigger('click')
    await nextTick()
    const copyNotesItem = document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')[3]
    copyNotesItem.click()
    await nextTick()

    expect(mockCopyToClipboard).toHaveBeenCalledWith('Replenish etalase depan', expect.any(String))

    // Final Escape closes HistoryModal
    dispatchEscape()
    await nextTick()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})
