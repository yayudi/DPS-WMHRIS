import axios from 'axios'
import { getActivePinia } from 'pinia'
import {
  mediaApi,
  type ConfirmUploadAssetPayload,
  type ConfirmUploadItem,
  type ConfirmUploadPayload,
  type MediaUploadRequestConfig,
  type PresignedUrlEntry,
  type PresignedUrlFileRequest
} from '@/modules/master_data/infrastructure/media.api'
import { MAX_MEDIA_FILE_SIZE_BYTES } from './mediaUtils'
import { selectPluralForm } from '@/core/presentation/composables/useI18n'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { DEFAULT_LOCALE } from '@/core/domain/defaultDictionaries'

export const DEFAULT_UPLOAD_CHUNK_SIZE = 5
export const MAX_UPLOAD_CHUNK_SIZE = 20
export const DEFAULT_UPLOAD_CONCURRENCY = 2
export const AUTO_COMPRESS_TARGET_MB = 4.8

export interface ProcessedMedia {
  mainBlob: Blob
  thumbBlob: Blob
  hash: string
  sizeBytes: number
  width: number
  height: number
  originalName: string
}

export interface MediaUploadClient {
  checkHashes?(
    hashes: string[],
    config?: MediaUploadRequestConfig
  ): Promise<Record<string, number> | { data: Record<string, number> }>
  getPresignedUrl(
    files: PresignedUrlFileRequest[],
    config?: MediaUploadRequestConfig
  ): Promise<PresignedUrlEntry[] | { data: PresignedUrlEntry[] }>
  confirmUpload(
    payload: ConfirmUploadPayload,
    config?: MediaUploadRequestConfig
  ): Promise<ConfirmUploadItem[] | { data: ConfirmUploadItem[] }>
}

export interface DuplicateUploadInfo {
  fileName: string
  title: string
  hash: string
  duplicateOf: number | null
  reason: 'batch' | 'existing'
}

export type MediaTranslator = (
  key: string,
  params?: Record<string, string | number>,
  defaultValue?: string
) => string

const getTranslator = (translator?: MediaTranslator): MediaTranslator =>
  translator ??
  ((_key: string, params?: Record<string, string | number>, defaultValue?: string): string => {
    let resolved = defaultValue ?? _key
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        resolved = resolved.replaceAll(`{${k}}`, () => String(v))
      }
    }
    return resolved
  })

export interface UploadMediaOptions {
  chunkSize?: number
  concurrency?: number
  silentErrorToast?: boolean
  t?: MediaTranslator
  onProgress?: ((progress: number) => void) | null
  onDuplicatesSkipped?: ((duplicates: DuplicateUploadInfo[]) => void) | null
  onChunkCommitted?: ((chunkFileCount: number, items: ConfirmUploadItem[]) => void) | null
}

type UploadProgressOrOptions = ((progress: number) => void) | UploadMediaOptions | null | undefined

export interface DuplicateMediaErrorResponse {
  status: number
  data: {
    error_code: 'DUPLICATE_MEDIA'
    message: string
    duplicate: number | null
    duplicateOf: number | null
    title: string
    duplicates: DuplicateUploadInfo[]
  }
}

export class DuplicateMediaUploadError extends Error {
  response: DuplicateMediaErrorResponse

  constructor(duplicates: DuplicateUploadInfo[], translator?: MediaTranslator) {
    const firstExisting = duplicates.find(d => d.duplicateOf !== null) || duplicates[0]
    const message = formatSkippedDuplicatesMessage(duplicates, translator)
    super(message)
    this.name = 'DuplicateMediaUploadError'
    this.response = {
      status: 409,
      data: {
        error_code: 'DUPLICATE_MEDIA',
        message,
        duplicate: firstExisting?.duplicateOf ?? null,
        duplicateOf: firstExisting?.duplicateOf ?? null,
        title: firstExisting?.title ?? '',
        duplicates
      }
    }
  }
}

/**
 * Formats a concise human-readable warning describing skipped duplicate media files.
 */
