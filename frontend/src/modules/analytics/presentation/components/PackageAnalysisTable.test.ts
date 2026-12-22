import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import PackageAnalysisTable from '@/modules/analytics/presentation/components/PackageAnalysisTable.vue'

// --- Mocking ---
vi.mock('@/modules/analytics/infrastructure/analytics.api', () => ({
  analyticsApi: {
    fetchPackageAnalysis: vi.fn().mockResolvedValue([
      {
        id: 1,
        packageSku: 'PKG-001',
        packageName: 'Paket Spesial A',
        packageCategoryName: 'Kategori Paket',
        componentSku: 'CMP-001',
        componentName: 'Komponen 1',
        componentCategoryName: 'Kategori Komp',
        quantityPerPackage: 2,
        costPerComponent: 10000,
        subTotalCost: 20000,
        stockStatus: 'SAFE'
      }
    ])
  }
}))

vi.mock('@/core/presentation/composables/useToast', () => ({
  useToast: () => ({ toast: vi.fn() })
}))

// Mock ResizeObserver for charts/tables that might need it
globalThis.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe('PackageAnalysisTable.vue', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  const mountComponent = () => {
    return mount(PackageAnalysisTable, {
      global: {
        plugins: [
          createTestingPinia({
            createSpy: vi.fn,
            initialState: {
              masterData: {
                categories: [
                  { id: 1, name: 'Kategori Komp' }
                ]
              }
            }
          })
        ],
        stubs: {
          'font-awesome-icon': true,
          FilterBar: true,
          BasePagination: true,
          RouterLink: true
        }
      }
    })
  }

  it('renders table headers correctly', async () => {
    const wrapper = mountComponent()
    await flushPromises()
    const headers = wrapper.findAll('th')
    const headerTexts = headers.map(h => h.text())
    
    expect(headerTexts).toContain('SKU Komponen')
    expect(headerTexts).toContain('Nama Komponen')
    expect(headerTexts).toContain('Stok Saat Ini')
    expect(headerTexts).toContain('Total Kebutuhan')
    expect(headerTexts).toContain('Defisit')
    expect(headerTexts).toContain('Status')
  })

  it('calls fetchPackageAnalysis API on mount', async () => {
    const { analyticsApi } = await import('@/modules/analytics/infrastructure/analytics.api')
    mountComponent() // mount the component
    
    // API is called inside usePagination's fetchPaginatedData, which is triggered after setup
    // wait for next tick or promises
    await new Promise(resolve => setTimeout(resolve, 0))
    
    expect(analyticsApi.fetchPackageAnalysis).toHaveBeenCalled()
  })

  it('replaces th[title] attributes with ContextualHelpTip triggers and renders summary insight', async () => {
    const { analyticsApi } = await import('@/modules/analytics/infrastructure/analytics.api')
    vi.mocked(analyticsApi.fetchPackageAnalysis).mockResolvedValueOnce([
      {
        component_product_id: 1,
        sku: 'CMP-001',
        name: 'Komponen 1',
        current_stock: 5,
        total_needed: 15,
        deficit: 10,
        status: 'DEFICIT',
        packages: []
      }
    ] as unknown as Awaited<ReturnType<typeof analyticsApi.fetchPackageAnalysis>>)

    const wrapper = mountComponent()
    await flushPromises()

    for (const th of wrapper.findAll('thead th')) {
      expect(th.attributes('title')).toBeUndefined()
    }
    expect(wrapper.findAll('thead th button[aria-haspopup="dialog"]')).toHaveLength(3)
    expect(wrapper.find('[data-testid="package-status-insight"]').exists()).toBe(true)
  })
})
