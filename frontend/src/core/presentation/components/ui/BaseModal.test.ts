import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import { clearCues, cue } from '@/core/presentation/composables/useCue'

describe('BaseModal.vue', () => {
  beforeEach(() => {
    clearCues()
    setActivePinia(createPinia())
  })

  afterEach(() => {
    clearCues()
  })

  it('menggunakan z-[7000] sebagai zIndexClass default agar dropdown z-[9999] tampil di atas modal', () => {
    const wrapper = mount(BaseModal, {
      props: { show: true, title: 'Uji Modal' }
    })

    const backdrop = wrapper.find('.fixed.inset-0')
    expect(backdrop.exists()).toBe(true)
    expect(backdrop.classes()).toContain('z-[7000]')
  })

  it('mendukung override prop zIndexClass untuk kebutuhan modal bertumpuk', () => {
    const wrapper = mount(BaseModal, {
      props: { show: true, title: 'Modal Nested', zIndexClass: 'z-[8000]' }
    })

    const backdrop = wrapper.find('.fixed.inset-0')
    expect(backdrop.classes()).toContain('z-[8000]')
    expect(backdrop.classes()).not.toContain('z-[7000]')
  })

  it('does not emit close on Escape while a global dialog is open, and closes once dialog settles', async () => {
    const wrapper = mount(BaseModal, {
      props: { show: true, title: 'Nested Guard' }
    })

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
})
