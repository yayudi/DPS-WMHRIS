<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'
import BaseSkeleton from '@/core/presentation/components/ui/BaseSkeleton.vue'
import BaseContextMenu, { type ContextMenuOption } from '@/core/presentation/components/ui/BaseContextMenu.vue'
import { productApi } from '@/modules/master_data/infrastructure/product.api'
import { formatNumber, formatCurrency } from '@/core/utils/formatters'
import DetailPopover from '@/core/presentation/components/ui/DetailPopover.vue'
import ContextualHelpTip from '@/core/presentation/components/ui/ContextualHelpTip.vue'
import { resolveProductImageUrl } from '@/modules/media/presentation/composables/useImageUrl'
import ProductThumbnail from '@/core/presentation/components/common/ProductThumbnail.vue'
import { useMobile } from '@/core/presentation/composables/useMobile'
import { useClipboard } from '@/core/presentation/composables/useClipboard'
import { useContextMenu } from '@/core/presentation/composables/useContextMenu'
import { useOverlayLayer } from '@/core/presentation/composables/useOverlayStack'
import { filterLocationsByView } from '@/modules/wms/application/useWmsTransform'
import { useI18n } from '@/core/presentation/composables/useI18n'

interface WmsProductSlot {
  id: number | string
  formatted_coordinate?: string
  is_primary?: boolean | number
}

interface WmsProductLocation {
  location_id: number
  location_code: string
  quantity: number
  building?: string
  floor?: number
  purpose?: string
  slots?: WmsProductSlot[]
}

interface WmsPackageComponent {
  id?: number
  component_product_id?: number
  name: string
  sku?: string
  quantity?: number
  quantity_per_package?: number
  stock_available?: number
  weight?: number
}

export interface WmsProductRow {
  id: number
  name: string
  sku: string
  category_name?: string | null
  weight?: number | null
  length?: number | null
  width?: number | null
  height?: number | null
  price?: number | null
  is_package?: boolean | number
  components?: WmsPackageComponent[]
  stock_locations?: WmsProductLocation[]
  totalStock?: number | null
  stockGudang?: number | null
  stockPajangan?: number | null
  stockLTC?: number | null
  thumbnail_path?: string | null
  image_path?: string | null
}

type PriceUpdateEntry = { status: 'ok'; date: string } | { status: 'empty' | 'error' }

const { t, dt } = useI18n()

const props = withDefaults(
  defineProps<{
    products: WmsProductRow[]
    activeView: string
    sortBy?: string
    sortOrder?: string
    recentlyUpdatedProducts?: Set<number>
    loading?: boolean
    mobileLayout?: string
    visibleColumns: Set<string>
  }>(),
  {
    sortBy: '',
    sortOrder: '',
    recentlyUpdatedProducts: () => new Set<number>(),
    loading: false,
    mobileLayout: 'card'
  }
)

const emit = defineEmits<{
  copy: [text: string, field?: string]
  openAdjust: [product: WmsProductRow]
  openTransfer: [product: WmsProductRow]
  openSlotting: [product: WmsProductRow, locationId?: number | null]
  sort: [column: string]
  openHistory: [product: WmsProductRow]
  openEdit: [product: WmsProductRow]
  delete: [product: WmsProductRow]
  'view-image': [product: WmsProductRow]
  openSticker: [product: WmsProductRow]
}>()

const auth = useAuthStore()
const { isMobile } = useMobile()
const { copyToClipboard } = useClipboard()
const PPN_RATE = 0.11

// --- SINGLETON STATE ---
const activeProduct = ref<WmsProductRow | null>(null)
const localComponents = ref<WmsPackageComponent[]>([])
const isLoadingComponents = ref(false)
const priceUpdatesCache = ref<Record<number, PriceUpdateEntry>>({})
const isFetchingPriceUpdate = ref(false)

// References
const locationTargetRef = ref<HTMLElement | null>(null)
const packageTargetRef = ref<HTMLElement | null>(null)
const priceTargetRef = ref<HTMLElement | null>(null)

// Visibilities
const isLocationTooltipVisible = ref(false)
const isPackageTooltipVisible = ref(false)
const isPriceTooltipVisible = ref(false)

const { contextMenu, openContextMenu, closeContextMenu } = useContextMenu<WmsProductRow>()

const { hasBlockingLayerAbove: isLocationTooltipBlocked } = useOverlayLayer(isLocationTooltipVisible, {
  kind: 'popover',
  onDismiss: () => {
    isLocationTooltipVisible.value = false
  }
})

const { hasBlockingLayerAbove: isPackageTooltipBlocked } = useOverlayLayer(isPackageTooltipVisible, {
  kind: 'popover',
  onDismiss: () => {
    isPackageTooltipVisible.value = false
  }
})

const { hasBlockingLayerAbove: isPriceTooltipBlocked } = useOverlayLayer(isPriceTooltipVisible, {
  kind: 'popover',
  onDismiss: () => {
    isPriceTooltipVisible.value = false
  }
})

// --- HELPERS ---
function handleSort(column: string): void {
  emit('sort', column)
}

function sortIcon(column: string): string {
  if (props.sortBy !== column) return 'fa-solid fa-sort'
  if (props.sortOrder === 'asc') return 'fa-solid fa-sort-up'
  return 'fa-solid fa-sort-down'
}

