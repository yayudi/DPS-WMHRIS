import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import JobManager from '@/core/presentation/components/shared/JobManager.vue'
import { useDownloadStore } from '@/core/presentation/stores/downloadStore'
import { useUploadStore } from '@/core/presentation/stores/uploadStore'
import { resetOverlayStack } from '@/core/presentation/composables/useOverlayStack'

vi.mock('@/core/presentation/composables/useFirebaseSync', () => ({
  useFirebaseSync: vi.fn()
}))

vi.mock('@/modules/analytics/infrastructure/analytics.api', () => ({
  analyticsApi: {
    getUserExportJobs: vi.fn().mockResolvedValue([])
  }
}))

vi.mock('@/modules/settings/infrastructure/job.api', () => ({
  jobApi: {
    fetchImportJobs: vi.fn().mockResolvedValue([])
  }
}))

vi.mock('@/core/presentation/composables/useDownload', () => ({
  useDownload: () => ({ openDownloadUrl: vi.fn() })
}))

describe('JobManager.vue', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    resetOverlayStack()
    vi.clearAllMocks()
  })

  afterEach(() => {
    useDownloadStore().reset()
    useUploadStore().reset()
    resetOverlayStack()
  })

  it('renders as an inline header button (not a fixed bottom FAB) and displays pending badge', async () => {
    const wrapper = mount(JobManager, {
      global: {
        stubs: { FontAwesomeIcon: true }
      }
    })

    await flushPromises()

    expect(wrapper.find('.fixed.bottom-6.right-6').exists()).toBe(false)
    expect(wrapper.find('[data-testid="activity-center-popover"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="activity-center-badge"]').exists()).toBe(false)

    useDownloadStore().pendingCount = 2
    useUploadStore().pendingCount = 3
    await flushPromises()

    expect(wrapper.get('[data-testid="activity-center-badge"]').text()).toBe('5')

    useDownloadStore().pendingCount = 100
    await flushPromises()
    expect(wrapper.get('[data-testid="activity-center-badge"]').text()).toBe('99+')
  })

  it('toggles popover on click, closes on outside mousedown, and dismisses on Escape', async () => {
    const wrapper = mount(JobManager, {
      attachTo: document.body,
      global: {
        stubs: { FontAwesomeIcon: true }
      }
    })

    await flushPromises()

    const trigger = wrapper.get('[data-testid="activity-center-button"]')
    expect(trigger.attributes('aria-expanded')).toBe('false')

    await trigger.trigger('click')
    await flushPromises()
    expect(trigger.attributes('aria-expanded')).toBe('true')
    expect(wrapper.find('[data-testid="activity-center-popover"]').exists()).toBe(true)

    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    await flushPromises()
    expect(wrapper.find('[data-testid="activity-center-popover"]').exists()).toBe(false)

    await trigger.trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="activity-center-popover"]').exists()).toBe(true)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    expect(wrapper.find('[data-testid="activity-center-popover"]').exists()).toBe(false)

    wrapper.unmount()
  })

  it('auto-opens and switches to matching tab when expanded externally via store', async () => {
    const wrapper = mount(JobManager, {
      global: {
        stubs: { FontAwesomeIcon: true }
      }
    })

    await flushPromises()

    const uploadStore = useUploadStore()
    uploadStore.isExpanded = true
    await flushPromises()

    expect(wrapper.find('[data-testid="activity-center-popover"]').exists()).toBe(true)
    const tabs = wrapper.findAll('[role="tab"]')
    expect(tabs[0].attributes('aria-selected')).toBe('false')
    expect(tabs[1].attributes('aria-selected')).toBe('true')

    const downloadStore = useDownloadStore()
    downloadStore.isExpanded = true
    await flushPromises()
    expect(tabs[0].attributes('aria-selected')).toBe('true')
  })
})
