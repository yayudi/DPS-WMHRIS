import { mount } from '@vue/test-utils'
import { describe, it, expect } from 'vitest'
import PageContainer from '@/core/presentation/components/ui/PageContainer.vue'
import {
  PAGE_CONTAINER_MAX_WIDTHS,
  PAGE_CONTAINER_MODES,
  resolvePageContainerClasses
} from '@/core/presentation/components/ui/surfaceStyles'

describe('PageContainer.vue', () => {
  it('defaults to full-width scroll mode without outer padding, bg-background, or viewport lock heights', () => {
    const wrapper = mount(PageContainer, {
      slots: { default: '<p>Content</p>' }
    })

    const cls = wrapper.classes()
    expect(cls).toContain('w-full')
    expect(cls).toContain('flex')
    expect(cls).toContain('flex-col')
    expect(cls).toContain('gap-4')
    expect(cls).toContain('animate-fade-in')
    expect(cls).not.toContain('p-6')
    expect(cls).not.toContain('px-6')
    expect(cls).not.toContain('bg-background')
    expect(cls).not.toContain('min-h-screen')
    expect(cls).not.toContain('h-screen')
    expect(wrapper.text()).toBe('Content')
  })

  it('applies bounded flex height for viewport mode and centers constrained maxWidth values', () => {
    const wrapper = mount(PageContainer, {
      props: { mode: 'viewport', maxWidth: '4xl', animate: false }
    })

    const cls = wrapper.classes()
    expect(cls).toContain('flex-1')
    expect(cls).toContain('min-h-0')
    expect(cls).toContain('overflow-hidden')
    expect(cls).toContain('max-w-4xl')
    expect(cls).toContain('mx-auto')
    expect(cls).not.toContain('animate-fade-in')
  })

  it('never emits outer page gutters or background overrides across all mode and maxWidth combinations', () => {
    for (const mode of PAGE_CONTAINER_MODES) {
      for (const maxWidth of PAGE_CONTAINER_MAX_WIDTHS) {
        const joined = resolvePageContainerClasses({ mode, maxWidth, animate: true }).join(' ')
        expect(joined).not.toMatch(/\bp-6\b|\bpx-6\b|\bbg-background\b|\bmin-h-screen\b|\bh-screen\b/)
      }
    }
  })
})
