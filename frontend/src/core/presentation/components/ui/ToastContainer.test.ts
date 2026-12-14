import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import ToastContainer from './ToastContainer.vue'
import { useToast, clearToasts } from '@/core/presentation/composables/useToast'

describe('ToastContainer.vue', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    clearToasts()
  })

  afterEach(() => {
    clearToasts()
    vi.useRealTimers()
  })

  const mountContainer = () =>
    mount(ToastContainer, {
      global: {
        stubs: {
          Teleport: true,
          'font-awesome-icon': true
        }
      }
    })

  it('renders multiple stacked toasts simultaneously with expected messages and types', async () => {
    const wrapper = mountContainer()
    const { toast } = useToast()

    toast('1 gambar duplikat dilewati', 'warning')
    toast('2 gambar berhasil diunggah', 'success')
    await nextTick()

    const items = wrapper.findAll('[data-testid="toast-item"]')
    expect(items).toHaveLength(2)
    expect(items[0].attributes('data-toast-type')).toBe('warning')
    expect(items[0].text()).toContain('1 gambar duplikat dilewati')
    expect(items[1].attributes('data-toast-type')).toBe('success')
    expect(items[1].text()).toContain('2 gambar berhasil diunggah')
  })

  it('pauses progress bar on mouseenter and resumes on mouseleave', async () => {
    const wrapper = mountContainer()
    const { toast } = useToast()

    toast('Proses upload', 'info', 4000)
    await nextTick()

    const item = wrapper.find('[data-testid="toast-item"]')
    const bar = () => wrapper.find('.toast-progress-bar')

    expect(bar().attributes('style')).toContain('animation-play-state: running')

    await item.trigger('mouseenter')
    expect(bar().attributes('style')).toContain('animation-play-state: paused')

    await item.trigger('mouseleave')
    expect(bar().attributes('style')).toContain('animation-play-state: running')
  })

  it('dismisses only the clicked toast when close button is triggered', async () => {
    const wrapper = mountContainer()
    const { toast } = useToast()

    toast('Peringatan pertama', 'warning')
    toast('Sukses kedua', 'success')
    await nextTick()

    const closeButtons = wrapper.findAll('[data-testid="toast-close"]')
    expect(closeButtons).toHaveLength(2)

    await closeButtons[0].trigger('click')
    await nextTick()

    const remaining = wrapper.findAll('[data-testid="toast-item"]')
    expect(remaining).toHaveLength(1)
    expect(remaining[0].text()).toContain('Sukses kedua')
  })
})
