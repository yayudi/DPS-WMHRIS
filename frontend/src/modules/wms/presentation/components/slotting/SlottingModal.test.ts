import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import { nextTick, reactive, ref } from 'vue'
import SlottingModal from './SlottingModal.vue'
import { Z_LAYER } from '@/core/presentation/constants/zLayers'
import { clearCues } from '@/core/presentation/composables/useCue'
import { resetOverlayStack } from '@/core/presentation/composables/useOverlayStack'
import type { ProductLocationSlot, ProductLocationSlotLog } from '@/modules/wms/domain/slot.entity'

const {
  mockToast,
  mockCopyToClipboard,
  mockFetchSlots,
  mockFetchLogs,
  mockAddSlot,
  mockRemoveSlot,
  mockSetPrimary,
  mockResetForm,
  mockSlots,
  mockLogs
} = vi.hoisted(() => ({
  mockToast: vi.fn(),
  mockCopyToClipboard: vi.fn(),
  mockFetchSlots: vi.fn(),
  mockFetchLogs: vi.fn(),
  mockAddSlot: vi.fn(),
  mockRemoveSlot: vi.fn(),
  mockSetPrimary: vi.fn(),
  mockResetForm: vi.fn(),
  mockSlots: { value: [] as ProductLocationSlot[] },
  mockLogs: { value: [] as ProductLocationSlotLog[] }
}))

vi.mock('@/core/presentation/composables/useToast', () => ({
  useToast: () => ({ toast: mockToast })
}))

vi.mock('@/core/presentation/composables/useClipboard', () => ({
  useClipboard: () => ({ copyToClipboard: mockCopyToClipboard })
}))

vi.mock('@/modules/wms/application/useSlotting', () => ({
  useSlotting: () => {
    const slots = ref<ProductLocationSlot[]>(mockSlots.value)
    const logs = ref<ProductLocationSlotLog[]>(mockLogs.value)
    return {
      slots,
      logs,
      form: reactive({ room: '', rack: '', tier: '', is_primary: false, notes: '' }),
      loading: ref(false),
      loadingLogs: ref(false),
      submitting: ref(false),
      previewCoordinate: ref('-'),
      isFormValid: ref(false),
      resetForm: mockResetForm,
      fetchSlots: async (...args: unknown[]) => {
        mockFetchSlots(...args)
        slots.value = [...mockSlots.value]
      },
      fetchLogs: async (...args: unknown[]) => {
        mockFetchLogs(...args)
        logs.value = [...mockLogs.value]
      },
      addSlot: mockAddSlot,
      removeSlot: mockRemoveSlot,
      setPrimary: mockSetPrimary
    }
  }
}))

const dispatchEscape = (): void => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
}

