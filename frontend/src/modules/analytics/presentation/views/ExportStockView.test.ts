import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { useDownloadStore } from '@/core/presentation/stores/downloadStore'
import { useMasterDataStore } from '@/modules/master_data/application/masterData.store'
import ExportStockView from './ExportStockView.vue'

describe('ExportStockView.vue contextual help', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const localeStore = useLocaleStore()
    localeStore.currentLocale = 'en-US'
    localeStore.dictionary = getBaselineDictionary('en-US')
  })

  it('renders inline async hint, ContextualHelpTip trigger, and visible status pills without hover-only titles', async () => {
    const masterData = useMasterDataStore()
    vi.spyOn(masterData, 'getReportFilters').mockResolvedValue({
      allBuildings: ['A12'],
      purposes: ['WAREHOUSE'],
      buildingsByPurpose: { WAREHOUSE: ['A12'] }
    })

    const downloadStore = useDownloadStore()
    vi.spyOn(downloadStore, 'fetchJobs').mockResolvedValue(undefined)
    downloadStore.jobs = [
      {
        id: 1,
        job_type: 'STOCK_REPORT',
        status: 'COMPLETED',
        file_path: 'exports/stock_report.xlsx',
        download_url: '/download/1',
        created_at: '2026-04-02T08:00:00Z'
      },
      {
        id: 2,
        job_type: 'STOCK_REPORT',
        status: 'FAILED',
        file_path: 'exports/failed.xlsx',
        error_message: 'Timeout reached',
        created_at: '2026-04-02T09:00:00Z'
      }
    ] as typeof downloadStore.jobs

    const wrapper = mount(ExportStockView, {
      global: {
        stubs: {
          Teleport: true,
          'font-awesome-icon': true,
          SearchInput: true,
          TriStateSelect: true,
          SegmentedControl: true,
          BaseSkeleton: true
        }
      }
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="export-stock-async-hint"]').exists()).toBe(true)
    expect(wrapper.find('button[aria-haspopup="dialog"]').exists()).toBe(true)
    expect(wrapper.findAll('span[title]').length).toBe(0)
    expect(wrapper.text()).toContain('Completed')
    expect(wrapper.text()).toContain('Timeout reached')
  })
})
