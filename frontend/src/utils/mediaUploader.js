import imageCompression from 'browser-image-compression'
import axios from 'axios'

export const MAX_MEDIA_FILE_BYTES = 5 * 1024 * 1024 // 5MB

/**
 * Generate a collision-free identifier for one file within a single upload batch.
 * @param {number} index
 * @returns {string}
 */
const generateClientId = index => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `file-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`
}

/**
 * Read a Blob/File and return an ImageBitmap for canvas operations.
 * @param {Blob|File} blob
 * @returns {Promise<ImageBitmap>}
 */
const createBitmap = async blob => {
  return await createImageBitmap(blob)
}

/**
 * Compute SHA-256 hex digest for a Blob.
 * @param {Blob} blob
 * @returns {Promise<string>}
 */
const computeHash = async blob => {
  const buffer = await blob.arrayBuffer()
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Build a structured duplicate error compatible with Axios catch handlers across modals.
 * @param {string} message
 * @param {number|null} duplicateOf
 * @param {Array<object>} duplicates
 * @returns {Error}
 */
const createDuplicateError = (message, duplicateOf = null, duplicates = []) => {
  const err = new Error(message)
  const payload = {
    success: false,
    message,
    error_code: 'DUPLICATE_MEDIA',
    duplicateOf,
    duplicates
  }
  err.error_code = 'DUPLICATE_MEDIA'
  err.duplicateOf = duplicateOf
  err.duplicates = duplicates
  err.response = { status: 409, data: payload }
  return err
}

/**
 * Abort-aware delay helper for exponential retry backoff.
 * @param {number} ms
 * @param {AbortSignal} [signal]
 * @returns {Promise<void>}
 */
const sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Upload dibatalkan.', 'AbortError'))
      return
    }
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(new DOMException('Upload dibatalkan.', 'AbortError'))
    }
    if (signal) signal.addEventListener('abort', onAbort, { once: true })
  })

/**
 * Determine whether an Axios PUT error is transient and safe to retry.
 * @param {any} err
 * @returns {boolean}
 */
const isRetriableUploadError = err => {
  if (!err || err.code === 'ERR_CANCELED' || err.name === 'AbortError' || err.name === 'CanceledError') {
    return false
  }
  if (!err.response) return true // Network glitch / timeout
  const status = err.response.status
  return status === 429 || status >= 500
}

/**
 * PUT a Blob to a presigned R2 URL with exponential backoff retries.
 * @param {string} url
 * @param {Blob} blob
 * @param {Record<string, string>} headers
 * @param {{ maxRetries?: number, signal?: AbortSignal }} [options]
 * @returns {Promise<void>}
 */
export const putBlobWithRetry = async (url, blob, headers, options = {}) => {
  const { maxRetries = 2, signal } = options
  let lastError = null

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal?.aborted) {
      throw new DOMException('Upload dibatalkan.', 'AbortError')
    }
    try {
      await axios.put(url, blob, { headers, signal })
      return
    } catch (err) {
      lastError = err
      if (attempt >= maxRetries || !isRetriableUploadError(err)) {
        throw err
      }
      await sleep(300 * 2 ** attempt, signal)
    }
  }

  throw lastError
}

/**
 * Process an image client-side: enforce 5MB cap, compress main image to WebP (max 1600px),
 * create 300x300 center-cropped WebP thumbnail, and compute SHA-256 hash.
 * @param {File} file
 * @returns {Promise<{mainBlob: Blob, thumbBlob: Blob, hash: string, sizeBytes: number, thumbSizeBytes: number, width: number, height: number, originalName: string}>}
 */
