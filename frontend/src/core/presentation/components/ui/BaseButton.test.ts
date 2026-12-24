import { mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { describe, it, expect, vi } from 'vitest'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import {
  BUTTON_SIZES,
  BUTTON_TONES,
  BUTTON_VARIANTS,
  resolveButtonClasses
} from '@/core/presentation/components/ui/buttonStyles'

const FontAwesomeIconStub = {
  props: ['icon'],
  template: '<i class="fa-stub" :data-icon="Array.isArray(icon) ? icon.join(\' \') : icon" />'
}

const RouterLinkStub = {
  name: 'RouterLink',
  props: ['to', 'target', 'rel'],
  template: '<a class="router-link-stub" :data-to="typeof to === \'string\' ? to : JSON.stringify(to)"><slot /></a>'
}

describe('BaseButton.vue', () => {
  const globalConfig = {
    stubs: {
      FontAwesomeIcon: FontAwesomeIconStub,
      RouterLink: RouterLinkStub
    }
  }

  it('defaults to native button with type="button", solid primary styling, and md height (42px)', () => {
    const wrapper = mount(BaseButton, {
      global: globalConfig,
      slots: { default: 'Save' }
    })

    const btn = wrapper.find('button')
    expect(btn.exists()).toBe(true)
    expect(btn.attributes('type')).toBe('button')
    expect(btn.attributes('disabled')).toBeUndefined()
    expect(btn.attributes('aria-pressed')).toBeUndefined()
    expect(btn.classes()).toContain('bg-primary')
    expect(btn.classes()).toContain('text-on-primary')
    expect(btn.classes()).toContain('h-[42px]')
    expect(btn.classes()).toContain('rounded-lg')
    expect(btn.classes()).toContain('active:scale-[0.98]')
    expect(btn.text()).toBe('Save')
  })

  it('produces conflict-free semantic classes for every variant × tone × size matrix cell', () => {
    for (const variant of BUTTON_VARIANTS) {
      for (const tone of BUTTON_TONES) {
        for (const size of BUTTON_SIZES) {
          const classes = resolveButtonClasses({
            variant,
            tone,
            size,
            shape: 'default',
            isDisabled: false
          })
          const joined = classes.join(' ')

          expect(joined).toContain('focus-visible:ring-2')
          expect(joined).not.toContain('hover:scale-')

          if (variant === 'solid' && tone !== 'neutral') {
            expect(joined).toContain(`bg-${tone}`)
            expect(joined).toContain(`text-on-${tone}`)
          }
          if (variant !== 'solid' && tone !== 'neutral') {
            expect(joined).toContain(`text-${tone}-ink`)
          }
        }
      }
    }
  })

  it('uses pill shape and block width without duplicate conflicting radius classes', () => {
    const wrapper = mount(BaseButton, {
      global: globalConfig,
      props: { shape: 'pill', block: true, variant: 'outline', tone: 'neutral', size: 'sm' },
      slots: { default: 'Filter' }
    })

    const classes = wrapper.classes()
    expect(classes).toContain('rounded-full')
    expect(classes).not.toContain('rounded-lg')
    expect(classes).toContain('w-full')
    expect(classes).toContain('h-[34px]')
    expect(classes).toContain('bg-surface')
    expect(classes).toContain('border-border')
  })

  it('handles loading state without width shift for text-only buttons and swaps leading icon when present', async () => {
    // Text-only button uses centered overlay spinner while hiding label with opacity-0
    const textOnly = mount(BaseButton, {
      global: globalConfig,
      props: { loading: true },
      slots: { default: 'Submit' }
    })

    expect(textOnly.attributes('disabled')).toBeDefined()
    expect(textOnly.attributes('aria-busy')).toBe('true')
    expect(textOnly.find('[data-testid="base-button-spinner"]').exists()).toBe(true)
    expect(textOnly.find('span.opacity-0').text()).toBe('Submit')
    expect(textOnly.classes()).toContain('cursor-not-allowed')
    expect(textOnly.classes()).not.toContain('active:scale-[0.98]')

    // Button with leading icon replaces icon in-place and keeps label visible
    const withIcon = mount(BaseButton, {
      global: globalConfig,
      props: { icon: 'fa-solid fa-plus', loading: true },
      slots: { default: 'Add Item' }
    })

    const spinner = withIcon.find('[data-testid="base-button-spinner"]')
    expect(spinner.exists()).toBe(true)
    expect(spinner.attributes('data-icon')).toBe('fa-solid fa-circle-notch')
    expect(withIcon.find('span.opacity-0').exists()).toBe(false)
    expect(withIcon.text()).toContain('Add Item')

    // Explicit loadingText replaces label alongside leading spinner
    const withLoadingText = mount(BaseButton, {
      global: globalConfig,
      props: { loading: true, loadingText: 'Saving...' },
      slots: { default: 'Save' }
    })
    expect(withLoadingText.find('[data-testid="base-button-loading-text"]').text()).toBe('Saving...')
  })

  it('sets aria-pressed and switches to active classes when active prop is provided', () => {
    const wrapper = mount(BaseButton, {
      global: globalConfig,
      props: { variant: 'outline', tone: 'neutral', active: true },
      slots: { default: 'Filters' }
    })

    expect(wrapper.attributes('aria-pressed')).toBe('true')
    expect(wrapper.classes()).toContain('bg-primary/10')
    expect(wrapper.classes()).toContain('border-primary/50')
    expect(wrapper.classes()).not.toContain('bg-surface')
  })

  it('renders anchor with automatic noopener noreferrer on _blank and blocks clicks when disabled', async () => {
    const onClick = vi.fn()
    const activeLink = mount(BaseButton, {
      global: globalConfig,
      props: { href: 'https://example.com', target: '_blank', variant: 'link', onClick },
      slots: { default: 'Docs' }
    })

    const a = activeLink.find('a')
    expect(a.exists()).toBe(true)
    expect(a.attributes('href')).toBe('https://example.com')
    expect(a.attributes('rel')).toBe('noopener noreferrer')
    await a.trigger('click')
    expect(onClick).toHaveBeenCalledTimes(1)

    const blockedClick = vi.fn()
    const disabledLink = mount(BaseButton, {
      global: globalConfig,
      props: { href: 'https://example.com', disabled: true, onClick: blockedClick },
      slots: { default: 'Docs' }
    })

    const disabledAnchor = disabledLink.find('a')
    expect(disabledAnchor.attributes('href')).toBeUndefined()
    expect(disabledAnchor.attributes('aria-disabled')).toBe('true')
    expect(disabledAnchor.attributes('tabindex')).toBe('-1')
    await disabledAnchor.trigger('click')
    expect(blockedClick).not.toHaveBeenCalled()
  })

  it('renders RouterLink when `to` is set and falls back to non-navigable span when disabled', async () => {
    const activeRouteBtn = mount(BaseButton, {
      global: globalConfig,
      props: { to: '/wms/replenishment', variant: 'soft' },
      slots: { default: 'Open Queue' }
    })

    expect(activeRouteBtn.find('.router-link-stub').exists()).toBe(true)
    expect(activeRouteBtn.find('.router-link-stub').attributes('data-to')).toBe('/wms/replenishment')

    const blockedClick = vi.fn()
    const disabledRouteBtn = mount(BaseButton, {
      global: globalConfig,
      props: { to: '/wms/replenishment', disabled: true, onClick: blockedClick },
      slots: { default: 'Open Queue' }
    })

    expect(disabledRouteBtn.find('.router-link-stub').exists()).toBe(false)
    const span = disabledRouteBtn.find('span[role="link"]')
    expect(span.exists()).toBe(true)
    expect(span.attributes('aria-disabled')).toBe('true')
    await span.trigger('click')
    expect(blockedClick).not.toHaveBeenCalled()
  })

  it('preserves @click.stop modifier, forwards $attrs, and exposes el/focus()', async () => {
    const outerClick = vi.fn()
    const innerClick = vi.fn()

    const Host = defineComponent({
      components: { BaseButton },
      setup() {
        return { outerClick, innerClick }
      },
      template: `
        <div @click="outerClick">
          <BaseButton data-testid="inner-btn" @click.stop="innerClick">Action</BaseButton>
        </div>
      `
    })

    const wrapper = mount(Host, { global: globalConfig, attachTo: document.body })
    const btn = wrapper.find('[data-testid="inner-btn"]')
    await btn.trigger('click')

    expect(innerClick).toHaveBeenCalledTimes(1)
    expect(outerClick).not.toHaveBeenCalled()

    const baseBtnVm = wrapper.findComponent(BaseButton).vm as unknown as {
      el: HTMLElement | null
      focus: () => void
    }
    expect(baseBtnVm.el).toBe(btn.element)
    baseBtnVm.focus()
    expect(document.activeElement).toBe(btn.element)

    wrapper.unmount()
  })
})
