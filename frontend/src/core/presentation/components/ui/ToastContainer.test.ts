import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import ToastContainer from './ToastContainer.vue'
import { useToast, clearToasts } from '@/core/presentation/composables/useToast'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'

describe('ToastContainer.vue', () => {
  let pinia: ReturnType<typeof createPinia>

  beforeEach(() => {
    vi.useFakeTimers()
    pinia = createPinia()
    setActivePinia(pinia)
    clearToasts()
  })

  afterEach(() => {
    clearToasts()
    vi.useRealTimers()
  })

  const mountContainer = () =>
    mount(ToastContainer, {
      global: {
        plugins: [pinia],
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

  it('assigns assertive alert semantics to error toasts and polite status to others', async () => {
    const wrapper = mountContainer()
    const { toast } = useToast()

    toast('Koneksi gagal', 'error')
    toast('Sinkronisasi selesai', 'success')
    toast('Periksa stok', 'warning')
    toast('Informasi baru', 'info')
    await nextTick()

    const items = wrapper.findAll('[data-testid="toast-item"]')
    expect(items[0].attributes('role')).toBe('alert')
    expect(items[0].attributes('aria-live')).toBe('assertive')

    for (const nonError of items.slice(1)) {
      expect(nonError.attributes('role')).toBe('status')
      expect(nonError.attributes('aria-live')).toBe('polite')
    }
  })

  it('applies theme-calibrated semantic on-* foreground tokens on warning and error toasts', async () => {
    const wrapper = mountContainer()
    const { toast } = useToast()

    toast('Peringatan kontras', 'warning', 3000)
    toast('Gagal simpan', 'error', 3000)
    await nextTick()

    const items = wrapper.findAll('[data-testid="toast-item"]')
    expect(items[0].classes()).toContain('bg-warning')
    expect(items[0].classes()).toContain('text-on-warning')
    expect(items[0].find('[data-testid="toast-close"]').classes()).toContain('text-on-warning/80')
    expect(items[0].find('.toast-progress-bar').classes()).toContain('bg-on-warning/35')

    expect(items[1].classes()).toContain('bg-danger')
    expect(items[1].classes()).toContain('text-on-danger')
    expect(items[1].find('[data-testid="toast-close"]').classes()).toContain('text-on-danger/80')
    expect(items[1].find('.toast-progress-bar').classes()).toContain('bg-on-danger/35')
  })

  it('localizes region and close button aria-labels reactively across id-ID and en-US', async () => {
    const localeStore = useLocaleStore()
    localeStore.currentLocale = 'id-ID'
    localeStore.dictionary = getBaselineDictionary('id-ID')

    const wrapper = mountContainer()
    const { toast } = useToast()
    toast('Info', 'info')
    await nextTick()

    expect(wrapper.find('[role="region"]').attributes('aria-label')).toBe('Notifikasi')
    expect(wrapper.find('[data-testid="toast-close"]').attributes('aria-label')).toBe('Tutup notifikasi')

    localeStore.currentLocale = 'en-US'
    localeStore.dictionary = getBaselineDictionary('en-US')
    await nextTick()

    expect(wrapper.find('[role="region"]').attributes('aria-label')).toBe('Notifications')
    expect(wrapper.find('[data-testid="toast-close"]').attributes('aria-label')).toBe('Close notification')
  })
})