export const processMediaClientSide = async file => {
  if (!file) {
    throw new Error('File gambar tidak valid.')
  }
  if (file.size > MAX_MEDIA_FILE_BYTES) {
    throw new Error(`Ukuran file "${file.name}" melebihi batas maksimal 5MB.`)
  }

  // Main image: WebP, bounded to max 1600px and <= 4.5MB
  const mainOptions = {
    maxWidthOrHeight: 1600,
    maxSizeMB: 4.5,
    useWebWorker: true,
    fileType: 'image/webp',
    initialQuality: 0.85,
    maxIteration: 5
  }

  const mainBlob = await imageCompression(file, mainOptions)

  if (mainBlob.size > MAX_MEDIA_FILE_BYTES) {
    throw new Error(`Hasil kompresi "${file.name}" masih melebihi batas maksimal 5MB.`)
  }

  // Thumbnail: 300x300 1:1 center crop in WebP
  const imageBitmap = await createBitmap(mainBlob)
  let width = 0
  let height = 0
  let thumbBlob = null

  try {
    width = imageBitmap.width
    height = imageBitmap.height

    const canvas = document.createElement('canvas')
    canvas.width = 300
    canvas.height = 300
    const ctx = canvas.getContext('2d')

    const size = Math.min(width, height)
    const sx = (width - size) / 2
    const sy = (height - size) / 2

    ctx.drawImage(imageBitmap, sx, sy, size, size, 0, 0, 300, 300)

    thumbBlob = await new Promise(resolve => {
      canvas.toBlob(resolve, 'image/webp', 0.75)
    })
  } finally {
    if (typeof imageBitmap.close === 'function') {
      imageBitmap.close()
    }
  }

  if (!thumbBlob) {
    throw new Error(`Gagal membuat thumbnail untuk "${file.name}".`)
  }

  const hash = await computeHash(mainBlob)

  return {
    mainBlob,
    thumbBlob,
    hash,
    sizeBytes: mainBlob.size,
    thumbSizeBytes: thumbBlob.size,
    width,
    height,
    originalName: file.name
  }
}

/**
 * Upload a batch of images directly to Cloudflare R2 with pre-upload SHA-256 deduplication,
 * collision-free clientId URL mapping, concurrent main+thumb uploads, and retries.
 * @param {object} apiClient - Configured Axios instance for backend API
 * @param {Array<File>} files
 * @param {Array<string>} fileTitles
 * @param {Array<string>} tags
 * @param {Array<number>} products
 * @param {Function|null} [onProgressCallback=null] - Callback progress (0-100)
 * @param {{ signal?: AbortSignal, reuseExistingOnDuplicate?: boolean, maxRetries?: number, sendCacheControl?: boolean }} [options={}]
 * @returns {Promise<object>}
 */
