import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import SalesSimulationModal from './SalesSimulationModal.vue'

describe('SalesSimulationModal.vue contextual help', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const localeStore = useLocaleStore()
    localeStore.currentLocale = 'en-US'
    localeStore.dictionary = getBaselineDictionary('en-US')
  })

  it('renders inline formula hint and pricing help tip beside the PPN toggle', () => {
    const wrapper = mount(SalesSimulationModal, {
      props: { show: true },
      global: {
        stubs: {
          Teleport: true,
          'font-awesome-icon': true,
          BaseSelect: true
        }
      }
    })

    expect(wrapper.find('[data-testid="sales-simulation-hint"]').exists()).toBe(true)
    expect(wrapper.find('button[aria-haspopup="dialog"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('11% PPN')
  })
})
