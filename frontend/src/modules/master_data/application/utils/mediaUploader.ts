import axios from 'axios'
import {
  mediaApi,
  type ConfirmUploadAssetPayload,
  type ConfirmUploadItem,
  type ConfirmUploadPayload,
  type PresignedUrlEntry,
  type PresignedUrlFileRequest
} from '@/modules/master_data/infrastructure/media.api'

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
  getPresignedUrl(
    files: PresignedUrlFileRequest[]
  ): Promise<PresignedUrlEntry[] | { data: PresignedUrlEntry[] }>
  confirmUpload(
    payload: ConfirmUploadPayload
  ): Promise<ConfirmUploadItem[] | { data: ConfirmUploadItem[] }>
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
export const processMediaClientSide = async (file: File): Promise<ProcessedMedia> => {
  // BUAT MAIN IMAGE (Max 1600px, WebP, Web Worker)
  const mainOptions = {
    maxWidthOrHeight: 1600,
    useWebWorker: true,
    fileType: 'image/webp',
    initialQuality: 1,
    alwaysKeepResolution: true,
    maxIteration: 1
  }

  const { default: imageCompression } = await import('browser-image-compression')
  const mainBlob = await imageCompression(file, mainOptions)

  // BUAT THUMBNAIL (Crop 1:1 di Tengah menggunakan Canvas)
  const imageBitmap = await createBitmap(mainBlob)
  const canvas = document.createElement('canvas')
  canvas.width = 300
  canvas.height = 300
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    imageBitmap.close()
    throw new Error('Canvas 2D context tidak tersedia')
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
          reject(new Error(`Gagal membuat thumbnail untuk ${file.name}`))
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
  index: number
): PresignedUrlEntry => {
  const indexed = urls[index]
  const entry = indexed?.originalName === fileName ? indexed : urls.find(u => u.originalName === fileName)

  if (!entry || !entry.main || !entry.thumb || !entry.mainKey || !entry.thumbKey) {
    throw new Error(`URL presigned tidak ditemukan atau tidak valid untuk ${fileName}`)
  }

  return entry
}

/**
 * Mengunggah satu set media secara langsung ke Cloudflare R2 dan menyimpan metadatanya di Backend.
 */
export async function uploadMediaToR2(
  files: File[],
  fileTitles: string[],
  tags: string[],
  products: number[],
  onProgressCallback?: ((progress: number) => void) | null
): Promise<ConfirmUploadItem[]>
export async function uploadMediaToR2(
  apiClient: MediaUploadClient,
  files: File[],
  fileTitles: string[],
  tags: string[],
  products: number[],
  onProgressCallback?: ((progress: number) => void) | null
): Promise<ConfirmUploadItem[]>
export async function uploadMediaToR2(
  apiClientOrFiles: MediaUploadClient | File[],
  files: File[] | string[],
  fileTitles: string[],
  tags: string[] | number[],
  products: number[] | ((progress: number) => void) | null = null,
  onProgressCallback: ((progress: number) => void) | null = null
): Promise<ConfirmUploadItem[]> {
  const isDirectCall = Array.isArray(apiClientOrFiles)
  const client: MediaUploadClient = isDirectCall ? mediaApi : apiClientOrFiles || mediaApi
  const realFiles = (isDirectCall ? apiClientOrFiles : files) as File[]
  const realTitles = (isDirectCall ? files : fileTitles) as string[]
  const realTags = (isDirectCall ? fileTitles : tags) as string[]
  const realProducts = (isDirectCall ? tags : products) as number[]
  const realCallback = (isDirectCall ? products : onProgressCallback) as ((progress: number) => void) | null

  if (realFiles.length === 0) {
    return []
  }

  // Minta Presigned URL dari Backend
  const fileRequests: PresignedUrlFileRequest[] = realFiles.map(f => ({ name: f.name, type: 'image/webp' }))
  const presignedRes = await client.getPresignedUrl(fileRequests)
  const urls = Array.isArray(presignedRes) ? presignedRes : presignedRes?.data || []

  const assetsMetadata: ConfirmUploadAssetPayload[] = []

  let completedSteps = 0
  const totalSteps = realFiles.length * 3
  const updateProgress = () => {
    completedSteps++
    if (realCallback) {
      realCallback(Math.round((completedSteps / totalSteps) * 100))
    }
  }

  // Proses & Unggah masing-masing file
  for (let i = 0; i < realFiles.length; i++) {
    const file = realFiles[i]
    const title = realTitles && realTitles[i] ? realTitles[i].trim() : file.name
    const urlData = resolvePresignedEntry(urls, file.name, i)

    // Client-Side Processing
    const processed = await processMediaClientSide(file)
    updateProgress()

    // Upload Main Image ke R2
    await axios.put(urlData.main, processed.mainBlob, {
      headers: { 'Content-Type': 'image/webp' }
    })
    updateProgress()

    // Upload Thumbnail Image ke R2
    await axios.put(urlData.thumb, processed.thumbBlob, {
      headers: { 'Content-Type': 'image/webp' }
    })
    updateProgress()

    // Siapkan Metadata
    assetsMetadata.push({
      title,
      tags: realTags || [],
      hash: processed.hash,
      sizeBytes: processed.sizeBytes,
      width: processed.width,
      height: processed.height,
      mainPath: urlData.mainKey,
      thumbnailPath: urlData.thumbKey
    })
  }

  // Konfirmasi unggahan ke Backend untuk disimpan di MySQL
  const confirmRes = await client.confirmUpload({
    assets: assetsMetadata,
    products: realProducts
  })

  return Array.isArray(confirmRes) ? confirmRes : confirmRes?.data || []
}
