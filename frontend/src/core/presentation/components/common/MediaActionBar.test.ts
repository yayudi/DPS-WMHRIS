import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import { ref } from 'vue'
import MediaActionBar from './MediaActionBar.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'

const { mockDownloadImage, mockCopyLink, mockCopyImage } = vi.hoisted(() => ({
  mockDownloadImage: vi.fn(),
  mockCopyLink: vi.fn(),
  mockCopyImage: vi.fn()
}))

vi.mock('@/core/presentation/composables/useMobile', () => ({
  useMobile: () => ({ isMobile: ref(false) })
}))

vi.mock('@/modules/media/presentation/composables/useImageActions', () => ({
  useImageActions: () => ({
    downloadImage: mockDownloadImage,
    copyLinkToClipboard: mockCopyLink,
    copyImageToClipboard: mockCopyImage
  })
}))

vi.mock('@floating-ui/vue', () => ({
  useFloating: () => ({
    floatingStyles: ref({}),
    middlewareData: ref({}),
    placement: ref('top')
  }),
  autoUpdate: vi.fn(),
  offset: vi.fn(),
  flip: vi.fn(),
  shift: vi.fn(),
  arrow: vi.fn()
}))

describe('MediaActionBar.vue hover tooltips', () => {
  const wrappers: VueWrapper[] = []

  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    while (wrappers.length > 0) {
      wrappers.pop()?.unmount()
    }
    document.body.innerHTML = ''
  })

  const mountBar = () => {
    const wrapper = mount(MediaActionBar, {
      attachTo: document.body,
      props: {
        imageUrl: 'https://cdn.example.com/photo.webp',
        filename: 'photo.webp',
        showInfo: true,
        showDelete: true
      },
      slots: {
        default: {
          components: { BaseIconButton },
          template: `
            <BaseIconButton
              size="sm"
              variant="soft"
              tone="danger"
              icon="fa-solid fa-link-slash"
              aria-label="Lepaskan Gambar"
            />
          `
        }
      },
      global: {
        plugins: [createTestingPinia({ createSpy: vi.fn, stubActions: false })],
        stubs: {
          'font-awesome-icon': true
        }
      }
    })
    wrappers.push(wrapper)
    return wrapper
  }

  it('shows FloatingTooltip for built-in and slotted buttons on hover and hides on leave', async () => {
    const wrapper = mountBar()

    const downloadBtn = wrapper.find('button[aria-label="Unduh Gambar"]')
    expect(downloadBtn.attributes('title')).toBeUndefined()
    await downloadBtn.trigger('mouseover')
    await flushPromises()
    expect(document.body.textContent).toContain('Unduh Gambar')

    const unlinkBtn = wrapper.find('button[aria-label="Lepaskan Gambar"]')
    await unlinkBtn.trigger('mouseover')
    await flushPromises()
    expect(document.body.textContent).toContain('Lepaskan Gambar')

    await wrapper.trigger('mouseleave')
    await flushPromises()
    expect(document.body.querySelector('.backdrop-blur-md')).toBeNull()
  })

  it('shows tooltip on focusin and dismisses immediately on click even when child uses .stop', async () => {
    const wrapper = mountBar()

    const copyLinkBtn = wrapper.find('button[aria-label="Salin Tautan"]')
    await copyLinkBtn.trigger('focusin')
    await flushPromises()
    expect(document.body.textContent).toContain('Salin Tautan')

    await copyLinkBtn.trigger('click')
    await flushPromises()
    expect(mockCopyLink).toHaveBeenCalledWith('https://cdn.example.com/photo.webp')
    expect(document.body.querySelector('.backdrop-blur-md')).toBeNull()
  })
})