function getImageUrl(product: WmsProductRow): string | null {
  return resolveProductImageUrl(product)
}

function getVirtualStock(product: WmsProductRow): number {
  if (product.is_package && product.components && product.components.length > 0) {
    const possiblePackages = product.components.map(c => {
      const stockAvail = c.stock_available || 0
      const needed = c.quantity || 1
      return Math.floor(stockAvail / needed)
    })
    return Math.min(...possiblePackages)
  }
  return 0
}

function getCurrentStock(product: WmsProductRow): number {
  let physicalStock: number | null | undefined = 0
  if (props.activeView === 'all') physicalStock = product.totalStock
  else if (props.activeView === 'gudang') physicalStock = product.stockGudang
  else if (props.activeView === 'pajangan') physicalStock = product.stockPajangan
  else if (props.activeView === 'ltc') physicalStock = product.stockLTC

  return physicalStock !== 0 && physicalStock !== null && physicalStock !== undefined
    ? physicalStock
    : getVirtualStock(product)
}

function getDisplayWeight(product: WmsProductRow): number {
  if (product.weight && product.weight > 0) return product.weight
  if (product.is_package && product.components && product.components.length > 0) {
    const hasUnweighedComponent = product.components.some(c => !c.weight || c.weight <= 0)
    if (hasUnweighedComponent) return 0
    return product.components.reduce((sum, c) => sum + (c.weight || 0) * (c.quantity || 1), 0)
  }
  return 0
}

function getVisibleLocations(product: WmsProductRow): WmsProductLocation[] {
  return (filterLocationsByView(product?.stock_locations || [], props.activeView) as WmsProductLocation[]).filter(
    loc => loc.quantity !== 0
  )
}

function hasLocations(product: WmsProductRow): boolean {
  return getVisibleLocations(product).length > 0
}

function closeAllTooltips(): void {
  isLocationTooltipVisible.value = false
  isPackageTooltipVisible.value = false
  isPriceTooltipVisible.value = false
}

// --- TOOLTIP & MENU HANDLERS ---
const locationsForTooltip = computed<WmsProductLocation[]>(() => {
  if (!activeProduct.value) return []
  return getVisibleLocations(activeProduct.value)
})

function toggleLocationTooltip(event: MouseEvent, product: WmsProductRow): void {
  if (!hasLocations(product)) return
  if (activeProduct.value?.id === product.id && isLocationTooltipVisible.value) {
    isLocationTooltipVisible.value = false
    return
  }
  activeProduct.value = product
  locationTargetRef.value = event.currentTarget as HTMLElement | null
  isLocationTooltipVisible.value = true
  isPackageTooltipVisible.value = false
  isPriceTooltipVisible.value = false
  closeContextMenu()
}

function handleOpenSlotting(product: WmsProductRow | null, locationId: number | null = null): void {
  if (!product) return
  isLocationTooltipVisible.value = false
  emit('openSlotting', product, locationId)
}

async function togglePackageTooltip(event: MouseEvent, product: WmsProductRow): Promise<void> {
  if (activeProduct.value?.id === product.id && isPackageTooltipVisible.value) {
    isPackageTooltipVisible.value = false
    return
  }
  activeProduct.value = product
  packageTargetRef.value = event.currentTarget as HTMLElement | null
  isPackageTooltipVisible.value = true
  isLocationTooltipVisible.value = false
  isPriceTooltipVisible.value = false
  closeContextMenu()

  if (product.components && product.components.length > 0) {
    localComponents.value = product.components
  } else {
    isLoadingComponents.value = true
    try {
      const data = (await productApi.fetchProductById(product.id)) as { components?: WmsPackageComponent[] } | null
      localComponents.value = data?.components || []
      product.components = localComponents.value
    } catch {
      localComponents.value = []
    } finally {
      isLoadingComponents.value = false
    }
  }
}

async function showPriceTooltip(event: MouseEvent, product: WmsProductRow): Promise<void> {
  if (contextMenu.value.visible) return
  activeProduct.value = product
  priceTargetRef.value = event.currentTarget as HTMLElement | null
  isPriceTooltipVisible.value = true

  if (priceUpdatesCache.value[product.id] === undefined) {
    isFetchingPriceUpdate.value = true
    try {
      const dateStr = (await productApi.fetchProductLastPriceUpdate(product.id)) as string | null
      if (dateStr) {
        priceUpdatesCache.value[product.id] = { status: 'ok', date: dateStr }
      } else {
        priceUpdatesCache.value[product.id] = { status: 'empty' }
      }
    } catch {
      priceUpdatesCache.value[product.id] = { status: 'error' }
    } finally {
      isFetchingPriceUpdate.value = false
    }
  }
}

async function togglePriceTooltip(event: MouseEvent, product: WmsProductRow): Promise<void> {
  if (activeProduct.value?.id === product.id && isPriceTooltipVisible.value) {
    isPriceTooltipVisible.value = false
    return
  }
  isLocationTooltipVisible.value = false
  isPackageTooltipVisible.value = false
  closeContextMenu()
  await showPriceTooltip(event, product)
}

function formatCachedPriceUpdate(entry?: PriceUpdateEntry): string {
  if (!entry) return ''
  if (entry.status === 'empty') return t('common.empty.no_data')
  if (entry.status === 'error') return t('wms.table.load_failed')
  return dt(entry.date) || '-'
}

