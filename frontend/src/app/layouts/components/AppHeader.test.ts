import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import { defineComponent } from 'vue'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import AppHeader from '@/app/layouts/components/AppHeader.vue'
import { resetContextualHelpState, useContextualHelp } from '@/core/presentation/composables/useContextualHelp'

vi.mock('@/core/presentation/composables/useAppHotkeys', async () => {
  const { ref } = await import('vue')
  return {
    useAppHotkeys: vi.fn(),
    isCheatSheetOpen: ref(false)
  }
})

vi.mock('@/core/presentation/composables/usePwaInstall', async () => {
  const { ref } = await import('vue')
  return {
    usePwaInstall: () => ({
      isInstallable: ref(false),
      installPwa: vi.fn()
    })
  }
})

vi.mock('@/modules/master_data/presentation/components/stickers/StickerGeneratorModal.vue', async () => {
  const { defineComponent } = await import('vue')
  return {
    __esModule: true,
    default: defineComponent({ name: 'StickerGeneratorModalStub', render: () => null })
  }
})

vi.mock('@/modules/wms/presentation/components/shared/SalesSimulationModal.vue', async () => {
  const { defineComponent } = await import('vue')
  return {
    __esModule: true,
    default: defineComponent({ name: 'SalesSimulationModalStub', render: () => null })
  }
})

const DummyView = defineComponent({ template: '<div />' })

describe('AppHeader.vue', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    resetContextualHelpState()
  })

  afterEach(() => {
    resetContextualHelpState()
  })

  it('renders WMS breadcrumb in uppercase instead of Wms for /wms/replenishment', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: DummyView },
        { path: '/wms', component: DummyView },
        { path: '/wms/replenishment', component: DummyView }
      ]
    })
    await router.push('/wms/replenishment')
    await router.isReady()

    const wrapper = mount(AppHeader, {
      global: {
        plugins: [router],
        stubs: {
          FontAwesomeIcon: true,
          ThemeSwitcher: true,
          LanguageSwitcher: true,
          JobManager: true,
          NotificationQuickView: true,
          HotkeyCheatSheet: true,
          ContextualHelpDrawer: true
        }
      }
    })

    await flushPromises()

    const breadcrumbNav = wrapper.get('nav[aria-label]')
    expect(breadcrumbNav.attributes('aria-label')).toBe('Navigasi halaman')
    expect(breadcrumbNav.text()).toContain('WMS')
    expect(breadcrumbNav.text()).toContain('Replenishment')
    expect(breadcrumbNav.text()).not.toContain('Wms')
  })

  it('shows help dot indicator on mapped routes and toggles ContextualHelpDrawer on click', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/wms', name: 'WMS', component: DummyView },
        { path: '/settings/users', name: 'UserManagement', component: DummyView }
      ]
    })
    await router.push('/wms')
    await router.isReady()

    const wrapper = mount(AppHeader, {
      global: {
        plugins: [router],
        stubs: {
          FontAwesomeIcon: true,
          ThemeSwitcher: true,
          LanguageSwitcher: true,
          JobManager: true,
          NotificationQuickView: true,
          HotkeyCheatSheet: true,
          ContextualHelpDrawer: true
        }
      }
    })

    await flushPromises()
    expect(wrapper.find('[data-testid="header-help-dot"]').exists()).toBe(true)

    const { isDrawerOpen } = useContextualHelp()
    expect(isDrawerOpen.value).toBe(false)
    await wrapper.get('[data-testid="header-help-button"]').trigger('click')
    expect(isDrawerOpen.value).toBe(true)

    await router.push('/settings/users')
    await flushPromises()
    expect(wrapper.find('[data-testid="header-help-dot"]').exists()).toBe(false)
  })

  it('closes dropdown and help drawer and emits logout when clicking Sign Out', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/wms', name: 'WMS', component: DummyView }]
    })
    await router.push('/wms')
    await router.isReady()

    const wrapper = mount(AppHeader, {
      global: {
        plugins: [router],
        stubs: {
          FontAwesomeIcon: true,
          ThemeSwitcher: true,
          LanguageSwitcher: true,
          JobManager: true,
          NotificationQuickView: true,
          HotkeyCheatSheet: true,
          ContextualHelpDrawer: true
        }
      }
    })

    await flushPromises()

    const { isDrawerOpen, openDrawer } = useContextualHelp()
    openDrawer()
    expect(isDrawerOpen.value).toBe(true)

    await wrapper.get('[data-testid="header-user-menu-button"]').trigger('click')
    expect(wrapper.find('[data-testid="header-logout-button"]').exists()).toBe(true)

    await wrapper.get('[data-testid="header-logout-button"]').trigger('click')

    expect(wrapper.emitted('logout')).toHaveLength(1)
    expect(wrapper.find('[data-testid="header-logout-button"]').exists()).toBe(false)
    expect(isDrawerOpen.value).toBe(false)
  })

  it('keeps top bar compact and moves LanguageSwitcher and Keyboard Shortcuts into user dropdown', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/wms', name: 'WMS', component: DummyView }]
    })
    await router.push('/wms')
    await router.isReady()

    const wrapper = mount(AppHeader, {
      global: {
        plugins: [router],
        stubs: {
          FontAwesomeIcon: true,
          ThemeSwitcher: true,
          LanguageSwitcher: {
            props: ['variant'],
            template: '<div data-testid="stub-lang" :data-variant="variant" />'
          },
          JobManager: { template: '<div data-testid="stub-jobs" />' },
          NotificationQuickView: { template: '<div data-testid="stub-notif" />' },
          HotkeyCheatSheet: true,
          ContextualHelpDrawer: true
        }
      }
    })

    await flushPromises()

    const actionsHtml = wrapper.get('[data-testid="header-actions"]').html()
    const helpIdx = actionsHtml.indexOf('header-help-button')
    const jobsIdx = actionsHtml.indexOf('stub-jobs')
    const notifIdx = actionsHtml.indexOf('stub-notif')
    const userIdx = actionsHtml.indexOf('header-user-menu-button')

    expect(helpIdx).toBeGreaterThan(-1)
    expect(jobsIdx).toBeGreaterThan(helpIdx)
    expect(notifIdx).toBeGreaterThan(jobsIdx)
    expect(userIdx).toBeGreaterThan(notifIdx)
    // Moved inside closed user dropdown
    expect(wrapper.find('[data-testid="stub-lang"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="header-shortcuts-menuitem"]').exists()).toBe(false)

    await wrapper.get('[data-testid="header-user-menu-button"]').trigger('click')
    const langStub = wrapper.get('[data-testid="stub-lang"]')
    expect(langStub.attributes('data-variant')).toBe('inline')
    expect(wrapper.find('[data-testid="header-shortcuts-menuitem"]').exists()).toBe(true)
  })
})
