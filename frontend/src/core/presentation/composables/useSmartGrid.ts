import { computed, watch, type MaybeRef, type Ref } from 'vue'
import {
  useTable,
  type ColumnDef,
  type TableFeatures,
  type TableOptionsWithReactiveData
} from '@tanstack/vue-table'
import { useVirtualizer } from '@tanstack/vue-virtual'
import { formatCurrency, formatNumber } from '@/core/utils/formatters'

export interface SmartGridRow {
  id: string | number
}

export interface SmartGridCellEditPayload {
  id: string | number
  field: string
  value: string | number
}

export type SmartGridCellFormatter = (val: unknown) => string

export interface UseSmartGridOptions<
  TData extends SmartGridRow,
  TFeatures extends TableFeatures = TableFeatures
> {
  data: Readonly<Ref<ReadonlyArray<TData>>>
  columns: MaybeRef<ReadonlyArray<ColumnDef<TFeatures, TData, unknown>>>
  parentRef: Readonly<Ref<HTMLElement | null>>
  estimateSize?: number | ((index: number) => number)
  hasNextPage?: Readonly<Ref<boolean | undefined>>
  isFetchingNextPage?: Readonly<Ref<boolean | undefined>>
  onFetchMore?: () => void
  onCellEdit?: (payload: SmartGridCellEditPayload) => void
  tableFeatures?: TFeatures
  cellFormatters?: Record<string, SmartGridCellFormatter>
  formatCellValue?: (val: unknown, colId: string) => string
}

/**
 * Composable to standardize TanStack Table & Virtualizer for Smart Data Grid.
 */
export function useSmartGrid<
  TData extends SmartGridRow,
  TFeatures extends TableFeatures = TableFeatures
>({
  data,
  columns,
  parentRef,
  estimateSize = 64,
  hasNextPage,
  isFetchingNextPage,
  onFetchMore,
  onCellEdit,
  tableFeatures,
  cellFormatters,
  formatCellValue
}: UseSmartGridOptions<TData, TFeatures>) {
  // 1. Setup Table (TanStack Table v9 uses built-in createCoreRowModel by default when coreRowModel is omitted)
  const tableOptions = {
    data,
    columns,
    features: (tableFeatures ?? {}) as TFeatures
  } as TableOptionsWithReactiveData<TFeatures, TData>

  const table = useTable(tableOptions)

  // 2. Setup Virtualizer
  const rowVirtualizer = useVirtualizer(
    computed(() => {
      const rowCount = data.value ? table.getRowModel().rows.length : 0
      return {
        count: rowCount,
        getScrollElement: () => parentRef.value,
        estimateSize: typeof estimateSize === 'function' ? estimateSize : () => estimateSize,
        overscan: 5
      }
    })
  )

  const virtualRows = computed(() => rowVirtualizer.value.getVirtualItems())
  const totalSize = computed(() => rowVirtualizer.value.getTotalSize())

  // Padding for virtual scrolling wrapper
  const paddingTop = computed(() => (virtualRows.value.length > 0 ? virtualRows.value[0]?.start || 0 : 0))
  const paddingBottom = computed(() =>
    virtualRows.value.length > 0 ? totalSize.value - (virtualRows.value[virtualRows.value.length - 1]?.end || 0) : 0
  )

  // 3. Infinite Scroll Watcher
  watch(
    virtualRows,
    newRows => {
      const lastRow = newRows[newRows.length - 1]
      if (lastRow && lastRow.index >= data.value.length - 3 && hasNextPage?.value && !isFetchingNextPage?.value) {
        if (onFetchMore) onFetchMore()
      }
    },
    { deep: true }
  )

  // 4. Cell Editing Handler
  const formatCurrencyOrNumber = (val: unknown, colId: string): string => {
    if (val === null || val === undefined) return '-'
    if (formatCellValue) {
      return formatCellValue(val, colId)
    }
    if (cellFormatters && typeof cellFormatters[colId] === 'function') {
      return cellFormatters[colId](val)
    }
    // Backward-compatible fallback for callers without explicit formatter mappings
    if (colId === 'price') return String(formatCurrency(val as number | string))
    if (colId === 'weight') return String(formatNumber(val as number | string))
    return String(val)
  }

  const handleCellBlur = (
    event: FocusEvent,
    rowOriginal: TData,
    columnId: string,
    metaType?: string
  ): void => {
    const target = event.target instanceof HTMLElement ? event.target : null
    if (!target) return

    const newValue = target.innerText.trim()
    const oldValue = (rowOriginal as Record<string, unknown>)[columnId]

    if (newValue === '') {
      target.innerText = formatCurrencyOrNumber(oldValue, columnId)
      return
    }

    let parsedValue: string | number = newValue
    if (metaType === 'number') {
      parsedValue = Number(newValue.replace(/[^0-9.-]+/g, ''))
      if (Number.isNaN(parsedValue)) {
        target.innerText = formatCurrencyOrNumber(oldValue, columnId)
        return
      }
    }

    if (parsedValue != oldValue && onCellEdit) {
      onCellEdit({ id: rowOriginal.id, field: columnId, value: parsedValue })
    }

    // Always reformat visually after blur (since reactivity might not trigger immediately for dirty state)
    target.innerText = formatCurrencyOrNumber(parsedValue, columnId)
  }

  const handleCellFocus = (event: FocusEvent, value: unknown, metaType?: string): void => {
    const target = event.target instanceof HTMLElement ? event.target : null
    if (!target) return

    if (metaType === 'number' && value !== null && value !== undefined) {
      // Strip formatting for easy editing
      target.innerText = String(value)
    }
  }

  const enforceNumberOnly = (event: KeyboardEvent, metaType?: string): void => {
    if (metaType !== 'number') return
    const allowedKeys = ['Backspace', 'Delete', 'Tab', 'Enter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']
    if (allowedKeys.includes(event.key) || event.ctrlKey || event.metaKey) return
    if (!/^[0-9.]$/.test(event.key)) {
      event.preventDefault()
    }
  }

  return {
    table,
    rowVirtualizer,
    virtualRows,
    totalSize,
    paddingTop,
    paddingBottom,
    handleCellBlur,
    handleCellFocus,
    formatCurrencyOrNumber,
    enforceNumberOnly
  }
}
