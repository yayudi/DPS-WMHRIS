import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import ProductTable, { type WmsProductRow } from './ProductTable.vue'
import { Z_LAYER } from '@/core/presentation/constants/zLayers'
import { clearCues } from '@/core/presentation/composables/useCue'
import { hasOpenOverlay, resetOverlayStack } from '@/core/presentation/composables/useOverlayStack'

vi.mock('@/core/presentation/composables/useClipboard', () => ({
  useClipboard: () => ({ copyToClipboard: vi.fn() })
}))

vi.mock('@/modules/master_data/infrastructure/product.api', () => ({
  productApi: {
    fetchProductById: vi.fn().mockResolvedValue({ components: [] }),
    fetchProductLastPriceUpdate: vi.fn().mockResolvedValue(null)
  }
}))

const sampleProducts: WmsProductRow[] = [
  {
    id: 101,
    name: 'Kemeja Polos Hitam',
    sku: 'KMJ-BLK-01',
    category_name: 'Kemeja',
    weight: 250,
    price: 95000,
    totalStock: 18,
    thumbnail_path: 'thumb/kmj.webp',
    stock_locations: [
      {
        location_id: 7,
        location_code: 'GDG-A1',
        quantity: 18,
        building: 'Gudang Utama',
        floor: 1,
        purpose: 'GUDANG',
        slots: [{ id: 1, formatted_coordinate: 'R1 - Rak A - T1', is_primary: true }]
      }
    ]
  }
]

const defaultVisibleColumns = new Set(['sku', 'category', 'weight', 'dimension', 'price', 'location', 'stock'])