describe('SlottingModal.vue context menus', () => {
  const mountedWrappers: VueWrapper[] = []

  const trackWrapper = <T extends VueWrapper>(wrapper: T): T => {
    mountedWrappers.push(wrapper)
    return wrapper
  }

  const mountModal = async () => {
    const wrapper = trackWrapper(
      mount(SlottingModal, {
        props: {
          show: true,
          product: {
            id: 42,
            sku: 'SKU-042',
            name: 'Adapter 12V',
            stock_locations: [{ location_id: 7, location_code: 'GDG-A', quantity: 15 }]
          },
          locations: [{ id: 7, code: 'GDG-A' }]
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
            }
          }
        }
      })
    )

    await flushPromises()
    await nextTick()
    return wrapper
  }

  it('renders ContextualHelpTip for Ruang-Rak-Tingkat coordinate rules inside modal', async () => {
    const wrapper = await mountModal()
    expect(wrapper.find('button[aria-haspopup="dialog"]').exists()).toBe(true)
  })

  beforeEach(() => {
    vi.clearAllMocks()
    clearCues()
    resetOverlayStack()

    mockSlots.value = [
      {
        id: 1,
        product_id: 42,
        location_id: 7,
        room: 'A',
        rack: '01',
        tier: '1',
        formatted_coordinate: 'A - 01 - 1',
        is_primary: true,
        updated_at: '2026-12-17T08:00:00Z'
      },
      {
        id: 2,
        product_id: 42,
        location_id: 7,
        room: 'B',
        rack: '02',
        tier: '3',
        formatted_coordinate: 'B - 02 - 3',
        is_primary: false,
        updated_at: '2026-12-17T08:05:00Z'
      }
    ]

    mockLogs.value = [
      {
        id: 101,
        product_id: 42,
        location_id: 7,
        action: 'MOVED',
        from_coordinate: 'A - 01 - 1',
        to_coordinate: 'B - 02 - 3',
        notes: 'Restock rak atas',
        user_id: 9,
        user_name: 'budi',
        created_at: '2026-12-17T08:10:00Z'
      }
    ]

    mockSetPrimary.mockResolvedValue(true)
    mockRemoveSlot.mockResolvedValue(true)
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

  it('opens slot context menu via right-click at modal-scoped z-index and executes copy/set-primary actions', async () => {
    const wrapper = await mountModal()
    const slotRows = wrapper.findAll('[data-testid="slotting-slot-row"]')
    expect(slotRows).toHaveLength(2)

    // Right-click buffer slot (id: 2) -> shows Copy, Set Primary, Delete
    await slotRows[1].trigger('contextmenu', { clientX: 120, clientY: 160 })
    await nextTick()

    const menuEl = document.body.querySelector('[role="menu"]') as HTMLElement | null
    expect(menuEl).not.toBeNull()
    expect(menuEl?.style.zIndex).toBe(String(Z_LAYER.modal + Z_LAYER.modalChildOffset))
    expect(menuEl?.textContent).toContain('B - 02 - 3')

    const items = Array.from(menuEl?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])
    expect(items).toHaveLength(3)

    // Click Copy Coordinate
    items[0].click()
    await nextTick()
    expect(mockCopyToClipboard).toHaveBeenCalledWith('B - 02 - 3', expect.any(String))
    expect(document.body.querySelector('[role="menu"]')).toBeNull()

    // Re-open via ellipsis button on buffer slot and trigger Set Primary
    const menuBtns = wrapper.findAll('[data-testid="slotting-slot-menu-btn"]')
    await menuBtns[1].trigger('click')
    await nextTick()
    const updatedItems = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
    updatedItems[1].click()
    await flushPromises()
    expect(mockSetPrimary).toHaveBeenCalledWith(42, 7, 2)
    expect(wrapper.emitted('saved')).toEqual([[{ productId: 42, locationId: 7 }]])

    // Right-click primary slot (id: 1) -> Set Primary is hidden (only Copy + Delete)
    await slotRows[0].trigger('contextmenu', { clientX: 100, clientY: 120 })
    await nextTick()
    expect(document.body.querySelectorAll('[role="menuitem"]')).toHaveLength(2)
  })

  it('opens log context menu on history tab, copies actor/notes, and unwinds Escape LIFO before modal', async () => {
    const wrapper = await mountModal()

    // Switch to history tab
    const historyTabBtn = wrapper.find('button:has(i[data-icon="fa-solid fa-clock-rotate-left"])')
    await historyTabBtn.trigger('click')
    await flushPromises()
    await nextTick()

    const logMenuBtn = wrapper.find('[data-testid="slotting-log-menu-btn"]')
    expect(logMenuBtn.exists()).toBe(true)
    await logMenuBtn.trigger('click')
    await nextTick()

    const menuItems = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
    expect(menuItems).toHaveLength(3)

    // First Escape closes only the context menu; modal remains open
    dispatchEscape()
    await nextTick()
    expect(document.body.querySelector('[role="menu"]')).toBeNull()
    expect(wrapper.emitted('close')).toBeFalsy()

    // Re-open via right-click on log card and click Copy Notes
    const logRow = wrapper.find('[data-testid="slotting-log-row"]')
    await logRow.trigger('contextmenu', { clientX: 140, clientY: 200 })
    await nextTick()
    const reopenedItems = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
    reopenedItems[2].click()
    await nextTick()
    expect(mockCopyToClipboard).toHaveBeenCalledWith('Restock rak atas', expect.any(String))

    // Escape now closes SlottingModal
    dispatchEscape()
    await nextTick()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})
