import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, ref } from 'vue'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import BaseContextMenu, { type ContextMenuOption } from '@/core/presentation/components/ui/BaseContextMenu.vue'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import { Z_LAYER } from '@/core/presentation/constants/zLayers'
import { clearCues, cue } from '@/core/presentation/composables/useCue'
import { resetOverlayStack } from '@/core/presentation/composables/useOverlayStack'

const sampleOptions: ContextMenuOption[] = [
  { label: 'Edit', action: 'edit', icon: 'fa-solid fa-pen' },
  { label: 'Duplicate', action: 'duplicate', icon: 'fa-solid fa-copy' },
  { divider: true },
  { label: 'Disabled Action', action: 'disabled_action', disabled: true },
  { label: 'Archive', action: 'archive', icon: 'fa-solid fa-trash', danger: true }
]

describe('BaseContextMenu.vue', () => {
  const originalInnerWidth = window.innerWidth
  const originalInnerHeight = window.innerHeight
  const originalMatchMedia = window.matchMedia
  const mountedWrappers: VueWrapper[] = []

  const stubMatchMedia = (matches: boolean) => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn()
    })) as unknown as typeof window.matchMedia
  }

  const trackWrapper = <T extends VueWrapper>(wrapper: T): T => {
    mountedWrappers.push(wrapper)
    return wrapper
  }

  beforeEach(() => {
    clearCues()
    resetOverlayStack()
    setActivePinia(createPinia())
    Object.defineProperty(window, 'innerWidth', { value: 1000, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 220,
      height: 180,
      top: 0,
      left: 0,
      right: 220,
      bottom: 180,
      x: 0,
      y: 0,
      toJSON: () => ({})
    })
  })

  afterEach(() => {
    while (mountedWrappers.length > 0) {
      mountedWrappers.pop()?.unmount()
    }
    clearCues()
    resetOverlayStack()
    vi.restoreAllMocks()
    Object.defineProperty(window, 'innerWidth', { value: originalInnerWidth, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: originalInnerHeight, configurable: true })
    window.matchMedia = originalMatchMedia
    document.body.style.overflow = ''
    document.body.innerHTML = ''
  })

  it('keeps coordinates inside viewport when space is sufficient', async () => {
    const wrapper = trackWrapper(
      mount(BaseContextMenu, {
        props: { visible: true, x: 300, y: 250, options: sampleOptions },
        global: { stubs: { Teleport: true, FontAwesomeIcon: true } }
      })
    )

    await flushPromises()

    const menu = wrapper.find('[role="menu"]')
    expect(menu.attributes('aria-label')).toBe('Aksi')
    expect(menu.attributes('style')).toContain('left: 300px')
    expect(menu.attributes('style')).toContain('top: 250px')
    expect(menu.attributes('style')).toContain(`z-index: ${Z_LAYER.popover}`)
    expect(menu.attributes('style')).toContain('transform-origin: top left')
    expect(menu.classes()).not.toContain('invisible')
  })

  it('flips and clamps menu within viewport when opened near right and bottom edges', async () => {
    const wrapper = trackWrapper(
      mount(BaseContextMenu, {
        props: { visible: true, x: 960, y: 740, options: sampleOptions },
        global: { stubs: { Teleport: true, FontAwesomeIcon: true } }
      })
    )

    await flushPromises()

    const menu = wrapper.find('[role="menu"]')
    // Flips left: 960 - 220 = 740 (<= 1000 - 220 - 8 = 772)
    expect(menu.attributes('style')).toContain('left: 740px')
    // Flips up: 740 - 180 = 560 (<= 800 - 180 - 8 = 612)
    expect(menu.attributes('style')).toContain('top: 560px')
    expect(menu.attributes('style')).toContain('transform-origin: bottom right')
  })

  it('clamps to viewportPadding when triggered past viewport edges', async () => {
    const wrapper = trackWrapper(
      mount(BaseContextMenu, {
        props: { visible: true, x: 1050, y: -20, options: sampleOptions, viewportPadding: 8 },
        global: { stubs: { Teleport: true, FontAwesomeIcon: true } }
      })
    )

    await flushPromises()

    const menu = wrapper.find('[role="menu"]')
    // Flipped 1050 - 220 = 830 > maxX (772) -> clamped to 772px
    expect(menu.attributes('style')).toContain('left: 772px')
    // -20 < padding (8) -> clamped to 8px
    expect(menu.attributes('style')).toContain('top: 8px')
  })

  it('layers above host BaseModal and dismisses strictly one layer at a time on Escape and backdrop clicks', async () => {
    const Host = defineComponent({
      components: { BaseModal, BaseContextMenu },
      setup() {
        const modalOpen = ref(true)
        const menuOpen = ref(true)
        return { modalOpen, menuOpen, sampleOptions }
      },
      template: `
        <BaseModal :show="modalOpen" :z-index="7400" title="Host Modal" @close="modalOpen = false">
          <div class="modal-body-content">Content</div>
          <BaseContextMenu
            :visible="menuOpen"
            :x="300"
            :y="250"
            :options="sampleOptions"
            @close="menuOpen = false"
          />
        </BaseModal>
      `
    })

    const wrapper = trackWrapper(
      mount(Host, {
        attachTo: document.body,
        global: { stubs: { Teleport: true, FontAwesomeIcon: true } }
      })
    )
    await flushPromises()

    const menu = wrapper.find('[role="menu"]')
    expect(menu.attributes('style')).toContain('z-index: 7410')

    // First backdrop click closes only BaseContextMenu
    const backdrop = wrapper.find('.fixed.inset-0')
    await backdrop.trigger('mousedown')
    await backdrop.trigger('click')
    await flushPromises()
    expect(wrapper.vm.menuOpen).toBe(false)
    expect(wrapper.vm.modalOpen).toBe(true)

    // Re-open menu; first Escape closes only BaseContextMenu, second closes BaseModal
    wrapper.vm.menuOpen = true
    await flushPromises()
    expect(wrapper.find('[role="menu"]').exists()).toBe(true)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await flushPromises()
    expect(wrapper.vm.menuOpen).toBe(false)
    expect(wrapper.vm.modalOpen).toBe(true)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    await flushPromises()
    expect(wrapper.vm.modalOpen).toBe(false)
  })

  it('closes on host modal scroll while ignoring internal scroll inside the menu itself', async () => {
    const Host = defineComponent({
      components: { BaseModal, BaseContextMenu },
      setup() {
        const modalOpen = ref(true)
        const menuOpen = ref(true)
        return { modalOpen, menuOpen, sampleOptions }
      },
      template: `
        <BaseModal :show="modalOpen" title="Scroll Modal" @close="modalOpen = false">
          <div style="height: 1200px">Tall body</div>
          <BaseContextMenu
            :visible="menuOpen"
            :x="250"
            :y="200"
            :options="sampleOptions"
            @close="menuOpen = false"
          />
        </BaseModal>
      `
    })

    const wrapper = trackWrapper(
      mount(Host, {
        attachTo: document.body,
        global: { stubs: { Teleport: true, FontAwesomeIcon: true } }
      })
    )
    await flushPromises()

    const menuEl = wrapper.find('[role="menu"]').element
    menuEl.dispatchEvent(new Event('scroll'))
    await flushPromises()
    expect(wrapper.vm.menuOpen).toBe(true)

    const modalScrollEl = wrapper.find('.overflow-y-auto.custom-scrollbar').element
    modalScrollEl.dispatchEvent(new Event('scroll'))
    await flushPromises()
    expect(wrapper.vm.menuOpen).toBe(false)
    expect(wrapper.vm.modalOpen).toBe(true)
  })

  it('clamps menu coordinates within host modal panel bounds when boundary="modal"', async () => {
    const Host = defineComponent({
      components: { BaseModal, BaseContextMenu },
      setup() {
        const modalOpen = ref(true)
        const menuOpen = ref(false)
        const x = ref(680)
        const y = ref(480)
        return { modalOpen, menuOpen, x, y, sampleOptions }
      },
      template: `
        <BaseModal :show="modalOpen" title="Bounded Modal" @close="modalOpen = false">
          <div>Modal content</div>
          <BaseContextMenu
            :visible="menuOpen"
            :x="x"
            :y="y"
            boundary="modal"
            :options="sampleOptions"
            @close="menuOpen = false"
          />
        </BaseModal>
      `
    })

    const wrapper = trackWrapper(
      mount(Host, {
        attachTo: document.body,
        global: { stubs: { Teleport: true, FontAwesomeIcon: true } }
      })
    )
    await flushPromises()

    const panelEl = wrapper.find('[role="dialog"]').element as HTMLElement
    Object.defineProperty(panelEl, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        left: 200,
        top: 100,
        right: 700,
        bottom: 500,
        width: 500,
        height: 400,
        x: 200,
        y: 100,
        toJSON: () => ({})
      })
    })

    wrapper.vm.menuOpen = true
    await flushPromises()

    let menu = wrapper.find('[role="menu"]')
    expect(menu.attributes('style')).toContain('left: 460px')
    expect(menu.attributes('style')).toContain('top: 300px')
    expect(menu.attributes('style')).toContain('transform-origin: bottom right')

    // Past modal left/top edge clamps to panel left/top + viewportPadding (200 + 8, 100 + 8)
    wrapper.vm.x = 100
    wrapper.vm.y = 40
    await flushPromises()

    menu = wrapper.find('[role="menu"]')
    expect(menu.attributes('style')).toContain('left: 208px')
    expect(menu.attributes('style')).toContain('top: 108px')
  })

  it('supports keyboard navigation skipping dividers/disabled items and restores focus on close', async () => {
    const Host = defineComponent({
      components: { BaseContextMenu },
      setup() {
        const visible = ref(false)
        const actions: Array<string | undefined> = []
        const openFromTrigger = () => {
          visible.value = true
        }
        const onAction = (act: string | undefined) => {
          actions.push(act)
          if (act === 'archive') {
            void cue.confirm('Confirm archive?')
          }
        }
        return { visible, actions, sampleOptions, openFromTrigger, onAction }
      },
      template: `
        <div>
          <button data-testid="trigger" type="button" @click="openFromTrigger">Open</button>
          <BaseContextMenu
            :visible="visible"
            :x="100"
            :y="100"
            :options="sampleOptions"
            @close="visible = false"
            @action="onAction"
          />
        </div>
      `
    })

    const wrapper = trackWrapper(
      mount(Host, {
        attachTo: document.body,
        global: { stubs: { Teleport: true, FontAwesomeIcon: true } }
      })
    )

    const trigger = wrapper.find('[data-testid="trigger"]')
    ;(trigger.element as HTMLButtonElement).focus()
    expect(document.activeElement).toBe(trigger.element)

    await trigger.trigger('click')
    await flushPromises()

    const menu = wrapper.find('[role="menu"]')
    expect(wrapper.find('[role="separator"]').exists()).toBe(true)
    const items = wrapper.findAll('[role="menuitem"]')
    expect(items).toHaveLength(4)
    expect(items[2].attributes('aria-disabled')).toBe('true')
    expect(document.activeElement).toBe(menu.element)

    // ArrowDown -> Edit; ArrowDown -> Duplicate; ArrowDown -> skips disabled -> Archive
    await menu.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(items[0].element)

    await menu.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(items[1].element)

    await menu.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(items[3].element)

    // ArrowUp wraps back to Duplicate, skipping disabled
    await menu.trigger('keydown', { key: 'ArrowUp' })
    expect(document.activeElement).toBe(items[1].element)

    // Enter activates Duplicate and closes menu, restoring focus to trigger
    await menu.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(wrapper.vm.actions).toEqual(['duplicate'])
    expect(wrapper.vm.visible).toBe(false)
    expect(document.activeElement).toBe(trigger.element)

    // Opening a Cue dialog via menu action does not steal focus back to trigger
    await trigger.trigger('click')
    await flushPromises()
    const reopenedMenu = wrapper.find('[role="menu"]')
    await reopenedMenu.trigger('keydown', { key: 'End' })
    await reopenedMenu.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(wrapper.vm.actions).toEqual(['duplicate', 'archive'])
    expect(document.activeElement).not.toBe(trigger.element)
  })

  it('renders mobile bottom action sheet with title, cancel button, drag-out guard, and non-destructive scroll lock', async () => {
    stubMatchMedia(true)
    document.body.style.overflow = 'scroll'

    const sheetOptions: ContextMenuOption[] = [
      { label: 'Edit', action: 'edit', icon: 'fa-solid fa-pen', shortcut: 'Ctrl+E' },
      { label: 'Archive', action: 'archive', icon: 'fa-solid fa-trash', danger: true }
    ]

    const Host = defineComponent({
      components: { BaseModal, BaseContextMenu },
      setup() {
        const modalOpen = ref(true)
        const menuOpen = ref(true)
        return { modalOpen, menuOpen, sheetOptions }
      },
      template: `
        <BaseModal :show="modalOpen" :z-index="7200" title="Mobile Modal" @close="modalOpen = false">
          <div>Body</div>
          <BaseContextMenu
            :visible="menuOpen"
            :x="250"
            :y="300"
            title="Produk A"
            :options="sheetOptions"
            @close="menuOpen = false"
          />
        </BaseModal>
      `
    })

    const wrapper = trackWrapper(
      mount(Host, {
        attachTo: document.body,
        global: { stubs: { Teleport: true, FontAwesomeIcon: true } }
      })
    )
    await flushPromises()

    const sheetBackdrop = wrapper.find('[data-testid="context-menu-backdrop"]')
    expect(sheetBackdrop.exists()).toBe(true)
    expect(sheetBackdrop.attributes('style')).toContain('z-index: 7210')
    expect(wrapper.find('[data-testid="context-menu-title"]').text()).toBe('Produk A')
    expect(document.body.style.overflow).toBe('hidden')

    const menu = wrapper.find('[role="menu"]')
    expect(menu.text()).toContain('Edit')
    expect(menu.text()).not.toContain('Ctrl+E')

    // Drag-out from sheet panel to backdrop must NOT close sheet
    await menu.trigger('mousedown')
    await sheetBackdrop.trigger('click')
    await flushPromises()
    expect(wrapper.vm.menuOpen).toBe(true)

    // Direct tap on sheet backdrop closes only the sheet, leaving BaseModal open and restoring overflow
    await sheetBackdrop.trigger('mousedown')
    await sheetBackdrop.trigger('click')
    await flushPromises()
    expect(wrapper.vm.menuOpen).toBe(false)
    expect(wrapper.vm.modalOpen).toBe(true)
    expect(document.body.style.overflow).toBe('scroll')

    // Re-open and close via Cancel button
    wrapper.vm.menuOpen = true
    await flushPromises()
    expect(document.body.style.overflow).toBe('hidden')

    await wrapper.find('[data-testid="context-menu-cancel"]').trigger('click')
    await flushPromises()
    expect(wrapper.vm.menuOpen).toBe(false)
    expect(wrapper.vm.modalOpen).toBe(true)
    expect(document.body.style.overflow).toBe('scroll')
  })

  it('respects mobileSheet=false opt-out by keeping floating coordinates on mobile viewports', async () => {
    stubMatchMedia(true)

    const wrapper = trackWrapper(
      mount(BaseContextMenu, {
        props: {
          visible: true,
          x: 240,
          y: 200,
          mobileSheet: false,
          options: sampleOptions
        },
        global: { stubs: { Teleport: true, FontAwesomeIcon: true } }
      })
    )
    await flushPromises()

    expect(wrapper.find('[data-testid="context-menu-backdrop"]').exists()).toBe(false)
    const menu = wrapper.find('[role="menu"]')
    expect(menu.attributes('style')).toContain('left: 240px')
    expect(menu.attributes('style')).toContain('top: 200px')
  })

  it('supports #header and #item scoped slots in desktop floating and mobile sheet modes while preserving menuitem interaction', async () => {
    const actions: Array<string | undefined> = []
    const Host = defineComponent({
      components: { BaseContextMenu },
      setup() {
        const visible = ref(true)
        const closeCount = ref(0)
        const onClose = () => {
          closeCount.value++
          visible.value = false
        }
        const onAction = (act: string | undefined) => {
          actions.push(act)
        }
        return { visible, closeCount, sampleOptions, onClose, onAction }
      },
      template: `
        <BaseContextMenu
          :visible="visible"
          :x="120"
          :y="120"
          title="Fallback Title"
          :options="sampleOptions"
          @close="onClose"
          @action="onAction"
        >
          <template #header="{ isSheetMode, close }">
            <div data-testid="custom-header">
              <span>Header {{ isSheetMode ? 'Sheet' : 'Floating' }}</span>
              <button data-testid="header-close" type="button" @click="close">X</button>
            </div>
          </template>
          <template #item="{ item, index, isSheetMode }">
            <span :data-testid="'custom-item-' + index">
              {{ index }}: {{ item.label }} ({{ isSheetMode ? 'M' : 'D' }})
            </span>
          </template>
        </BaseContextMenu>
      `
    })

    // Desktop floating mode
    stubMatchMedia(false)
    const desktopWrapper = trackWrapper(
      mount(Host, {
        attachTo: document.body,
        global: { stubs: { Teleport: true, FontAwesomeIcon: true } }
      })
    )
    await flushPromises()

    expect(desktopWrapper.find('[data-testid="custom-header"]').text()).toContain('Header Floating')
    expect(desktopWrapper.find('[data-testid="custom-item-0"]').text()).toBe('0: Edit (D)')
    expect(desktopWrapper.find('[data-testid="context-menu-title"]').exists()).toBe(false)

    // Keyboard navigation & Enter still work through menuitem wrapper around #item
    const desktopMenu = desktopWrapper.find('[role="menu"]')
    await desktopMenu.trigger('keydown', { key: 'ArrowDown' })
    await desktopMenu.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(actions).toEqual(['edit'])
    expect(desktopWrapper.vm.visible).toBe(false)

    // Mobile sheet mode overrides fallback title when #header is supplied and passes close handler
    stubMatchMedia(true)
    const mobileWrapper = trackWrapper(
      mount(Host, {
        attachTo: document.body,
        global: { stubs: { Teleport: true, FontAwesomeIcon: true } }
      })
    )
    await flushPromises()

    expect(mobileWrapper.find('[data-testid="custom-header"]').text()).toContain('Header Sheet')
    expect(mobileWrapper.find('[data-testid="context-menu-title"]').exists()).toBe(false)
    expect(mobileWrapper.find('[data-testid="custom-item-1"]').text()).toBe('1: Duplicate (M)')

    await mobileWrapper.find('[data-testid="header-close"]').trigger('click')
    await flushPromises()
    expect(mobileWrapper.vm.visible).toBe(false)
    expect(mobileWrapper.vm.closeCount).toBe(1)
  })

  it('supports #default slot for completely bespoke bodies without stealing keystrokes from inner inputs', async () => {
    const Host = defineComponent({
      components: { BaseContextMenu },
      setup() {
        const visible = ref(true)
        const query = ref('')
        return { visible, query }
      },
      template: `
        <BaseContextMenu :visible="visible" :x="100" :y="100" @close="visible = false">
          <template #default="{ isSheetMode, close }">
            <div data-testid="bespoke-body">
              <input data-testid="bespoke-input" v-model="query" />
              <button data-testid="bespoke-done" type="button" role="menuitem" @click="close">
                Done ({{ isSheetMode ? 'sheet' : 'desktop' }})
              </button>
            </div>
          </template>
        </BaseContextMenu>
      `
    })

    stubMatchMedia(false)
    const wrapper = trackWrapper(
      mount(Host, {
        attachTo: document.body,
        global: { stubs: { Teleport: true, FontAwesomeIcon: true } }
      })
    )
    await flushPromises()

    expect(wrapper.find('[data-testid="bespoke-body"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="bespoke-done"]').text()).toBe('Done (desktop)')

    // ArrowDown while input is focused must NOT call preventDefault or jump focus away
    const inputEl = wrapper.find('[data-testid="bespoke-input"]')
    ;(inputEl.element as HTMLInputElement).focus()
    const arrowEvent = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
    inputEl.element.dispatchEvent(arrowEvent)
    expect(arrowEvent.defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(inputEl.element)

    // Custom role="menuitem" inside #default participates in keyboard activation
    const menu = wrapper.find('[role="menu"]')
    ;(menu.element as HTMLElement).focus()
    await menu.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(wrapper.find('[data-testid="bespoke-done"]').element)
    await menu.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(wrapper.vm.visible).toBe(false)
  })

  it('auto-dismisses when clicking an outside modal-opening button (including @click.stop) or opening a modal programmatically', async () => {
    const Host = defineComponent({
      components: { BaseModal, BaseContextMenu },
      setup() {
        const menuOpen = ref(true)
        const modalOpen = ref(false)
        return { menuOpen, modalOpen, sampleOptions }
      },
      template: `
        <div>
          <button data-testid="open-sticker-btn" type="button" @click="modalOpen = true">Print Sticker</button>
          <button data-testid="open-stop-modal-btn" type="button" @click.stop="modalOpen = true">Stop Modal</button>
          <BaseContextMenu
            :visible="menuOpen"
            :x="200"
            :y="200"
            :options="sampleOptions"
            @close="menuOpen = false"
          />
          <BaseModal :show="modalOpen" title="Sticker Generator" @close="modalOpen = false">
            <div>Sticker Body</div>
          </BaseModal>
        </div>
      `
    })

    const wrapper = trackWrapper(
      mount(Host, {
        attachTo: document.body,
        global: { stubs: { Teleport: true, FontAwesomeIcon: true } }
      })
    )
    await flushPromises()

    // 1. Clicking an outside button that opens BaseModal must auto-dismiss BaseContextMenu
    expect(wrapper.find('[role="menu"]').exists()).toBe(true)
    await wrapper.find('[data-testid="open-sticker-btn"]').trigger('click')
    await flushPromises()
    expect(wrapper.vm.modalOpen).toBe(true)
    expect(wrapper.vm.menuOpen).toBe(false)
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)

    // 2. Clicking an outside @click.stop button that opens BaseModal also auto-dismisses BaseContextMenu
    wrapper.vm.modalOpen = false
    await flushPromises()
    wrapper.vm.menuOpen = true
    await flushPromises()
    expect(wrapper.find('[role="menu"]').exists()).toBe(true)

    await wrapper.find('[data-testid="open-stop-modal-btn"]').trigger('click')
    await flushPromises()
    expect(wrapper.vm.modalOpen).toBe(true)
    expect(wrapper.vm.menuOpen).toBe(false)
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)

    // 3. Re-open menu, then open BaseModal programmatically (no click) -> auto-dismisses menu
    wrapper.vm.modalOpen = false
    await flushPromises()
    wrapper.vm.menuOpen = true
    await flushPromises()
    expect(wrapper.find('[role="menu"]').exists()).toBe(true)

    wrapper.vm.modalOpen = true
    await flushPromises()
    expect(wrapper.vm.menuOpen).toBe(false)
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
  })
})
