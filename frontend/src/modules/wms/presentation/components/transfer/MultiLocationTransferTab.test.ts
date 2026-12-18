import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import { defineComponent, effectScope, nextTick, ref } from 'vue'
import MultiLocationTransferTab, {
  type DetailedTransferRow,
  type ProductStockDetail,
  type SelectedTransferProduct,
  type TransferLocationOption
} from './MultiLocationTransferTab.vue'
import BaseSelect from '@/core/presentation/components/ui/BaseSelect.vue'
import { Z_LAYER } from '@/core/presentation/constants/zLayers'
import { clearCues, cue } from '@/core/presentation/composables/useCue'
import { resetOverlayStack, useOverlayLayer } from '@/core/presentation/composables/useOverlayStack'

const {
  mockToast,
  mockCopyToClipboard,
  mockCopyBatchToClipboard,
  mockIsMobile,
  mockFetchProductStockDetails,
  mockProcessBatchMovement,
  mockFocusInput
} = vi.hoisted(() => ({
  mockToast: vi.fn(),
  mockCopyToClipboard: vi.fn(),
  mockCopyBatchToClipboard: vi.fn(),
  mockIsMobile: { value: false },
  mockFetchProductStockDetails: vi.fn(),
  mockProcessBatchMovement: vi.fn(),
  mockFocusInput: vi.fn()
}))

vi.mock('@/core/presentation/composables/useToast', () => ({
  useToast: () => ({ toast: mockToast })
}))

vi.mock('@/core/presentation/composables/useClipboard', () => ({
  useClipboard: () => ({ copyToClipboard: mockCopyToClipboard })
}))

vi.mock('@/modules/wms/presentation/composables/useBatchClipboard', () => ({
  useBatchClipboard: () => ({ copyBatchToClipboard: mockCopyBatchToClipboard })
}))

vi.mock('@/core/presentation/composables/useMobile', () => ({
  useMobile: () => ({
    isMobile: ref(mockIsMobile.value)
  })
}))

vi.mock('@/modules/master_data/infrastructure/product.api', () => ({
  productApi: {
    fetchProductStockDetails: mockFetchProductStockDetails
  }
}))

vi.mock('@/modules/wms/infrastructure/stock.api', () => ({
  stockApi: {
    processBatchMovement: mockProcessBatchMovement
  }
}))

const ProductSearchSelectorStub = defineComponent({
  name: 'ProductSearchSelector',
  props: {
    modelValue: {
      type: Object as () => SelectedTransferProduct | null,
      default: null
    },
    placeholder: {
      type: String,
      default: ''
    },
    inStockOnly: {
      type: Boolean,
      default: false
    }
  },
  emits: ['update:modelValue'],
  setup(_, { expose }) {
    expose({ focusInput: mockFocusInput })
    return {}
  },
  template: '<div data-testid="product-search-stub" />'
})

const ALL_LOCATIONS: TransferLocationOption[] = [
  { id: 1, code: 'GUDANG-A', name: 'Gudang Utama' },
  { id: 2, code: 'TOKO-B', name: 'Toko Cabang B' },
  { id: 3, code: 'TOKO-C', name: 'Toko Cabang C' }
]

const createDraftRow = (overrides: Partial<DetailedTransferRow> = {}): DetailedTransferRow => ({
  id: 'row-1',
  productId: 101,
  sku: 'SKU-101',
  name: 'Kabel HDMI 2M',
  price: 55000,
  fromLocationId: 1,
  fromLocationCode: 'GUDANG-A',
  toLocationId: 2,
  toLocationCode: 'TOKO-B',
  quantity: 4,
  maxQuantity: 10,
  availableStocks: [
    { location_id: 1, location_code: 'GUDANG-A', quantity: 10 },
    { location_id: 2, location_code: 'TOKO-B', quantity: 4 }
  ],
  ...overrides
})

const seedBatchDraft = (rows: DetailedTransferRow[]): void => {
  localStorage.setItem('draft-ml-batch', JSON.stringify(rows))
}

const readBatchDraft = (): DetailedTransferRow[] => {
  const raw = localStorage.getItem('draft-ml-batch')
  return raw ? (JSON.parse(raw) as DetailedTransferRow[]) : []
}

const dispatchEscape = (): void => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
}

