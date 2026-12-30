import { ref, onUnmounted } from 'vue'
import { autoCropCenter } from '@/utils/imageCropper.js'
import {
  createImagePreview,
  isGenericTitle,
  isValidImageType,
  revokeImagePreview,
  stripExtension,
} from '@/utils/mediaUtils'

/**
 * Shared media upload queue composable for MediaManagement, ProductImageModal, and MediaPickerModal.
 * Keeps `files`, `titles`, and `previews` synchronized and revokes Blob URLs on every mutation/unmount.
 */
export function useMediaQueue() {
  const files = ref([])
  const titles = ref([])
  const previews = ref([])
  const autoCropProcessing = ref(false)

  /**
   * Append or replace queued image files, rejecting non-image items.
   * @param {FileList|Array<File>} fileList
   * @param {{ append?: boolean }} [options]
   * @returns {{ addedCount: number, rejectedCount: number }}
   */
  const addFiles = (fileList, { append = true } = {}) => {
    const incoming = Array.from(fileList || [])
    if (incoming.length === 0) return { addedCount: 0, rejectedCount: 0 }

    const validFiles = incoming.filter(isValidImageType)
    const rejectedCount = incoming.length - validFiles.length
    if (validFiles.length === 0) {
      return { addedCount: 0, rejectedCount }
    }

    if (!append) {
      clear()
    }

    const newPreviews = validFiles.map(createImagePreview)
    const newTitles = validFiles.map((f) => stripExtension(f.name))

    files.value = [...files.value, ...validFiles]
    titles.value = [...titles.value, ...newTitles]
    previews.value = [...previews.value, ...newPreviews]

    return { addedCount: validFiles.length, rejectedCount }
  }

  /**
   * Remove a single item and revoke its preview URL.
   * @param {number} index
   */
  const removeAt = (index) => {
    if (index < 0 || index >= files.value.length) return
    revokeImagePreview(previews.value[index])

    const nextFiles = [...files.value]
    const nextTitles = [...titles.value]
    const nextPreviews = [...previews.value]
    nextFiles.splice(index, 1)
    nextTitles.splice(index, 1)
    nextPreviews.splice(index, 1)

    files.value = nextFiles
    titles.value = nextTitles
    previews.value = nextPreviews
  }

  /**
   * Replace an item's File (e.g. after cropping), revoking the previous preview URL while keeping its title.
   * @param {number} index
   * @param {File} newFile
   */
  const replaceAt = (index, newFile) => {
    if (index < 0 || index >= files.value.length || !newFile) return
    revokeImagePreview(previews.value[index])

    const nextFiles = [...files.value]
    const nextPreviews = [...previews.value]
    nextFiles[index] = newFile
    nextPreviews[index] = createImagePreview(newFile)

    files.value = nextFiles
    previews.value = nextPreviews
  }

  /**
   * Clear the queue and revoke all preview Blob URLs.
   */
  const clear = () => {
    for (const url of previews.value) {
      revokeImagePreview(url)
    }
    files.value = []
    titles.value = []
    previews.value = []
  }

  /**
   * Auto-crop all queued images to 1:1 center ratio while preserving titles and revoking stale previews.
   * @returns {Promise<void>}
   */
  const autoCropAll = async () => {
    if (files.value.length === 0) return
    autoCropProcessing.value = true
    try {
      const croppedFiles = await autoCropCenter(files.value)
      const oldPreviews = previews.value
      const nextPreviews = croppedFiles.map(createImagePreview)
      files.value = croppedFiles
      previews.value = nextPreviews
      for (const url of oldPreviews) {
        revokeImagePreview(url)
      }
    } finally {
      autoCropProcessing.value = false
    }
  }

  /**
   * Extract image files from a clipboard paste event and enqueue them.
   * @param {ClipboardEvent} event
   * @param {{ isActive?: boolean, append?: boolean }} [options]
   * @returns {{ addedCount: number, rejectedCount: number }}
   */
  const handlePaste = (event, { isActive = true, append = true } = {}) => {
    if (!isActive) return { addedCount: 0, rejectedCount: 0 }
    const tag = event.target?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA') return { addedCount: 0, rejectedCount: 0 }

    const items = event.clipboardData?.items
    if (!items) return { addedCount: 0, rejectedCount: 0 }

    const pastedFiles = []
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const file = items[i].getAsFile()
        if (file) pastedFiles.push(file)
      }
    }
    if (pastedFiles.length === 0) return { addedCount: 0, rejectedCount: 0 }
    return addFiles(pastedFiles, { append })
  }

  /**
   * Return the index of the first generic/empty title, or -1 if all titles are descriptive.
   * @returns {number}
   */
  const findGenericTitleIndex = () => titles.value.findIndex((t) => isGenericTitle(t))

  onUnmounted(() => {
    clear()
  })

  return {
    files,
    titles,
    previews,
    autoCropProcessing,
    addFiles,
    removeAt,
    replaceAt,
    clear,
    autoCropAll,
    handlePaste,
    findGenericTitleIndex,
  }
}
