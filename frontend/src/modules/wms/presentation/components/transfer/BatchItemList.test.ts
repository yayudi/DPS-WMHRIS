import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import { defineComponent, nextTick, reactive, ref } from 'vue'
import BatchItemList, { type BatchActiveTab, type BatchItemRow } from './BatchItemList.vue'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import { Z_LAYER } from '@/core/presentation/constants/zLayers'
import { clearCues } from '@/core/presentation/composables/useCue'
import { resetOverlayStack } from '@/core/presentation/composables/useOverlayStack'

const { mockToast, mockCopyToClipboard, mockIsMobile } = vi.hoisted(() => ({
  mockToast: vi.fn(),
  mockCopyToClipboard: vi.fn(),
  mockIsMobile: { value: false }
}))

vi.mock('@/core/presentation/composables/useToast', () => ({
  useToast: () => ({ toast: mockToast })
}))

vi.mock('@/core/presentation/composables/useClipboard', () => ({
  useClipboard: () => ({ copyToClipboard: mockCopyToClipboard })
}))

vi.mock('@/core/presentation/composables/useMobile', () => ({
  useMobile: () => ({
    isMobile: ref(mockIsMobile.value)
  })
}))

const dispatchEscape = (): void => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
}

describe('BatchItemList.vue — validation, a11y, and dual-host context menu', () => {
  const mountedWrappers: VueWrapper[] = []

  const trackWrapper = <T extends VueWrapper>(wrapper: T): T => {
    mountedWrappers.push(wrapper)
    return wrapper
  }

  const commonGlobal = () => ({
    plugins: [createTestingPinia({ createSpy: vi.fn })],
    stubs: {
      FontAwesomeIcon: {
        props: ['icon'],
        template: '<i :data-icon="String(icon)" />'
      },
      'font-awesome-icon': {
        props: ['icon'],
        template: '<i :data-icon="String(icon)" />'
      }
    }
  })

  const mountList = (items: BatchItemRow[], activeTab: BatchActiveTab) =>
    trackWrapper(
      mount(BatchItemList, {
        props: {
          items,
          activeTab
        },
        attachTo: document.body,
        global: commonGlobal()
      })
    )

  beforeEach(() => {
    vi.clearAllMocks()
    clearCues()
    resetOverlayStack()
    mockIsMobile.value = false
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

  it('clamps TRANSFER quantities against finite current_stock and safely skips upper clamp when current_stock is omitted', async () => {
    const items = reactive<BatchItemRow[]>([
      { _id: 1, sku: 'SKU-01', name: 'Item A', current_stock: 10, quantity: 25 },
      { _id: 2, sku: 'SKU-02', name: 'Item B', quantity: 15 }
    ])

    const wrapper = mountList(items, 'TRANSFER')
    const inputs = wrapper.findAll('input[type="number"]')
    expect(inputs).toHaveLength(2)
    expect(inputs[0].attributes('max')).toBe('10')
    expect(inputs[1].attributes('max')).toBeUndefined()

    await inputs[0].trigger('blur')
    expect(items[0].quantity).toBe(10)
    expect(mockToast).toHaveBeenCalledTimes(1)

    await inputs[1].trigger('blur')
    expect(items[1].quantity).toBe(15)
    expect(mockToast).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('-')

    items[1].quantity = 0
    await inputs[1].trigger('blur')
    expect(items[1].quantity).toBe(1)
  })

  it('clamps ADJUSTMENT reduction against -current_stock and handles NaN safely', async () => {
    const items = reactive<BatchItemRow[]>([
      { _id: 1, sku: 'SKU-01', name: 'Item A', current_stock: 5, quantity: -12 },
      { _id: 2, sku: 'SKU-02', name: 'Item B', quantity: Number.NaN }
    ])

    const wrapper = mountList(items, 'ADJUSTMENT')
    const inputs = wrapper.findAll('input[type="number"]')

    await inputs[0].trigger('blur')
    expect(items[0].quantity).toBe(-5)
    expect(mockToast).toHaveBeenCalledTimes(1)

    await inputs[1].trigger('blur')
    expect(items[1].quantity).toBe(0)
  })

  it('clamps STOCK_OPNAME, INBOUND, and RETURN quantities below 1 or NaN to 1', async () => {
    for (const tab of ['STOCK_OPNAME', 'INBOUND', 'RETURN'] as const) {
      const items = reactive<BatchItemRow[]>([
        { _id: 1, sku: 'SKU-01', name: 'Item A', quantity: 0 },
        { _id: 2, sku: 'SKU-02', name: 'Item B', quantity: Number.NaN }
      ])
      const wrapper = mountList(items, tab)
      const inputs = wrapper.findAll('input[type="number"]')

      await inputs[0].trigger('blur')
      await inputs[1].trigger('blur')
      expect(items[0].quantity).toBe(1)
      expect(items[1].quantity).toBe(1)
    }
  })

  it('renders type="button" and aria-label on desktop row action buttons without Duplicate and emits remove-item', async () => {
    const items = reactive<BatchItemRow[]>([
      { _id: 1, sku: 'SKU-01', name: 'Item A', current_stock: 8, quantity: 2 }
    ])

    const wrapper = mountList(items, 'TRANSFER')
    const buttons = wrapper.findAll('button')
    expect(buttons).toHaveLength(2)
    expect(wrapper.find('i[data-icon="fa-solid fa-copy"]').exists()).toBe(false)

    for (const btn of buttons) {
      expect(btn.attributes('type')).toBe('button')
      expect(btn.attributes('aria-label')).toBeTruthy()
    }

    await buttons[0].trigger('click')
    expect(wrapper.emitted('remove-item')).toEqual([[0]])
  })

  it('opens standalone viewport context menu (z-index 9999) on TRANSFER with copy, set-max-stock, and remove actions (no duplicate)', async () => {
    const items = reactive<BatchItemRow[]>([
      { _id: 10, sku: 'SKU-MAX', name: 'Kabel LAN 5M', current_stock: 18, quantity: 4 }
    ])

    const wrapper = mountList(items, 'TRANSFER')
    const row = wrapper.find('[data-testid="batch-item-row"]')
    await row.trigger('contextmenu', { clientX: 140, clientY: 160 })
    await nextTick()

    const menuEl = document.body.querySelector('[role="menu"]') as HTMLElement | null
    expect(menuEl).not.toBeNull()
    expect(menuEl?.style.zIndex).toBe(String(Z_LAYER.popover))
    expect(menuEl?.textContent).toContain('Kabel LAN 5M')
    expect(menuEl?.textContent).toContain('SKU-MAX')
    expect(menuEl?.textContent).toContain('18')
    expect(menuEl?.querySelector('i[data-icon="fa-solid fa-copy"]')).toBeNull()

    // Copy SKU, Copy Name, Set to Max Stock, Delete -> 4 items
    const menuItems = Array.from(menuEl?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])
    expect(menuItems).toHaveLength(4)

    // Click Copy SKU
    menuItems[0].click()
    await nextTick()
    expect(mockCopyToClipboard).toHaveBeenCalledWith('SKU-MAX', expect.any(String))

    // Re-open via ellipsis button and click Set to Max Stock
    await wrapper.find('[data-testid="batch-item-menu-btn"]').trigger('click')
    await nextTick()
    const itemsAfterReopen = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
    itemsAfterReopen[2].click()
    await nextTick()
    expect(items[0].quantity).toBe(18)

    // Re-open now that quantity === current_stock -> Set to Max Stock is hidden (3 items)
    await wrapper.find('[data-testid="batch-item-menu-btn"]').trigger('click')
    await nextTick()
    const maxHiddenItems = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
    expect(maxHiddenItems).toHaveLength(3)

    // Click Delete from context menu
    maxHiddenItems[2].click()
    await nextTick()
    expect(wrapper.emitted('remove-item')).toEqual([[0]])
  })

  it('supports ADJUSTMENT zero-out-stock and flip-sign actions with stock clamping', async () => {
    const items = reactive<BatchItemRow[]>([
      { _id: 20, sku: 'SKU-ADJ', name: 'Mouse Wireless', current_stock: 5, quantity: 10 }
    ])

    const wrapper = mountList(items, 'ADJUSTMENT')
    await wrapper.find('[data-testid="batch-item-menu-btn"]').trigger('click')
    await nextTick()

    // Copy SKU, Copy Name, Zero Out Stock, Flip Sign, Delete -> 5 items
    const menuItems = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
    expect(menuItems).toHaveLength(5)

    // Flip Sign on quantity=10 with current_stock=5 -> flips to -10 then clamps to -5
    menuItems[3].click()
    await nextTick()
    expect(items[0].quantity).toBe(-5)
    expect(mockToast).toHaveBeenCalledTimes(1)

    // Set quantity=2 and trigger Zero Out Stock -> sets quantity=-5
    items[0].quantity = 2
    await wrapper.find('[data-testid="batch-item-menu-btn"]').trigger('click')
    await nextTick()
    const zeroItems = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
    zeroItems[2].click()
    await nextTick()
    expect(items[0].quantity).toBe(-5)
  })

  it('exposes Copy and Delete actions via mobile bottom action sheet without Duplicate', async () => {
    mockIsMobile.value = true
    const items = reactive<BatchItemRow[]>([
      { _id: 30, sku: 'SKU-MOB', name: 'Charger 20W', quantity: 3 }
    ])

    const wrapper = mountList(items, 'INBOUND')
    // Delete + ellipsis menu button rendered on mobile card
    const buttons = wrapper.findAll('button')
    expect(buttons).toHaveLength(2)

    await wrapper.find('[data-testid="batch-item-menu-btn"]').trigger('click')
    await nextTick()

    const sheetPanel = document.body.querySelector('.sheet-panel[role="menu"]') as HTMLElement | null
    expect(sheetPanel).not.toBeNull()
    expect(sheetPanel?.querySelector('[data-testid="context-menu-cancel"]')).not.toBeNull()
    expect(sheetPanel?.querySelector('i[data-icon="fa-solid fa-copy"]')).toBeNull()
    const menuItems = Array.from(sheetPanel?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])
    // Copy SKU, Copy Name, Delete -> 3 items
    expect(menuItems).toHaveLength(3)

    menuItems[1].click()
    await nextTick()
    expect(mockCopyToClipboard).toHaveBeenCalledWith('Charger 20W', expect.any(String))
  })

  it('auto-scopes context menu to MODAL_CONTEXT (z-index 7010) inside BaseModal and unwinds Escape LIFO', async () => {
    const items = reactive<BatchItemRow[]>([
      { _id: 40, sku: 'SKU-MOD', name: 'Switch 8-Port', current_stock: 9, quantity: 2 }
    ])
    const onModalClose = vi.fn()

    const Host = defineComponent({
      components: { BaseModal, BatchItemList },
      setup() {
        return { items, onModalClose }
      },
      template: `
        <BaseModal :show="true" title="Host Modal" @close="onModalClose">
          <BatchItemList :items="items" active-tab="TRANSFER" />
        </BaseModal>
      `
    })

    const wrapper = trackWrapper(
      mount(Host, {
        attachTo: document.body,
        global: commonGlobal()
      })
    )
    await nextTick()

    await wrapper.find('[data-testid="batch-item-menu-btn"]').trigger('click')
    await nextTick()

    const menuEl = document.body.querySelector('[role="menu"]') as HTMLElement | null
    expect(menuEl).not.toBeNull()
    expect(menuEl?.style.zIndex).toBe(String(Z_LAYER.modal + Z_LAYER.modalChildOffset))

    // First Escape closes only BatchItemList context menu; BaseModal remains open
    dispatchEscape()
    await nextTick()
    expect(document.body.querySelector('[role="menu"]')).toBeNull()
    expect(onModalClose).not.toHaveBeenCalled()

    // Second Escape closes BaseModal
    dispatchEscape()
    await nextTick()
    expect(onModalClose).toHaveBeenCalledTimes(1)
  })

  it('shows Print Sticker context menu option when allowPrintSticker is enabled and emits print-sticker with the selected row', async () => {
    const items = reactive<BatchItemRow[]>([
      { _id: 50, sku: 'PP0000564', name: '200M-10F', price: 45000, quantity: 9 }
    ])

    const wrapper = trackWrapper(
      mount(BatchItemList, {
        props: {
          items,
          activeTab: 'INBOUND',
          allowPrintSticker: true
        },
        attachTo: document.body,
        global: commonGlobal()
      })
    )

    await wrapper.find('[data-testid="batch-item-menu-btn"]').trigger('click')
    await nextTick()

    // Copy SKU, Copy Name, Print Sticker, Delete -> 4 items
    const menuItems = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
    expect(menuItems).toHaveLength(4)
    expect(menuItems[2].querySelector('i[data-icon="fa-solid fa-print"]')).not.toBeNull()

    menuItems[2].click()
    await nextTick()
    expect(wrapper.emitted('print-sticker')).toEqual([[items[0]]])
  })
})