function hidePriceTooltip(): void {
  isPriceTooltipVisible.value = false
}

function openRowMenu(event: MouseEvent, product: WmsProductRow, allowToggle = false): void {
  if (allowToggle && contextMenu.value.visible && contextMenu.value.row?.id === product.id) {
    closeContextMenu()
    return
  }
  closeAllTooltips()
  openContextMenu(event, product)
}

const contextMenuOptions = computed<ContextMenuOption[]>(() => {
  if (!contextMenu.value.row) return []

  const options: ContextMenuOption[] = []

  if (auth.hasPermission('stock_adjustment.manage')) {
    options.push({
      label: t('wms.action.adjust_stock'),
      action: 'openAdjust',
      icon: 'fa-solid fa-calculator'
    })
  }

  options.push(
    {
      label: t('wms.action.transfer_stock'),
      action: 'openTransfer',
      icon: 'fa-solid fa-right-left'
    },
    {
      label: t('wms.action.slotting'),
      action: 'openSlotting',
      icon: 'fa-solid fa-boxes-stacked'
    },
    {
      label: t('common.btn.print_sticker'),
      action: 'openSticker',
      icon: 'fa-solid fa-print'
    },
    { divider: true }
  )

  if (auth.hasPermission('product.manage')) {
    options.push({
      label: t('wms.action.edit_product'),
      action: 'openEdit',
      icon: 'fa-solid fa-pencil'
    })
  }

  options.push({
    label: t('wms.action.history'),
    action: 'openHistory',
    icon: 'fa-solid fa-clock-rotate-left'
  })

  if (auth.hasPermission('product.manage')) {
    options.push(
      { divider: true },
      {
        label: t('wms.action.delete_product'),
        action: 'delete',
        icon: 'fa-solid fa-trash',
        danger: true
      }
    )
  }

  return options
})

const contextMenuHeaderThumb = computed<string | undefined>(() => {
  if (!contextMenu.value.row) return undefined
  return getImageUrl(contextMenu.value.row) ?? undefined
})

function handleContextMenuAction(action: string | undefined): void {
  const target = contextMenu.value.row
  if (!target || !action) return

  switch (action) {
    case 'openAdjust':
      emit('openAdjust', target)
      break
    case 'openTransfer':
      emit('openTransfer', target)
      break
    case 'openSlotting':
      handleOpenSlotting(target)
      break
    case 'openSticker':
      emit('openSticker', target)
      break
    case 'openEdit':
      emit('openEdit', target)
      break
    case 'openHistory':
      emit('openHistory', target)
      break
    case 'delete':
      emit('delete', target)
      break
  }
}

function handleClickOutside(event: MouseEvent): void {
  const target = event.target as HTMLElement | null
  if (!target) return
  if (
    isLocationTooltipVisible.value &&
    !isLocationTooltipBlocked() &&
    !target.closest('.location-cell') &&
    !target.closest('.tooltip-teleported')
  ) {
    isLocationTooltipVisible.value = false
  }
  if (
    isPackageTooltipVisible.value &&
    !isPackageTooltipBlocked() &&
    !target.closest('.package-badge-trigger') &&
    !target.closest('.package-tooltip-teleported')
  ) {
    isPackageTooltipVisible.value = false
  }
  if (
    isPriceTooltipVisible.value &&
    !isPriceTooltipBlocked() &&
    !target.closest('.price-info-trigger') &&
    !target.closest('.price-tooltip-teleported')
  ) {
    isPriceTooltipVisible.value = false
  }
}

onMounted(() => {
  document.addEventListener('mousedown', handleClickOutside)
})
onUnmounted(() => {
  document.removeEventListener('mousedown', handleClickOutside)
})
</script>