export const formatSkippedDuplicatesMessage = (
  duplicates: DuplicateUploadInfo[],
  translator?: MediaTranslator,
  locale?: string
): string => {
  if (duplicates.length === 0) return ''
  const t = getTranslator(translator)
  const activeLocale = locale ?? (getActivePinia() ? useLocaleStore().currentLocale : DEFAULT_LOCALE)
  const preview = duplicates
    .slice(0, 3)
    .map(d =>
      d.duplicateOf
        ? `${d.title} (ID #${d.duplicateOf})`
        : t('master_data.media.dup_in_batch', { title: d.title }, `${d.title} (duplikat dalam batch)`)
    )
    .join(', ')
  const extra =
    duplicates.length > 3
      ? t('master_data.media.dup_extra_more', { count: duplicates.length - 3 }, ` +${duplicates.length - 3} lainnya`)
      : ''
  const summaryTemplate = t(
    'master_data.media.dup_skipped_summary',
    undefined,
    '{count} gambar duplikat dilewati: {preview}{extra}'
  )
  const selected = selectPluralForm(summaryTemplate, duplicates.length, activeLocale)
  return selected
    .replaceAll('{count}', () => String(duplicates.length))
    .replaceAll('{preview}', () => preview)
    .replaceAll('{extra}', () => extra)
}

/**
 * Membaca File dan mengembalikan promise berupa ImageBitmap untuk digambar ke Canvas
 */
const createBitmap = async (blob: Blob): Promise<ImageBitmap> => {
  return await createImageBitmap(blob)
}

/**
 * Menghitung SHA-256 hash dari ArrayBuffer file
 */
const computeHash = async (blob: Blob): Promise<string> => {
  const buffer = await blob.arrayBuffer()
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Memproses gambar: kompresi main image (1600px), crop thumbnail 1:1 (300px), dan komputasi metadata.
 */
export const processMediaClientSide = async (
  file: File,
  translator?: MediaTranslator
): Promise<ProcessedMedia> => {
  const t = getTranslator(translator)
  // BUAT MAIN IMAGE (Max 1600px, WebP, Web Worker); file > 5MB dikompresi iteratif <= 4.8MB
  const standardMainOptions = {
    maxWidthOrHeight: 1600,
    useWebWorker: true,
    fileType: 'image/webp',
    initialQuality: 1,
    alwaysKeepResolution: true,
    maxIteration: 1
  }
  const iterativeCompressOptions = {
    maxWidthOrHeight: 1600,
    maxSizeMB: AUTO_COMPRESS_TARGET_MB,
    useWebWorker: true,
    fileType: 'image/webp',
    initialQuality: 0.85,
    alwaysKeepResolution: false,
    maxIteration: 10
  }

  const { default: imageCompression } = await import('browser-image-compression')
  const needsIterativeCompress = file.size > MAX_MEDIA_FILE_SIZE_BYTES
  let mainBlob: Blob = await imageCompression(
    file,
    needsIterativeCompress ? iterativeCompressOptions : standardMainOptions
  )

  if (!needsIterativeCompress && mainBlob.size > MAX_MEDIA_FILE_SIZE_BYTES) {
    mainBlob = await imageCompression(file, iterativeCompressOptions)
  }

  if (mainBlob.size > MAX_MEDIA_FILE_SIZE_BYTES) {
    throw new Error(
      t(
        'master_data.media.err_exceeds_5mb_after_compress',
        { name: file.name },
        `Gambar "${file.name}" tetap melebihi batas 5MB setelah kompresi otomatis.`
      )
    )
  }

  // BUAT THUMBNAIL (Crop 1:1 di Tengah menggunakan Canvas)
  const imageBitmap = await createBitmap(mainBlob)
  const canvas = document.createElement('canvas')
  canvas.width = 300
  canvas.height = 300
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    imageBitmap.close()
    throw new Error(t('master_data.media.err_canvas_2d_unavailable', undefined, 'Canvas 2D context tidak tersedia'))
  }

  // Kalkulasi Crop Tengah 1:1
  const size = Math.min(imageBitmap.width, imageBitmap.height)
  const sx = (imageBitmap.width - size) / 2
  const sy = (imageBitmap.height - size) / 2
  const width = imageBitmap.width
  const height = imageBitmap.height

  ctx.drawImage(imageBitmap, sx, sy, size, size, 0, 0, 300, 300)
  imageBitmap.close()

  const thumbBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      blob => {
        if (!blob) {
          reject(
            new Error(
              t('master_data.media.err_thumbnail_failed', { name: file.name }, `Gagal membuat thumbnail untuk ${file.name}`)
            )
          )
          return
        }
        resolve(blob)
      },
      'image/webp',
      0.75
    )
  })

  // Hash SHA-256
  const hash = await computeHash(mainBlob)

  return {
    mainBlob,
    thumbBlob,
    hash,
    sizeBytes: mainBlob.size,
    width,
    height,
    originalName: file.name
  }
}

