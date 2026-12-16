import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import JobHistoryTable, { type JobItem } from './JobHistoryTable.vue'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'

vi.mock('@/core/presentation/composables/useDownload', () => ({
  useDownload: () => ({
    openDownloadUrl: vi.fn()
  })
}))

describe('JobHistoryTable.vue', () => {
  const sampleJobs: JobItem[] = [
    {
      id: 1,
      status: 'COMPLETED',
      created_at: '2026-10-30T10:00:00Z',
      original_filename: 'products_export.xlsx',
      type: 'PRODUCT_MASTER',
      download_url: 'https://cdn.example.com/products_export.xlsx'
    },
    {
      id: 2,
      status: 'PROCESSING',
      created_at: '2026-10-30T10:05:00Z',
      file_path: 'uploads/1788406595673-stock.xlsx',
      type: 'STOCK_REPORT'
    },
    {
      id: 3,
      status: 'FAILED',
      created_at: '2026-10-30T10:10:00Z',
      error_message: 'Invalid column header',
      original_filename: 'broken.xlsx'
    }
  ]

  it('renders empty state when jobs array is empty', () => {
    const wrapper = mount(JobHistoryTable, {
      props: { jobs: [], emptyText: 'Tidak ada riwayat.' },
      global: { stubs: { 'font-awesome-icon': true } }
    })
    expect(wrapper.text()).toContain('Tidak ada riwayat.')
  })

  it('renders jobs in list layout by default with appropriate status badges', () => {
    const wrapper = mount(JobHistoryTable, {
      props: { jobs: sampleJobs, layout: 'list' },
      global: { stubs: { 'font-awesome-icon': true } }
    })

    expect(wrapper.text()).toContain('products_export.xlsx')
    expect(wrapper.text()).toContain('Selesai')
    expect(wrapper.text()).toContain('Memproses')
    expect(wrapper.text()).toContain('Gagal')
    expect(wrapper.text()).toContain('Invalid column header')
  })

  it('renders jobs in table layout correctly', () => {
    const wrapper = mount(JobHistoryTable, {
      props: { jobs: sampleJobs, layout: 'table' },
      global: { stubs: { 'font-awesome-icon': true } }
    })

    expect(wrapper.find('table').exists()).toBe(true)
    expect(wrapper.findAll('tbody tr').length).toBe(3)
  })

  it('emits download event when download button is clicked', async () => {
    const wrapper = mount(JobHistoryTable, {
      props: { jobs: sampleJobs, layout: 'list' },
      global: { stubs: { 'font-awesome-icon': true } }
    })

    const downloadBtn = wrapper.find('button')
    expect(downloadBtn.exists()).toBe(true)
    await downloadBtn.trigger('click')

    expect(wrapper.emitted('download')).toBeTruthy()
    expect(wrapper.emitted('download')![0][0]).toEqual(sampleJobs[0])
  })

  it('formats job timestamps reactively according to user date_format and timezone preferences', async () => {
    const localeStore = useLocaleStore()
    localeStore.currentLocale = 'en-US'
    localeStore.preferences = {
      user_id: 1,
      locale: 'en-US',
      theme: 'light',
      timezone: 'Asia/Jakarta',
      date_format: 'DD/MM/YYYY'
    }

    const wrapper = mount(JobHistoryTable, {
      props: { jobs: [sampleJobs[0]], layout: 'list' },
      global: { stubs: { 'font-awesome-icon': true } }
    })

    // 2026-10-30T10:00:00Z -> 30/10/2026 05:00 PM (UTC+7)
    expect(wrapper.text()).toContain('30/10/2026')

    // Switch preference to YYYY-MM-DD and Asia/Makassar (UTC+8 -> 06:00 PM)
    localeStore.preferences = {
      ...localeStore.preferences,
      timezone: 'Asia/Makassar',
      date_format: 'YYYY-MM-DD'
    }
    await nextTick()

    expect(wrapper.text()).toContain('2026-10-30')
    expect(wrapper.text()).toMatch(/06[:.]00|18[:.]00/)
  })
})