describe('ProductTable.vue', () => {
  const originalMatchMedia = window.matchMedia
  const mountedWrappers: VueWrapper[] = []

  const stubMatchMedia = (matches: boolean) => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn()
    })) as unknown as typeof window.matchMedia
  }

  const trackWrapper = <T extends VueWrapper>(wrapper: T): T => {
    mountedWrappers.push(wrapper)
    return wrapper
  }

  const mountTable = (permissions: string[] = ['stock_adjustment.manage', 'product.manage'], mobileLayout = 'card') =>
    trackWrapper(
      mount(ProductTable, {
        props: {
          products: sampleProducts,
          activeView: 'all',
          visibleColumns: defaultVisibleColumns,
          mobileLayout
        },
        attachTo: document.body,
        global: {
          plugins: [
            createTestingPinia({
              createSpy: vi.fn,
              stubActions: false,
              initialState: {
                auth: {
                  user: {
                    id: 1,
                    role_id: 2,
                    permissions
                  }
                }
              }
            })
          ],
          stubs: {
            Teleport: true,
            ProductThumbnail: true,
            'font-awesome-icon': true
          }
        }
      })
    )

  beforeEach(() => {
    vi.clearAllMocks()
    clearCues()
    resetOverlayStack()
    stubMatchMedia(false)
  })

  afterEach(() => {
    while (mountedWrappers.length > 0) {
      mountedWrappers.pop()?.unmount()
    }
    vi.restoreAllMocks()
    clearCues()
    resetOverlayStack()
    window.matchMedia = originalMatchMedia
    document.body.style.overflow = ''
    document.body.innerHTML = ''
  })

  it('opens BaseContextMenu via row right-click and desktop ellipsis with #header, overlay stack registration, and action emits', async () => {
    const wrapper = mountTable()

    // Right-click desktop row opens BaseContextMenu with product header and overlay registration
    const row = wrapper.find('[data-testid="wms-product-row"]')
    await row.trigger('contextmenu', { clientX: 240, clientY: 180 })
    await flushPromises()

    expect(hasOpenOverlay()).toBe(true)
    const menu = wrapper.find('[role="menu"]')
    expect(menu.exists()).toBe(true)
    expect(menu.attributes('style')).toContain(`z-index: ${Z_LAYER.popover}`)
    expect(wrapper.find('[data-testid="wms-product-menu-header"]').text()).toContain('Kemeja Polos Hitam')
    expect(wrapper.find('[data-testid="wms-product-menu-header"]').text()).toContain('KMJ-BLK-01')

    // Escape dismisses BaseContextMenu cleanly via useOverlayStack
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await flushPromises()
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    expect(hasOpenOverlay()).toBe(false)

    // Clicking desktop ellipsis does NOT emit row-click openEdit; toggles closed on second click
    const ellipsisBtn = wrapper.find('[data-testid="wms-product-menu-btn"]')
    await ellipsisBtn.trigger('click', { clientX: 500, clientY: 200 })
    await flushPromises()
    expect(wrapper.emitted('openEdit')).toBeUndefined()
    expect(wrapper.find('[role="menu"]').exists()).toBe(true)

    await ellipsisBtn.trigger('click', { clientX: 500, clientY: 200 })
    await flushPromises()
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)

    // Selecting Transfer and Delete actions emits exact payloads
    await ellipsisBtn.trigger('click', { clientX: 500, clientY: 200 })
    await flushPromises()
    const transferBtn = wrapper.findAll('[role="menuitem"]').find(item => item.text().includes('Transfer Stok'))
    expect(transferBtn).toBeDefined()
    await transferBtn!.trigger('click')
    await flushPromises()
    expect(wrapper.emitted('openTransfer')?.[0]).toEqual([sampleProducts[0]])

    await ellipsisBtn.trigger('click', { clientX: 500, clientY: 200 })
    await flushPromises()
    const deleteBtn = wrapper.findAll('[role="menuitem"]').find(item => item.classes().includes('text-danger'))
    expect(deleteBtn).toBeDefined()
    await deleteBtn!.trigger('click')
    await flushPromises()
    expect(wrapper.emitted('delete')?.[0]).toEqual([sampleProducts[0]])
  })

  it('omits permission-gated actions when user lacks stock_adjustment.manage and product.manage', async () => {
    const wrapper = mountTable([])

    await wrapper.find('[data-testid="wms-product-menu-btn"]').trigger('click', { clientX: 300, clientY: 200 })
    await flushPromises()

    const items = wrapper.findAll('[role="menuitem"]')
    expect(items).toHaveLength(4)
    expect(items.some(item => item.classes().includes('text-danger'))).toBe(false)
  })

  it('opens mobile bottom action sheet on mobile viewports via card ellipsis button', async () => {
    stubMatchMedia(true)
    const wrapper = mountTable(['stock_adjustment.manage', 'product.manage'], 'card')

    await wrapper.find('[data-testid="wms-product-mobile-menu-btn"]').trigger('click', { clientX: 180, clientY: 160 })
    await flushPromises()

    expect(wrapper.find('[data-testid="context-menu-backdrop"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="context-menu-cancel"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="wms-product-menu-header"]').text()).toContain('Kemeja Polos Hitam')

    await wrapper.find('[data-testid="context-menu-cancel"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="context-menu-backdrop"]').exists()).toBe(false)
  })

  it('coordinates interactive location tooltip with BaseContextMenu and Escape overlay dismissal', async () => {
    const wrapper = mountTable()

    // Open location tooltip -> registered on overlay stack, dismissed by Escape
    const locationCell = wrapper.find('.location-cell')
    await locationCell.trigger('click')
    await flushPromises()
    expect(wrapper.find('.tooltip-teleported').exists()).toBe(true)
    expect(hasOpenOverlay()).toBe(true)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await flushPromises()
    expect(wrapper.find('.tooltip-teleported').exists()).toBe(false)
    expect(hasOpenOverlay()).toBe(false)

    // Re-open location tooltip -> opening context menu closes location tooltip automatically
    await locationCell.trigger('click')
    await flushPromises()
    expect(wrapper.find('.tooltip-teleported').exists()).toBe(true)

    await wrapper.find('[data-testid="wms-product-menu-btn"]').trigger('click', { clientX: 400, clientY: 200 })
    await flushPromises()
    expect(wrapper.find('.tooltip-teleported').exists()).toBe(false)
    expect(wrapper.find('[role="menu"]').exists()).toBe(true)
  })

  it('opens mobile-safe DetailPopover for location and VAT price on touch viewports and mounts virtual stock tip', async () => {
    stubMatchMedia(true)
    const packageProduct: WmsProductRow = {
      ...sampleProducts[0],
      id: 202,
      sku: 'PKG-01',
      is_package: true,
      totalStock: 0,
      components: [{ component_product_id: 101, name: 'Item A', sku: 'ITM-A', quantity: 2, stock_available: 10 }]
    }

    const wrapper = trackWrapper(
      mount(ProductTable, {
        props: {
          products: [packageProduct],
          activeView: 'all',
          visibleColumns: defaultVisibleColumns,
          mobileLayout: 'card'
        },
        attachTo: document.body,
        global: {
          plugins: [
            createTestingPinia({
              createSpy: vi.fn,
              stubActions: false,
              initialState: {
                auth: {
                  user: { id: 1, role_id: 2, permissions: ['product_price.view'] }
                }
              }
            })
          ],
          stubs: {
            Teleport: true,
            ProductThumbnail: true,
            'font-awesome-icon': true
          }
        }
      })
    )
    await flushPromises()

    // Virtual stock badge uses mobile-safe ContextualHelpTip instead of hover-only [V] span
    expect(wrapper.find('span[title="Stok virtual"]').exists()).toBe(false)
    expect(wrapper.findAll('button[aria-haspopup="dialog"]').length).toBeGreaterThanOrEqual(1)

    // Location DetailPopover renders on mobile
    await wrapper.find('.location-cell').trigger('click')
    await flushPromises()
    expect(wrapper.find('.tooltip-teleported').exists()).toBe(true)

    // Price info button opens VAT DetailPopover on mobile and closes on Escape
    await wrapper.find('[data-testid="wms-price-detail-trigger"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('.tooltip-teleported').exists()).toBe(false)
    expect(wrapper.find('.price-tooltip-teleported').exists()).toBe(true)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await flushPromises()
    expect(wrapper.find('.price-tooltip-teleported').exists()).toBe(false)
  })
})
