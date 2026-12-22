import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  MAX_MEDIA_FILE_SIZE_BYTES,
  MAX_RAW_MEDIA_FILE_SIZE_BYTES,
  isGenericTitle,
  isValidImageType,
  validateMediaImageFiles,
  formatMediaValidationWarning,
  formatAutoCompressNotice,
  revokeImagePreview
} from './mediaUtils'

const makeSizedFile = (name: string, type: string, sizeBytes: number): File => {
  const file = new File(['x'], name, { type })
  Object.defineProperty(file, 'size', { value: sizeBytes, configurable: true })
  return file
}

describe('mediaUtils', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('accepts raster image MIME types and rejects non-images and SVG', () => {
    expect(isValidImageType(makeSizedFile('a.png', 'image/png', 100))).toBe(true)
    expect(isValidImageType(makeSizedFile('b.jpg', 'image/jpeg; charset=binary', 100))).toBe(true)
    expect(isValidImageType(makeSizedFile('c.webp', 'IMAGE/WEBP', 100))).toBe(true)
    expect(isValidImageType(makeSizedFile('d.svg', 'image/svg+xml', 100))).toBe(false)
    expect(isValidImageType(makeSizedFile('e.pdf', 'application/pdf', 100))).toBe(false)
    expect(isValidImageType(makeSizedFile('f.bin', '', 100))).toBe(false)
    expect(isValidImageType(null)).toBe(false)
  })

  it('categorizes standard, >5MB auto-compress, >25MB/empty oversized, and invalid-type files in one pass', () => {
    const normalImg = makeSizedFile('normal.jpg', 'image/jpeg', 2 * 1024 * 1024)
    const exactFiveMbImg = makeSizedFile('exact-5mb.png', 'image/png', MAX_MEDIA_FILE_SIZE_BYTES)
    const eightMbImg = makeSizedFile('camera-8mb.jpg', 'image/jpeg', 8 * 1024 * 1024)
    const tooHugeImg = makeSizedFile('huge-30mb.png', 'image/png', MAX_RAW_MEDIA_FILE_SIZE_BYTES + 1)
    const emptyImg = makeSizedFile('empty.png', 'image/png', 0)
    const svgFile = makeSizedFile('vector.svg', 'image/svg+xml', 1024)
    const pdfFile = makeSizedFile('doc.pdf', 'application/pdf', 2048)

    const result = validateMediaImageFiles([
      normalImg,
      exactFiveMbImg,
      eightMbImg,
      tooHugeImg,
      emptyImg,
      svgFile,
      pdfFile
    ])

    expect(result.validFiles).toEqual([normalImg, exactFiveMbImg, eightMbImg])
    expect(result.autoCompressFiles).toEqual([eightMbImg])
    expect(result.oversizedFiles).toEqual([tooHugeImg, emptyImg])
    expect(result.invalidTypeFiles).toEqual([svgFile, pdfFile])

    const warning = formatMediaValidationWarning(result)
    expect(warning).toContain('2 file bukan gambar yang didukung')
    expect(warning).toContain('2 file kosong atau melebihi batas 25MB')

    const notice = formatAutoCompressNotice(result.autoCompressFiles)
    expect(notice).toContain('1 gambar > 5MB')
    expect(notice).toContain('<= 5MB')
  })

  it('returns empty strings for warning and auto-compress notice when nothing applies', () => {
    const ok = validateMediaImageFiles([makeSizedFile('ok.png', 'image/png', 1024)])
    expect(formatMediaValidationWarning(ok)).toBe('')
    expect(formatAutoCompressNotice(ok.autoCompressFiles)).toBe('')
  })

  it('revokes only blob: object URLs', () => {
    const revokeSpy = vi.fn()
    globalThis.URL.revokeObjectURL = revokeSpy

    revokeImagePreview('blob:http://localhost/abc-123')
    revokeImagePreview('https://cdn.example.com/image.webp')
    revokeImagePreview('')
    revokeImagePreview(null)
    revokeImagePreview(undefined)

    expect(revokeSpy).toHaveBeenCalledTimes(1)
    expect(revokeSpy).toHaveBeenCalledWith('blob:http://localhost/abc-123')
  })

  it('detects generic filenames with token boundaries without false-positiving valid product words', () => {
    expect(isGenericTitle('')).toBe(true)
    expect(isGenericTitle('   ')).toBe(true)
    expect(isGenericTitle('12345')).toBe(true)
    expect(isGenericTitle('image')).toBe(true)
    expect(isGenericTitle('pasted-image-1797924-1')).toBe(true)
    expect(isGenericTitle('IMG_20260101')).toBe(true)
    expect(isGenericTitle('IMG0042')).toBe(true)
    expect(isGenericTitle('WhatsApp Image 2026-12-22')).toBe(true)
    expect(isGenericTitle('Screenshot (12)')).toBe(true)
    expect(isGenericTitle('photo2')).toBe(true)

    expect(isGenericTitle('Optical Sensor 24V')).toBe(false)
    expect(isGenericTitle('Tropical Valve 3H210')).toBe(false)
    expect(isGenericTitle('Wire Snipper Heavy Duty')).toBe(false)
    expect(isGenericTitle('3H210-08-dimensi')).toBe(false)
  })
})
