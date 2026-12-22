import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick, ref } from 'vue'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { resetOverlayStack } from '@/core/presentation/composables/useOverlayStack'
import ContextualHelpTip from './ContextualHelpTip.vue'

const isMobileMock = ref(false)

vi.mock('@/core/presentation/composables/useMobile', () => ({
  useMobile: () => ({ isMobile: isMobileMock })
}))

describe('ContextualHelpTip.vue', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const localeStore = useLocaleStore()
    localeStore.currentLocale = 'en-US'
    localeStore.dictionary = getBaselineDictionary('en-US')
    isMobileMock.value = false
    document.body.innerHTML = ''
  })

  afterEach(() => {
    resetOverlayStack()
    document.body.innerHTML = ''
  })

  it('opens structured metric popover on tap/click even on mobile and stops click bubbling', async () => {
    isMobileMock.value = true
    const onHeaderClick = vi.fn()

    const wrapper = mount(
      {
        components: { ContextualHelpTip },
        template: `
          <table>
            <thead>
              <tr>
                <th @click="onHeaderClick">
                  Days <ContextualHelpTip metric-id="stock_movement_days_of_inventory" />
                </th>
              </tr>
            </thead>
          </table>
        `,
        setup() {
          return { onHeaderClick }
        }
      },
      {
        attachTo: document.body,
        global: {
          stubs: { 'font-awesome-icon': true }
        }
      }
    )

    const trigger = wrapper.get('button[aria-haspopup="dialog"]')
    await trigger.trigger('click')
    await nextTick()

    expect(onHeaderClick).not.toHaveBeenCalled()
    expect(trigger.attributes('aria-expanded')).toBe('true')

    const dialog = document.body.querySelector('[role="dialog"]')
    expect(dialog).not.toBeNull()
    expect(dialog?.textContent).toContain('Days of Inventory')
    expect(dialog?.textContent).toContain('Current Stock ÷ Avg. Daily Outbound')

    // Escape closes via shared overlay stack
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await nextTick()

    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
    expect(trigger.attributes('aria-expanded')).toBe('false')
    wrapper.unmount()
  })

  it('renders custom title and slot content and dismisses on outside pointerdown', async () => {
    const wrapper = mount(ContextualHelpTip, {
      attachTo: document.body,
      props: { title: 'Custom Metric' },
      slots: { default: 'Short explanation text.' },
      global: { stubs: { 'font-awesome-icon': true } }
    })

    await wrapper.get('button[aria-haspopup="dialog"]').trigger('click')
    await nextTick()

    const dialog = document.body.querySelector('[role="dialog"]')
    expect(dialog?.textContent).toContain('Custom Metric')
    expect(dialog?.textContent).toContain('Short explanation text.')

    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await nextTick()

    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
    wrapper.unmount()
  })
})
