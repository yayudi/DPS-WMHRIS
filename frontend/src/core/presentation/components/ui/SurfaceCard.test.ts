import { mount } from '@vue/test-utils'
import { describe, it, expect } from 'vitest'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'
import BasePagination from '@/core/presentation/components/ui/BasePagination.vue'

describe('SurfaceCard.vue', () => {
  it('renders elevated default card with surface background, border, md padding, and visible overflow', () => {
    const wrapper = mount(SurfaceCard, {
      slots: { default: 'Body' }
    })

    const cls = wrapper.classes()
    expect(cls).toContain('bg-surface')
    expect(cls).toContain('border')
    expect(cls).toContain('border-border')
    expect(cls).toContain('rounded-xl')
    expect(cls).toContain('shadow-sm')
    expect(cls).toContain('p-4')
    expect(cls).not.toContain('overflow-hidden')
    expect(wrapper.text()).toBe('Body')
  })

  it('renders table variant with structured header, toolbar, scrollable body, and docked footer bands', () => {
    const wrapper = mount(SurfaceCard, {
      props: { variant: 'table', fillHeight: true, scrollable: true, toolbarClass: 'z-20' },
      slots: {
        header: '<h2>Title</h2>',
        toolbar: '<div class="toolbar">Filters</div>',
        default: '<table><tbody><tr><td>Row</td></tr></tbody></table>',
        footer: '<div class="footer">Pagination</div>'
      }
    })

    const cls = wrapper.classes()
    expect(cls).toContain('bg-surface')
    expect(cls).toContain('overflow-hidden')
    expect(cls).toContain('flex-1')
    expect(cls).toContain('min-h-0')

    const children = wrapper.element.children
    expect(children).toHaveLength(4)
    expect(children[0].className).toContain('border-b')
    expect(children[1].className).toContain('bg-secondary/15')
    expect(children[1].className).toContain('z-20')
    expect(children[2].className).toContain('overflow-auto')
    expect(children[3].className).toContain('border-t')
  })

  it('renders recessed variant and respects semantic element tag override', () => {
    const wrapper = mount(SurfaceCard, {
      props: { variant: 'recessed', as: 'section', padding: 'sm' },
      slots: { default: 'Nested' }
    })

    expect(wrapper.element.tagName).toBe('SECTION')
    expect(wrapper.classes()).toContain('bg-secondary/15')
    expect(wrapper.classes()).toContain('border-border/70')
    expect(wrapper.classes()).toContain('rounded-lg')
    expect(wrapper.classes()).toContain('p-3')
  })
})

describe('BasePagination.vue docking and empty range', () => {
  const stubs = {
    BaseSelect: { template: '<div class="select-stub" />' },
    BaseIconButton: { template: '<button class="icon-btn-stub" />' }
  }

  it('uses standalone surface card chrome by default and flush band chrome when docked', () => {
    const standalone = mount(BasePagination, {
      props: { pagination: { page: 1, limit: 10, total: 25, totalPages: 3 } },
      global: { stubs }
    })
    expect(standalone.classes()).toContain('bg-surface')
    expect(standalone.classes()).toContain('border')
    expect(standalone.classes()).toContain('rounded-xl')

    const docked = mount(BasePagination, {
      props: { pagination: { page: 1, limit: 10, total: 25, totalPages: 3 }, docked: true },
      global: { stubs }
    })
    expect(docked.classes()).toContain('bg-secondary/15')
    expect(docked.classes()).toContain('rounded-none')
    expect(docked.classes()).not.toContain('border')
    expect(docked.classes()).not.toContain('shadow-sm')
  })

  it('displays 0 - 0 instead of 1 - 0 when total is 0', () => {
    const wrapper = mount(BasePagination, {
      props: { pagination: { page: 1, limit: 10, total: 0, totalPages: 0 }, docked: true },
      global: { stubs }
    })
    expect(wrapper.text()).toContain('0 - 0')
    expect(wrapper.text()).not.toContain('1 - 0')
  })
})
