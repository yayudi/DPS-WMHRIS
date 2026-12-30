import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockAxiosPut = vi.fn()
const mockImageCompression = vi.fn()

vi.mock('axios', () => ({
  default: { put: (...args) => mockAxiosPut(...args) }
}))

vi.mock('browser-image-compression', () => ({
  default: (...args) => mockImageCompression(...args)
}))

const { uploadMediaToR2, putBlobWithRetry, MAX_MEDIA_FILE_BYTES } = await import('@/utils/mediaUploader.js')

const makeFile = (name, content, type = 'image/png') => new File([content], name, { type })

describe('mediaUploader (Phase 2)', () => {
  const mockBitmapClose = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()

    globalThis.createImageBitmap = vi.fn().mockResolvedValue({
      width: 1200,
      height: 800,
      close: mockBitmapClose
    })

    const mockCtx = { drawImage: vi.fn() }
    vi.spyOn(document, 'createElement').mockImplementation(tag => {
      if (tag === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => mockCtx,
          toBlob: cb => cb(new Blob(['thumb'], { type: 'image/webp' }))
        }
      }
      return document.createElement(tag)
    })

    mockImageCompression.mockImplementation(async file => {
      const text = await file.text()
      return new Blob([`webp-${text}`], { type: 'image/webp' })
    })

    mockAxiosPut.mockResolvedValue({ status: 200 })
  })

  it('maps same-name pasted files (image.png) to distinct R2 URLs via clientId', async () => {
    const apiClient = {
      post: vi.fn().mockImplementation(async (url, body) => {
        if (url === '/media/presigned-url') {
          return {
            data: {
              success: true,
              data: body.files.map((f, idx) => ({
                clientId: f.clientId,
                originalName: f.name,
                duplicate: false,
                main: { url: `https://r2.test/main-${idx}`, key: `main/key-${idx}.webp` },
                thumb: { url: `https://r2.test/thumb-${idx}`, key: `thumb/key-${idx}.webp` }
              }))
            }
          }
        }
        return { data: { success: true, data: body.assets } }
      })
    }

    const fileA = makeFile('image.png', 'photo-A')
    const fileB = makeFile('image.png', 'photo-B')

    await uploadMediaToR2(apiClient, [fileA, fileB], ['Title A', 'Title B'], ['tag1'], [10])

    // Verify 2 distinct main URLs and 2 distinct thumb URLs were PUT (no overwrite on index 0)
    const putUrls = mockAxiosPut.mock.calls.map(c => c[0]).sort()
    expect(putUrls).toEqual([
      'https://r2.test/main-0',
      'https://r2.test/main-1',
      'https://r2.test/thumb-0',
      'https://r2.test/thumb-1'
    ])

    // Confirm payload preserves distinct keys matched to each title
    const confirmCall = apiClient.post.mock.calls.find(c => c[0] === '/media/confirm')
    expect(confirmCall[1].assets).toHaveLength(2)
    expect(confirmCall[1].assets[0]).toMatchObject({ title: 'Title A', mainPath: 'main/key-0.webp' })
    expect(confirmCall[1].assets[1]).toMatchObject({ title: 'Title B', mainPath: 'main/key-1.webp' })
    expect(mockBitmapClose).toHaveBeenCalledTimes(2)
  })

  it('aborts BEFORE any R2 PUT when backend flags a duplicate hash', async () => {
    const apiClient = {
      post: vi.fn().mockResolvedValueOnce({
        data: {
          success: true,
          data: [
            {
              clientId: 'any',
              originalName: 'image.png',
              duplicate: true,
              existingMediaId: 55,
              duplicateOf: 55
            }
          ]
        }
      })
    }

    // Echo real clientId dynamically
    apiClient.post.mockReset()
    apiClient.post.mockImplementationOnce(async (_, body) => ({
      data: {
        success: true,
        data: [
          {
            clientId: body.files[0].clientId,
            originalName: body.files[0].name,
            duplicate: true,
            existingMediaId: 55,
            duplicateOf: 55
          }
        ]
      }
    }))

    await expect(
      uploadMediaToR2(apiClient, [makeFile('image.png', 'dup')], ['Dup'], [], [])
    ).rejects.toMatchObject({
      error_code: 'DUPLICATE_MEDIA',
      duplicateOf: 55
    })

    expect(mockAxiosPut).not.toHaveBeenCalled()
  })

  it('rejects intra-batch duplicate content before calling /presigned-url', async () => {
    const apiClient = { post: vi.fn() }
    const file1 = makeFile('a.png', 'same-bytes')
    const file2 = makeFile('b.png', 'same-bytes')

    await expect(uploadMediaToR2(apiClient, [file1, file2], ['A', 'B'], [], [])).rejects.toMatchObject({
      error_code: 'DUPLICATE_MEDIA'
    })
    expect(apiClient.post).not.toHaveBeenCalled()
    expect(mockAxiosPut).not.toHaveBeenCalled()
  })

  it('rejects raw files larger than 5MB before compression', async () => {
    const apiClient = { post: vi.fn() }
    const bigFile = new File([new Uint8Array(MAX_MEDIA_FILE_BYTES + 1)], 'huge.png', { type: 'image/png' })

    await expect(uploadMediaToR2(apiClient, [bigFile], ['Huge'], [], [])).rejects.toThrow(/5MB/)
    expect(mockImageCompression).not.toHaveBeenCalled()
  })

  it('retries transient 503 errors in putBlobWithRetry and does not retry 403', async () => {
    mockAxiosPut
      .mockRejectedValueOnce({ response: { status: 503 } })
      .mockResolvedValueOnce({ status: 200 })

    await putBlobWithRetry('https://r2.test/x', new Blob(['x']), { 'Content-Type': 'image/webp' }, { maxRetries: 2 })
    expect(mockAxiosPut).toHaveBeenCalledTimes(2)

    mockAxiosPut.mockReset()
    mockAxiosPut.mockRejectedValueOnce({ response: { status: 403 } })
    await expect(
      putBlobWithRetry('https://r2.test/y', new Blob(['y']), { 'Content-Type': 'image/webp' }, { maxRetries: 2 })
    ).rejects.toEqual({ response: { status: 403 } })
    expect(mockAxiosPut).toHaveBeenCalledTimes(1)
  })
})
