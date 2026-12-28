import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import { resetContextualHelpState, useContextualHelp } from '@/core/presentation/composables/useContextualHelp'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import ContextualHelpBanner from './ContextualHelpBanner.vue'

describe('ContextualHelpBanner', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const localeStore = useLocaleStore()
    localeStore.currentLocale = 'en-US'
    localeStore.dictionary = getBaselineDictionary('en-US')
    resetContextualHelpState(true)
  })

  afterEach(() => {
    resetContextualHelpState(true)
  })

  it('renders slot content with accessible close button and persists dismissal across remounts', async () => {
    const wrapper = mount(ContextualHelpBanner, {
      props: { hintId: 'test.banner.alpha' },
      attrs: { 'data-testid': 'alpha-banner' },
      slots: { default: 'Helpful inline tip' },
      global: { stubs: { 'font-awesome-icon': true } }
    })

    const banner = wrapper.get('[data-testid="alpha-banner"]')
    expect(banner.text()).toContain('Helpful inline tip')

    const closeBtn = banner.get('button[aria-label="Close"]')
    await closeBtn.trigger('click')

    expect(wrapper.find('[data-testid="alpha-banner"]').exists()).toBe(false)
    expect(wrapper.emitted('dismiss')).toEqual([['test.banner.alpha']])
    expect(window.localStorage.getItem('dps_contextual_help_v1')).toContain('test.banner.alpha')

    wrapper.unmount()

    const remounted = mount(ContextualHelpBanner, {
      props: { hintId: 'test.banner.alpha' },
      attrs: { 'data-testid': 'alpha-banner' },
      slots: { default: 'Helpful inline tip' },
      global: { stubs: { 'font-awesome-icon': true } }
    })
    expect(remounted.find('[data-testid="alpha-banner"]').exists()).toBe(false)

    const { restoreDismissedHelp, dismissedHelpCount } = useContextualHelp()
    expect(dismissedHelpCount.value).toBe(1)
    restoreDismissedHelp()
    await remounted.vm.$nextTick()

    expect(remounted.find('[data-testid="alpha-banner"]').exists()).toBe(true)
    remounted.unmount()
  })

  it('supports non-persistent local dismissal without writing to storage', async () => {
    const wrapper = mount(ContextualHelpBanner, {
      props: { hintId: 'test.banner.local', persist: false },
      attrs: { 'data-testid': 'local-banner' },
      slots: { default: 'Session tip' },
      global: { stubs: { 'font-awesome-icon': true } }
    })

    await wrapper.get('button[aria-label="Close"]').trigger('click')
    expect(wrapper.find('[data-testid="local-banner"]').exists()).toBe(false)
    expect(window.localStorage.getItem('dps_contextual_help_v1')).toBeNull()
    wrapper.unmount()
  })
})
