import { mount } from '@vue/test-utils'
import { describe, it, expect, vi } from 'vitest'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'

const FontAwesomeIconStub = {
  props: ['icon'],
  template: '<i class="fa-stub" :data-icon="Array.isArray(icon) ? icon.join(\' \') : icon" />'
}

const RouterLinkStub = {
  name: 'RouterLink',
  props: ['to'],
  template: '<a class="router-link-stub" :data-to="to"><slot /></a>'
}

describe('BaseIconButton.vue', () => {
  const globalConfig = {
    stubs: {
      FontAwesomeIcon: FontAwesomeIconStub,
      RouterLink: RouterLinkStub
    }
  }

  it('renders square ghost neutral button with required aria-label and type="button"', () => {
    const wrapper = mount(BaseIconButton, {
      global: globalConfig,
      props: {
        icon: 'fa-solid fa-xmark',
        ariaLabel: 'Close modal',
        title: 'Close'
      }
    })

    const btn = wrapper.find('button')
    expect(btn.exists()).toBe(true)
    expect(btn.attributes('type')).toBe('button')
    expect(btn.attributes('aria-label')).toBe('Close modal')
    expect(btn.attributes('title')).toBe('Close')
    expect(btn.classes()).toContain('h-[42px]')
    expect(btn.classes()).toContain('w-[42px]')
    expect(btn.classes()).toContain('bg-transparent')
    expect(btn.find('.fa-stub').attributes('data-icon')).toBe('fa-solid fa-xmark')
  })

  it('supports sizes, pill shape, active toggle state, and notification dot', () => {
    const wrapper = mount(BaseIconButton, {
      global: globalConfig,
      props: {
        icon: 'fa-solid fa-circle-question',
        ariaLabel: 'Open help',
        size: 'sm',
        shape: 'pill',
        active: true,
        dot: true,
        dotTone: 'danger'
      }
    })

    expect(wrapper.attributes('aria-pressed')).toBe('true')
    expect(wrapper.classes()).toContain('h-[34px]')
    expect(wrapper.classes()).toContain('w-[34px]')
    expect(wrapper.classes()).toContain('rounded-full')
    expect(wrapper.classes()).toContain('bg-primary/15')

    const dot = wrapper.find('[data-testid="base-icon-button-dot"]')
    expect(dot.exists()).toBe(true)
    expect(dot.classes()).toContain('bg-danger')
    expect(dot.classes()).toContain('top-1')
  })

  it('replaces icon with spinner and disables button when loading', () => {
    const onClick = vi.fn()
    const wrapper = mount(BaseIconButton, {
      global: globalConfig,
      props: {
        icon: 'fa-solid fa-trash',
        ariaLabel: 'Delete',
        tone: 'danger',
        variant: 'soft',
        loading: true,
        onClick
      }
    })

    expect(wrapper.attributes('disabled')).toBeDefined()
    expect(wrapper.attributes('aria-busy')).toBe('true')
    const spinner = wrapper.find('[data-testid="base-icon-button-spinner"]')
    expect(spinner.exists()).toBe(true)
    expect(spinner.attributes('data-icon')).toBe('fa-solid fa-circle-notch')
    expect(wrapper.findAll('.fa-stub')).toHaveLength(1)
  })

  it('renders custom default slot content when no icon prop is provided', () => {
    const wrapper = mount(BaseIconButton, {
      global: globalConfig,
      props: { ariaLabel: 'Custom action' },
      slots: { default: '<span data-testid="custom-svg">SVG</span>' }
    })

    expect(wrapper.find('[data-testid="custom-svg"]').exists()).toBe(true)
  })

  it('renders polymorphic RouterLink and exposes el/focus()', () => {
    const wrapper = mount(BaseIconButton, {
      global: globalConfig,
      props: {
        icon: 'fa-solid fa-home',
        ariaLabel: 'Home',
        to: '/'
      },
      attachTo: document.body
    })

    expect(wrapper.find('.router-link-stub').exists()).toBe(true)
    const vm = wrapper.vm as unknown as { el: HTMLElement | null; focus: () => void }
    expect(vm.el).toBe(wrapper.find('.router-link-stub').element)
    wrapper.unmount()
  })
})
