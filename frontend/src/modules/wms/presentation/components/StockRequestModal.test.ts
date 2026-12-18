import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import { nextTick, ref } from 'vue'
import StockRequestModal from './StockRequestModal.vue'
import { Z_LAYER } from '@/core/presentation/constants/zLayers'
import { clearCues } from '@/core/presentation/composables/useCue'
import { resetOverlayStack } from '@/core/presentation/composables/useOverlayStack'

interface SearchProductRow {
  id: number
  sku: string
  name: string
  current_stock: number
}

const {
  mockToast,
  mockCopyToClipboard,
  mockFetchMyLocations,
  mockGetLocations,
  mockChoice,
  mockConfirm,
  mockSearchResults
} = vi.hoisted(() => ({
  mockToast: vi.fn(),
  mockCopyToClipboard: vi.fn(),
  mockFetchMyLocations: vi.fn(),
  mockGetLocations: vi.fn(),
  mockChoice: vi.fn(),
  mockConfirm: vi.fn(),
  mockSearchResults: { value: [] as SearchProductRow[] }
}))

vi.mock('@/core/presentation/composables/useToast', () => ({
  useToast: () => ({ toast: mockToast })
}))

vi.mock('@/core/presentation/composables/useClipboard', () => ({
  useClipboard: () => ({ copyToClipboard: mockCopyToClipboard })
}))

vi.mock('@/core/presentation/composables/useCue', async importOriginal => {
  const actual = await importOriginal<typeof import('@/core/presentation/composables/useCue')>()
  return {
    ...actual,
    cue: {
      ...actual.cue,
      choice: mockChoice,
      confirm: mockConfirm
    }
  }
})

vi.mock('@/modules/settings/infrastructure/user.api', () => ({
  userApi: {
    fetchMyLocations: mockFetchMyLocations
  }
}))

vi.mock('@/modules/master_data/application/masterData.store', () => ({
  useMasterDataStore: () => ({
    getLocations: mockGetLocations
  })
}))

vi.mock('@/modules/wms/infrastructure/stockRequest.api', () => ({
  stockRequestApi: {
    createStockRequest: vi.fn()
  }
}))

vi.mock('@/modules/wms/application/useProductSearch', () => ({
  useProductSearch: () => {
    const results = ref<SearchProductRow[]>([])
    const isSearching = ref(false)
    return {
      results,
      isSearching,
      performSearch: () => {
        results.value = [...mockSearchResults.value]
      },
      clear: () => {
        results.value = []
      },
      fetchNextPage: vi.fn(),
      hasNextPage: ref(false),
      isFetchingNextPage: ref(false)
    }
  }
}))

const DRAFT_KEYS = ['draft-sr-from', 'draft-sr-to', 'draft-sr-notes', 'draft-sr-type', 'draft-sr-batch'] as const

const clearDraftStorage = (): void => {
  for (const key of DRAFT_KEYS) {
    window.localStorage.removeItem(key)
  }
}

const dispatchEscape = (): void => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
}

