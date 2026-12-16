import { describe, it, expect, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import guideDataId from '../content/guide/guideData.id'
import guideDataEn from '../content/guide/guideData.en'
import GuideView from './GuideView.vue'

function setTestLocale(locale: 'id-ID' | 'en-US'): void {
  const localeStore = useLocaleStore()
  localeStore.currentLocale = locale
  localeStore.dictionary = getBaselineDictionary(locale)
}

describe('GuideView Localization & Content Parity', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('maintains 1-for-1 structural parity between guideData.id and guideData.en', () => {
    expect(guideDataEn.pwaSteps.map(s => s.step)).toEqual(guideDataId.pwaSteps.map(s => s.step))

    expect(guideDataEn.hotkeyGroups.length).toBe(guideDataId.hotkeyGroups.length)
    guideDataId.hotkeyGroups.forEach((idGroup, idx) => {
      const enGroup = guideDataEn.hotkeyGroups[idx]
      expect(enGroup.items.map(item => item.keys)).toEqual(idGroup.items.map(item => item.keys))
    })

    expect(guideDataEn.faqCategories.length).toBe(guideDataId.faqCategories.length)
    guideDataId.faqCategories.forEach((idCat, idx) => {
      const enCat = guideDataEn.faqCategories[idx]
      expect(enCat.icon).toBe(idCat.icon)
      expect(enCat.items.length).toBe(idCat.items.length)
    })
  })

  it('renders Indonesian chrome, articles, and FAQ by default and switches cleanly to English', async () => {
    setTestLocale('id-ID')

    const wrapper = mount(GuideView, {
      global: {
        stubs: {
          'font-awesome-icon': true
        }
      }
    })

    await flushPromises()
    await vi.dynamicImportSettled()
    await flushPromises()

    expect(wrapper.text()).toContain('Fitur & Panduan')
    expect(wrapper.text()).toContain('Cara Instalasi Aplikasi (PWA)')
    expect(wrapper.text()).toContain('Buka Menu Dropdown')
    expect(wrapper.text()).toContain('Akun & Akses')
    expect(wrapper.text()).toContain('Saya lupa password, bagaimana cara reset?')

    setTestLocale('en-US')
    await flushPromises()
    await vi.dynamicImportSettled()
    await flushPromises()

    expect(wrapper.text()).toContain('Features & Guide')
    expect(wrapper.text()).toContain('App Installation (PWA)')
    expect(wrapper.text()).toContain('Open Profile Menu')
    expect(wrapper.text()).toContain('Account & Access')
    expect(wrapper.text()).toContain('I forgot my password. How do I reset it?')
    expect(wrapper.text()).not.toContain('Cara Instalasi Aplikasi (PWA)')
  })

  it('filters permission-gated sidebar topics reactively', async () => {
    setTestLocale('en-US')

    const authStore = useAuthStore()
    const hasPermissionSpy = vi.spyOn(authStore, 'hasPermission').mockReturnValue(false)

    const wrapper = mount(GuideView, {
      global: {
        stubs: {
          'font-awesome-icon': true
        }
      }
    })

    await flushPromises()
    await vi.dynamicImportSettled()
    await flushPromises()

    expect(wrapper.text()).toContain('PWA Installation')
    expect(wrapper.text()).toContain('Attendance Guide')
    expect(wrapper.text()).not.toContain('WMS Operations')
    expect(wrapper.text()).not.toContain('Stock Movement')
    expect(wrapper.text()).not.toContain('Products & Media')
    expect(wrapper.text()).not.toContain('Shift Management')

    hasPermissionSpy.mockImplementation(perm =>
      ['stock_batch.move', 'stock_adjustment.manage', 'product.manage', 'user.manage'].includes(perm)
    )

    const privilegedWrapper = mount(GuideView, {
      global: {
        stubs: {
          'font-awesome-icon': true
        }
      }
    })

    await flushPromises()
    await vi.dynamicImportSettled()
    await flushPromises()

    expect(privilegedWrapper.text()).toContain('WMS Operations')
    expect(privilegedWrapper.text()).toContain('Stock Movement')
    expect(privilegedWrapper.text()).toContain('Sticker & Barcode Printing')
    expect(privilegedWrapper.text()).toContain('Shift Management')
  })
})
