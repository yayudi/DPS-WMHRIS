import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BaseSwitch from './BaseSwitch.vue'

describe('BaseSwitch.vue', () => {
  it('renders a standalone toggle switch with role="switch" and toggles on click', async () => {
    const wrapper = mount(BaseSwitch, {
      props: {
        modelValue: false,
        ariaLabel: 'Enable notifications',
        size: 'sm',
        tone: 'success'
      }
    })

    const btn = wrapper.get('button[role="switch"]')
    expect(btn.attributes('type')).toBe('button')
    expect(btn.attributes('aria-checked')).toBe('false')
    expect(btn.attributes('aria-label')).toBe('Enable notifications')
    expect(btn.classes()).toContain('h-5')
    expect(btn.classes()).toContain('w-9')
    expect(btn.classes()).toContain('bg-secondary')

    await btn.trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([[true]])

    await wrapper.setProps({ modelValue: true })
    expect(btn.attributes('aria-checked')).toBe('true')
    expect(btn.classes()).toContain('bg-success')
  })

  it('associates an adjacent label via id/for and blocks emission when disabled', async () => {
    const wrapper = mount(BaseSwitch, {
      props: {
        modelValue: true,
        label: 'Include PPN'
      }
    })

    const btn = wrapper.get('button[role="switch"]')
    const label = wrapper.get('label')
    expect(label.text()).toBe('Include PPN')
    expect(label.attributes('for')).toBe(btn.attributes('id'))

    await wrapper.setProps({ disabled: true })
    await btn.trigger('click')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('renders the labeled pill variant when leftLabel/rightLabel are supplied', async () => {
    const wrapper = mount(BaseSwitch, {
      props: {
        modelValue: false,
        leftLabel: 'Active',
        rightLabel: 'Archived'
      }
    })

    const btn = wrapper.get('button[role="switch"]')
    expect(btn.attributes('type')).toBe('button')
    expect(btn.attributes('aria-checked')).toBe('false')
    expect(btn.attributes('aria-label')).toBe('Active')
    expect(btn.classes()).toContain('bg-primary')

    await btn.trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([[true]])

    await wrapper.setProps({ modelValue: true })
    expect(btn.attributes('aria-label')).toBe('Archived')
    expect(btn.classes()).toContain('bg-danger')
  })
})
