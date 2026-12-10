import { ref, watch } from 'vue'

/**
 * Composable to persist table column visibility in localStorage.
 */
export function useColumnVisibility(storageKey: string, defaultColumns: ReadonlyArray<string> = []) {
  const visibleColumns = ref<Set<string>>(new Set(defaultColumns))
  const savedColumns = localStorage.getItem(storageKey)

  if (savedColumns) {
    try {
      const parsed: unknown = JSON.parse(savedColumns)
      if (Array.isArray(parsed)) {
        visibleColumns.value = new Set(parsed.map(String))
      }
    } catch (e) {
      console.error(`Error parsing saved columns for ${storageKey}`, e)
    }
  }

  watch(
    visibleColumns,
    (newVal) => {
      localStorage.setItem(storageKey, JSON.stringify([...newVal]))
    },
    { deep: true }
  )

  const toggleColumn = (columnId: string): void => {
    if (visibleColumns.value.has(columnId)) {
      visibleColumns.value.delete(columnId)
    } else {
      visibleColumns.value.add(columnId)
    }
  }

  return {
    visibleColumns,
    toggleColumn
  }
}
