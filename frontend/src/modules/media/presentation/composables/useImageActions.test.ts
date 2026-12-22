import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useImageActions } from './useImageActions'

const { mockToast, mockDownloadBlob } = vi.hoisted(() => ({
  mockToast: vi.fn(),
  mockDownloadBlob: vi.fn()
}))

vi.mock('@/core/presentation/composables/useToast', () => ({
  useToast: () => ({ toast: mockToast })
}))

vi.mock('@/core/presentation/composables/useDownload', () => ({
  useDownload: () => ({ downloadBlob: mockDownloadBlob })
}))

interface MockClipboardItem {
  types: readonly string[]
  getType: (type: string) => Promise<Blob>
}

describe('useImageActions — readImagesFromClipboard', () => {
  const originalClipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  const originalSecureContextDescriptor = Object.getOwnPropertyDescriptor(window, 'isSecureContext')

  const setSecureContext = (value: boolean): void => {
    Object.defineProperty(window, 'isSecureContext', {
      value,
      configurable: true
    })
  }

  const setClipboardRead = (readFn?: () => Promise<MockClipboardItem[]>): void => {
    Object.defineProperty(navigator, 'clipboard', {
      value: readFn ? { read: readFn } : undefined,
      configurable: true
    })
  }

  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
    setSecureContext(true)
  })

  afterEach(() => {
    if (originalClipboardDescriptor) {
      Object.defineProperty(navigator, 'clipboard', originalClipboardDescriptor)
    }
    if (originalSecureContextDescriptor) {
      Object.defineProperty(window, 'isSecureContext', originalSecureContextDescriptor)
    }
    vi.restoreAllMocks()
  })

  it('extracts one preferred raster image per ClipboardItem and ignores SVG/text entries', async () => {
    const pngBlob = new Blob(['png-bytes'], { type: 'image/png' })
    const jpgBlob = new Blob(['jpg-bytes'], { type: 'image/jpeg' })
    const svgBlob = new Blob(['<svg />'], { type: 'image/svg+xml' })
    const textBlob = new Blob(['hello'], { type: 'text/plain' })

    const getTypeItem1 = vi.fn(async (mime: string) => (mime === 'image/png' ? pngBlob : jpgBlob))
    const getTypeItem2 = vi.fn(async () => jpgBlob)
    const getTypeItem3 = vi.fn(async (mime: string) => (mime === 'image/svg+xml' ? svgBlob : textBlob))

    setClipboardRead(
      vi.fn().mockResolvedValue([
        { types: ['text/html', 'image/jpeg', 'image/png'], getType: getTypeItem1 },
        { types: ['image/jpeg'], getType: getTypeItem2 },
        { types: ['text/plain', 'image/svg+xml'], getType: getTypeItem3 }
      ])
    )

    const { readImagesFromClipboard } = useImageActions()
    const files = await readImagesFromClipboard()

    expect(files).toHaveLength(2)
    expect(getTypeItem1).toHaveBeenCalledTimes(1)
    expect(getTypeItem1).toHaveBeenCalledWith('image/png')
    expect(files[0].type).toBe('image/png')
    expect(files[0].name).toMatch(/^pasted-image-\d+-1\.png$/)
    expect(files[1].type).toBe('image/jpeg')
    expect(files[1].name).toMatch(/^pasted-image-\d+-2\.jpg$/)
    expect(mockToast).not.toHaveBeenCalled()
  })

  it('shows info toast and returns empty array when clipboard contains no raster image', async () => {
    setClipboardRead(
      vi.fn().mockResolvedValue([
        {
          types: ['text/plain'],
          getType: vi.fn(async () => new Blob(['plain text'], { type: 'text/plain' }))
        }
      ])
    )

    const { readImagesFromClipboard } = useImageActions()
    const files = await readImagesFromClipboard()

    expect(files).toEqual([])
    expect(mockToast).toHaveBeenCalledWith(expect.any(String), 'info')
  })

  it('warns gracefully when insecure context or navigator.clipboard.read is unavailable', async () => {
    setSecureContext(false)
    setClipboardRead(vi.fn().mockResolvedValue([]))

    const { readImagesFromClipboard } = useImageActions()
    expect(await readImagesFromClipboard()).toEqual([])
    expect(mockToast).toHaveBeenCalledWith(expect.any(String), 'warning')

    vi.clearAllMocks()
    setSecureContext(true)
    setClipboardRead(undefined)
    expect(await readImagesFromClipboard()).toEqual([])
    expect(mockToast).toHaveBeenCalledWith(expect.any(String), 'warning')
  })

  it('catches clipboard permission denial and warns gracefully', async () => {
    const consoleErrSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    setClipboardRead(vi.fn().mockRejectedValue(new DOMException('Permission denied', 'NotAllowedError')))

    const { readImagesFromClipboard } = useImageActions()
    const files = await readImagesFromClipboard()

    expect(files).toEqual([])
    expect(mockToast).toHaveBeenCalledWith(expect.any(String), 'warning')
    expect(consoleErrSpy).toHaveBeenCalledTimes(1)
  })
})