describe('StockRequestModal.vue overlay stack, MODAL_CONTEXT, and stock persistence', () => {
  const mountedWrappers: VueWrapper[] = []

  const trackWrapper = <T extends VueWrapper>(wrapper: T): T => {
    mountedWrappers.push(wrapper)
    return wrapper
  }

  const mountModal = async () => {
    const wrapper = trackWrapper(
      mount(StockRequestModal, {
        props: {
          isOpen: true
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
            ScannerToggle: {
              template: '<div data-testid="scanner-toggle-stub" />'
            },
            BaseQrScanner: {
              template: '<div data-testid="qr-scanner-stub" />'
            }
          }
        }
      })
    )

    await flushPromises()
    await nextTick()
    return wrapper
  }

  beforeEach(() => {
    vi.clearAllMocks()
    clearCues()
    resetOverlayStack()
    clearDraftStorage()

    mockFetchMyLocations.mockResolvedValue([{ id: 2, code: 'DSP-01', name: 'Display 01' }])
    mockGetLocations.mockResolvedValue([
      { id: 1, code: 'GDG-01', name: 'Gudang Utama' },
      { id: 2, code: 'DSP-01', name: 'Display 01' }
    ])
    mockSearchResults.value = [{ id: 101, sku: 'SKU-SR1', name: 'Adaptor 24V', current_stock: 14 }]
    mockChoice.mockResolvedValue('confirm')
    mockConfirm.mockResolvedValue(true)
  })

  afterEach(() => {
    while (mountedWrappers.length > 0) {
      mountedWrappers.pop()?.unmount()
    }
    vi.restoreAllMocks()
    clearCues()
    resetOverlayStack()
    clearDraftStorage()
    document.body.innerHTML = ''
  })

  it('stacks StockRequestModal (7000), ProductSearchSelector (7010), BatchItemList menu (7010), Camera QR modal (7100), persists current_stock, and unwinds Escape LIFO', async () => {
    window.localStorage.setItem('draft-sr-from', '1')
    window.localStorage.setItem('draft-sr-to', '2')
    window.localStorage.setItem('draft-sr-type', 'TRANSFER')

    const wrapper = await mountModal()

    // BaseModal shell sits at Z_LAYER.modal (7000)
    const backdropsAt7000 = Array.from(document.body.querySelectorAll<HTMLElement>('.fixed.inset-0')).filter(
      el => el.style.zIndex === String(Z_LAYER.modal)
    )
    expect(backdropsAt7000).toHaveLength(1)

    // 1. ProductSearchSelector dropdown resolves 7010 via MODAL_CONTEXT and closes first on Escape
    const searchInput = document.body.querySelector('input[type="text"]') as HTMLInputElement | null
    expect(searchInput).not.toBeNull()
    searchInput!.value = 'Adaptor'
    searchInput!.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()
    await nextTick()

    const dropdown = document.body.querySelector('[data-testid="product-search-dropdown"]') as HTMLElement | null
    expect(dropdown).not.toBeNull()
    expect(dropdown?.style.zIndex).toBe(String(Z_LAYER.modal + Z_LAYER.modalChildOffset))

    dispatchEscape()
    await nextTick()
    expect(document.body.querySelector('[data-testid="product-search-dropdown"]')).toBeNull()
    expect(mockChoice).not.toHaveBeenCalled()

    // Re-open dropdown, select product, and click Add so handleAddProduct persists current_stock=14
    searchInput!.value = 'Adaptor 24'
    searchInput!.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()
    await nextTick()

    const resultItem = document.body.querySelector('[data-testid="product-search-dropdown"] li') as HTMLElement | null
    expect(resultItem).not.toBeNull()
    resultItem!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
    await nextTick()

    const addBtn = document.body.querySelector('button:has(i[data-icon="fa-solid fa-plus"])') as HTMLButtonElement | null
    expect(addBtn).not.toBeNull()
    addBtn!.click()
    await nextTick()

    // Verify BatchItemList renders persisted current_stock (14) and opens context menu at 7010 with Set to Max Stock
    const rowMenuBtn = document.body.querySelector('[data-testid="batch-item-menu-btn"]') as HTMLButtonElement | null
    expect(rowMenuBtn).not.toBeNull()
    rowMenuBtn!.click()
    await nextTick()

    const menuEl = document.body.querySelector('[role="menu"]') as HTMLElement | null
    expect(menuEl).not.toBeNull()
    expect(menuEl?.style.zIndex).toBe(String(Z_LAYER.modal + Z_LAYER.modalChildOffset))
    expect(menuEl?.textContent).toContain('14')

    // Click Set to Max Stock (Copy SKU, Copy Name, Set to Max Stock, Delete -> 4 items) -> updates row quantity to 14
    const menuItems = Array.from(menuEl?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])
    expect(menuItems).toHaveLength(4)
    menuItems[2].click()
    await nextTick()

    const qtyInputs = Array.from(document.body.querySelectorAll<HTMLInputElement>('[data-testid="batch-item-row"] input[type="number"]'))
    expect(qtyInputs).toHaveLength(1)
    expect(qtyInputs[0].value).toBe('14')

    // 2. Camera QR Scanner BaseModal stacks at 7100 above StockRequestModal (7000) and closes first on Escape
    const cameraBtn = document.body.querySelector('button:has(i[data-icon="fa-solid fa-camera"])') as HTMLButtonElement | null
    expect(cameraBtn).not.toBeNull()
    cameraBtn!.click()
    await flushPromises()
    await nextTick()

    const findCameraBackdrops = (): HTMLElement[] =>
      Array.from(document.body.querySelectorAll<HTMLElement>('.fixed.inset-0')).filter(
        el => el.style.zIndex === String(Z_LAYER.modal + Z_LAYER.nestedModalStep)
      )
    expect(findCameraBackdrops()).toHaveLength(1)

    dispatchEscape()
    await nextTick()
    expect(findCameraBackdrops()).toHaveLength(0)
    expect(mockChoice).not.toHaveBeenCalled()

    // 3. Final Escape on dirty StockRequestModal invokes cue.choice and emits close
    dispatchEscape()
    await flushPromises()
    await nextTick()
    expect(mockChoice).toHaveBeenCalledTimes(1)
    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})