export const uploadMediaToR2 = async (
  apiClient,
  files,
  fileTitles,
  tags,
  products,
  onProgressCallback = null,
  options = {}
) => {
  const {
    signal,
    reuseExistingOnDuplicate = false,
    maxRetries = 2,
    sendCacheControl = import.meta.env.VITE_R2_SEND_CACHE_CONTROL === 'true'
  } = options

  let completedSteps = 0
  const totalSteps = files.length * 3
  const updateProgress = () => {
    completedSteps++
    if (onProgressCallback && totalSteps > 0) {
      onProgressCallback(Math.round((completedSteps / totalSteps) * 100))
    }
  }

  // Step 1: Process all files client-side first (size cap + WebP + thumbnail + SHA-256)
  const processedItems = []
  const seenLocalHashes = new Set()

  for (let i = 0; i < files.length; i++) {
    if (signal?.aborted) {
      throw new DOMException('Upload dibatalkan.', 'AbortError')
    }

    const file = files[i]
    const title = fileTitles && fileTitles[i] ? fileTitles[i].trim() : file.name
    const clientId = generateClientId(i)
    const processed = await processMediaClientSide(file)

    if (!reuseExistingOnDuplicate && seenLocalHashes.has(processed.hash)) {
      throw createDuplicateError(
        `File "${file.name}" identik dengan gambar lain dalam batch yang sama.`,
        null,
        [{ clientId, originalName: file.name, hash: processed.hash, intraBatch: true }]
      )
    }
    seenLocalHashes.add(processed.hash)

    processedItems.push({ clientId, file, title, processed })
    updateProgress()
  }

  // Step 2: Request presigned URLs with pre-upload hash deduplication
  const fileRequests = processedItems.map(({ clientId, file, processed }) => ({
    clientId,
    name: file.name,
    type: 'image/webp',
    sizeBytes: processed.sizeBytes,
    thumbSizeBytes: processed.thumbSizeBytes,
    hash: processed.hash
  }))

  const presignedRes = await apiClient.post('/media/presigned-url', { files: fileRequests }, { signal })
  const urls = presignedRes.data.data || []

  // Step 3: Map presigned entries by collision-free clientId (never by originalName)
  const urlMap = new Map(urls.map((u, idx) => [String(u.clientId ?? idx), u]))

  const duplicateEntries = []
  const uploadEntries = []

  for (const item of processedItems) {
    const urlData = urlMap.get(String(item.clientId))
    if (!urlData) {
      throw new Error(`URL presigned tidak ditemukan untuk ${item.file.name}`)
    }
    if (urlData.duplicate) {
      duplicateEntries.push({ item, urlData })
    } else {
      uploadEntries.push({ item, urlData })
    }
  }

  // Abort BEFORE any R2 PUT when duplicates exist and reuse is not requested
  if (duplicateEntries.length > 0 && !reuseExistingOnDuplicate) {
    const first = duplicateEntries[0].urlData
    throw createDuplicateError(
      'File sudah pernah diunggah sebelumnya.',
      first.duplicateOf ?? first.existingMediaId ?? null,
      duplicateEntries.map(d => ({
        clientId: d.item.clientId,
        originalName: d.item.file.name,
        duplicateOf: d.urlData.duplicateOf ?? d.urlData.existingMediaId ?? null,
        hash: d.urlData.hash ?? d.item.processed.hash,
        intraBatch: Boolean(d.urlData.intraBatch)
      }))
    )
  }

  // Step 4: Upload main + thumbnail concurrently per unique file with retries
  const assetsMetadata = []
  for (const { item, urlData } of uploadEntries) {
    const buildHeaders = target => {
      const headers = { 'Content-Type': 'image/webp' }
      if (sendCacheControl && target?.cacheControl) {
        headers['Cache-Control'] = target.cacheControl
      }
      return headers
    }

    await Promise.all([
      putBlobWithRetry(urlData.main.url, item.processed.mainBlob, buildHeaders(urlData.main), {
        maxRetries,
        signal
      }).then(() => updateProgress()),
      putBlobWithRetry(urlData.thumb.url, item.processed.thumbBlob, buildHeaders(urlData.thumb), {
        maxRetries,
        signal
      }).then(() => updateProgress())
    ])

    assetsMetadata.push({
      title: item.title,
      tags: tags || [],
      hash: item.processed.hash,
      sizeBytes: item.processed.sizeBytes,
      width: item.processed.width,
      height: item.processed.height,
      mainPath: urlData.main.key,
      thumbnailPath: urlData.thumb.key
    })
  }

  // Step 5: Confirm newly uploaded assets in DB
  let confirmResult = { success: true, message: '', data: [] }
  if (assetsMetadata.length > 0) {
    const confirmRes = await apiClient.post(
      '/media/confirm',
      {
        assets: assetsMetadata,
        products
      },
      { signal }
    )
    confirmResult = confirmRes.data
  }

  // Optional: link already-existing media IDs when reuseExistingOnDuplicate is enabled
  const reusedMediaIds = Array.from(
    new Set(
      duplicateEntries
        .map(d => d.urlData.existingMediaId ?? d.urlData.duplicateOf)
        .filter(id => id !== null && id !== undefined)
    )
  )

  if (reuseExistingOnDuplicate && reusedMediaIds.length > 0) {
    const productIds = Array.isArray(products) ? products : products ? [products] : []
    for (const pId of productIds) {
      await apiClient.post(`/products/${pId}/link-media`, { mediaIds: reusedMediaIds }, { signal })
    }
    return {
      ...confirmResult,
      reusedMediaIds
    }
  }

  return confirmResult
}
