import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, inject, nextTick, ref } from 'vue'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import { MODAL_CONTEXT, type ModalContext } from '@/core/presentation/components/ui/modalContext'
import { clearCues, cue } from '@/core/presentation/composables/useCue'
import { resetOverlayStack, useOverlayLayer } from '@/core/presentation/composables/useOverlayStack'

describe('BaseModal.vue', () => {
  const mountedWrappers: VueWrapper[] = []

  const trackWrapper = <T extends VueWrapper>(wrapper: T): T => {
    mountedWrappers.push(wrapper)
    return wrapper
  }

  beforeEach(() => {
    clearCues()
    resetOverlayStack()
    setActivePinia(createPinia())
  })

  afterEach(() => {
    while (mountedWrappers.length > 0) {
      mountedWrappers.pop()?.unmount()
    }
    clearCues()
    resetOverlayStack()
  })

  const modalStubs = { FontAwesomeIcon: true }

  it('menggunakan z-[7000] sebagai zIndexClass default agar dropdown z-[9999] tampil di atas modal', () => {
    const wrapper = trackWrapper(
      mount(BaseModal, {
        props: { show: true, title: 'Uji Modal' },
        global: { stubs: modalStubs }
      })
    )

    const backdrop = wrapper.find('.fixed.inset-0')
    expect(backdrop.exists()).toBe(true)
    expect(backdrop.classes()).toContain('z-[7000]')
    expect(backdrop.attributes('style')).toContain('z-index: 7000')
  })

  it('mendukung override prop zIndexClass untuk kebutuhan modal bertumpuk', () => {
    const wrapper = trackWrapper(
      mount(BaseModal, {
        props: { show: true, title: 'Modal Nested', zIndexClass: 'z-[8000]' },
        global: { stubs: modalStubs }
      })
    )

    const backdrop = wrapper.find('.fixed.inset-0')
    expect(backdrop.classes()).toContain('z-[8000]')
    expect(backdrop.classes()).not.toContain('z-[7000]')
    expect(backdrop.attributes('style')).toContain('z-index: 8000')
  })

  it('supports numeric zIndex prop override without forcing z-[7000] class', () => {
    const wrapper = trackWrapper(
      mount(BaseModal, {
        props: { show: true, title: 'Numeric Z Modal', zIndex: 8500 },
        global: { stubs: modalStubs }
      })
    )

    const backdrop = wrapper.find('.fixed.inset-0')
    expect(backdrop.attributes('style')).toContain('z-index: 8500')
    expect(backdrop.classes()).not.toContain('z-[7000]')
  })

  it('does not emit close on Escape while a global dialog is open, and closes once dialog settles', async () => {
    const wrapper = trackWrapper(
      mount(BaseModal, {
        props: { show: true, title: 'Nested Guard' },
        global: { stubs: modalStubs }
      })
    )

    const dialogPromise = cue.confirm('Konfirmasi?')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(wrapper.emitted('close')).toBeUndefined()

    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape' }))
    clearCues()
    await expect(dialogPromise).resolves.toBe(false)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('auto-increments zIndex for nested modals and closes strictly in LIFO order on Escape and backdrop click', async () => {
    const Host = defineComponent({
      components: { BaseModal },
      setup() {
        const outerOpen = ref(true)
        const innerOpen = ref(true)
        return { outerOpen, innerOpen }
      },
      template: `
        <BaseModal :show="outerOpen" title="Outer" @close="outerOpen = false">
          <div class="outer-body">Outer</div>
          <BaseModal :show="innerOpen" title="Inner" @close="innerOpen = false">
            <div class="inner-body">Inner</div>
          </BaseModal>
        </BaseModal>
      `
    })

    const wrapper = trackWrapper(mount(Host, { global: { stubs: modalStubs } }))
    await nextTick()

    const modals = wrapper.findAllComponents(BaseModal)
    expect(modals).toHaveLength(2)

    const outerBackdrop = modals[0].find('.fixed.inset-0')
    const innerBackdrop = modals[1].find('.fixed.inset-0')
    expect(outerBackdrop.attributes('style')).toContain('z-index: 7000')
    expect(innerBackdrop.attributes('style')).toContain('z-index: 7100')

    // Clicking outer backdrop while inner modal is on top must NOT close outer modal
    await outerBackdrop.trigger('mousedown')
    await outerBackdrop.trigger('click')
    expect(wrapper.vm.outerOpen).toBe(true)
    expect(wrapper.vm.innerOpen).toBe(true)

    // First Escape closes only inner modal
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await nextTick()
    expect(wrapper.vm.innerOpen).toBe(false)
    expect(wrapper.vm.outerOpen).toBe(true)

    // Second Escape closes outer modal
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await nextTick()
    expect(wrapper.vm.outerOpen).toBe(false)
  })

  it('ignores backdrop click when pointerdown originated inside modal panel (drag-out guard) or child overlay is active', async () => {
    const childOverlayOpen = ref(false)
    const ChildProbe = defineComponent({
      setup() {
        useOverlayLayer(childOverlayOpen, {
          kind: 'menu',
          onDismiss: () => {
            childOverlayOpen.value = false
          }
        })
        return {}
      },
      template: '<div data-testid="child-probe">probe</div>'
    })

    const wrapper = trackWrapper(
      mount(BaseModal, {
        props: { show: true, title: 'Backdrop Guard' },
        slots: { default: ChildProbe },
        global: { stubs: modalStubs }
      })
    )

    const backdrop = wrapper.find('.fixed.inset-0')
    const panel = wrapper.find('[role="dialog"]')

    // Drag-out: mousedown inside panel -> click on backdrop
    await panel.trigger('mousedown')
    await backdrop.trigger('click')
    expect(wrapper.emitted('close')).toBeUndefined()

    // Child overlay active on top of modal: backdrop click must not close modal
    childOverlayOpen.value = true
    await backdrop.trigger('click')
    expect(wrapper.emitted('close')).toBeUndefined()

    // Once child overlay settles, direct backdrop click closes modal
    childOverlayOpen.value = false
    await backdrop.trigger('mousedown')
    await backdrop.trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('provides MODAL_CONTEXT with zIndex, panelEl, scrollEl, isMobile, isTop, and close', async () => {
    let injectedContext: ModalContext | null = null

    const ContextConsumer = defineComponent({
      setup() {
        injectedContext = inject(MODAL_CONTEXT, null)
        return {}
      },
      template: '<div data-testid="consumer">inside</div>'
    })

    const wrapper = trackWrapper(
      mount(BaseModal, {
        props: { show: true, title: 'Context Provider', zIndex: 7400 },
        slots: { default: ContextConsumer },
        global: { stubs: modalStubs }
      })
    )
    await nextTick()

    expect(injectedContext).not.toBeNull()
    expect(injectedContext!.zIndex.value).toBe(7400)
    expect(injectedContext!.panelEl.value).toBe(wrapper.find('[role="dialog"]').element)
    expect(injectedContext!.scrollEl.value).toBe(wrapper.find('.overflow-y-auto').element)
    expect(typeof injectedContext!.isMobile.value).toBe('boolean')
    expect(injectedContext!.isTop()).toBe(true)

    injectedContext!.close()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('auto-increments zIndex for sibling BaseModal instances in open order and recalculates on reopen', async () => {
    const Host = defineComponent({
      components: { BaseModal },
      setup() {
        const firstOpen = ref(false)
        const secondOpen = ref(false)
        const customZOpen = ref(false)
        return { firstOpen, secondOpen, customZOpen }
      },
      template: `
        <div>
          <BaseModal :show="secondOpen" title="Second Sibling" @close="secondOpen = false">
            <div>Second</div>
          </BaseModal>
          <BaseModal :show="firstOpen" title="First Sibling" @close="firstOpen = false">
            <div>First</div>
          </BaseModal>
          <BaseModal :show="customZOpen" :z-index="7400" title="Custom Sibling" @close="customZOpen = false">
            <div>Custom</div>
          </BaseModal>
        </div>
      `
    })

    const wrapper = trackWrapper(mount(Host, { global: { stubs: modalStubs } }))
    const modals = wrapper.findAllComponents(BaseModal)
    expect(modals).toHaveLength(3)

    // Open first modal (7000), then sibling modal earlier in DOM order -> must stack at 7100
    wrapper.vm.firstOpen = true
    await nextTick()
    wrapper.vm.secondOpen = true
    await nextTick()

    const firstBackdrop = modals[1].find('.fixed.inset-0')
    const secondBackdrop = modals[0].find('.fixed.inset-0')
    expect(firstBackdrop.attributes('style')).toContain('z-index: 7000')
    expect(secondBackdrop.attributes('style')).toContain('z-index: 7100')
    expect(secondBackdrop.classes()).not.toContain('z-[7000]')

    // Opening a third modal stacks above 7400 if a custom-z modal opens first
    wrapper.vm.secondOpen = false
    wrapper.vm.firstOpen = false
    await nextTick()

    wrapper.vm.customZOpen = true
    await nextTick()
    wrapper.vm.secondOpen = true
    await nextTick()
    expect(modals[0].find('.fixed.inset-0').attributes('style')).toContain('z-index: 7500')

    // Reopening second alone resets cleanly back to Z_LAYER.modal (7000)
    wrapper.vm.secondOpen = false
    wrapper.vm.customZOpen = false
    await nextTick()
    wrapper.vm.secondOpen = true
    await nextTick()
    expect(modals[0].find('.fixed.inset-0').attributes('style')).toContain('z-index: 7000')
  })
})
