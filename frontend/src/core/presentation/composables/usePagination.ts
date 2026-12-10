import { ref, computed, watch, type Ref } from 'vue'

export interface UsePaginationOptions<T = unknown> {
  totalItems?: Readonly<Ref<number | ReadonlyArray<T>>> | null
  initialPage?: number
  initialLimit?: number
  storageKey?: string | null
  onPageChange?: (() => void | Promise<void>) | null
}

/**
 * Universal composable for pagination logic (Client-side & Server-side).
 */
export function usePagination<T = unknown>({
  totalItems = null,
  initialPage = 1,
  initialLimit = 10,
  storageKey = null,
  onPageChange = null
}: UsePaginationOptions<T> = {}) {
  const currentPage = ref(initialPage)
  const storedLimit = storageKey ? Number.parseInt(localStorage.getItem(storageKey) ?? '', 10) : Number.NaN
  const currentLimit = ref(Number.isNaN(storedLimit) || storedLimit <= 0 ? initialLimit : storedLimit)

  const changePage = (page: number) => {
    currentPage.value = page
    if (onPageChange) void onPageChange()
  }

  const changePageSize = (limit: number) => {
    currentLimit.value = limit
    currentPage.value = 1
    if (storageKey) localStorage.setItem(storageKey, String(limit))
    if (onPageChange) void onPageChange()
  }

  // Client-side slicing
  const paginatedData = computed<T[]>(() => {
    if (!totalItems || !Array.isArray(totalItems.value)) return []
    const start = (currentPage.value - 1) * currentLimit.value
    const end = start + currentLimit.value
    return totalItems.value.slice(start, end)
  })

  const resolveTotalCount = (): number => {
    if (!totalItems) return 0
    const raw = totalItems.value
    if (typeof raw === 'number') return raw || 0
    return Array.isArray(raw) ? raw.length : 0
  }

  const totalPages = computed(() => {
    if (!totalItems) return 1
    return Math.ceil(resolveTotalCount() / currentLimit.value) || 1
  })

  // Watch for out of bounds
  watch(totalPages, (newMax) => {
    if (currentPage.value > newMax) {
      currentPage.value = 1
    }
  })

  // Format matches BasePagination `<BasePagination :pagination="meta" />`
  const meta = computed(() => ({
    page: currentPage.value,
    limit: currentLimit.value,
    total: resolveTotalCount(),
    totalPages: totalPages.value
  }))

  return {
    currentPage,
    currentLimit,
    changePage,
    changePageSize,
    paginatedData,
    meta
  }
}
