import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import { defineComponent, ref } from 'vue'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import GlobalSidebar from '@/app/layouts/components/GlobalSidebar.vue'
import { useAuthStore } from '@/modules/auth/application/auth.store'

const mockOnHoldCount = ref(0)

vi.mock('@/modules/wms/application/useReplenishment', () => ({
  useReplenishment: () => ({
    onHoldCount: mockOnHoldCount,
    loadOnHoldFulfillments: vi.fn().mockResolvedValue(undefined)
  })
}))

const DummyView = defineComponent({ template: '<div />' })
const DummyWrapper = defineComponent({ template: '<router-view />' })

function createTestRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/wms',
        component: DummyWrapper,
        children: [
          { path: '', name: 'WMS', component: DummyView },
          { path: 'batch-adjustment', name: 'WMSBatchAdjustment', component: DummyView },
          { path: 'replenishment', name: 'WMSReplenishmentQueue', component: DummyView }
        ]
      },
      {
        path: '/media',
        name: 'MediaManagement',
        component: DummyView
      },
      {
        path: '/master-data',
        component: DummyWrapper,
        children: [
          { path: 'products', name: 'ProductManagement', component: DummyView },
          { path: 'packages', name: 'PackageManagement', component: DummyView },
          { path: 'categories', name: 'CategoryManagement', component: DummyView },
          { path: 'locations', name: 'LocationManagement', component: DummyView },
          { path: 'sales-channels', name: 'SalesChannelManagement', component: DummyView },
          { path: 'media', redirect: '/media' }
        ]
      }
    ]
  })
}

describe('GlobalSidebar.vue', () => {
  beforeEach(() => {
    mockOnHoldCount.value = 0
    setActivePinia(createPinia())
    localStorage.clear()
  })

  it('hanya menandai submenu /wms aktif secara exact dan tidak membuat Dashboard aktif di child route WMS', async () => {
    const router = createTestRouter()
    await router.push('/wms/batch-adjustment')
    await router.isReady()

    const wrapper = mount(GlobalSidebar, {
      props: { isCollapsed: false },
      global: {
        plugins: [router],
        stubs: {
          FontAwesomeIcon: true
        }
      }
    })

    await flushPromises()

    const dashboardLink = wrapper.find('a[href="/wms"]')
    const adjustmentLink = wrapper.find('a[href="/wms/batch-adjustment"]')

    expect(dashboardLink.exists()).toBe(true)
    expect(adjustmentLink.exists()).toBe(true)
    expect(dashboardLink.classes()).not.toContain('active')
    expect(adjustmentLink.classes()).toContain('active')

    await router.push('/wms')
    await flushPromises()

    expect(dashboardLink.classes()).toContain('active')
    expect(adjustmentLink.classes()).not.toContain('active')
  })

  it('menerapkan class hover kontras dan group-hover pada ikon menu nonaktif saat isCollapsed true', async () => {
    const router = createTestRouter()
    await router.push('/wms')
    await router.isReady()

    const wrapper = mount(GlobalSidebar, {
      props: { isCollapsed: true },
      global: {
        plugins: [router],
        stubs: {
          FontAwesomeIcon: true
        }
      }
    })

    await flushPromises()

    const navButtons = wrapper.findAll('nav button')
    expect(navButtons.length).toBeGreaterThanOrEqual(2)

    const inactiveButton = navButtons[1]
    expect(inactiveButton.classes()).toContain('group')
    expect(inactiveButton.classes()).toContain('hover:bg-primary/5')
    expect(inactiveButton.classes()).toContain('hover:text-primary')

    const inactiveIcon = inactiveButton.find('font-awesome-icon-stub')
    expect(inactiveIcon.exists()).toBe(true)
    expect(inactiveIcon.classes()).toContain('group-hover:text-primary')
  })

  it('menampilkan badge di sudut kanan atas ikon saat isCollapsed true dan badge > 0', async () => {
    mockOnHoldCount.value = 5
    const router = createTestRouter()
    await router.push('/wms')
    await router.isReady()

    const wrapper = mount(GlobalSidebar, {
      props: { isCollapsed: true },
      global: {
        plugins: [router],
        stubs: {
          FontAwesomeIcon: true
        }
      }
    })

    await flushPromises()

    const collapsedBadge = wrapper.find('[data-testid="collapsed-menu-badge"]')
    expect(collapsedBadge.exists()).toBe(true)
    expect(collapsedBadge.text()).toBe('5')

    mockOnHoldCount.value = 120
    await flushPromises()
    expect(collapsedBadge.text()).toBe('99+')

    mockOnHoldCount.value = 0
    await flushPromises()
    expect(wrapper.find('[data-testid="collapsed-menu-badge"]').exists()).toBe(false)
  })

  it('renders /media as a standalone top-level link right below WMS without exposing Master Data for product_image.view-only users', async () => {
    const auth = useAuthStore()
    auth.setUser({ id: 10, username: 'media_viewer', role_id: 2, permissions: ['product_image.view'] })

    const router = createTestRouter()
    await router.push('/media')
    await router.isReady()

    const wrapper = mount(GlobalSidebar, {
      props: { isCollapsed: false },
      global: {
        plugins: [router],
        stubs: {
          FontAwesomeIcon: true
        }
      }
    })

    await flushPromises()

    const topLevelGroups = wrapper.findAll('nav > div')
    // Index 0 = WMS accordion, Index 1 = Media direct link, Index 2 = HR accordion (no Master Data)
    expect(topLevelGroups.length).toBe(3)

    const mediaLink = topLevelGroups[1].find('a[href="/media"]')
    expect(mediaLink.exists()).toBe(true)
    expect(mediaLink.classes()).toContain('border-primary')
    expect(mediaLink.classes()).toContain('text-primary')
    expect(wrapper.find('a[href="/master-data/media"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Master Data')
  })

  it('filters Master Data submenu items strictly by per-route permissions', async () => {
    const auth = useAuthStore()
    auth.setUser({ id: 11, username: 'loc_admin', role_id: 2, permissions: ['location.manage'] })

    const router = createTestRouter()
    await router.push('/master-data/locations')
    await router.isReady()

    const wrapper = mount(GlobalSidebar, {
      props: { isCollapsed: false },
      global: {
        plugins: [router],
        stubs: {
          FontAwesomeIcon: true
        }
      }
    })

    await flushPromises()

    expect(wrapper.find('a[href="/media"]').exists()).toBe(false)
    expect(wrapper.find('a[href="/master-data/locations"]').exists()).toBe(true)
    expect(wrapper.find('a[href="/master-data/products"]').exists()).toBe(false)
    expect(wrapper.find('a[href="/master-data/packages"]').exists()).toBe(false)
    expect(wrapper.find('a[href="/master-data/categories"]').exists()).toBe(false)
    expect(wrapper.find('a[href="/master-data/sales-channels"]').exists()).toBe(false)
  })
})
