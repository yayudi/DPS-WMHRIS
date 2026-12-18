import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, ref } from 'vue'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import MediaLightbox, { type MediaLightboxItem } from '@/core/presentation/components/common/MediaLightbox.vue'
import { Z_LAYER } from '@/core/presentation/constants/zLayers'
import { clearCues, cue } from '@/core/presentation/composables/useCue'
import { resetOverlayStack } from '@/core/presentation/composables/useOverlayStack'

const sampleImages: MediaLightboxItem[] = [
  { main_path: 'main/a.webp', title: 'Alpha Photo', width: 800, height: 600, size_bytes: 1024 },
  { main_path: 'main/b.webp', title: 'Beta Photo', width: 1000, height: 1000, size_bytes: 2048 }
]

describe('MediaLightbox.vue', () => {
  const mountedWrappers: VueWrapper[] = []

  const trackWrapper = <T extends VueWrapper>(wrapper: T): T => {
    mountedWrappers.push(wrapper)
    return wrapper
  }

  beforeEach(() => {
    clearCues()
    resetOverlayStack()
    setActivePinia(createPinia())
    document.body.style.overflow = ''
  })

  afterEach(() => {
    while (mountedWrappers.length > 0) {
      mountedWrappers.pop()?.unmount()
    }
    clearCues()
    resetOverlayStack()
    document.body.style.overflow = ''
    document.body.innerHTML = ''
  })

  it('layers above an open BaseModal and closes strictly LIFO on Escape while restoring body overflow', async () => {
    document.body.style.overflow = 'scroll'

    const Host = defineComponent({
      components: { BaseModal, MediaLightbox },
      setup() {
        const modalOpen = ref(true)
        const lightboxOpen = ref(false)
        return { modalOpen, lightboxOpen, sampleImages }
      },
      template: `
        <div>
          <BaseModal :show="modalOpen" title="Gallery Host" @close="modalOpen = false">
            <div>Modal body</div>
          </BaseModal>
          <MediaLightbox :show="lightboxOpen" :images="sampleImages" :initial-index="0" @close="lightboxOpen = false" />
        </div>
      `
    })

    const wrapper = trackWrapper(
      mount(Host, {
        attachTo: document.body,
        global: { stubs: { FontAwesomeIcon: true } }
      })
    )
    await flushPromises()

    wrapper.vm.lightboxOpen = true
    await flushPromises()

    const dialogs = document.body.querySelectorAll('[role="dialog"]')
    expect(dialogs).toHaveLength(2)
    const lightboxEl = dialogs[1] as HTMLElement
    expect(lightboxEl.getAttribute('style')).toContain(`z-index: ${Z_LAYER.popover}`)
    expect(document.body.style.overflow).toBe('hidden')

    // First Escape dismisses only MediaLightbox, preserving host BaseModal and restoring body overflow
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await flushPromises()
    expect(wrapper.vm.lightboxOpen).toBe(false)
    expect(wrapper.vm.modalOpen).toBe(true)
    expect(document.body.style.overflow).toBe('scroll')

    // Second Escape closes BaseModal
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await flushPromises()
    expect(wrapper.vm.modalOpen).toBe(false)
  })

  it('supports arrow navigation only when topmost and ignores drag-out backdrop clicks', async () => {
    const wrapper = trackWrapper(
      mount(MediaLightbox, {
        props: {
          show: true,
          images: sampleImages,
          initialIndex: 0
        },
        attachTo: document.body,
        global: { stubs: { FontAwesomeIcon: true } }
      })
    )
    await flushPromises()

    const lightboxEl = document.body.querySelector('[role="dialog"]') as HTMLElement
    const imgEl = lightboxEl.querySelector('img') as HTMLImageElement
    expect(lightboxEl.textContent).toContain('Alpha Photo')

    // ArrowRight advances to Beta Photo
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    await flushPromises()
    expect(lightboxEl.textContent).toContain('Beta Photo')

    // Blocking Cue dialog suppresses ArrowLeft navigation and backdrop dismissal
    const cuePromise = cue.confirm('Confirm?')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    await flushPromises()
    expect(lightboxEl.textContent).toContain('Beta Photo')

    clearCues()
    await expect(cuePromise).resolves.toBe(false)

    // Drag-out: mousedown on inner image -> click on backdrop must NOT close
    imgEl.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    lightboxEl.dispatchEvent(new MouseEvent('click', { bubbles: false }))
    await flushPromises()
    expect(wrapper.emitted('close')).toBeUndefined()

    // Direct backdrop mousedown + click closes lightbox
    lightboxEl.dispatchEvent(new MouseEvent('mousedown', { bubbles: false }))
    lightboxEl.dispatchEvent(new MouseEvent('click', { bubbles: false }))
    await flushPromises()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('elevates z-index above arbitrarily stacked modals when lower modal z-index exceeds Z_LAYER.popover', async () => {
    const Host = defineComponent({
      components: { BaseModal, MediaLightbox },
      setup() {
        const modalOpen = ref(true)
        const lightboxOpen = ref(true)
        return { modalOpen, lightboxOpen, sampleImages }
      },
      template: `
        <div>
          <BaseModal :show="modalOpen" :z-index="10200" title="High Modal" @close="modalOpen = false" />
          <MediaLightbox :show="lightboxOpen" :images="sampleImages" @close="lightboxOpen = false" />
        </div>
      `
    })

    trackWrapper(
      mount(Host, {
        attachTo: document.body,
        global: { stubs: { FontAwesomeIcon: true } }
      })
    )
    await flushPromises()

    const dialogs = document.body.querySelectorAll('[role="dialog"]')
    expect(dialogs[1]?.getAttribute('style')).toContain(`z-index: ${10200 + Z_LAYER.nestedModalStep}`)
  })
})