<template>
  <div class="bg-surface relative table-container h-full">
    <table class="min-w-full md:min-w-[1000px] w-full bg-surface text-sm text-text border-collapse">
      <!-- STATIC HEADER -->
      <thead
        class="hidden md:table-header-group sticky top-0 z-30 bg-surface border-b border-border uppercase text-[11px] font-bold text-muted"
      >
        <tr>
          <th
            class="px-4 py-3 w-16 text-center md:sticky md:left-0 z-10 bg-surface border-b border-border md:shadow-[4px_0_8px_-4px_rgba(0,0,0,0.05)]"
          >
            {{ t('common.label.photo') }}
          </th>
          <th
            class="px-6 py-3 md:sticky md:left-16 md:border-r md:border-border/60 z-10 bg-surface border-b border-border md:shadow-[4px_0_8px_-4px_rgba(0,0,0,0.05)] text-left cursor-pointer hover:text-primary transition-colors min-w-[250px] md:w-[350px]"
            @click="handleSort('name')"
          >
            <div class="flex items-center gap-2">
              {{ t('common.label.product_name') }} <font-awesome-icon :icon="sortIcon('name')" />
            </div>
          </th>
          <th
            v-if="visibleColumns.has('sku')"
            class="px-6 py-3 text-left md:border-r md:border-border/60 border-b border-border cursor-pointer hover:text-primary transition-colors"
            @click="handleSort('sku')"
          >
            <div class="flex items-center gap-2">
              {{ t('common.label.sku') }} <font-awesome-icon :icon="sortIcon('sku')" />
            </div>
          </th>
          <th
            v-if="visibleColumns.has('category')"
            class="px-6 py-3 text-left md:border-r md:border-border/60 border-b border-border cursor-pointer hover:text-primary transition-colors"
            @click="handleSort('category_name')"
          >
            <div class="flex items-center gap-2">
              {{ t('common.label.category') }} <font-awesome-icon :icon="sortIcon('category_name')" />
            </div>
          </th>
          <th
            v-if="visibleColumns.has('weight')"
            class="px-6 py-3 text-right md:border-r md:border-border/60 border-b border-border cursor-pointer hover:text-primary transition-colors"
            @click="handleSort('weight')"
          >
            <div class="flex items-center justify-end gap-2">
              {{ t('common.label.weight') }} <font-awesome-icon :icon="sortIcon('weight')" />
            </div>
          </th>
          <th v-if="visibleColumns.has('dimension')" class="px-6 py-3 text-right md:border-r md:border-border/60 border-b border-border">
            <div class="flex items-center justify-end gap-2">{{ t('wms.table.dimension') }} {{ t('wms.table.dimension_format') }}</div>
          </th>
          <th
            v-if="auth.canViewPrices && visibleColumns.has('price')"
            class="px-6 py-3 text-right md:border-r md:border-border/60 border-b border-border cursor-pointer hover:text-primary transition-colors"
            @click="handleSort('price')"
          >
            <div class="flex items-center justify-end gap-2">
              {{ t('common.label.price') }} <font-awesome-icon :icon="sortIcon('price')" />
            </div>
          </th>
          <th v-if="visibleColumns.has('location')" class="px-6 py-3 text-center md:border-r md:border-border/60 border-b border-border">
            {{ t('wms.table.locations') }}
          </th>
          <th v-if="visibleColumns.has('stock')" class="px-6 py-3 text-center md:border-r md:border-border/60 border-b border-border">
            {{ t('common.label.stock') }}
          </th>
          <th
            class="p-3 md:sticky md:right-0 z-10 bg-surface border-b border-border md:shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.05)] text-center w-[40px]"
          >
            {{ t('common.label.actions') }}
          </th>
        </tr>
      </thead>

      <!-- TABLE BODY -->
      <TransitionGroup
        tag="tbody"
        name="list"
        class="divide-y divide-border/50 relative custom-scrollbar h-auto"
        :class="isMobile ? 'bg-secondary/15 p-2 block' : 'bg-surface'"
      >
        <template v-if="loading">
          <tr v-for="n in 10" :key="`skeleton-${n}`" class="border-b border-border/50 animate-pulse">
            <td v-for="i in 8" :key="i" class="px-6 py-4">
              <BaseSkeleton
                :shape="i === 8 ? 'rect' : 'text'"
                :className="i === 1 ? 'w-8 h-4 mx-auto' : i === 8 ? 'w-12 h-6 mx-auto rounded-md' : 'w-full h-4'"
              />
            </td>
          </tr>
        </template>

        <tr v-else-if="!products.length" key="empty">
          <td :colspan="auth.canViewPrices ? 9 : 8" class="py-12 text-center text-muted">
            <div class="flex flex-col items-center justify-center gap-3">
              <span class="italic">{{ t('common.empty.no_data') }}</span>
              <slot name="empty-action" />
            </div>
          </td>
        </tr>

        <!-- ROW COMPONENT MERGED -->
        <tr
          v-else
          v-for="product in products"
          :key="product.id"
          data-testid="wms-product-row"
          class="group relative transition-colors duration-500 md:table-row mb-2 border md:border-0 border-border rounded-xl md:rounded-none shadow-sm md:shadow-none overflow-hidden cursor-pointer"
          :class="[
            recentlyUpdatedProducts.has(product.id)
              ? 'bg-success/20'
              : 'bg-surface md:bg-surface md:hover:bg-primary/5',
            mobileLayout === 'compact'
              ? 'grid grid-cols-[1fr_auto] gap-x-2 p-2 items-start'
              : 'grid grid-cols-2 gap-x-4 gap-y-2 p-3'
          ]"
          @click="$emit('openEdit', product)"
          @contextmenu.prevent.stop="openRowMenu($event, product)"
        >
          <!-- IMAGE (Sticky Left) -->
          <td
            class="hidden md:table-cell p-0 md:px-3 md:py-2 text-center whitespace-nowrap md:border-b border-border/50 md:sticky md:left-0 z-20 group-hover:bg-gradient-to-r group-hover:from-secondary/15 group-hover:to-secondary/15 transition-colors md:shadow-[4px_0_8px_-4px_rgba(0,0,0,0.05)] bg-surface w-16"
            :class="{ 'bg-gradient-to-r from-success/20 to-success/20': recentlyUpdatedProducts.has(product.id) }"
          >
            <div @click.stop>
              <ProductThumbnail :image-url="getImageUrl(product)" @click="$emit('view-image', product)" />
            </div>
          </td>

          <!-- NAME (Sticky Left next to Image) -->
          <td
            class="md:table-cell flex items-center justify-between p-0 md:px-3 md:py-2 whitespace-nowrap md:border-b border-border/50 md:border-r md:border-r-border/60 md:sticky md:left-16 z-20 group-hover:bg-gradient-to-r group-hover:from-secondary/15 group-hover:to-secondary/15 transition-colors md:shadow-[4px_0_8px_-4px_rgba(0,0,0,0.05)] bg-surface"
            :class="[
              mobileLayout === 'compact' ? 'col-span-1' : 'col-span-2',
              { 'bg-gradient-to-r from-success/20 to-success/20': recentlyUpdatedProducts.has(product.id) }
            ]"
          >
            <div class="flex items-center gap-3 w-full overflow-x-auto custom-scrollbar">
              <!-- Mobile Thumbnail -->
              <div @click.stop v-if="isMobile">
                <ProductThumbnail :image-url="getImageUrl(product)" @click="$emit('view-image', product)" />
              </div>
              <div class="flex flex-col w-full">
                <div class="flex items-center gap-2 w-full">
                  <button
                    type="button"
                    @click.stop="copyToClipboard(product.name, t('common.label.product_name'))"
                    class="font-bold text-text text-left cursor-pointer hover:text-primary transition-colors text-sm md:text-base w-full rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                    :title="product.name"
                  >
                    {{ product.name }}
                  </button>
                  <button
                    v-if="product.is_package"
                    type="button"
                    @click.stop="togglePackageTooltip($event, product)"
                    class="package-badge-trigger shrink-0 inline-block px-1.5 py-0.5 rounded text-[9px] font-bold bg-accent/10 text-accent border border-accent/20 tracking-wide cursor-pointer hover:bg-accent/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                  >
                    {{ t('common.label.package') }}
                  </button>
                </div>
                <!-- SKU Mobile Compact -->
                <span
                  v-if="mobileLayout === 'compact' && visibleColumns.has('sku')"
                  class="md:hidden text-[11px] text-text/50 font-mono mt-0.5 truncate block"
                >
                  {{ product.sku }}
                </span>
              </div>
            </div>
            <!-- Mobile Menu Button (Card Mode Only) -->
            <BaseIconButton
              v-if="mobileLayout === 'card'"
              variant="ghost"
              tone="neutral"
              shape="pill"
              size="sm"
              icon="fa-solid fa-ellipsis-vertical"
              data-testid="wms-product-mobile-menu-btn"
              class="md:hidden action-btn ml-auto shrink-0"
              :title="t('common.table.advanced_options')"
              :aria-label="t('common.table.advanced_options')"
              @click.stop="openRowMenu($event, product, true)"
            />
          </td>

          <!-- SKU -->
          <td
            v-if="visibleColumns.has('sku')"
            class="md:table-cell flex justify-between items-center px-4 py-2 md:px-3 md:py-2 whitespace-nowrap border-b border-border/50 md:border-r md:border-r-border/60"
            :class="{ 'hidden md:flex': mobileLayout === 'compact' }"
          >
            <span class="md:hidden text-[10px] font-bold text-text/50 uppercase tracking-wide">SKU</span>
            <div class="text-left text-xs text-text/70 font-mono">
              <button
                type="button"
                @click.stop="copyToClipboard(product.sku, 'SKU')"
                class="cursor-pointer hover:text-primary bg-secondary/15 px-2 py-1 z-50 rounded border border-border/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              >
                {{ product.sku }}
              </button>
            </div>
          </td>

          <!-- CATEGORY -->
          <td
            v-if="visibleColumns.has('category')"
            class="md:table-cell flex justify-between items-center px-4 py-2 md:px-3 md:py-2 whitespace-nowrap border-b border-border/50 md:border-r md:border-r-border/60"
            :class="{ 'hidden md:flex': mobileLayout === 'compact' }"
          >
            <span class="md:hidden text-[10px] font-bold text-text/50 uppercase tracking-wide">{{
              t('common.label.category')
            }}</span>
            <span class="text-xs text-text/60 font-medium">{{ product.category_name || '-' }}</span>
          </td>

          <!-- WEIGHT -->
          <td
            v-if="visibleColumns.has('weight')"
            class="md:table-cell flex justify-between items-center px-4 py-2 md:px-3 md:py-2 text-right whitespace-nowrap text-xs text-text/70 font-mono border-b border-border/50 md:border-r md:border-r-border/60"
            :class="{ 'hidden md:flex': mobileLayout === 'compact' }"
          >
            <span class="md:hidden text-[10px] font-bold text-text/50 uppercase tracking-wide">{{
              t('common.label.weight')
            }}</span>
            <span>{{ formatNumber(getDisplayWeight(product)) }} gr</span>
          </td>

          <!-- DIMENSION -->
          <td
            v-if="visibleColumns.has('dimension')"
            class="md:table-cell flex justify-between items-center px-4 py-2 md:px-3 md:py-2 text-right whitespace-nowrap text-xs text-text/70 font-mono border-b border-border/50 md:border-r md:border-r-border/60"
            :class="{ 'hidden md:flex': mobileLayout === 'compact' }"
          >
            <span class="md:hidden text-[10px] font-bold text-text/50 uppercase tracking-wide">{{
              t('wms.table.dimension')
            }}</span>
            <span>{{ product.length || 0 }} x {{ product.width || 0 }} x {{ product.height || 0 }} cm</span>
          </td>

          <!-- PRICE -->
          <td
            v-if="auth.canViewPrices && visibleColumns.has('price')"
            class="md:table-cell flex justify-between items-center px-4 py-2 md:px-3 md:py-2 text-right whitespace-nowrap text-sm text-text/70 font-mono border-b border-border/50 md:border-r md:border-r-border/60"
            :class="{ 'hidden md:flex': mobileLayout === 'compact' }"
          >
            <span class="md:hidden text-[10px] font-bold text-text/50 uppercase tracking-wide">{{
              t('common.label.price')
            }}</span>
            <div class="inline-flex items-center justify-end gap-1.5">
              <button
                type="button"
                @click.stop="copyToClipboard(String(product.price ?? ''), t('common.label.price'))"
                @mouseenter="!isMobile && showPriceTooltip($event, product)"
                @mouseleave="!isMobile && hidePriceTooltip()"
                class="cursor-pointer hover:text-primary transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              >
                {{ formatCurrency(product.price) }}
              </button>
              <button
                v-if="isMobile"
                type="button"
                data-testid="wms-price-detail-trigger"
                class="price-info-trigger inline-flex items-center justify-center rounded-full p-0.5 text-text/45 hover:text-primary focus-visible:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 transition-colors cursor-pointer"
                :aria-label="t('wms.table.price_with_vat')"
                @click.stop="togglePriceTooltip($event, product)"
              >
                <font-awesome-icon icon="fa-solid fa-info-circle" class="text-[11px]" aria-hidden="true" />
              </button>
            </div>
          </td>

          <!-- LOCATION -->
          <td
            v-if="visibleColumns.has('location')"
            class="md:table-cell flex justify-between items-center px-4 py-2 md:px-3 md:py-2 text-center whitespace-nowrap location-cell relative border-b border-border/50 md:border-r md:border-r-border/60"
            :class="[
              {
                'cursor-pointer': hasLocations(product)
              },
              { 'hidden md:flex': mobileLayout === 'compact' }
            ]"
            @click.stop="toggleLocationTooltip($event, product)"
          >
            <span class="md:hidden text-[10px] font-bold text-text/50 uppercase tracking-wide">{{
              t('common.label.location')
            }}</span>
            <div
              v-if="getVisibleLocations(product).length > 0"
              class="flex items-center gap-1.5 flex-wrap ml-auto md:mx-auto justify-end md:justify-center max-w-[200px]"
            >
              <span
                v-for="loc in getVisibleLocations(product).slice(0, 2)"
                :key="loc.location_code"
                class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-mono font-medium transition-all border"
                :class="[
                  loc.quantity < 0
                    ? 'bg-accent/10 border-accent/30 text-accent font-bold'
                    : 'bg-secondary/25 hover:bg-primary/10 border-secondary/40 hover:border-primary/40 text-text/90'
                ]"
                :title="
                  t('wms.table.stock_slot_tooltip', {
                    count: loc.quantity,
                    slots: loc.slots?.length
                      ? t('wms.table.slots_count', { n: loc.slots.length })
                      : t('wms.table.no_rack')
                  })
                "
              >
                <span>{{ loc.location_code }}</span>
                <button
                  v-if="!loc.slots || loc.slots.length === 0"
                  type="button"
                  @click.stop="handleOpenSlotting(product, loc.location_id)"
                  class="inline-flex items-center rounded text-warning hover:text-warning/80 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-warning/50"
                  :title="t('wms.table.no_rack_hint')"
                  :aria-label="t('wms.table.no_rack_hint')"
                >
                  <font-awesome-icon icon="fa-solid fa-exclamation-triangle" class="text-[9px]" />
                </button>
              </span>

              <span
                v-if="getVisibleLocations(product).length > 2"
                class="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-secondary/40 text-text/60 border border-secondary/30"
                :title="t('wms.table.other_locations', { count: getVisibleLocations(product).length - 2 })"
              >
                +{{ getVisibleLocations(product).length - 2 }}
              </span>
            </div>
            <span v-else class="text-xs text-text/40 font-mono block ml-auto md:mx-auto">-</span>
          </td>

          <!-- STOCK -->
          <td
            v-if="visibleColumns.has('stock')"
            class="md:table-cell flex flex-col justify-start items-end md:justify-center md:items-center p-0 md:px-3 md:py-2 text-center whitespace-nowrap border-b-0 md:border-b border-border/50 md:border-r md:border-r-border/60"
            :class="mobileLayout === 'compact' ? 'col-span-1' : ''"
          >
            <div class="md:hidden flex flex-col items-end gap-0.5">
              <span v-if="mobileLayout === 'card'" class="text-[10px] font-bold text-text/50 uppercase tracking-wide">{{
                t('wms.table.total_stock')
              }}</span>
              <span
                class="text-sm font-mono font-bold"
                :class="{
                  'text-accent': getCurrentStock(product) < 0,
                  'text-primary': getCurrentStock(product) > 0,
                  'text-text/50': getCurrentStock(product) === 0 || getCurrentStock(product) === null
                }"
              >
                {{ getCurrentStock(product) || 0 }}
                <!-- Virtual Stock Info -->
                <div v-if="product.is_package" class="inline-flex items-center gap-1 text-[10px] text-text/50 font-normal leading-tight">
                  <span>(Virtual: {{ getVirtualStock(product) }})</span>
                  <ContextualHelpTip metric-id="wms_virtual_stock" placement="left" icon-class="text-[11px]" />
                </div>
              </span>
              <!-- Price for Compact Mode -->
              <span
                v-if="mobileLayout === 'compact' && auth.canViewPrices && visibleColumns.has('price')"
                class="text-[10px] font-mono text-text/60"
              >
                {{ formatCurrency(product.price) }}
              </span>
            </div>

            <!-- Desktop View -->
            <span
              class="hidden md:inline text-sm font-mono font-bold"
              :class="{
                'text-accent': getCurrentStock(product) < 0,
                'text-primary': getCurrentStock(product) > 0,
                'text-text/50': getCurrentStock(product) === 0 || getCurrentStock(product) === null
              }"
            >
              {{ getCurrentStock(product) || 0 }}
              <!-- Virtual Stock Info -->
              <span v-if="product.is_package" class="inline-flex items-center gap-1 text-[10px] text-text/50 font-normal ml-1">
                <span>({{ t('wms.table.virtual_stock_badge', { count: getVirtualStock(product) }) }})</span>
                <ContextualHelpTip metric-id="wms_virtual_stock" placement="left" icon-class="text-[11px]" />
              </span>
            </span>
          </td>

          <!-- ACTIONS (Sticky Right) -->
          <td
            class="hidden md:table-cell p-3 w-[80px] text-center md:sticky md:right-0 z-20 bg-surface group-hover:bg-gradient-to-r group-hover:from-secondary/15 group-hover:to-secondary/15 transition-colors shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.05)] border-b border-border/50"
            :class="{ 'bg-gradient-to-r from-success/20 to-success/20': recentlyUpdatedProducts.has(product.id) }"
          >
            <div class="flex justify-center items-center relative">
              <BaseIconButton
                variant="ghost"
                tone="neutral"
                shape="pill"
                size="xs"
                icon="fa-solid fa-ellipsis-vertical"
                data-testid="wms-product-menu-btn"
                class="action-btn"
                :title="t('common.table.advanced_options')"
                :aria-label="t('common.table.advanced_options')"
                @click.stop="openRowMenu($event, product, true)"
              />
            </div>
          </td>
        </tr>
      </TransitionGroup>
    </table>

    <!-- SINGLETON FLOATING ELEMENTS -->
    <!-- Location Popover (Desktop + Mobile) -->
    <DetailPopover
      class="tooltip-teleported"
      :show="isLocationTooltipVisible"
      :reference-el="locationTargetRef"
      :title="t('wms.table.location_rack_detail')"
      interactive
      @close="isLocationTooltipVisible = false"
    >
      <div v-if="locationsForTooltip.length > 0" class="space-y-3 min-w-[260px] max-w-[340px] py-1 text-xs">
        <div
          v-for="loc in locationsForTooltip"
          :key="loc.location_code"
          class="border-b border-secondary/15 pb-2.5 last:border-b-0 last:pb-0"
        >
          <!-- Level 1: Induk Lokasi (Lantai + Qty) -->
          <div class="flex items-center justify-between gap-2 mb-1.5">
            <span class="font-bold text-text flex items-center gap-1.5">
              <font-awesome-icon icon="fa-solid fa-building" class="text-text/40 text-[11px]" />
              <span class="font-mono">{{ loc.location_code }}</span>
            </span>
            <div class="flex items-center gap-1">
              <span class="text-[10px] text-text/50 font-medium">{{ t('common.label.stock') }}:</span>
              <span
                class="font-mono font-bold px-1.5 py-0.5 rounded text-[11px]"
                :class="loc.quantity < 0 ? 'bg-accent/15 text-accent' : 'bg-primary/10 text-primary'"
              >
                {{ loc.quantity }}
              </span>
            </div>
          </div>

          <!-- Level 2: Anak Lokasi (Ruang - Rak - Tingkat) -->
          <div v-if="loc.slots && loc.slots.length > 0" class="pl-3.5 space-y-1">
            <div
              v-for="s in loc.slots"
              :key="s.id"
              class="flex items-center justify-between gap-2 text-[11px] text-text/80 bg-secondary/15 hover:bg-secondary/25 px-2 py-1 rounded transition-colors"
            >
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="text-text/30 font-mono">↳</span>
                <span class="font-mono truncate" :title="s.formatted_coordinate">
                  {{ s.formatted_coordinate }}
                </span>
              </div>
              <span
                v-if="s.is_primary"
                class="shrink-0 text-[9px] font-bold px-1 py-0.5 rounded bg-success/15 text-success-ink border border-success/30"
              >
                {{ t('common.label.primary') }}
              </span>
              <span v-else class="shrink-0 text-[9px] font-semibold px-1 py-0.5 rounded bg-secondary/30 text-text/50">
                {{ t('wms.location.buffer') }}
              </span>
            </div>
            <!-- Quick Link to manage -->
            <button
              type="button"
              @click.stop="handleOpenSlotting(activeProduct, loc.location_id)"
              class="inline-flex items-center gap-1 rounded px-1 py-0.5 text-[10px] text-primary hover:text-primary/80 font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              <font-awesome-icon icon="fa-solid fa-pencil" class="text-[9px]" />
              <span>{{ t('wms.table.manage_rack') }}</span>
            </button>
          </div>

          <!-- Unslotted State -->
          <div v-else class="pl-3.5 pt-0.5 flex flex-col items-start gap-1">
            <span class="text-[11px] text-warning-ink flex items-center gap-1 font-medium">
              <font-awesome-icon icon="fa-solid fa-exclamation-triangle" class="text-[10px]" />
              <span>{{ t('wms.table.no_rack_registered') }}</span>
            </span>
            <BaseButton
              size="xs"
              variant="soft"
              tone="primary"
              icon="fa-solid fa-plus"
              @click.stop="handleOpenSlotting(activeProduct, loc.location_id)"
            >
              {{ t('wms.table.setup_rack_now') }}
            </BaseButton>
          </div>
        </div>
      </div>
      <div v-else class="text-center py-2 text-text/50 italic text-xs">
        {{ t('wms.table.no_active_location') }}
      </div>
    </DetailPopover>

    <!-- Package Components Popover (Desktop + Mobile) -->
    <DetailPopover
      class="package-tooltip-teleported"
      :show="isPackageTooltipVisible"
      :reference-el="packageTargetRef"
      :title="t('wms.product_form.components_title')"
      :loading="isLoadingComponents"
      interactive
      @close="isPackageTooltipVisible = false"
    >
      <div v-if="localComponents && localComponents.length > 0">
        <ul class="space-y-2">
          <li
            v-for="comp in localComponents"
            :key="comp.id || comp.component_product_id"
            class="flex items-start gap-2"
          >
            <div class="font-bold bg-accent/10 text-accent px-1.5 py-0.5 rounded text-[10px] shrink-0 font-mono">
              {{ comp.quantity || comp.quantity_per_package }}x
            </div>
            <div class="flex flex-col min-w-0">
              <button
                type="button"
                @click.stop="copyToClipboard(comp.name, t('common.label.product_name'))"
                class="font-semibold text-text text-left truncate leading-tight hover:text-primary cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              >
                {{ comp.name }}
              </button>
              <span class="text-[10px] text-text/60 font-mono truncate">{{ comp.sku }}</span>
            </div>
          </li>
        </ul>
      </div>
      <div v-else class="text-center py-2 text-text/50 italic">{{ t('wms.table.no_components_data') }}</div>
    </DetailPopover>

    <!-- Price Popover (Desktop Hover + Mobile Tap) -->
    <DetailPopover
      v-if="activeProduct"
      class="price-tooltip-teleported"
      :show="isPriceTooltipVisible"
      :reference-el="priceTargetRef"
      :title="t('wms.table.price_with_vat')"
      :interactive="isMobile"
      @close="hidePriceTooltip"
    >
      <div class="flex justify-between gap-4 min-w-[120px]">
        <span class="text-text/70">{{ t('wms.table.dpp_label') }}</span>
        <span class="font-mono">{{ formatCurrency(activeProduct.price) }}</span>
      </div>
      <div class="flex justify-between gap-4 font-bold text-primary mt-1 pt-1 border-t border-secondary/20">
        <span>{{ t('wms.table.final_vat_label') }}</span>
        <span class="font-mono">{{ formatCurrency((activeProduct.price ?? 0) * (1 + PPN_RATE)) }}</span>
      </div>

      <div class="mt-2 pt-2 border-t border-secondary/20 text-[10px] text-text/50 flex flex-col items-center">
        <span v-if="isFetchingPriceUpdate && !priceUpdatesCache[activeProduct.id]" class="flex items-center gap-1">
          <font-awesome-icon icon="fa-solid fa-spinner" spin /> {{ t('common.status.loading') }}
        </span>
        <span v-else class="text-center">
          {{ t('common.label.updated_at') }}:
          <span class="font-bold">{{ formatCachedPriceUpdate(priceUpdatesCache[activeProduct.id]) }}</span>
        </span>
      </div>
    </DetailPopover>

    <!-- Row Context Menu / Mobile Action Sheet -->
    <BaseContextMenu
      :visible="contextMenu.visible"
      :x="contextMenu.x"
      :y="contextMenu.y"
      :title="contextMenu.row?.name ?? ''"
      :options="contextMenuOptions"
      @close="closeContextMenu"
      @action="handleContextMenuAction"
    >
      <template #header>
        <div v-if="contextMenu.row" data-testid="wms-product-menu-header" class="flex items-center gap-2.5 min-w-0">
          <img
            v-if="contextMenuHeaderThumb"
            :src="contextMenuHeaderThumb"
            :alt="contextMenu.row.name"
            class="w-9 h-9 rounded-md object-cover border border-secondary/20 shrink-0 bg-secondary/10"
          />
          <div
            v-else
            class="w-9 h-9 rounded-md border border-secondary/20 bg-secondary/10 flex items-center justify-center text-text/40 shrink-0"
          >
            <font-awesome-icon icon="fa-solid fa-box" class="text-sm" />
          </div>
          <div class="flex flex-col min-w-0 flex-1">
            <span class="text-xs font-bold text-text truncate">{{ contextMenu.row.name }}</span>
            <span class="text-[10px] text-text/50 font-mono truncate">{{ contextMenu.row.sku }}</span>
          </div>
        </div>
      </template>
    </BaseContextMenu>

    <slot name="footer" />
  </div>
</template>

<style scoped>
/* List Transitions */
.list-enter-active,
.list-leave-active {
  transition: all 0.3s ease;
}

.list-enter-from,
.list-leave-to {
  opacity: 0;
  transform: translateX(-10px);
}

.list-leave-active {
  transition: all 0.3s ease;
}

.animate-scale-in {
  animation: scaleIn 0.1s ease-out forwards;
  transform-origin: top right;
}

@keyframes scaleIn {
  from {
    opacity: 0;
    transform: scale(0.95);
  }

  to {
    opacity: 1;
    transform: scale(1);
  }
}
</style>
