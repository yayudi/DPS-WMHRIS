import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import MediaPickerModal from './MediaPickerModal.vue'
import { mediaApi } from '@/modules/master_data/infrastructure/media.api'

const { mockToast } = vi.hoisted(() => ({
  mockToast: vi.fn()
}))

vi.mock('@/core/presentation/composables/useToast', () => ({
  useToast: () => ({ toast: mockToast })
}))

vi.mock('@/modules/master_data/infrastructure/media.api', () => ({
  mediaApi: {
    getMedia: vi.fn()
  }
}))

describe('MediaPickerModal.vue', () => {
  let previewSeq = 0

  beforeEach(() => {
    vi.clearAllMocks()
    previewSeq = 0
    vi.mocked(mediaApi.getMedia).mockResolvedValue([])
    globalThis.URL.createObjectURL = vi.fn(() => `blob:picker-preview-${++previewSeq}`)
    globalThis.URL.revokeObjectURL = vi.fn()
  })

  const mountPicker = async () => {
    const wrapper = mount(MediaPickerModal, {
      props: {
        show: false
      },
      global: {
        plugins: [
          createTestingPinia({
            createSpy: vi.fn,
            stubActions: false,
            initialState: {
              auth: {
                user: {
                  id: 1,
                  role_id: 2,
                  permissions: []
                }
              }
            }
          })
        ],
        stubs: {
          BaseModal: { template: '<div><slot name="title" /><slot /></div>' },
          MediaCard: true,
          'font-awesome-icon': true
        }
      }
    })
    await wrapper.setProps({ show: true })
    await flushPromises()
    return wrapper
  }

  it('resets stale fileTitles on reopen and revokes blob previews on remove, close, and unmount', async () => {
    const wrapper = await mountPicker()

    const fileA = new File(['a'], 'lama-1.png', { type: 'image/png' })
    const fileB = new File(['b'], 'lama-2.png', { type: 'image/png' })
    const fileInput = wrapper.find('input[type="file"]')
    Object.defineProperty(fileInput.element, 'files', { value: [fileA, fileB], configurable: true })
    await fileInput.trigger('change')

    // Remove first item -> revokes its preview
    const removeButtons = wrapper.findAll('button').filter(b => b.classes().includes('bg-danger/10'))
    expect(removeButtons).toHaveLength(2)
    await removeButtons[0].trigger('click')
    expect(globalThis.URL.revokeObjectURL).toHaveBeenCalledWith('blob:picker-preview-1')

    // Close & reopen modal -> revokes second preview and clears stale fileTitles
    await wrapper.setProps({ show: false })
    await flushPromises()
    expect(globalThis.URL.revokeObjectURL).toHaveBeenCalledWith('blob:picker-preview-2')

    await wrapper.setProps({ show: true })
    await flushPromises()

    const fileC = new File(['c'], 'baru-1.png', { type: 'image/png' })
    Object.defineProperty(fileInput.element, 'files', { value: [fileC], configurable: true })
    await fileInput.trigger('change')

    // Text inputs: index 0 is searchQuery, index 1 is fileTitles[0]
    const textInputs = wrapper.findAll('input[type="text"]')
    expect((textInputs[1].element as HTMLInputElement).value).toBe('baru-1')

    wrapper.unmount()
    expect(globalThis.URL.revokeObjectURL).toHaveBeenCalledWith('blob:picker-preview-3')
  })

  it('notifies auto-compression for >5MB images and rejects SVG/oversized files', async () => {
    const wrapper = await mountPicker()

    const sevenMbImg = new File(['big'], 'foto-7mb.jpg', { type: 'image/jpeg' })
    Object.defineProperty(sevenMbImg, 'size', { value: 7 * 1024 * 1024, configurable: true })
    const svgImg = new File(['<svg />'], 'icon.svg', { type: 'image/svg+xml' })
    const hugeImg = new File(['huge'], 'oversized-30mb.png', { type: 'image/png' })
    Object.defineProperty(hugeImg, 'size', { value: 30 * 1024 * 1024, configurable: true })

    const fileInput = wrapper.find('input[type="file"]')
    Object.defineProperty(fileInput.element, 'files', {
      value: [sevenMbImg, svgImg, hugeImg],
      configurable: true
    })
    await fileInput.trigger('change')

    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('diabaikan'), 'warning')
    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('akan dikompresi otomatis'), 'info')

    // Only the 7MB photo remains queued
    const textInputs = wrapper.findAll('input[type="text"]')
    expect(textInputs).toHaveLength(2)
    expect((textInputs[1].element as HTMLInputElement).value).toBe('foto-7mb')
  })
})
