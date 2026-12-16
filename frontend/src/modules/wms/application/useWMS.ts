import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { useDebounceFn, useLocalStorage } from '@vueuse/core'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import { wmsApi } from '@/modules/wms/infrastructure/wms.api'
import { useMasterDataStore, type MasterDataLocation } from '@/modules/master_data/application/masterData.store'
import { useFirebaseSync } from '@/core/presentation/composables/useFirebaseSync'
import { useColumnVisibility } from '@/core/presentation/composables/useColumnVisibility'
import { transformProduct, type TransformedWmsProduct } from '@/modules/wms/application/useWmsTransform'
import { usePagination } from '@/core/presentation/composables/usePagination'
import { useI18n } from '@/core/presentation/composables/useI18n'
import type { WmsFilterParams } from '@/modules/wms/domain/wms.types'

const VALID_STOCK_STATUSES = new Set(['all', 'nonzero', 'positive', 'zero', 'negative'])

export function useWms() {
  const { t } = useI18n()
  const auth = useAuthStore()

  const availableColumns = computed(() => [
    { id: 'sku', label: t('common.label.sku') },
    { id: 'category', label: t('common.label.category') },
    { id: 'weight', label: t('common.label.weight') },
    { id: 'dimension', label: t('wms.table.dimension') },
    { id: 'price', label: t('common.label.price') },
    { id: 'location', label: t('common.label.location') },
    { id: 'stock', label: t('common.label.stock') }
  ])
  const allLocations = ref<MasterDataLocation[]>([])
  const activeView = ref('all')
  const displayedProducts = ref<TransformedWmsProduct[]>([])
  const totalProducts = ref(0)

  const {
    currentPage,
    currentLimit: pageSize,
    meta: paginationMeta,
    changePage: goToPage,
    changePageSize
  } = usePagination({
    totalItems: totalProducts,
    storageKey: 'wmsPageSize',
    initialLimit: 30,
    onPageChange: () => fetchProducts('init')
  })

  const loading = ref(true)
  const isLoadingMore = ref(false)
  const isBackgroundLoading = ref(false)
  const recentlyUpdatedProducts = ref<Set<string | number>>(new Set())
  const silentUpdateCount = ref(0)
  let silentFeedbackTimer: ReturnType<typeof setTimeout> | null = null
  const error = ref<string | null>(null)
  const loader = ref<HTMLElement | null>(null)
  const searchTerm = ref('')
  const searchBy = ref('name')
  const stockStatusFilter = useLocalStorage<string>('wms-stock-status-filter', 'nonzero')
  if (stockStatusFilter.value === 'minus') {
    stockStatusFilter.value = 'negative'
  } else if (!VALID_STOCK_STATUSES.has(stockStatusFilter.value)) {
    stockStatusFilter.value = 'nonzero'
  }
  const slottingStatusFilter = ref<string>('all')
  const productTypeFilter = ref('all')
  const selectedBuilding = ref<{ include: string[]; exclude: string[] }>({ include: [], exclude: [] })
  const selectedFloor = ref<{ include: string[]; exclude: string[] }>({ include: [], exclude: [] })
  const selectedCategory = ref<{ include: string[]; exclude: string[] }>({ include: [], exclude: [] })
  const sortBy = ref('name')
  const sortOrder = ref<'asc' | 'desc'>('asc')
  const viewMode = ref('infinite') // 'infinite' or 'pagination'
  const isAutoRefetching = ref(true)
  const startDate = ref('')
  const endDate = ref('')

  // Firebase Real-time Event Listener for Stock Updates
  useFirebaseSync(['WMS_DASHBOARD'], 'REFRESH_STOCK', () => {
    if (isAutoRefetching.value && currentPage.value === 1) {
      fetchProducts('silent')
    }
  })

  // Column Visibility State via Generic Composable
  const { visibleColumns, toggleColumn } = useColumnVisibility('wms-visible-columns', [
    'sku',
    'weight',
    'price',
    'location',
    'stock'
  ])

  const masterData = useMasterDataStore()

  // Ambil data lokasi sekali saja saat composable digunakan
  onMounted(async () => {
    try {
      allLocations.value = await masterData.getLocations()
    } catch (error) {
      console.error('Failed to fetch locations in useWMS', error)
    }
  })

  let observer: IntersectionObserver | null = null

  function toggleAutoRefetch() {
    isAutoRefetching.value = !isAutoRefetching.value
  }

  async function fetchInitialData() {
    await Promise.all([
      fetchProducts('init'),
      masterData.getLocations().then(data => {
        allLocations.value = data
      })
    ])
  }

  /**
   * Fetch Products dengan 3 Mode:
   * 'init'     -> Loading Penuh (Spinner Besar). Reset data.
   * 'loadMore' -> Loading Bawah. Append data.
   * 'silent'   -> Tidak ada Loading Spinner. Update data in-place (Patch).
   */
  async function fetchProducts(mode: 'init' | 'loadMore' | 'silent' = 'init') {
    if (mode === 'init') loading.value = true
    else if (mode === 'loadMore') isLoadingMore.value = true
    else if (mode === 'silent') isBackgroundLoading.value = true

    error.value = null

    try {
      // OPTIMIZATION: If user selects ALL categories, don't send the filter to avoid URL Too Long errors.
      let finalCategoryInclude: string[] = []
      let finalCategoryExclude: string[] = []
      if (selectedCategory.value.include.length !== masterData.categories.length) {
        finalCategoryInclude = selectedCategory.value.include.map(String)
      }
      if (selectedCategory.value.exclude.length !== masterData.categories.length) {
        finalCategoryExclude = selectedCategory.value.exclude.map(String)
      }

      const params: WmsFilterParams & Record<string, unknown> = {
        page: currentPage.value,
        limit: pageSize.value,
        search: searchTerm.value,
        searchBy: searchBy.value,
        location: activeView.value,
        stockStatus: stockStatusFilter.value,
        slottingStatus: slottingStatusFilter.value,
        is_package: productTypeFilter.value === 'all' ? undefined : productTypeFilter.value === 'package',

        buildingInclude: JSON.stringify(selectedBuilding.value.include),
        buildingExclude: JSON.stringify(selectedBuilding.value.exclude),
        floorInclude: JSON.stringify(selectedFloor.value.include),
        floorExclude: JSON.stringify(selectedFloor.value.exclude),
        categoryInclude: JSON.stringify(finalCategoryInclude),
        categoryExclude: JSON.stringify(finalCategoryExclude),

        sortBy: sortBy.value,
        sortOrder: sortOrder.value,
        startDate: startDate.value,
        endDate: endDate.value
      }

      if (!params.startDate || !params.endDate) {
        delete params.startDate
        delete params.endDate
      }

      if (mode === 'silent') {
        params._t = Date.now()
      }

      const response = await wmsApi.fetchProducts(params)
      const newProducts = response.products || []
      const total = response.total || 0

      const transformed = newProducts.map(p => transformProduct(p, selectedBuilding.value, selectedFloor.value))

      if (!auth.canViewPrices) {
        transformed.forEach(product => delete product.price)
      }

      // --- LOGIKA UPDATE STATE ---
      if (mode === 'init') {
        if (silentFeedbackTimer) {
          clearTimeout(silentFeedbackTimer)
          silentFeedbackTimer = null
        }
        recentlyUpdatedProducts.value = new Set()
        silentUpdateCount.value = 0
        displayedProducts.value = transformed
      } else if (mode === 'loadMore') {
        displayedProducts.value.push(...transformed)
      } else if (mode === 'silent') {
        const incomingMap = new Map(transformed.map(p => [p.id, p]))
        const changedIds: Array<string | number> = []

        displayedProducts.value.forEach(existingProduct => {
          const updatedData = incomingMap.get(existingProduct.id)
          if (updatedData) {
            const isTotalChanged = existingProduct.totalStock !== updatedData.totalStock
            const isGudangChanged = existingProduct.stockGudang !== updatedData.stockGudang
            const isPajanganChanged = existingProduct.stockPajangan !== updatedData.stockPajangan
            const isLTCChanged = existingProduct.stockLTC !== updatedData.stockLTC
            const isLocationCodeChanged = existingProduct.allLocationsCode !== updatedData.allLocationsCode

            if (isTotalChanged || isGudangChanged || isPajanganChanged || isLTCChanged || isLocationCodeChanged) {
              changedIds.push(existingProduct.id)

              if (import.meta.env.DEV) {
                console.debug(
                  `%c[CHANGE] ${existingProduct.name} (SKU: ${existingProduct.sku})`,
                  'color: orange; font-weight: bold'
                )
                if (isTotalChanged)
                  console.debug(`   Total Stock: ${existingProduct.totalStock} -> ${updatedData.totalStock}`)
                if (isGudangChanged)
                  console.debug(`   Gudang: ${existingProduct.stockGudang} -> ${updatedData.stockGudang}`)
                if (isPajanganChanged)
                  console.debug(`   Pajangan: ${existingProduct.stockPajangan} -> ${updatedData.stockPajangan}`)
                if (isLocationCodeChanged)
                  console.debug(`   Loc Codes: ${existingProduct.allLocationsCode} -> ${updatedData.allLocationsCode}`)
              }
            }

            existingProduct.stock_locations = updatedData.stock_locations
            existingProduct.totalStock = updatedData.totalStock
            existingProduct.stockGudang = updatedData.stockGudang
            existingProduct.stockPajangan = updatedData.stockPajangan
            existingProduct.stockLTC = updatedData.stockLTC
            existingProduct.lokasiGudang = updatedData.lokasiGudang
            existingProduct.lokasiPajangan = updatedData.lokasiPajangan
            existingProduct.lokasiLTC = updatedData.lokasiLTC
            existingProduct.allLocationsCode = updatedData.allLocationsCode
            existingProduct.name = updatedData.name
            existingProduct.sku = updatedData.sku
            existingProduct.price = updatedData.price
          }
        })

        if (changedIds.length > 0) {
          if (silentFeedbackTimer) clearTimeout(silentFeedbackTimer)
          const nextUpdated = new Set([...recentlyUpdatedProducts.value, ...changedIds])
          recentlyUpdatedProducts.value = nextUpdated
          silentUpdateCount.value = nextUpdated.size
          silentFeedbackTimer = setTimeout(() => {
            recentlyUpdatedProducts.value = new Set()
            silentUpdateCount.value = 0
            silentFeedbackTimer = null
          }, 3000)
        }
      }

      totalProducts.value = total
    } catch (err) {
      console.error('Error fetching WMS products from API:', err)
      if (mode === 'init') error.value = t('wms.dashboard.product_fetch_error')
    } finally {
      if (mode === 'init') loading.value = false
      isLoadingMore.value = false
      isBackgroundLoading.value = false
    }
  }

  function loadMoreProducts() {
    if (hasMoreData.value && !isLoadingMore.value) {
      currentPage.value++
      fetchProducts('loadMore')
    }
  }

  function resetAndRefetch() {
    currentPage.value = 1
    displayedProducts.value = []
    totalProducts.value = 0
    nextTick(() => {
      fetchProducts('init')
    })
  }

  const handleSearchInput = useDebounceFn((value: string) => {
    searchTerm.value = value
  }, 300)

  function handleSort(column: string) {
    if (sortBy.value === column) {
      sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc'
    } else {
      sortBy.value = column
      sortOrder.value = 'asc'
    }
  }

  const hasMoreData = computed(() => displayedProducts.value.length < totalProducts.value)
  const totalPages = computed(() => paginationMeta.value.totalPages)

  onMounted(() => {
    observer = new IntersectionObserver(
      ([entry]) => {
        if (entry && entry.isIntersecting && !loading.value) {
          loadMoreProducts()
        }
      },
      { threshold: 0.5 }
    )
  })

  onUnmounted(() => {
    if (observer) observer.disconnect()
    if (silentFeedbackTimer) {
      clearTimeout(silentFeedbackTimer)
      silentFeedbackTimer = null
    }
  })

  watch(
    () => auth.isAuthenticated,
    isAuth => {
      if (isAuth) {
        if (displayedProducts.value.length === 0) fetchInitialData()
      }
    },
    { immediate: true }
  )

  watch(loader, newLoader => {
    if (observer && newLoader) observer.observe(newLoader)
  })

  watch(
    [
      searchTerm,
      searchBy,
      activeView,
      stockStatusFilter,
      slottingStatusFilter,
      productTypeFilter,
      selectedBuilding,
      selectedFloor,
      selectedCategory,
      sortBy,
      sortOrder,
      startDate,
      endDate,
      viewMode
    ],
    () => {
      resetAndRefetch()
    }
  )

  const searchPlaceholder = computed(() =>
    t('wms.control.search_placeholder_by', {
      field: searchBy.value === 'name' ? t('common.label.product_name') : t('common.label.sku')
    })
  )

  return {
    activeView,
    displayedProducts,
    loading,
    error,
    loader,
    searchBy,
    stockStatusFilter,
    slottingStatusFilter,
    productTypeFilter,
    searchTerm,
    currentPage,
    totalProducts,
    totalPages,
    pageSize,
    isLoadingMore,
    isBackgroundLoading,
    recentlyUpdatedProducts,
    silentUpdateCount,
    hasMoreData,
    searchPlaceholder,
    selectedBuilding,
    selectedFloor,
    selectedCategory,
    sortBy,
    sortOrder,
    allLocations,
    isAutoRefetching,
    startDate,
    endDate,
    viewMode,
    goToPage,
    changePageSize,
    handleSearchInput,
    handleSort,
    toggleAutoRefetch,
    visibleColumns,
    availableColumns,
    toggleColumn,
    resetAndRefetch,
    fetchProducts
  }
}