const resolvePresignedEntry = (
  urls: PresignedUrlEntry[],
  fileName: string,
  index: number,
  translator?: MediaTranslator
): PresignedUrlEntry => {
  const t = getTranslator(translator)
  const indexed = urls[index]
  const entry = indexed?.originalName === fileName ? indexed : urls.find(u => u.originalName === fileName)

  if (!entry || !entry.main || !entry.thumb || !entry.mainKey || !entry.thumbKey) {
    throw new Error(
      t(
        'master_data.media.err_presigned_url_invalid',
        { name: fileName },
        `URL presigned tidak ditemukan atau tidak valid untuk ${fileName}`
      )
    )
  }

  return entry
}

const unwrapHashMap = (
  res: Record<string, number> | { data: Record<string, number> } | null | undefined
): Record<string, number> => {
  if (!res || typeof res !== 'object') return {}
  if ('data' in res && res.data && typeof res.data === 'object') {
    return res.data as Record<string, number>
  }
  return res as Record<string, number>
}

const normalizeUploadOptions = (raw: UploadProgressOrOptions): UploadMediaOptions => {
  if (typeof raw === 'function') {
    return { onProgress: raw, onDuplicatesSkipped: null, onChunkCommitted: null }
  }
  return {
    chunkSize: raw?.chunkSize,
    concurrency: raw?.concurrency,
    silentErrorToast: raw?.silentErrorToast,
    t: raw?.t,
    onProgress: raw?.onProgress ?? null,
    onDuplicatesSkipped: raw?.onDuplicatesSkipped ?? null,
    onChunkCommitted: raw?.onChunkCommitted ?? null
  }
}

const runWithConcurrency = async <T>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<void>
): Promise<void> => {
  let nextIndex = 0
  const workerCount = Math.min(Math.max(1, limit), items.length)
  const runners = Array.from({ length: workerCount }, async () => {
    while (nextIndex < items.length) {
      const current = nextIndex++
      await worker(items[current], current)
    }
  })
  await Promise.all(runners)
}

/**
 * Mengunggah satu set media secara langsung ke Cloudflare R2 secara ter-chunk dan menyimpan metadatanya di Backend.
 * Kompresi & hashing SHA-256 dijalankan sebelum meminta presigned URL agar file duplikat dilewati
 * lintas chunk tanpa mengonsumsi bandwidth/penyimpanan R2 dan ContentLength terkunci tepat di SigV4.
 */
