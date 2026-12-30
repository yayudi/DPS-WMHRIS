import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent } from 'vue'

let urlCounter = 0
const createdUrls = []
const revokedUrls = []

const mockAutoCropCenter = vi.fn(async files => files.map(f => new File(['cropped'], f.name, { type: f.type })))

vi.mock('@/utils/imageCropper.js', () => ({
  autoCropCenter: (...args) => mockAutoCropCenter(...args),
}))

const { useMediaQueue } = await import('@/composables/useMediaQueue.js')

const makeFile = (name, type = 'image/png') => new File(['data'], name, { type })

const mountQueue = () => {
  let queue
  const Comp = defineComponent({
    setup() {
      queue = useMediaQueue()
      return () => null
    },
  })
  const wrapper = mount(Comp)
  return { queue, wrapper }
}

describe('useMediaQueue composable', () => {
  beforeEach(() => {
    urlCounter = 0
    createdUrls.length = 0
    revokedUrls.length = 0
    vi.clearAllMocks()

    globalThis.URL.createObjectURL = vi.fn(() => {
      const url = `blob:mock-${++urlCounter}`
      createdUrls.push(url)
      return url
    })
    globalThis.URL.revokeObjectURL = vi.fn(url => {
      revokedUrls.push(url)
    })
  })

  it('filters non-image files and keeps files/titles/previews aligned on addFiles and handlePaste', () => {
    const { queue, wrapper } = mountQueue()

    const addRes = queue.addFiles([makeFile('product.png'), makeFile('doc.pdf', 'application/pdf')])
    expect(addRes).toEqual({ addedCount: 1, rejectedCount: 1 })
    expect(queue.titles.value).toEqual(['product'])
    expect(queue.previews.value).toEqual(['blob:mock-1'])

    const pasteEvent = {
      target: { tagName: 'DIV' },
      clipboardData: {
        items: [
          { type: 'image/png', getAsFile: () => makeFile('image.png') },
          { type: 'text/plain', getAsFile: () => null },
        ],
      },
    }
    const pasteRes = queue.handlePaste(pasteEvent, { isActive: true })
    expect(pasteRes).toEqual({ addedCount: 1, rejectedCount: 0 })
    expect(queue.files.value).toHaveLength(2)
    expect(queue.titles.value).toEqual(['product', 'image'])
    expect(queue.previews.value).toHaveLength(2)
    expect(queue.findGenericTitleIndex()).toBe(1)

    wrapper.unmount()
    expect(revokedUrls).toEqual(['blob:mock-1', 'blob:mock-2'])
  })

  it('revokes stale preview on replaceAt and preserves user-edited title', () => {
    const { queue, wrapper } = mountQueue()
    queue.addFiles([makeFile('photo.png')])
    queue.titles.value[0] = 'Custom Front View'

    queue.replaceAt(0, makeFile('photo.png'))
    expect(queue.titles.value[0]).toBe('Custom Front View')
    expect(revokedUrls).toEqual(['blob:mock-1'])
    expect(queue.previews.value).toEqual(['blob:mock-2'])

    queue.removeAt(0)
    expect(queue.files.value).toHaveLength(0)
    expect(queue.titles.value).toHaveLength(0)
    expect(queue.previews.value).toHaveLength(0)
    expect(revokedUrls).toEqual(['blob:mock-1', 'blob:mock-2'])
    wrapper.unmount()
  })

  it('ignores paste inside INPUT/TEXTAREA or when inactive', () => {
    const { queue, wrapper } = mountQueue()
    const event = {
      target: { tagName: 'INPUT' },
      clipboardData: { items: [{ type: 'image/png', getAsFile: () => makeFile('a.png') }] },
    }
    expect(queue.handlePaste(event, { isActive: true }).addedCount).toBe(0)
    expect(queue.handlePaste({ ...event, target: { tagName: 'DIV' } }, { isActive: false }).addedCount).toBe(0)
    wrapper.unmount()
  })
})
