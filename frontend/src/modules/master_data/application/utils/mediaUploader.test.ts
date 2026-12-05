import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { uploadMediaToR2, type MediaUploadClient } from './mediaUploader'
import { mediaApi } from '@/modules/master_data/infrastructure/media.api'

const { mockAxiosPut, mockImageCompression } = vi.hoisted(() => ({
  mockAxiosPut: vi.fn(),
  mockImageCompression: vi.fn()
}))

vi.mock('axios', async importOriginal => {
  const actual = await importOriginal<typeof import('axios')>()
  return {
    ...actual,
    default: {
      ...actual.default,
      put: mockAxiosPut
    }
  }
})

vi.mock('browser-image-compression', () => ({
  default: mockImageCompression
}))

vi.mock('@/modules/master_data/infrastructure/media.api', () => ({
  mediaApi: {
    getPresignedUrl: vi.fn(),
    confirmUpload: vi.fn()
  }
}))

describe('mediaUploader', () => {
  const originalCreateImageBitmap = globalThis.createImageBitmap
  const originalGetContext = HTMLCanvasElement.prototype.getContext
  const originalToBlob = HTMLCanvasElement.prototype.toBlob

  beforeEach(() => {
    vi.clearAllMocks()

    mockImageCompression.mockImplementation(async () => new Blob(['main-webp'], { type: 'image/webp' }))
    mockAxiosPut.mockResolvedValue({ status: 200 })

    globalThis.createImageBitmap = vi.fn().mockResolvedValue({
      width: 800,
      height: 600,
      close: vi.fn()
    } as unknown as ImageBitmap)

    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
      drawImage: vi.fn()
    }) as unknown as typeof HTMLCanvasElement.prototype.getContext

    HTMLCanvasElement.prototype.toBlob = vi.fn(function (callback: BlobCallback) {
      callback(new Blob(['thumb-webp'], { type: 'image/webp' }))
    })
  })

  afterEach(() => {
    globalThis.createImageBitmap = originalCreateImageBitmap
    HTMLCanvasElement.prototype.getContext = originalGetContext
    HTMLCanvasElement.prototype.toBlob = originalToBlob
  })

  it('uploads main and thumb blobs to flat presigned URLs and confirms with mainKey/thumbKey', async () => {
    vi.mocked(mediaApi.getPresignedUrl).mockResolvedValue([
      {
        originalName: 'product-a.png',
        main: 'https://r2.example.test/main/123.png?sig=main',
        thumb: 'https://r2.example.test/thumb/123.png?sig=thumb',
        mainKey: 'main/123-uuid.png',
        thumbKey: 'thumb/123-uuid.png'
      }
    ])
    vi.mocked(mediaApi.confirmUpload).mockResolvedValue([
      { id: 42, originalName: 'Produk A', status: 'COMPLETED' }
    ])

    const file = new File(['raw-png'], 'product-a.png', { type: 'image/png' })
    const progressUpdates: number[] = []

    const result = await uploadMediaToR2([file], ['Produk A'], ['katalog'], [10], p => progressUpdates.push(p))

    expect(mediaApi.getPresignedUrl).toHaveBeenCalledWith([{ name: 'product-a.png', type: 'image/webp' }])
    expect(mockAxiosPut).toHaveBeenNthCalledWith(
      1,
      'https://r2.example.test/main/123.png?sig=main',
      expect.any(Blob),
      { headers: { 'Content-Type': 'image/webp' } }
    )
    expect(mockAxiosPut).toHaveBeenNthCalledWith(
      2,
      'https://r2.example.test/thumb/123.png?sig=thumb',
      expect.any(Blob),
      { headers: { 'Content-Type': 'image/webp' } }
    )
    expect(mediaApi.confirmUpload).toHaveBeenCalledWith({
      assets: [
        expect.objectContaining({
          title: 'Produk A',
          tags: ['katalog'],
          width: 800,
          height: 600,
          mainPath: 'main/123-uuid.png',
          thumbnailPath: 'thumb/123-uuid.png'
        })
      ],
      products: [10]
    })
    expect(progressUpdates).toEqual([33, 67, 100])
    expect(result).toEqual([{ id: 42, originalName: 'Produk A', status: 'COMPLETED' }])
  })

  it('matches duplicate filenames by index and supports legacy apiClient first argument', async () => {
    const customClient: MediaUploadClient = {
      getPresignedUrl: vi.fn().mockResolvedValue([
        {
          originalName: 'image.png',
          main: 'https://r2.example.test/main/first',
          thumb: 'https://r2.example.test/thumb/first',
          mainKey: 'main/first.png',
          thumbKey: 'thumb/first.png'
        },
        {
          originalName: 'image.png',
          main: 'https://r2.example.test/main/second',
          thumb: 'https://r2.example.test/thumb/second',
          mainKey: 'main/second.png',
          thumbKey: 'thumb/second.png'
        }
      ]),
      confirmUpload: vi.fn().mockResolvedValue([
        { id: 1, originalName: 'First', status: 'COMPLETED' },
        { id: 2, originalName: 'Second', status: 'COMPLETED' }
      ])
    }

    const file1 = new File(['one'], 'image.png', { type: 'image/png' })
    const file2 = new File(['two'], 'image.png', { type: 'image/png' })

    const res = await uploadMediaToR2(customClient, [file1, file2], ['First', 'Second'], [], [])

    expect(mockAxiosPut).toHaveBeenNthCalledWith(1, 'https://r2.example.test/main/first', expect.any(Blob), {
      headers: { 'Content-Type': 'image/webp' }
    })
    expect(mockAxiosPut).toHaveBeenNthCalledWith(3, 'https://r2.example.test/main/second', expect.any(Blob), {
      headers: { 'Content-Type': 'image/webp' }
    })
    expect(customClient.confirmUpload).toHaveBeenCalledWith({
      assets: [
        expect.objectContaining({ title: 'First', mainPath: 'main/first.png', thumbnailPath: 'thumb/first.png' }),
        expect.objectContaining({ title: 'Second', mainPath: 'main/second.png', thumbnailPath: 'thumb/second.png' })
      ],
      products: []
    })
    expect(res).toHaveLength(2)
  })

  it('throws before calling axios.put when presigned URL fields are missing', async () => {
    vi.mocked(mediaApi.getPresignedUrl).mockResolvedValue([
      {
        originalName: 'broken.png',
        main: '',
        thumb: 'https://r2.example.test/thumb/broken',
        mainKey: 'main/broken.png',
        thumbKey: 'thumb/broken.png'
      }
    ])

    const file = new File(['raw'], 'broken.png', { type: 'image/png' })

    await expect(uploadMediaToR2([file], ['Broken'], [], [])).rejects.toThrow(
      'URL presigned tidak ditemukan atau tidak valid untuk broken.png'
    )
    expect(mockAxiosPut).not.toHaveBeenCalled()
    expect(mediaApi.confirmUpload).not.toHaveBeenCalled()
  })
})