export async function uploadMediaToR2(
  files: File[],
  fileTitles: string[],
  tags: string[],
  products: number[],
  progressOrOptions?: UploadProgressOrOptions
): Promise<ConfirmUploadItem[]>
export async function uploadMediaToR2(
  apiClient: MediaUploadClient,
  files: File[],
  fileTitles: string[],
  tags: string[],
  products: number[],
  progressOrOptions?: UploadProgressOrOptions
): Promise<ConfirmUploadItem[]>
export async function uploadMediaToR2(
  apiClientOrFiles: MediaUploadClient | File[],
  files: File[] | string[],
  fileTitles: string[],
  tags: string[] | number[],
  products: number[] | UploadProgressOrOptions = null,
  onProgressOrOptions: UploadProgressOrOptions = null
): Promise<ConfirmUploadItem[]> {
  const isDirectCall = Array.isArray(apiClientOrFiles)
  const client: MediaUploadClient = isDirectCall ? mediaApi : apiClientOrFiles || mediaApi
  const realFiles = (isDirectCall ? apiClientOrFiles : files) as File[]
  const realTitles = (isDirectCall ? files : fileTitles) as string[]
  const realTags = (isDirectCall ? fileTitles : tags) as string[]
  const realProducts = (isDirectCall ? tags : products) as number[]
  const options = normalizeUploadOptions(
    (isDirectCall ? products : onProgressOrOptions) as UploadProgressOrOptions
  )

  if (realFiles.length === 0) {
    return []
  }

  const effectiveChunkSize = Math.min(
    MAX_UPLOAD_CHUNK_SIZE,
    Math.max(1, Math.floor(options.chunkSize ?? DEFAULT_UPLOAD_CHUNK_SIZE))
  )
  const effectiveConcurrency = Math.max(1, Math.floor(options.concurrency ?? DEFAULT_UPLOAD_CONCURRENCY))
  const requestConfig: MediaUploadRequestConfig | undefined = options.silentErrorToast
    ? { silentErrorToast: true }
    : undefined

  let completedSteps = 0
  const totalSteps = realFiles.length * 3
  const advanceSteps = (delta = 1) => {
    completedSteps = Math.min(totalSteps, completedSteps + delta)
    if (options.onProgress) {
      options.onProgress(Math.round((completedSteps / totalSteps) * 100))
    }
  }

  const seenHashes = new Set<string>()
  const allUploaded: ConfirmUploadItem[] = []
  const allSkippedDuplicates: DuplicateUploadInfo[] = []
  let deferredSkippedDuplicates: DuplicateUploadInfo[] = []
  let deferredSkippedFileCount = 0

  for (let start = 0; start < realFiles.length; start += effectiveChunkSize) {
    const chunkFiles = realFiles.slice(start, start + effectiveChunkSize)
    const chunkTitles = realTitles ? realTitles.slice(start, start + effectiveChunkSize) : []

    // 1. Proses semua gambar pada chunk di sisi klien untuk ukuran WebP & hash SHA-256
    const processedEntries: Array<{ file: File; title: string; processed: ProcessedMedia }> = []
    for (let i = 0; i < chunkFiles.length; i++) {
      const file = chunkFiles[i]
      const title = chunkTitles[i] ? chunkTitles[i].trim() : file.name
      const processed = await processMediaClientSide(file, options.t)
      processedEntries.push({ file, title, processed })
      advanceSteps(1)
    }

    // 2. Deduplikasi lintas chunk (O(n)) sebelum meminta presigned URL
    const chunkSkipped: DuplicateUploadInfo[] = []
    const batchUniqueEntries: Array<{ file: File; title: string; processed: ProcessedMedia }> = []

    for (const entry of processedEntries) {
      const hash = entry.processed.hash.toLowerCase()
      if (seenHashes.has(hash)) {
        chunkSkipped.push({
          fileName: entry.file.name,
          title: entry.title,
          hash,
          duplicateOf: null,
          reason: 'batch'
        })
        advanceSteps(2)
        continue
      }
      seenHashes.add(hash)
      batchUniqueEntries.push(entry)
    }

    // 3. Cek hash yang sudah ada di database sebelum upload ke R2
    let existingHashMap: Record<string, number> = {}
    if (typeof client.checkHashes === 'function' && batchUniqueEntries.length > 0) {
      const hashesToCheck = batchUniqueEntries.map(e => e.processed.hash.toLowerCase())
      const checkRes = requestConfig
        ? await client.checkHashes(hashesToCheck, requestConfig)
        : await client.checkHashes(hashesToCheck)
      existingHashMap = unwrapHashMap(checkRes)
    }

    const uploadQueue: Array<{ file: File; title: string; processed: ProcessedMedia }> = []
    for (const entry of batchUniqueEntries) {
      const hash = entry.processed.hash.toLowerCase()
      const existingID = existingHashMap[hash]
      if (typeof existingID === 'number' && existingID > 0) {
        chunkSkipped.push({
          fileName: entry.file.name,
          title: entry.title,
          hash,
          duplicateOf: existingID,
          reason: 'existing'
        })
        advanceSteps(2)
        continue
      }
      uploadQueue.push(entry)
    }

    allSkippedDuplicates.push(...chunkSkipped)

    // Jika chunk ini seluruhnya duplikat, tunda keputusan sampai diketahui apakah ada chunk unik
    if (uploadQueue.length === 0) {
      if (allUploaded.length > 0) {
        if (chunkSkipped.length > 0 && options.onDuplicatesSkipped) {
          options.onDuplicatesSkipped(chunkSkipped)
        }
        options.onChunkCommitted?.(chunkFiles.length, [])
      } else {
        deferredSkippedDuplicates.push(...chunkSkipped)
        deferredSkippedFileCount += chunkFiles.length
      }
      continue
    }

    // 4. Minta Presigned URL hanya untuk file unik pada chunk dengan ukuran WebP eksak
    const fileRequests: PresignedUrlFileRequest[] = uploadQueue.map(entry => ({
      name: entry.file.name,
      type: 'image/webp',
      sizeBytes: entry.processed.mainBlob.size,
      thumbSizeBytes: entry.processed.thumbBlob.size
    }))
    const presignedRes = requestConfig
      ? await client.getPresignedUrl(fileRequests, requestConfig)
      : await client.getPresignedUrl(fileRequests)
    const urls = Array.isArray(presignedRes) ? presignedRes : presignedRes?.data || []

    // 5. Unggah main & thumb secara paralel per file dengan bounded concurrency
    const assetsMetadata = new Array<ConfirmUploadAssetPayload>(uploadQueue.length)
    await runWithConcurrency(uploadQueue, effectiveConcurrency, async ({ file, title, processed }, idx) => {
      const urlData = resolvePresignedEntry(urls, file.name, idx, options.t)

      await Promise.all([
        axios
          .put(urlData.main, processed.mainBlob, {
            headers: { 'Content-Type': 'image/webp' }
          })
          .then(() => advanceSteps(1)),
        axios
          .put(urlData.thumb, processed.thumbBlob, {
            headers: { 'Content-Type': 'image/webp' }
          })
          .then(() => advanceSteps(1))
      ])

      assetsMetadata[idx] = {
        title,
        tags: realTags || [],
        hash: processed.hash.toLowerCase(),
        sizeBytes: processed.sizeBytes,
        width: processed.width,
        height: processed.height,
        mainPath: urlData.mainKey,
        thumbnailPath: urlData.thumbKey
      }
    })

    // 6. Konfirmasi unggahan chunk ke Backend untuk disimpan di MySQL
    const confirmPayload: ConfirmUploadPayload = {
      assets: assetsMetadata,
      products: realProducts
    }
    const confirmRes = requestConfig
      ? await client.confirmUpload(confirmPayload, requestConfig)
      : await client.confirmUpload(confirmPayload)
    const chunkConfirmed = Array.isArray(confirmRes) ? confirmRes : confirmRes?.data || []

    allUploaded.push(...chunkConfirmed)

    const duplicatesToNotify = [...deferredSkippedDuplicates, ...chunkSkipped]
    if (duplicatesToNotify.length > 0 && options.onDuplicatesSkipped) {
      options.onDuplicatesSkipped(duplicatesToNotify)
    }
    deferredSkippedDuplicates = []

    const committedChunkFiles = deferredSkippedFileCount + chunkFiles.length
    deferredSkippedFileCount = 0
    options.onChunkCommitted?.(committedChunkFiles, chunkConfirmed)
  }

  if (allUploaded.length === 0 && allSkippedDuplicates.length > 0) {
    throw new DuplicateMediaUploadError(allSkippedDuplicates, options.t)
  }

  return allUploaded
}
