/**
 * Utility functions for media validation, naming, and preview lifecycle management.
 */

export const MAX_MEDIA_FILE_SIZE_BYTES = 5 * 1024 * 1024 // 5 MB upload target (matches backend domain.MaxMediaFileSizeBytes)
export const MAX_RAW_MEDIA_FILE_SIZE_BYTES = 25 * 1024 * 1024 // 25 MB client OOM safety cap

export interface MediaFileValidationOptions {
  targetSizeBytes?: number
  maxRawSizeBytes?: number
}

export interface MediaFileValidationResult {
  validFiles: File[]
  autoCompressFiles: File[]
  invalidTypeFiles: File[]
  oversizedFiles: File[]
}

const GENERIC_TITLE_TOKEN_REGEX =
  /(?:^|[\s_\-.()[\]/])(?:images?|gambar|img|photos?|pic|untitled|whatsapp|telegram|screenshot|capture|dcim|picture|snip|blob)\d*(?=$|[\s_\-.()[\]/])/i

/**
 * Checks if a title is generic (e.g. 'image', 'IMG_001', 'WhatsApp Image', 'photo2')
 * using token boundaries so valid product words like 'Optical' or 'Snipper' are not flagged.
 */
export const isGenericTitle = (title: string | null | undefined): boolean => {
  if (!title || !title.trim()) return true
  const trimmed = title.trim()

  // Numeric-only titles (e.g., "1", "1234", "01") are treated as generic
  if (/^\d+$/.test(trimmed)) return true

  return GENERIC_TITLE_TOKEN_REGEX.test(trimmed)
}

/**
 * Strips the extension from a filename.
 */
export const stripExtension = (filename: string | null | undefined): string => {
  if (!filename) return ''
  return filename.replace(/\.[^/.]+$/, '')
}

/**
 * Checks if a file object is a supported raster image MIME type (rejects non-images and SVG).
 */
export const isValidImageType = (file: Pick<File, 'type'> | null | undefined): boolean => {
  if (!file || !file.type) return false
  const mime = file.type.split(';')[0].trim().toLowerCase()
  return mime.startsWith('image/') && mime !== 'image/svg+xml'
}

/**
 * Validates selected/dropped/pasted files in a single pass.
 * Accepts valid raster images up to maxRawSizeBytes and flags files > targetSizeBytes for automatic compression.
 */
export const validateMediaImageFiles = (
  files: Iterable<File> | ArrayLike<File> | null | undefined,
  options?: MediaFileValidationOptions
): MediaFileValidationResult => {
  const targetSizeBytes = options?.targetSizeBytes ?? MAX_MEDIA_FILE_SIZE_BYTES
  const maxRawSizeBytes = Math.max(targetSizeBytes, options?.maxRawSizeBytes ?? MAX_RAW_MEDIA_FILE_SIZE_BYTES)
  const result: MediaFileValidationResult = {
    validFiles: [],
    autoCompressFiles: [],
    invalidTypeFiles: [],
    oversizedFiles: []
  }

  if (!files) return result

  for (const file of Array.from(files)) {
    if (!isValidImageType(file)) {
      result.invalidTypeFiles.push(file)
      continue
    }
    if (file.size <= 0 || file.size > maxRawSizeBytes) {
      result.oversizedFiles.push(file)
      continue
    }
    result.validFiles.push(file)
    if (file.size > targetSizeBytes) {
      result.autoCompressFiles.push(file)
    }
  }

  return result
}

/**
 * Formats a concise Indonesian warning for skipped non-image or oversized/empty files.
 */
export const formatMediaValidationWarning = (
  result: MediaFileValidationResult,
  maxRawSizeBytes: number = MAX_RAW_MEDIA_FILE_SIZE_BYTES
): string => {
  const parts: string[] = []
  if (result.invalidTypeFiles.length > 0) {
    parts.push(`${result.invalidTypeFiles.length} file bukan gambar yang didukung`)
  }
  if (result.oversizedFiles.length > 0) {
    const maxMB = Math.round(maxRawSizeBytes / (1024 * 1024))
    parts.push(`${result.oversizedFiles.length} file kosong atau melebihi batas ${maxMB}MB`)
  }
  if (parts.length === 0) return ''
  return `${parts.join(' dan ')} diabaikan.`
}

/**
 * Formats an informational Indonesian notice when queued images exceed the 5MB upload target and will be auto-compressed.
 */
export const formatAutoCompressNotice = (
  autoCompressFiles: File[],
  targetSizeBytes: number = MAX_MEDIA_FILE_SIZE_BYTES
): string => {
  if (autoCompressFiles.length === 0) return ''
  const targetMB = Math.round(targetSizeBytes / (1024 * 1024))
  return `${autoCompressFiles.length} gambar > ${targetMB}MB akan dikompresi otomatis menjadi <= ${targetMB}MB saat diunggah.`
}

/**
 * Creates an object URL for image preview.
 */
export const createImagePreview = (file: Blob | null | undefined): string => {
  if (!file) return ''
  return URL.createObjectURL(file)
}

/**
 * Revokes an object URL to prevent memory leaks.
 */
export const revokeImagePreview = (url: string | null | undefined): void => {
  if (url && url.startsWith('blob:')) {
    URL.revokeObjectURL(url)
  }
}
