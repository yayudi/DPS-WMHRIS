import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  uploadMediaToR2,
  processMediaClientSide,
  formatSkippedDuplicatesMessage,
  AUTO_COMPRESS_TARGET_MB,
  DuplicateMediaUploadError,
  type DuplicateUploadInfo,
  type MediaTranslator,
  type MediaUploadClient
} from './mediaUploader'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import { MAX_MEDIA_FILE_SIZE_BYTES } from './mediaUtils'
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
    checkHashes: vi.fn(),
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

    // Return distinct content per file by default so distinct files produce distinct SHA-256 hashes
    mockImageCompression.mockImplementation(async (file: File) => {
      const raw = await file.text()
      return new Blob([`webp:${raw}`], { type: 'image/webp' })
    })
    mockAxiosPut.mockResolvedValue({ status: 200 })
    vi.mocked(mediaApi.checkHashes).mockResolvedValue({})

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

  it('compresses before presigning, sends exact WebP sizes, and confirms with mainKey/thumbKey', async () => {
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

    expect(mediaApi.checkHashes).toHaveBeenCalledWith([expect.stringMatching(/^[0-9a-f]{64}$/)])
    expect(mediaApi.getPresignedUrl).toHaveBeenCalledWith([
      {
        name: 'product-a.png',
        type: 'image/webp',
        sizeBytes: 'webp:raw-png'.length,
        thumbSizeBytes: 'thumb-webp'.length
      }
    ])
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

  it('deduplicates identical files intra-batch and skips existing DB hashes before touching R2', async () => {
    const fileUnique = new File(['unique-bytes'], 'unique.png', { type: 'image/png' })
    const fileBatchDup = new File(['unique-bytes'], 'unique-copy.png', { type: 'image/png' })
    const fileExisting = new File(['already-in-db'], 'existing.png', { type: 'image/png' })

    vi.mocked(mediaApi.checkHashes).mockImplementation(async hashes => {
      // Mark the second unique hash (fileExisting) as already present in DB as asset #88
      return { [hashes[1]]: 88 }
    })
    vi.mocked(mediaApi.getPresignedUrl).mockResolvedValue([
      {
        originalName: 'unique.png',
        main: 'https://r2.example.test/main/unique',
        thumb: 'https://r2.example.test/thumb/unique',
        mainKey: 'main/unique.png',
        thumbKey: 'thumb/unique.png'
      }
    ])
    vi.mocked(mediaApi.confirmUpload).mockResolvedValue([
      { id: 101, originalName: 'Unique Title', status: 'COMPLETED' }
    ])

    const skipped: DuplicateUploadInfo[] = []
    const res = await uploadMediaToR2(
      [fileUnique, fileBatchDup, fileExisting],
      ['Unique Title', 'Copy Title', 'Existing Title'],
      [],
      [5],
      { onDuplicatesSkipped: dups => skipped.push(...dups) }
    )

    expect(mediaApi.getPresignedUrl).toHaveBeenCalledTimes(1)
    expect(mediaApi.getPresignedUrl).toHaveBeenCalledWith([
      expect.objectContaining({ name: 'unique.png', type: 'image/webp' })
    ])
    expect(mockAxiosPut).toHaveBeenCalledTimes(2)
    expect(skipped).toHaveLength(2)
    expect(skipped[0]).toMatchObject({ title: 'Copy Title', reason: 'batch', duplicateOf: null })
    expect(skipped[1]).toMatchObject({ title: 'Existing Title', reason: 'existing', duplicateOf: 88 })
    expect(res).toEqual([{ id: 101, originalName: 'Unique Title', status: 'COMPLETED' }])
  })

  it('aborts with DuplicateMediaUploadError and zero R2 PUTs when all files already exist', async () => {
    const fileExisting = new File(['same-bytes'], 'dup.png', { type: 'image/png' })
    vi.mocked(mediaApi.checkHashes).mockImplementation(async hashes => ({ [hashes[0]]: 77 }))

    await expect(uploadMediaToR2([fileExisting], ['Dup Title'], [], [])).rejects.toMatchObject({
      name: 'DuplicateMediaUploadError',
      response: {
        status: 409,
        data: {
          error_code: 'DUPLICATE_MEDIA',
          duplicate: 77,
          title: 'Dup Title'
        }
      }
    })
    expect(mediaApi.getPresignedUrl).not.toHaveBeenCalled()
    expect(mockAxiosPut).not.toHaveBeenCalled()
    expect(mediaApi.confirmUpload).not.toHaveBeenCalled()
    expect(new DuplicateMediaUploadError([])).toBeInstanceOf(Error)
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

    expect(mockAxiosPut).toHaveBeenCalledTimes(4)
    expect(mockAxiosPut).toHaveBeenCalledWith('https://r2.example.test/main/first', expect.any(Blob), {
      headers: { 'Content-Type': 'image/webp' }
    })
    expect(mockAxiosPut).toHaveBeenCalledWith('https://r2.example.test/thumb/first', expect.any(Blob), {
      headers: { 'Content-Type': 'image/webp' }
    })
    expect(mockAxiosPut).toHaveBeenCalledWith('https://r2.example.test/main/second', expect.any(Blob), {
      headers: { 'Content-Type': 'image/webp' }
    })
    expect(mockAxiosPut).toHaveBeenCalledWith('https://r2.example.test/thumb/second', expect.any(Blob), {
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

  it('chunks large batches by chunkSize, reports monotonic progress to 100%, and invokes onChunkCommitted per chunk', async () => {
    const files = Array.from({ length: 7 }, (_, i) => new File([`raw-${i}`], `img-${i + 1}.jpg`, { type: 'image/jpeg' }))
    const titles = files.map((_, i) => `Produk ${i + 1}`)

    let nextId = 1
    vi.mocked(mediaApi.getPresignedUrl).mockImplementation(async reqFiles =>
      reqFiles.map(f => ({
        originalName: f.name,
        main: `https://r2.example.test/main/${f.name}`,
        thumb: `https://r2.example.test/thumb/${f.name}`,
        mainKey: `main/${f.name}.webp`,
        thumbKey: `thumb/${f.name}.webp`
      }))
    )
    vi.mocked(mediaApi.confirmUpload).mockImplementation(async payload =>
      payload.assets.map(a => ({ id: nextId++, originalName: a.title, status: 'COMPLETED' }))
    )

    const progressUpdates: number[] = []
    const committedChunks: Array<{ fileCount: number; itemCount: number }> = []

    const result = await uploadMediaToR2(files, titles, ['promo'], [12], {
      chunkSize: 5,
      onProgress: p => progressUpdates.push(p),
      onChunkCommitted: (chunkFileCount, items) => {
        committedChunks.push({ fileCount: chunkFileCount, itemCount: items.length })
      }
    })

    expect(mediaApi.checkHashes).toHaveBeenCalledTimes(2)
    expect(vi.mocked(mediaApi.checkHashes).mock.calls[0][0]).toHaveLength(5)
    expect(vi.mocked(mediaApi.checkHashes).mock.calls[1][0]).toHaveLength(2)
    expect(mediaApi.getPresignedUrl).toHaveBeenCalledTimes(2)
    expect(vi.mocked(mediaApi.getPresignedUrl).mock.calls[0][0]).toHaveLength(5)
    expect(vi.mocked(mediaApi.getPresignedUrl).mock.calls[1][0]).toHaveLength(2)
    expect(mediaApi.confirmUpload).toHaveBeenCalledTimes(2)
    expect(mockAxiosPut).toHaveBeenCalledTimes(14)

    expect(committedChunks).toEqual([
      { fileCount: 5, itemCount: 5 },
      { fileCount: 2, itemCount: 2 }
    ])
    expect(result).toHaveLength(7)
    expect(progressUpdates[progressUpdates.length - 1]).toBe(100)
    for (let i = 1; i < progressUpdates.length; i++) {
      expect(progressUpdates[i]).toBeGreaterThanOrEqual(progressUpdates[i - 1])
    }
  })

  it('deduplicates identical files across chunk boundaries and succeeds when trailing chunk is all duplicates', async () => {
    const files = [
      new File(['same-content'], 'img-1.png', { type: 'image/png' }),
      new File(['raw-2'], 'img-2.png', { type: 'image/png' }),
      new File(['raw-3'], 'img-3.png', { type: 'image/png' }),
      new File(['raw-4'], 'img-4.png', { type: 'image/png' }),
      new File(['raw-5'], 'img-5.png', { type: 'image/png' }),
      new File(['same-content'], 'img-6-dup.png', { type: 'image/png' })
    ]
    const titles = files.map((_, i) => `Item ${i + 1}`)

    let nextId = 10
    vi.mocked(mediaApi.getPresignedUrl).mockImplementation(async reqFiles =>
      reqFiles.map(f => ({
        originalName: f.name,
        main: `https://r2.example.test/main/${f.name}`,
        thumb: `https://r2.example.test/thumb/${f.name}`,
        mainKey: `main/${f.name}.webp`,
        thumbKey: `thumb/${f.name}.webp`
      }))
    )
    vi.mocked(mediaApi.confirmUpload).mockImplementation(async payload =>
      payload.assets.map(a => ({ id: nextId++, originalName: a.title, status: 'COMPLETED' }))
    )

    const skipped: DuplicateUploadInfo[] = []
    const committed: Array<{ fileCount: number; itemCount: number }> = []

    const res = await uploadMediaToR2(files, titles, [], [], {
      chunkSize: 5,
      onDuplicatesSkipped: dups => skipped.push(...dups),
      onChunkCommitted: (fileCount, items) => committed.push({ fileCount, itemCount: items.length })
    })

    // Chunk 2 contained only the cross-chunk duplicate, so no presign/confirm/R2 PUT should occur for chunk 2
    expect(mediaApi.checkHashes).toHaveBeenCalledTimes(1)
    expect(mediaApi.getPresignedUrl).toHaveBeenCalledTimes(1)
    expect(mediaApi.confirmUpload).toHaveBeenCalledTimes(1)
    expect(mockAxiosPut).toHaveBeenCalledTimes(10)
    expect(skipped).toEqual([
      expect.objectContaining({
        fileName: 'img-6-dup.png',
        title: 'Item 6',
        reason: 'batch',
        duplicateOf: null
      })
    ])
    expect(committed).toEqual([
      { fileCount: 5, itemCount: 5 },
      { fileCount: 1, itemCount: 0 }
    ])
    expect(res).toHaveLength(5)
  })

  it('commits completed chunks via onChunkCommitted before propagating failure from a later chunk', async () => {
    const files = Array.from({ length: 7 }, (_, i) => new File([`content-${i}`], `photo-${i + 1}.png`, { type: 'image/png' }))
    const titles = files.map((_, i) => `Photo ${i + 1}`)

    vi.mocked(mediaApi.getPresignedUrl).mockImplementation(async reqFiles =>
      reqFiles.map(f => ({
        originalName: f.name,
        main: `https://r2.example.test/main/${f.name}`,
        thumb: `https://r2.example.test/thumb/${f.name}`,
        mainKey: `main/${f.name}.webp`,
        thumbKey: `thumb/${f.name}.webp`
      }))
    )
    vi.mocked(mediaApi.confirmUpload)
      .mockResolvedValueOnce(
        Array.from({ length: 5 }, (_, i) => ({ id: i + 1, originalName: `Photo ${i + 1}`, status: 'COMPLETED' }))
      )
      .mockRejectedValueOnce(new Error('Chunk 2 DB failure'))

    const committed: number[] = []

    await expect(
      uploadMediaToR2(files, titles, [], [], {
        chunkSize: 5,
        onChunkCommitted: chunkFileCount => committed.push(chunkFileCount)
      })
    ).rejects.toThrow('Chunk 2 DB failure')

    expect(committed).toEqual([5])
  })

  it('forwards silentErrorToast request config to checkHashes, getPresignedUrl, and confirmUpload', async () => {
    vi.mocked(mediaApi.getPresignedUrl).mockResolvedValue([
      {
        originalName: 'silent.png',
        main: 'https://r2.example.test/main/silent',
        thumb: 'https://r2.example.test/thumb/silent',
        mainKey: 'main/silent.webp',
        thumbKey: 'thumb/silent.webp'
      }
    ])
    vi.mocked(mediaApi.confirmUpload).mockResolvedValue([
      { id: 99, originalName: 'Silent', status: 'COMPLETED' }
    ])

    const file = new File(['silent-bytes'], 'silent.png', { type: 'image/png' })
    await uploadMediaToR2([file], ['Silent'], [], [], { silentErrorToast: true })

    expect(mediaApi.checkHashes).toHaveBeenCalledWith([expect.any(String)], { silentErrorToast: true })
    expect(mediaApi.getPresignedUrl).toHaveBeenCalledWith(expect.any(Array), { silentErrorToast: true })
    expect(mediaApi.confirmUpload).toHaveBeenCalledWith(expect.any(Object), { silentErrorToast: true })
  })

  it('uses iterative compression options targeting <=4.8MB when input file exceeds 5MB', async () => {
    const largeFile = new File(['large-raw'], 'camera-photo.jpg', { type: 'image/jpeg' })
    Object.defineProperty(largeFile, 'size', { value: MAX_MEDIA_FILE_SIZE_BYTES + 2 * 1024 * 1024, configurable: true })

    const processed = await processMediaClientSide(largeFile)

    expect(mockImageCompression).toHaveBeenCalledTimes(1)
    expect(mockImageCompression).toHaveBeenCalledWith(
      largeFile,
      expect.objectContaining({
        maxSizeMB: AUTO_COMPRESS_TARGET_MB,
        maxWidthOrHeight: 1600,
        fileType: 'image/webp',
        alwaysKeepResolution: false,
        maxIteration: 10
      })
    )
    expect(processed.sizeBytes).toBeLessThanOrEqual(MAX_MEDIA_FILE_SIZE_BYTES)
  })

  it('retries with iterative compression if first pass exceeds 5MB and throws if still oversized', async () => {
    const file = new File(['dense'], 'dense.png', { type: 'image/png' })
    const oversizedBlob = new Blob(['still-big'], { type: 'image/webp' })
    Object.defineProperty(oversizedBlob, 'size', { value: MAX_MEDIA_FILE_SIZE_BYTES + 512, configurable: true })
    const shrunkBlob = new Blob(['shrunk-ok'], { type: 'image/webp' })

    mockImageCompression.mockResolvedValueOnce(oversizedBlob).mockResolvedValueOnce(shrunkBlob)

    const processed = await processMediaClientSide(file)
    expect(mockImageCompression).toHaveBeenCalledTimes(2)
    expect(mockImageCompression).toHaveBeenNthCalledWith(
      2,
      file,
      expect.objectContaining({ maxSizeMB: AUTO_COMPRESS_TARGET_MB, maxIteration: 10 })
    )
    expect(processed.sizeBytes).toBe(shrunkBlob.size)

    // Still oversized after iterative compression -> reject before presign
    mockImageCompression.mockResolvedValueOnce(oversizedBlob).mockResolvedValueOnce(oversizedBlob)
    await expect(processMediaClientSide(file)).rejects.toThrow('tetap melebihi batas 5MB')
  })

  it('localizes duplicate summaries and client-side errors when an en-US translator is provided', async () => {
    const enDict = getBaselineDictionary('en-US')
    const tEn: MediaTranslator = (key, params, defaultValue) => {
      let text = enDict[key] ?? defaultValue ?? key
      if (params) {
        for (const [k, v] of Object.entries(params)) {
          text = text.replaceAll(`{${k}}`, () => String(v))
        }
      }
      return text
    }

    const dups: DuplicateUploadInfo[] = [
      { fileName: 'a.png', title: 'Alpha', hash: 'h1', duplicateOf: 12, reason: 'existing' },
      { fileName: 'b.png', title: 'Beta', hash: 'h2', duplicateOf: null, reason: 'batch' },
      { fileName: 'c.png', title: 'Gamma', hash: 'h3', duplicateOf: null, reason: 'batch' },
      { fileName: 'd.png', title: 'Delta', hash: 'h4', duplicateOf: null, reason: 'batch' }
    ]
    const msg = formatSkippedDuplicatesMessage(dups, tEn, 'en-US')
    expect(msg).toBe(
      '4 duplicate images skipped: Alpha (ID #12), Beta (duplicate in batch), Gamma (duplicate in batch) +1 more'
    )
    expect(formatSkippedDuplicatesMessage([dups[0]], tEn, 'en-US')).toBe('1 duplicate image skipped: Alpha (ID #12)')

    const file = new File(['dense'], 'big.png', { type: 'image/png' })
    const oversizedBlob = new Blob(['still-big'], { type: 'image/webp' })
    Object.defineProperty(oversizedBlob, 'size', { value: MAX_MEDIA_FILE_SIZE_BYTES + 1024, configurable: true })
    mockImageCompression.mockResolvedValueOnce(oversizedBlob).mockResolvedValueOnce(oversizedBlob)

    await expect(processMediaClientSide(file, tEn)).rejects.toThrow(
      'Image "big.png" still exceeds the 5MB limit after automatic compression.'
    )
  })
})
