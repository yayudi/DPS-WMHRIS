import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import { nextTick, ref } from 'vue'
import StickerGeneratorModal from './StickerGeneratorModal.vue'
import { Z_LAYER } from '@/core/presentation/constants/zLayers'
import { clearCues } from '@/core/presentation/composables/useCue'
import { resetOverlayStack } from '@/core/presentation/composables/useOverlayStack'
import { stickerApi } from '@/modules/master_data/infrastructure/sticker.api'
import { mediaApi } from '@/modules/master_data/infrastructure/media.api'

interface FakeFabricObject {
  id: string
  type: string
  text?: string
  visible?: boolean
  lockMovementX?: boolean
}

interface FakeFabricCanvas {
  getActiveObject: () => FakeFabricObject | null
  getActiveObjects: () => FakeFabricObject[]
  discardActiveObject: () => void
  remove: (obj: FakeFabricObject) => void
  getObjects: () => FakeFabricObject[]
  requestRenderAll: () => void
  toJSON: () => Record<string, unknown>
}

interface ProductSearchItem {
  id: number
  sku: string
  name: string
  stock: number
}

const {
  mockToast,
  mockDownloadBlob,
  mockSearchResults,
  mockIsSearching,
  mockPerformSearch,
  mockClearSearch,
  fakeFabricState
} = vi.hoisted(() => {
  const resultsRef = { value: [] as ProductSearchItem[] }
  const searchingRef = { value: false }
  return {
    mockToast: vi.fn(),
    mockDownloadBlob: vi.fn(),
    mockSearchResults: resultsRef,
    mockIsSearching: searchingRef,
    mockPerformSearch: vi.fn(),
    mockClearSearch: vi.fn(),
    fakeFabricState: {
      activeObject: null as FakeFabricObject | null,
      objects: [] as FakeFabricObject[],
      discardSpy: vi.fn(),
      removeSpy: vi.fn(),
      renderSpy: vi.fn(),
      canvas: null as FakeFabricCanvas | null
    }
  }
})

vi.mock('@/core/presentation/composables/useToast', () => ({
  useToast: () => ({ toast: mockToast })
}))

vi.mock('@/core/presentation/composables/useDownload', () => ({
  useDownload: () => ({ downloadBlob: mockDownloadBlob })
}))

vi.mock('@/modules/master_data/infrastructure/sticker.api', () => ({
  stickerApi: {
    fetchStickerTemplates: vi.fn(),
    fetchPaperSizes: vi.fn(),
    createPaperSize: vi.fn(),
    updatePaperSize: vi.fn(),
    deletePaperSize: vi.fn(),
    createStickerTemplate: vi.fn(),
    updateStickerTemplate: vi.fn(),
    deleteStickerTemplate: vi.fn()
  }
}))

vi.mock('@/modules/master_data/infrastructure/media.api', () => ({
  mediaApi: {
    getMedia: vi.fn()
  }
}))

vi.mock('@/modules/wms/application/useProductSearch', () => ({
  useProductSearch: () => {
    const results = ref<ProductSearchItem[]>([])
    const isSearching = ref(false)
    const performSearch = (query: string): void => {
      mockPerformSearch(query)
      results.value = [...mockSearchResults.value]
      isSearching.value = mockIsSearching.value
    }
    const clear = (): void => {
      mockClearSearch()
      results.value = []
      isSearching.value = false
    }
    return {
      results,
      isSearching,
      performSearch,
      clear,
      fetchNextPage: vi.fn(),
      hasNextPage: ref(false),
      isFetchingNextPage: ref(false)
    }
  }
}))

vi.mock('@/modules/master_data/presentation/composables/sticker-builder/useStickerWorkspace', () => ({
  useStickerWorkspace: (opts: { setFabricCanvas: (canvas: FakeFabricCanvas | null) => void }) => {
    const canvas: FakeFabricCanvas = {
      getActiveObject: () => fakeFabricState.activeObject,
      getActiveObjects: () => (fakeFabricState.activeObject ? [fakeFabricState.activeObject] : []),
      discardActiveObject: () => {
        fakeFabricState.discardSpy()
        fakeFabricState.activeObject = null
      },
      remove: (obj: FakeFabricObject) => {
        fakeFabricState.removeSpy(obj)
        fakeFabricState.objects = fakeFabricState.objects.filter(item => item.id !== obj.id)
      },
      getObjects: () => fakeFabricState.objects,
      requestRenderAll: () => {
        fakeFabricState.renderSpy()
      },
      toJSON: () => ({ objects: [] })
    }
    fakeFabricState.canvas = canvas
    opts.setFabricCanvas(canvas)
  }
}))

vi.mock('@/modules/master_data/presentation/composables/sticker-builder/useStickerFabric', () => ({
  useStickerFabric: () => ({ setupCustomControls: vi.fn() })
}))

vi.mock('@/modules/master_data/presentation/composables/sticker-builder/useStickerSnapping', () => ({
  useStickerSnapping: () => ({ initSnapping: vi.fn() })
}))

const dispatchEscape = (): void => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
}