describe('MultiLocationTransferTab.vue — validation, pooled stock, safe clear, and context menu', () => {
  const mountedWrappers: VueWrapper[] = []

  const trackWrapper = <T extends VueWrapper>(wrapper: T): T => {
    mountedWrappers.push(wrapper)
    return wrapper
  }

  const mountTab = () =>
    trackWrapper(
      mount(MultiLocationTransferTab, {
        props: {
          allLocations: ALL_LOCATIONS,
          isLoadingLocations: false
        },
        attachTo: document.body,
        global: {
          plugins: [createTestingPinia({ createSpy: vi.fn })],
          stubs: {
            ProductSearchSelector: ProductSearchSelectorStub,
            FontAwesomeIcon: {
              props: ['icon'],
              template: '<i :data-icon="String(icon)" />'
            },
            'font-awesome-icon': {
              props: ['icon'],
              template: '<i :data-icon="String(icon)" />'
            }
          }
        }
      })
    )

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    clearCues()
    resetOverlayStack()
    mockIsMobile.value = false
    mockFetchProductStockDetails.mockResolvedValue([])
    mockProcessBatchMovement.mockResolvedValue({ message: 'Batch transfer berhasil' })
  })

  afterEach(() => {
    while (mountedWrappers.length > 0) {
      mountedWrappers.pop()?.unmount()
    }
    vi.restoreAllMocks()
    localStorage.clear()
    clearCues()
    resetOverlayStack()
    document.body.innerHTML = ''
  })

  it('validates top form quantity (NaN, < 1, > origin stock) and deduplicates while persisting price on addItemToBatch', async () => {
    const stockDetails: ProductStockDetail[] = [
      { location_id: 1, location_code: 'GUDANG-A', quantity: 10 },
      { location_id: 2, location_code: 'TOKO-B', quantity: 4 }
    ]
    mockFetchProductStockDetails.mockResolvedValue(stockDetails)

    const wrapper = mountTab()
    const productSearch = wrapper.findComponent(ProductSearchSelectorStub)
    const selects = wrapper.findAllComponents(BaseSelect)
    expect(selects).toHaveLength(2)

    const productV1: SelectedTransferProduct = {
      id: 101,
      sku: 'SKU-101',
      name: 'Adapter USB-C',
      price: 85000
    }
    productSearch.vm.$emit('update:modelValue', productV1)
    await flushPromises()
    await nextTick()

    selects[0].vm.$emit('update:modelValue', stockDetails[0])
    selects[1].vm.$emit('update:modelValue', ALL_LOCATIONS[1])
    await nextTick()

    const topQtyInput = wrapper.find('input[type="number"]')

    // NaN -> resets to 1
    await topQtyInput.setValue('')
    await topQtyInput.trigger('blur')
    expect((topQtyInput.element as HTMLInputElement).value).toBe('1')

    // < 1 -> resets to 1
    await topQtyInput.setValue('0')
    await topQtyInput.trigger('blur')
    expect((topQtyInput.element as HTMLInputElement).value).toBe('1')

    // > fromLocation.quantity (10) -> clamps to 10 + warning toast
    await topQtyInput.setValue('25')
    await topQtyInput.trigger('blur')
    expect((topQtyInput.element as HTMLInputElement).value).toBe('10')
    expect(mockToast).toHaveBeenCalledWith(expect.any(String), 'warning')

    // Add initial item with quantity 4
    await topQtyInput.setValue('4')
    const addButton = wrapper.find('button i[data-icon="fa-solid fa-plus"]').element.parentElement as HTMLButtonElement
    addButton.click()
    await nextTick()

    expect(mockFocusInput).toHaveBeenCalledTimes(1)
    let saved = readBatchDraft()
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({
      productId: 101,
      sku: 'SKU-101',
      name: 'Adapter USB-C',
      price: 85000,
      fromLocationId: 1,
      toLocationId: 2,
      quantity: 4,
      maxQuantity: 10
    })

    // Re-add same (SKU, From, To) with updated price and quantity 8 -> dedupes, caps at 10, updates price
    const productV2: SelectedTransferProduct = { ...productV1, price: 90000 }
    productSearch.vm.$emit('update:modelValue', productV2)
    await flushPromises()
    await nextTick()

    selects[0].vm.$emit('update:modelValue', stockDetails[0])
    await nextTick()
    await topQtyInput.setValue('8')
    addButton.click()
    await nextTick()

    saved = readBatchDraft()
    expect(saved).toHaveLength(1)
    expect(saved[0].quantity).toBe(10)
    expect(saved[0].price).toBe(90000)
    expect(mockToast).toHaveBeenCalledWith(expect.any(String), 'warning')
  })

  it('duplicates rows with unique UUID, cloned availableStocks, remaining headroom, and blocks pooled origin over-allocation on submit', async () => {
    seedBatchDraft([
      createDraftRow({
        id: 'orig-row',
        quantity: 7,
        maxQuantity: 10
      })
    ])

    const wrapper = mountTab()
    await nextTick()

    await wrapper.find('[data-testid="multi-transfer-duplicate-btn"]').trigger('click')
    await nextTick()

    const duplicatedDraft = readBatchDraft()
    expect(duplicatedDraft).toHaveLength(2)
    expect(duplicatedDraft[1].id).not.toBe('orig-row')
    expect(duplicatedDraft[1].quantity).toBe(3)
    expect(duplicatedDraft[1].availableStocks).toEqual(duplicatedDraft[0].availableStocks)

    // Change second row destination to TOKO-C and increase quantity to 5 -> pooled total = 7 + 5 = 12 > 10
    const rows = wrapper.findAll('[data-testid="multi-transfer-row"]')
    expect(rows).toHaveLength(2)
    const row2Selects = rows[1].findAll('select')
    await row2Selects[1].setValue('3')
    const row2QtyInput = rows[1].find('input[type="number"]')
    await row2QtyInput.setValue('5')
    await row2QtyInput.trigger('blur')
    await nextTick()

    // Both pooled rows highlight danger when pool total exceeds maxQuantity
    expect(rows[0].find('input[type="number"]').classes()).toContain('border-danger')
    expect(rows[1].find('input[type="number"]').classes()).toContain('border-danger')

    // Submit is blocked with 'error' toast and never hits stockApi
    await wrapper.find('[data-testid="multi-transfer-submit-btn"]').trigger('click')
    await flushPromises()
    expect(mockProcessBatchMovement).not.toHaveBeenCalled()
    expect(mockToast).toHaveBeenCalledWith(expect.any(String), 'error')

    // Bring row 2 back within pool headroom (3 -> total 10) and submit cleanly
    await row2QtyInput.setValue('3')
    await row2QtyInput.trigger('blur')
    await nextTick()

    await wrapper.find('[data-testid="multi-transfer-submit-btn"]').trigger('click')
    await flushPromises()
    expect(mockProcessBatchMovement).toHaveBeenCalledTimes(1)
    expect(mockProcessBatchMovement).toHaveBeenCalledWith({
      type: 'TRANSFER_MULTI',
      notes: '',
      movements: [
        { productId: 101, sku: 'SKU-101', quantity: 7, fromLocationId: 1, toLocationId: 2 },
        { productId: 101, sku: 'SKU-101', quantity: 3, fromLocationId: 1, toLocationId: 3 }
      ]
    })
    expect(mockToast).toHaveBeenCalledWith('Batch transfer berhasil', 'success')
    expect(wrapper.findAll('[data-testid="multi-transfer-row"]')).toHaveLength(0)
  })

  it('guards Clear All with cue.confirm, preserving items on cancel and clearing on confirm', async () => {
    seedBatchDraft([
      createDraftRow({ id: 'row-a' }),
      createDraftRow({ id: 'row-b', toLocationId: 3, toLocationCode: 'TOKO-C', quantity: 2 })
    ])

    const confirmSpy = vi.spyOn(cue, 'confirm')
    const wrapper = mountTab()
    await nextTick()

    confirmSpy.mockResolvedValueOnce(false)
    await wrapper.find('[data-testid="multi-transfer-clear-btn"]').trigger('click')
    await flushPromises()

    expect(confirmSpy).toHaveBeenCalledTimes(1)
    expect(wrapper.findAll('[data-testid="multi-transfer-row"]')).toHaveLength(2)

    confirmSpy.mockResolvedValueOnce(true)
    await wrapper.find('[data-testid="multi-transfer-clear-btn"]').trigger('click')
    await flushPromises()

    expect(confirmSpy).toHaveBeenCalledTimes(2)
    expect(wrapper.findAll('[data-testid="multi-transfer-row"]')).toHaveLength(0)
  })

  it('opens desktop context menu with #header route badge, copy, single-item sticker print, pooled Set to Max Stock, duplicate, and delete', async () => {
    seedBatchDraft([
      createDraftRow({
        id: 'row-ctx',
        sku: 'SKU-CTX',
        name: 'Kabel HDMI 2M',
        price: 55000,
        quantity: 3,
        maxQuantity: 10
      })
    ])

    const wrapper = mountTab()
    await nextTick()

    const row = wrapper.find('[data-testid="multi-transfer-row"]')
    await row.trigger('contextmenu', { clientX: 160, clientY: 180 })
    await nextTick()

    const menuEl = document.body.querySelector('[role="menu"]') as HTMLElement | null
    expect(menuEl).not.toBeNull()
    expect(menuEl?.style.zIndex).toBe(String(Z_LAYER.popover))
    expect(menuEl?.textContent).toContain('Kabel HDMI 2M')
    expect(menuEl?.textContent).toContain('SKU-CTX')
    expect(menuEl?.textContent).toContain('GUDANG-A')
    expect(menuEl?.textContent).toContain('TOKO-B')
    expect(menuEl?.textContent).toContain('/ 10')

    // Copy SKU, Copy Name, Print Sticker, Set to Max Stock, Swap, Duplicate, Delete -> 7 items
    const menuItems = Array.from(menuEl?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])
    expect(menuItems).toHaveLength(7)

    // 1. Copy SKU
    menuItems[0].click()
    await nextTick()
    expect(mockCopyToClipboard).toHaveBeenCalledWith('SKU-CTX', expect.any(String))

    // 2. Copy Product Name via ellipsis trigger
    await wrapper.find('[data-testid="multi-transfer-menu-btn"]').trigger('click')
    await nextTick()
    Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))[1].click()
    await nextTick()
    expect(mockCopyToClipboard).toHaveBeenCalledWith('Kabel HDMI 2M', expect.any(String))

    // 3. Print Sticker emits single-item payload with price and quantity
    await wrapper.find('[data-testid="multi-transfer-menu-btn"]').trigger('click')
    await nextTick()
    const printBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).find(
      btn => btn.querySelector('i[data-icon="fa-solid fa-print"]') !== null
    )
    expect(printBtn).toBeDefined()
    printBtn?.click()
    await nextTick()
    expect(wrapper.emitted('print-sticker')).toEqual([
      [{ sku: 'SKU-CTX', name: 'Kabel HDMI 2M', price: 55000, quantity: 3 }]
    ])

    // 4. Duplicate via context menu -> row 2 starts at qty 3 (pooled total 6 / 10)
    await wrapper.find('[data-testid="multi-transfer-menu-btn"]').trigger('click')
    await nextTick()
    const dupBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).find(
      btn => btn.querySelector('i[data-icon="fa-solid fa-copy"]') !== null
    )
    dupBtn?.click()
    await nextTick()
    expect(wrapper.findAll('[data-testid="multi-transfer-row"]')).toHaveLength(2)

    // 5. Set to Max Stock on row 2 uses pooled remaining headroom (10 - 3 = 7)
    const menuBtns = wrapper.findAll('[data-testid="multi-transfer-menu-btn"]')
    await menuBtns[1].trigger('click')
    await nextTick()
    const setMaxBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).find(
      btn => btn.querySelector('i[data-icon="fa-solid fa-arrow-up-right-dots"]') !== null
    )
    expect(setMaxBtn).toBeDefined()
    expect(setMaxBtn?.textContent).toContain('7')
    setMaxBtn?.click()
    await nextTick()
    expect(readBatchDraft()[1].quantity).toBe(7)

    // Re-open on row 2 -> Set to Max Stock is now hidden because quantity === remainingMax (7)
    await wrapper.findAll('[data-testid="multi-transfer-menu-btn"]')[1].trigger('click')
    await nextTick()
    const hiddenSetMax = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).find(
      btn => btn.querySelector('i[data-icon="fa-solid fa-arrow-up-right-dots"]') !== null
    )
    expect(hiddenSetMax).toBeUndefined()

    // 6. Delete row 2 via context menu
    const deleteBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).find(
      btn => btn.querySelector('i[data-icon="fa-solid fa-trash"]') !== null
    )
    deleteBtn?.click()
    await nextTick()
    expect(wrapper.findAll('[data-testid="multi-transfer-row"]')).toHaveLength(1)
    expect(document.body.querySelector('[role="menu"]')).toBeNull()
  })

  it('conditionally shows Swap Origin & Destination only when destination has stock and clamps quantity on swap', async () => {
    seedBatchDraft([
      createDraftRow({
        id: 'row-no-swap',
        fromLocationId: 1,
        fromLocationCode: 'GUDANG-A',
        toLocationId: 3,
        toLocationCode: 'TOKO-C',
        quantity: 6,
        maxQuantity: 10
      }),
      createDraftRow({
        id: 'row-swappable',
        fromLocationId: 1,
        fromLocationCode: 'GUDANG-A',
        toLocationId: 2,
        toLocationCode: 'TOKO-B',
        quantity: 8,
        maxQuantity: 10
      })
    ])

    const wrapper = mountTab()
    await nextTick()
    const menuBtns = wrapper.findAll('[data-testid="multi-transfer-menu-btn"]')

    // Row 1 destination TOKO-C has no entry in availableStocks -> Swap hidden
    await menuBtns[0].trigger('click')
    await nextTick()
    const missingSwap = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).find(
      btn => btn.querySelector('i[data-icon="fa-solid fa-right-left"]') !== null
    )
    expect(missingSwap).toBeUndefined()
    dispatchEscape()
    await nextTick()

    // Row 2 destination TOKO-B has stock 4 -> Swap shown, updates locations/maxQuantity, clamps 8 -> 4
    await menuBtns[1].trigger('click')
    await nextTick()
    const swapBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).find(
      btn => btn.querySelector('i[data-icon="fa-solid fa-right-left"]') !== null
    )
    expect(swapBtn).toBeDefined()
    swapBtn?.click()
    await nextTick()

    const updated = readBatchDraft()[1]
    expect(updated.fromLocationId).toBe(2)
    expect(updated.fromLocationCode).toBe('TOKO-B')
    expect(updated.toLocationId).toBe(1)
    expect(updated.toLocationCode).toBe('GUDANG-A')
    expect(updated.maxQuantity).toBe(4)
    expect(updated.quantity).toBe(4)
    expect(mockToast).toHaveBeenCalledWith(expect.any(String), 'warning')
  })

  it('opens mobile bottom action sheet with Duplicate parity and unwinds Escape in LIFO overlay order', async () => {
    mockIsMobile.value = true
    seedBatchDraft([
      createDraftRow({
        id: 'row-mob',
        quantity: 3,
        maxQuantity: 10
      })
    ])

    const wrapper = mountTab()
    await nextTick()

    // Inline desktop Duplicate button is hidden on mobile cards
    expect(wrapper.find('[data-testid="multi-transfer-duplicate-btn"]').exists()).toBe(false)

    // Register a lower overlay layer to verify LIFO Escape unwinding
    const onLowerEscape = vi.fn()
    const lowerActive = ref(true)
    const scope = effectScope()
    scope.run(() => {
      useOverlayLayer(lowerActive, {
        kind: 'popover',
        onDismiss: () => {
          onLowerEscape()
          lowerActive.value = false
        }
      })
    })
    await nextTick()

    await wrapper.find('[data-testid="multi-transfer-menu-btn"]').trigger('click')
    await nextTick()

    const sheetPanel = document.body.querySelector('.sheet-panel[role="menu"]') as HTMLElement | null
    expect(sheetPanel).not.toBeNull()
    expect(sheetPanel?.querySelector('[data-testid="context-menu-cancel"]')).not.toBeNull()

    // First Escape closes only the mobile action sheet; lower layer stays intact
    dispatchEscape()
    await nextTick()
    expect(document.body.querySelector('.sheet-panel[role="menu"]')).toBeNull()
    expect(onLowerEscape).not.toHaveBeenCalled()

    // Second Escape dismisses the lower overlay layer
    dispatchEscape()
    await nextTick()
    expect(onLowerEscape).toHaveBeenCalledTimes(1)
    scope.stop()

    // Re-open mobile action sheet and invoke Duplicate
    await wrapper.find('[data-testid="multi-transfer-menu-btn"]').trigger('click')
    await nextTick()
    const dupBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).find(
      btn => btn.querySelector('i[data-icon="fa-solid fa-copy"]') !== null
    )
    expect(dupBtn).toBeDefined()
    dupBtn?.click()
    await nextTick()

    expect(wrapper.findAll('[data-testid="multi-transfer-row"]')).toHaveLength(2)
  })
})
