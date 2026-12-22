// frontend/src/modules/media/presentation/composables/useImageActions.ts
import { useToast } from '@/core/presentation/composables/useToast'
import { useDownload } from '@/core/presentation/composables/useDownload'
import { useI18n } from '@/core/presentation/composables/useI18n'

const PREFERRED_CLIPBOARD_IMAGE_MIMES = [
  'image/png',
  'image/webp',
  'image/jpeg',
  'image/gif',
  'image/avif'
] as const

const MIME_TO_EXTENSION: Record<string, string> = {
  'image/png': 'png',
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/avif': 'avif'
}

function selectPreferredImageMime(types: readonly string[]): string | null {
  const normalized = types.map(type => ({
    raw: type,
    clean: type.split(';')[0].trim().toLowerCase()
  }))

  for (const preferred of PREFERRED_CLIPBOARD_IMAGE_MIMES) {
    const match = normalized.find(entry => entry.clean === preferred)
    if (match) return match.raw
  }

  const fallback = normalized.find(entry => entry.clean.startsWith('image/') && entry.clean !== 'image/svg+xml')
  return fallback?.raw ?? null
}

function extensionFromMime(mimeType: string): string {
  const clean = mimeType.split(';')[0].trim().toLowerCase()
  if (MIME_TO_EXTENSION[clean]) return MIME_TO_EXTENSION[clean]
  const subtype = clean.split('/')[1]?.replace(/[^a-z0-9]/g, '')
  return subtype || 'png'
}

/**
 * Composable for image clipboard (copy & paste) and download operations.
 * Shared across ProductImageModal, MediaPickerModal, and MediaManagement.
 */
export function useImageActions() {
  const { t } = useI18n()
  const { toast } = useToast()
  const { downloadBlob } = useDownload()

  /**
   * Copy a URL string to clipboard.
   */
  const copyLinkToClipboard = async (url: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(url)
      toast(t('core.media.copy_link_success'), 'success')
    } catch (err) {
      console.error(err)
    }
  }

  /**
   * Fetch an image, convert to PNG, and copy to clipboard.
   */
  const copyImageToClipboard = async (url: string): Promise<void> => {
    try {
      const res = await fetch(url)
      const blob = await res.blob()
      const pngBlob = await convertBlobToPng(blob)
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })])
      toast(t('core.media.copy_image_success'), 'success')
    } catch (err) {
      console.error(err)
    }
  }

  /**
   * Read raster image items from the system clipboard via Async Clipboard API.
   * Picks at most one preferred image representation per ClipboardItem and falls back
   * cleanly with a user-facing toast when unsupported, blocked, or empty.
   */
  const readImagesFromClipboard = async (): Promise<File[]> => {
    const canReadClipboard =
      typeof navigator !== 'undefined' &&
      typeof navigator.clipboard?.read === 'function' &&
      typeof window !== 'undefined' &&
      window.isSecureContext

    if (!canReadClipboard) {
      toast(t('core.media.paste_image_unsupported'), 'warning')
      return []
    }

    try {
      const clipboardItems = await navigator.clipboard.read()
      const files: File[] = []
      const stamp = Date.now()

      for (let i = 0; i < clipboardItems.length; i++) {
        const selectedMime = selectPreferredImageMime(clipboardItems[i].types)
        if (!selectedMime) continue

        const blob = await clipboardItems[i].getType(selectedMime)
        if (!blob || blob.size <= 0) continue

        const cleanMime = (blob.type || selectedMime).split(';')[0].trim().toLowerCase()
        const ext = extensionFromMime(cleanMime)
        files.push(
          new File([blob], `pasted-image-${stamp}-${i + 1}.${ext}`, {
            type: cleanMime
          })
        )
      }

      if (files.length === 0) {
        toast(t('core.media.paste_image_empty'), 'info')
      }

      return files
    } catch (err) {
      console.error('Clipboard image read failed:', err)
      toast(t('core.media.paste_image_unsupported'), 'warning')
      return []
    }
  }

  /**
   * Download an image as a .webp file.
   */
  const downloadImage = async (url: string, filename?: string): Promise<void> => {
    try {
      const res = await fetch(url)
      const blob = await res.blob()
      const safeName = (filename || 'image').replace(/\.[^.]+$/, '') + '.webp'
      downloadBlob(blob, safeName)
    } catch (err) {
      console.error(err)
    }
  }

  return {
    copyLinkToClipboard,
    copyImageToClipboard,
    readImagesFromClipboard,
    downloadImage
  }
}

/**
 * Convert any image blob to PNG for clipboard compatibility.
 */
function convertBlobToPng(blob: Blob): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(objectUrl)
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('Canvas 2D context unavailable'))
        return
      }
      ctx.drawImage(img, 0, 0)
      canvas.toBlob(pngBlob => {
        if (pngBlob) resolve(pngBlob)
        else reject(new Error('Canvas toBlob failed'))
      }, 'image/png')
    }
    img.onerror = err => {
      URL.revokeObjectURL(objectUrl)
      reject(err)
    }
    img.crossOrigin = 'anonymous'
    img.src = objectUrl
  })
}