const dispatchDelete = (): void => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }))
}

describe('Sticker modal subtree overlay stacking & LIFO Escape', () => {
  const mountedWrappers: VueWrapper[] = []

  const trackWrapper = <T extends VueWrapper>(wrapper: T): T => {
    mountedWrappers.push(wrapper)
    return wrapper
  }

  const settleAsync = async (): Promise<void> => {
    await vi.dynamicImportSettled()
    await flushPromises()
    await nextTick()
  }

  const mountStickerModal = async () => {
    const wrapper = trackWrapper(
      mount(StickerGeneratorModal, {
        props: {
          show: false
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
                    username: 'admin',
                    role: 'admin',
                    permissions: ['user.manage']
                  }
                }
              }
            })
          ],
          stubs: {
            FontAwesomeIcon: {
              props: ['icon'],
              template: '<i :data-icon="String(icon)" />'
            },
            'font-awesome-icon': {
              props: ['icon'],
              template: '<i :data-icon="String(icon)" />'
            },
            DynamicStickerRenderer: {
              template: '<div data-testid="dynamic-sticker-renderer-stub" />'
            },
            DpvStickerTemplate: {
              template: '<div data-testid="dpv-sticker-template-stub" />'
            },
            ScannerToggle: {
              template: '<div data-testid="scanner-toggle-stub" />'
            }
          }
        }
      })
    )

    await wrapper.setProps({ show: true })
    await settleAsync()
    return wrapper
  }

  beforeEach(() => {
    vi.clearAllMocks()
    clearCues()
    resetOverlayStack()
    mockSearchResults.value = []
    mockIsSearching.value = false
    fakeFabricState.activeObject = null
    fakeFabricState.objects = []
    fakeFabricState.canvas = null

    vi.mocked(stickerApi.fetchStickerTemplates).mockResolvedValue([
      {
        id: 1,
        name: 'Produk Standar',
        config_json: {
          objects: [{ type: 'textbox', text: '{{ nama_produk }}' }]
        }
      }
    ] as never)

    vi.mocked(stickerApi.fetchPaperSizes).mockResolvedValue([
      {
        id: 1,
        name: 'Thermal 80x40',
        labelWidth: 80,
        labelHeight: 40,
        pageWidth: 80,
        pageHeight: 40,
        numberAcross: 1,
        numberDown: 1
      }
    ] as never)

    vi.mocked(mediaApi.getMedia).mockResolvedValue([] as never)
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

  it('stacks PaperSizeManagerModal above StickerGeneratorModal, preserves print DOM, guards backdrop, and unwinds Escape LIFO', async () => {
    const wrapper = await mountStickerModal()

    const generatorOverlay = wrapper.find('[data-testid="sticker-generator-overlay"]')
    expect(generatorOverlay.exists()).toBe(true)
    expect(generatorOverlay.classes()).toContain('print:hidden')
    expect((generatorOverlay.element as HTMLElement).style.zIndex).toBe(String(Z_LAYER.modal))
    expect(document.body.querySelector('.print-container')).not.toBeNull()

    // Drag-out guard: pointerdown inside dialog followed by click on backdrop must NOT close modal.
    const dialogPanel = generatorOverlay.find('[role="dialog"]')
    await dialogPanel.trigger('pointerdown')
    await generatorOverlay.trigger('click')
    expect(wrapper.emitted('close')).toBeFalsy()

    // Open PaperSizeManagerModal via gear button.
    const paperCogBtn = wrapper.find('button:has(i[data-icon="fa-solid fa-cog"])')
    expect(paperCogBtn.exists()).toBe(true)
    await paperCogBtn.trigger('click')
    await settleAsync()

    const nestedBackdrop = wrapper.findAll('.fixed.inset-0').find(el => {
      const styleZ = (el.element as HTMLElement).style.zIndex
      return styleZ === String(Z_LAYER.modal + Z_LAYER.nestedModalStep)
    })
    expect(nestedBackdrop).toBeDefined()

    // Parent backdrop must reject click while child modal is on top.
    await generatorOverlay.trigger('pointerdown')
    await generatorOverlay.trigger('click')
    expect(wrapper.emitted('close')).toBeFalsy()

    // First Escape closes PaperSizeManagerModal only.
    dispatchEscape()
    await flushPromises()
    await nextTick()
    expect(wrapper.emitted('close')).toBeFalsy()
    expect(
      wrapper.findAll('.fixed.inset-0').some(el => (el.element as HTMLElement).style.zIndex === String(Z_LAYER.modal + Z_LAYER.nestedModalStep))
    ).toBe(false)

    // Second Escape closes StickerGeneratorModal.
    dispatchEscape()
    await nextTick()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('scopes ProductSearchSelector dropdown to MODAL_CONTEXT z-index and closes it before StickerGeneratorModal on Escape', async () => {
    mockSearchResults.value = [{ id: 10, sku: 'SKU-10', name: 'Kabel Power 2M', stock: 24 }]
    const wrapper = await mountStickerModal()

    const searchInput = wrapper.find('input[type="text"]')
    expect(searchInput.exists()).toBe(true)
    await searchInput.setValue('Kabel')
    await flushPromises()
    await nextTick()

    const dropdown = document.body.querySelector('[data-testid="product-search-dropdown"]') as HTMLElement | null
    expect(dropdown).not.toBeNull()
    expect(dropdown?.style.zIndex).toBe(String(Z_LAYER.modal + Z_LAYER.modalChildOffset))

    // First Escape dismisses dropdown only; parent StickerGeneratorModal stays open.
    dispatchEscape()
    await nextTick()
    expect(document.body.querySelector('[data-testid="product-search-dropdown"]')).toBeNull()
    expect(wrapper.emitted('close')).toBeFalsy()

    // Second Escape closes StickerGeneratorModal.
    dispatchEscape()
    await nextTick()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('stacks StickerTemplateBuilder and its Barcode/MediaPicker modals, pauses canvas hotkeys when covered, and handles Fabric Escape precedence', async () => {
    const wrapper = await mountStickerModal()

    // Open StickerTemplateBuilder via paint-roller button.
    const builderBtn = wrapper.find('button:has(i[data-icon="fa-solid fa-paint-roller"])')
    expect(builderBtn.exists()).toBe(true)
    await builderBtn.trigger('click')
    await settleAsync()

    const builderOverlay = document.body.querySelector('[data-testid="sticker-builder-overlay"]') as HTMLElement | null
    expect(builderOverlay).not.toBeNull()
    expect(builderOverlay?.style.zIndex).toBe(String(Z_LAYER.modal + Z_LAYER.nestedModalStep))

    // Select an active Fabric object on the fake canvas.
    const sampleObj: FakeFabricObject = { id: 'obj-1', type: 'textbox', text: 'Sample' }
    fakeFabricState.objects = [sampleObj]
    fakeFabricState.activeObject = sampleObj

    // Open Barcode modal from builder toolbar.
    const barcodeBtn = builderOverlay?.querySelector('button:has(i[data-icon="fa-solid fa-qrcode"])') as HTMLButtonElement | null
    expect(barcodeBtn).not.toBeNull()
    barcodeBtn?.click()
    await flushPromises()
    await nextTick()

    const expectedLevel3Z = String(Z_LAYER.modal + Z_LAYER.nestedModalStep * 2)
    const findLevel3Backdrops = (): HTMLElement[] =>
      Array.from(document.body.querySelectorAll<HTMLElement>('.fixed.inset-0')).filter(
        el => el.style.zIndex === expectedLevel3Z
      )

    expect(findLevel3Backdrops()).toHaveLength(1)

    // Delete hotkey MUST be paused while Barcode modal covers the builder.
    dispatchDelete()
    await nextTick()
    expect(fakeFabricState.removeSpy).not.toHaveBeenCalled()

    // Escape closes Barcode modal without clearing Fabric selection or closing builder.
    dispatchEscape()
    await flushPromises()
    await nextTick()
    expect(findLevel3Backdrops()).toHaveLength(0)
    expect(fakeFabricState.discardSpy).not.toHaveBeenCalled()
    expect(document.body.querySelector('[data-testid="sticker-builder-overlay"]')).not.toBeNull()

    // Open MediaPickerModal from builder toolbar -> stacks at level 3 (7200).
    const imageBtn = builderOverlay?.querySelector('button:has(i[data-icon="fa-solid fa-image"])') as HTMLButtonElement | null
    expect(imageBtn).not.toBeNull()
    imageBtn?.click()
    await flushPromises()
    await nextTick()
    expect(findLevel3Backdrops()).toHaveLength(1)

    // Escape closes MediaPickerModal only.
    dispatchEscape()
    await flushPromises()
    await nextTick()
    expect(findLevel3Backdrops()).toHaveLength(0)
    expect(document.body.querySelector('[data-testid="sticker-builder-overlay"]')).not.toBeNull()

    // Now builder is topmost with an active Fabric object: first Escape discards selection without closing builder.
    dispatchEscape()
    await nextTick()
    expect(fakeFabricState.discardSpy).toHaveBeenCalledTimes(1)
    expect(fakeFabricState.activeObject).toBeNull()
    expect(document.body.querySelector('[data-testid="sticker-builder-overlay"]')).not.toBeNull()

    // Re-select object and verify Delete hotkey works again when builder is topmost.
    fakeFabricState.activeObject = sampleObj
    dispatchDelete()
    await nextTick()
    expect(fakeFabricState.removeSpy).toHaveBeenCalledWith(sampleObj)
    expect(fakeFabricState.activeObject).toBeNull()

    // Escape with no active Fabric object closes StickerTemplateBuilder, leaving StickerGeneratorModal open.
    dispatchEscape()
    await flushPromises()
    await nextTick()
    expect(document.body.querySelector('[data-testid="sticker-builder-overlay"]')).toBeNull()
    expect(wrapper.emitted('close')).toBeFalsy()

    // Final Escape closes StickerGeneratorModal.
    dispatchEscape()
    await nextTick()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})
