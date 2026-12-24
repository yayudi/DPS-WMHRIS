import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, ref } from 'vue'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import BaseSelect from '@/core/presentation/components/ui/BaseSelect.vue'
import DateRangeFilter from '@/core/presentation/components/ui/DateRangeFilter.vue'
import SearchInput from '@/core/presentation/components/ui/SearchInput.vue'
import TriStateSelect from '@/core/presentation/components/ui/TriStateSelect.vue'
import { useScopedPopover } from '@/core/presentation/composables/useScopedPopover'
import { Z_LAYER } from '@/core/presentation/constants/zLayers'
import { clearCues } from '@/core/presentation/composables/useCue'
import { resetOverlayStack } from '@/core/presentation/composables/useOverlayStack'

describe('useScopedPopover & modal-hosted popovers', () => {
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
    document.body.innerHTML = ''
  })

  it('resolves Z_LAYER.popover standalone and modal.zIndex + modalChildOffset inside BaseModal', () => {
    const Standalone = defineComponent({
      setup() {
        const open = ref(true)
        const { modal, zIndex, isTop } = useScopedPopover(open, () => {
          open.value = false
        })
        return { modal, zIndex, isTop }
      },
      template: '<div />'
    })

    const standaloneWrapper = trackWrapper(mount(Standalone))
    expect(standaloneWrapper.vm.modal).toBeNull()
    expect(standaloneWrapper.vm.zIndex).toBe(Z_LAYER.popover)
    expect(standaloneWrapper.vm.isTop()).toBe(true)

    const Host = defineComponent({
      components: { BaseModal },
      setup() {
        const modalOpen = ref(true)
        return { modalOpen }
      },
      template: `
        <BaseModal :show="modalOpen" :z-index="7300" @close="modalOpen = false">
          <slot />
        </BaseModal>
      `
    })

    const PopChild = defineComponent({
      setup() {
        const open = ref(true)
        const { modal, zIndex, isTop } = useScopedPopover(open, () => {
          open.value = false
        })
        return { open, modal, zIndex, isTop }
      },
      template: '<div data-testid="pop-child" />'
    })

    const modalWrapper = trackWrapper(
      mount(Host, {
        slots: { default: PopChild },
        global: { stubs: { FontAwesomeIcon: true } }
      })
    )
    const child = modalWrapper.findComponent(PopChild)
    expect(child.vm.modal).not.toBeNull()
    expect(child.vm.zIndex).toBe(7300 + Z_LAYER.modalChildOffset)
    expect(child.vm.isTop()).toBe(true)
  })

  it('layers DateRangeFilter above BaseModal and dismisses only DateRangeFilter on Escape and backdrop click', async () => {
    const Host = defineComponent({
      components: { BaseModal, DateRangeFilter },
      setup() {
        const modalOpen = ref(true)
        return { modalOpen }
      },
      template: `
        <BaseModal :show="modalOpen" :z-index="7300" title="Filter Modal" @close="modalOpen = false">
          <DateRangeFilter />
        </BaseModal>
      `
    })

    const wrapper = trackWrapper(
      mount(Host, {
        attachTo: document.body,
        global: { stubs: { FontAwesomeIcon: true } }
      })
    )
    await flushPromises()

    const dateFilter = wrapper.findComponent(DateRangeFilter)
    await dateFilter.find('button').trigger('click')
    await flushPromises()

    const popover = document.body.querySelector('.date-range-popover') as HTMLElement | null
    expect(popover).not.toBeNull()
    expect(popover?.getAttribute('style')).toContain('z-index: 7310')

    // First Escape closes only DateRangeFilter
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await flushPromises()
    expect(document.body.querySelector('.date-range-popover')).toBeNull()
    expect(wrapper.vm.modalOpen).toBe(true)

    // Re-open DateRangeFilter; first backdrop click closes only DateRangeFilter
    await dateFilter.find('button').trigger('click')
    await flushPromises()
    expect(document.body.querySelector('.date-range-popover')).not.toBeNull()

    const backdrop = wrapper.find('.fixed.inset-0')
    await backdrop.trigger('mousedown')
    await backdrop.trigger('click')
    await flushPromises()
    expect(document.body.querySelector('.date-range-popover')).toBeNull()
    expect(wrapper.vm.modalOpen).toBe(true)

    // Second backdrop click closes BaseModal
    await backdrop.trigger('mousedown')
    await backdrop.trigger('click')
    await flushPromises()
    expect(wrapper.vm.modalOpen).toBe(false)
  })

  it('layers BaseSelect, TriStateSelect, and SearchInput searchBy dropdown above BaseModal with LIFO Escape', async () => {
    const Host = defineComponent({
      components: { BaseModal, BaseSelect, TriStateSelect, SearchInput },
      setup() {
        const modalOpen = ref(true)
        const selected = ref(null)
        const triState = ref({ include: [], exclude: [] })
        const query = ref('')
        const searchBy = ref('name')
        const options = [{ id: 1, label: 'Alpha' }]
        const searchByOptions = [
          { value: 'name', label: 'Name' },
          { value: 'sku', label: 'SKU' }
        ]
        return { modalOpen, selected, triState, query, searchBy, options, searchByOptions }
      },
      template: `
        <BaseModal :show="modalOpen" title="Controls Modal" @close="modalOpen = false">
          <BaseSelect v-model="selected" :options="options" />
          <TriStateSelect v-model="triState" :options="options" />
          <SearchInput v-model="query" :search-by="searchBy" :search-by-options="searchByOptions" />
        </BaseModal>
      `
    })

    const wrapper = trackWrapper(
      mount(Host, {
        attachTo: document.body,
        global: { stubs: { FontAwesomeIcon: true } }
      })
    )
    await flushPromises()

    // 1. BaseSelect
    const baseSelect = wrapper.findComponent(BaseSelect)
    await baseSelect.find('div.cursor-pointer').trigger('click')
    await flushPromises()
    const baseSelectList = document.body.querySelector('ul')
    expect(baseSelectList).not.toBeNull()
    expect(baseSelectList?.parentElement?.getAttribute('style')).toContain('z-index: 7010')

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await flushPromises()
    expect(document.body.querySelector('ul')).toBeNull()
    expect(wrapper.vm.modalOpen).toBe(true)

    // 2. TriStateSelect
    const triSelect = wrapper.findComponent(TriStateSelect)
    await triSelect.find('div.cursor-pointer').trigger('click')
    await flushPromises()
    const triDropdown = Array.from(document.body.querySelectorAll('div')).find(d =>
      d.getAttribute('style')?.includes('z-index: 7010')
    )
    expect(triDropdown).toBeDefined()

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await flushPromises()
    expect(document.body.querySelector('.select-option')).toBeNull()
    expect(wrapper.vm.modalOpen).toBe(true)

    // 3. SearchInput searchBy dropdown (backdrop click closes dropdown only, then Escape closes modal)
    const searchInput = wrapper.findComponent(SearchInput)
    await searchInput.find('button[aria-haspopup="listbox"]').trigger('click')
    await flushPromises()
    const listboxContainer = document.body.querySelector('[role="listbox"]')?.parentElement
    expect(listboxContainer?.getAttribute('style')).toContain('z-index: 7010')

    const backdrop = wrapper.find('.fixed.inset-0')
    await backdrop.trigger('mousedown')
    await backdrop.trigger('click')
    await flushPromises()
    expect(document.body.querySelector('[role="listbox"]')).toBeNull()
    expect(wrapper.vm.modalOpen).toBe(true)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await flushPromises()
    expect(wrapper.vm.modalOpen).toBe(false)
  })

  it('stays above a high-zIndex modal below when invoked from a wrapper outside MODAL_CONTEXT', async () => {
    const WrapperHost = defineComponent({
      components: { BaseModal },
      setup() {
        const modalOpen = ref(true)
        const popOpen = ref(false)
        const { zIndex, isTop } = useScopedPopover(popOpen, () => {
          popOpen.value = false
        })
        return { modalOpen, popOpen, zIndex, isTop }
      },
      template: `
        <div>
          <BaseModal :show="modalOpen" :z-index="10500" title="High Modal" @close="modalOpen = false" />
        </div>
      `
    })

    const wrapper = trackWrapper(
      mount(WrapperHost, {
        global: { stubs: { FontAwesomeIcon: true } }
      })
    )
    await flushPromises()

    wrapper.vm.popOpen = true
    await flushPromises()

    expect(wrapper.vm.isTop()).toBe(true)
    expect(wrapper.vm.zIndex).toBe(10500 + Z_LAYER.modalChildOffset)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await flushPromises()
    expect(wrapper.vm.popOpen).toBe(false)
    expect(wrapper.vm.modalOpen).toBe(true)
  })

  it('auto-dismisses an open standalone popover when a higher BaseModal opens above it', async () => {
    const Host = defineComponent({
      components: { BaseModal, DateRangeFilter },
      setup() {
        const modalOpen = ref(false)
        return { modalOpen }
      },
      template: `
        <div>
          <DateRangeFilter />
          <button data-testid="open-modal" type="button" @click="modalOpen = true">Open Modal</button>
          <BaseModal :show="modalOpen" title="New Modal" @close="modalOpen = false">
            <div>Modal Body</div>
          </BaseModal>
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

    const dateFilter = wrapper.findComponent(DateRangeFilter)
    await dateFilter.find('button').trigger('click')
    await flushPromises()
    expect(document.body.querySelector('.date-range-popover')).not.toBeNull()

    await wrapper.find('[data-testid="open-modal"]').trigger('click')
    await flushPromises()
    expect(wrapper.vm.modalOpen).toBe(true)
    expect(document.body.querySelector('.date-range-popover')).toBeNull()
  })
})
