<script setup>
import { computed, ref, onMounted, onUnmounted } from 'vue'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import BaseSkeleton from '@/core/presentation/components/ui/BaseSkeleton.vue'
import { productApi } from '@/modules/master_data/infrastructure/product.api'
import { formatNumber, formatCurrency } from '@/core/utils/formatters'
import FloatingTooltip from '@/core/presentation/components/ui/FloatingTooltip.vue'
import { useFloating, offset, flip, shift, autoUpdate } from '@floating-ui/vue'
import { resolveProductImageUrl } from '@/modules/master_data/presentation/composables/useImageUrl'
import ProductThumbnail from '@/core/presentation/components/common/ProductThumbnail.vue'
import { useMobile } from '@/core/presentation/composables/useMobile'
import { useClipboard } from '@/core/presentation/composables/useClipboard'
import { filterLocationsByView } from '@/modules/wms/application/useWmsTransform'
import { useI18n } from '@/core/presentation/composables/useI18n'

const { t, dt } = useI18n()

const props = defineProps({
  products: { type: Array, required: true },
  activeView: { type: String, required: true },
  sortBy: String,
  sortOrder: String,
  recentlyUpdatedProducts: {
    type: Set,
    required: false,
    default: () => new Set()
  },
  loading: { type: Boolean, default: false },
  mobileLayout: { type: String, default: 'card' },
  visibleColumns: { type: Object, required: true }
})

const emit = defineEmits([
  'copy',
  'openAdjust',
  'openTransfer',
  'openSlotting',
  'sort',
  'openHistory',
  'openEdit',
  'delete',
  'view-image',
  'openSticker'
])

const auth = useAuthStore()
const { isMobile } = useMobile()
const { copyToClipboard } = useClipboard()
const PPN_RATE = 0.11

// --- SINGLETON STATE ---
const activeProduct = ref(null)
const localComponents = ref([])
const isLoadingComponents = ref(false)
const priceUpdatesCache = ref({})
const isFetchingPriceUpdate = ref(false)

// References
const locationTargetRef = ref(null)
const packageTargetRef = ref(null)
const priceTargetRef = ref(null)
const menuTargetRef = ref(null)

// Visibilities
const isLocationTooltipVisible = ref(false)
const isPackageTooltipVisible = ref(false)
const isPriceTooltipVisible = ref(false)
const isMenuVisible = ref(false)

const menuFloating = ref(null)
const { floatingStyles: menuFloatingStyles } = useFloating(menuTargetRef, menuFloating, {
  placement: 'bottom-end',
  strategy: 'fixed',
  middleware: [offset(4), flip(), shift({ padding: 8 })],
  whileElementsMounted: autoUpdate
})

// --- HELPERS ---
function handleSort(column) {
  emit('sort', column)
}

function sortIcon(column) {
  if (props.sortBy !== column) return 'fa-solid fa-sort'
  if (props.sortOrder === 'asc') return 'fa-solid fa-sort-up'
  return 'fa-solid fa-sort-down'
}

function getImageUrl(product) {
  return resolveProductImageUrl(product)
}

function getVirtualStock(product) {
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

function getCurrentStock(product) {
  let physicalStock = 0
  if (props.activeView === 'all') physicalStock = product.totalStock
  else if (props.activeView === 'gudang') physicalStock = product.stockGudang
  else if (props.activeView === 'pajangan') physicalStock = product.stockPajangan
  else if (props.activeView === 'ltc') physicalStock = product.stockLTC

  return physicalStock !== 0 && physicalStock !== null ? physicalStock : getVirtualStock(product)
}

function getDisplayWeight(product) {
  if (product.weight && product.weight > 0) return product.weight
  if (product.is_package && product.components && product.components.length > 0) {
    const hasUnweighedComponent = product.components.some(c => !c.weight || c.weight <= 0)
    if (hasUnweighedComponent) return 0
    return product.components.reduce((sum, c) => sum + (c.weight || 0) * (c.quantity || 1), 0)
  }
  return 0
}

function getVisibleLocations(product) {
  return filterLocationsByView(product?.stock_locations || [], props.activeView).filter(loc => loc.quantity !== 0)
}

function hasLocations(product) {
  return getVisibleLocations(product).length > 0
}

// --- TOOLTIP & MENU HANDLERS ---
const locationsForTooltip = computed(() => {
  if (!activeProduct.value) return []
  return getVisibleLocations(activeProduct.value)
})

function toggleLocationTooltip(event, product) {
  if (!hasLocations(product)) return
  if (activeProduct.value?.id === product.id && isLocationTooltipVisible.value) {
    isLocationTooltipVisible.value = false
    return
  }
  activeProduct.value = product
  locationTargetRef.value = event.currentTarget
  isLocationTooltipVisible.value = true
  isPackageTooltipVisible.value = false
  isMenuVisible.value = false
}

function handleOpenSlotting(product, locationId = null) {
  isLocationTooltipVisible.value = false
  emit('openSlotting', product, locationId)
}

async function togglePackageTooltip(event, product) {
  if (activeProduct.value?.id === product.id && isPackageTooltipVisible.value) {
    isPackageTooltipVisible.value = false
    return
  }
  activeProduct.value = product
  packageTargetRef.value = event.currentTarget
  isPackageTooltipVisible.value = true
  isLocationTooltipVisible.value = false
  isMenuVisible.value = false

  if (product.components && product.components.length > 0) {
    localComponents.value = product.components
  } else {
    isLoadingComponents.value = true
    try {
      const data = await productApi.fetchProductById(product.id)
      localComponents.value = data?.components || []
      product.components = localComponents.value
    } catch {
      localComponents.value = []
    } finally {
      isLoadingComponents.value = false
    }
  }
}

async function showPriceTooltip(event, product) {
  activeProduct.value = product
  priceTargetRef.value = event.currentTarget
  isPriceTooltipVisible.value = true

  if (priceUpdatesCache.value[product.id] === undefined) {
    isFetchingPriceUpdate.value = true
    try {
      const dateStr = await productApi.fetchProductLastPriceUpdate(product.id)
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

function formatCachedPriceUpdate(entry) {
  if (!entry) return ''
  if (entry.status === 'empty') return t('common.empty.no_data')
  if (entry.status === 'error') return t('wms.table.load_failed')
  return dt(entry.date) || '-'
}

function hidePriceTooltip() {
  isPriceTooltipVisible.value = false
}

function toggleMenu(event, product) {
  if (activeProduct.value?.id === product.id && isMenuVisible.value) {
    isMenuVisible.value = false
    return
  }
  activeProduct.value = product
  menuTargetRef.value = event.currentTarget
  isMenuVisible.value = true
  isLocationTooltipVisible.value = false
  isPackageTooltipVisible.value = false
}

function handleMenuAction(action) {
  if (action === 'openSlotting') {
    handleOpenSlotting(activeProduct.value)
    isMenuVisible.value = false
    return
  }
  emit(action, activeProduct.value)
  isMenuVisible.value = false
}

function handleClickOutside(event) {
  if (!event.target.closest('.location-cell') && !event.target.closest('.tooltip-teleported')) {
    isLocationTooltipVisible.value = false
  }
  if (!event.target.closest('.package-badge-trigger') && !event.target.closest('.package-tooltip-teleported')) {
    isPackageTooltipVisible.value = false
  }
  if (!event.target.closest('.action-btn') && !event.target.closest('.menu-teleported')) {
    isMenuVisible.value = false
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
  <div class="bg-background rounded-lg relative table-container h-full">
    <table class="min-w-full md:min-w-[1000px] w-full bg-background text-sm text-text border-collapse rounded-xl">
      <!-- STATIC HEADER -->
      <thead
        class="hidden md:table-header-group sticky top-0 z-30 bg-background shadow-sm uppercase text-xs font-bold text-text/60"
      >
        <tr>
          <th
            class="px-4 py-3 w-16 text-center md:sticky md:left-0 z-10 bg-background md:shadow-[4px_0_8px_-4px_rgba(0,0,0,0.05)]"
          >
            {{ t('common.label.photo') }}
          </th>
          <th
            class="px-6 py-3 md:sticky md:left-16 md:border-r md:border-secondary/50 z-10 bg-background md:shadow-[4px_0_8px_-4px_rgba(0,0,0,0.05)] text-left cursor-pointer hover:text-primary transition-colors min-w-[250px] md:w-[350px]"
            @click="handleSort('name')"
          >
            <div class="flex items-center gap-2">
              {{ t('common.label.product_name') }} <font-awesome-icon :icon="sortIcon('name')" />
            </div>
          </th>
          <th
            v-if="visibleColumns.has('sku')"
            class="px-6 py-3 text-left md:border-r md:border-secondary/50 cursor-pointer hover:text-primary transition-colors"
            @click="handleSort('sku')"
          >
            <div class="flex items-center gap-2">
              {{ t('common.label.sku') }} <font-awesome-icon :icon="sortIcon('sku')" />
            </div>
          </th>
          <th
            v-if="visibleColumns.has('category')"
            class="px-6 py-3 text-left md:border-r md:border-secondary/50 cursor-pointer hover:text-primary transition-colors"
            @click="handleSort('category_name')"
          >
            <div class="flex items-center gap-2">
              {{ t('common.label.category') }} <font-awesome-icon :icon="sortIcon('category_name')" />
            </div>
          </th>
          <th
            v-if="visibleColumns.has('weight')"
            class="px-6 py-3 text-right md:border-r md:border-secondary/50 cursor-pointer hover:text-primary transition-colors"
            @click="handleSort('weight')"
          >
            <div class="flex items-center justify-end gap-2">
              {{ t('common.label.weight') }} <font-awesome-icon :icon="sortIcon('weight')" />
            </div>
          </th>
          <th v-if="visibleColumns.has('dimension')" class="px-6 py-3 text-right md:border-r md:border-secondary/50">
            <div class="flex items-center justify-end gap-2">{{ t('wms.table.dimension') }} {{ t('wms.table.dimension_format') }}</div>
          </th>
          <th
            v-if="auth.canViewPrices && visibleColumns.has('price')"
            class="px-6 py-3 text-right md:border-r md:border-secondary/50 cursor-pointer hover:text-primary transition-colors"
            @click="handleSort('price')"
          >
            <div class="flex items-center justify-end gap-2">
              {{ t('common.label.price') }} <font-awesome-icon :icon="sortIcon('price')" />
            </div>
          </th>
          <th v-if="visibleColumns.has('location')" class="px-6 py-3 text-center md:border-r md:border-secondary/50">
            {{ t('wms.table.locations') }}
          </th>
          <th v-if="visibleColumns.has('stock')" class="px-6 py-3 text-center md:border-r md:border-secondary/50">
            {{ t('common.label.stock') }}
          </th>
          <th
            class="p-3 md:sticky md:right-0 z-10 bg-background md:border-r md:border-secondary/50 md:shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.05)] text-center w-[40px]"
          >
            {{ t('common.label.actions') }}
          </th>
        </tr>
      </thead>

      <!-- TABLE BODY -->
      <TransitionGroup
        tag="tbody"
        name="list"
        class="divide-y divide-secondary/5 relative custom-scrollbar h-auto"
        :class="isMobile ? 'bg-secondary/35' : 'bg-background'"
      >
        <template v-if="loading">
          <tr v-for="n in 10" :key="`skeleton-${n}`" class="border-b border-secondary/20 animate-pulse">
            <td v-for="i in 8" :key="i" class="px-6 py-4">
              <BaseSkeleton
                :shape="i === 8 ? 'rect' : 'text'"
                :className="i === 1 ? 'w-8 h-4 mx-auto' : i === 8 ? 'w-12 h-6 mx-auto rounded-md' : 'w-full h-4'"
              />
            </td>
          </tr>
        </template>

        <tr v-else-if="!products.length" key="empty">
          <td :colspan="auth.canViewPrices ? 9 : 8" class="py-12 text-center text-text/50">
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
          class="group relative transition-colors duration-500 md:table-row mb-2 border md:border-0 border-secondary/20 rounded-xl md:rounded-none shadow-sm md:shadow-none overflow-hidden cursor-pointer"
          :class="[
            recentlyUpdatedProducts.has(product.id)
              ? 'bg-success/20'
              : 'bg-background md:bg-background md:hover:bg-secondary/20',
            mobileLayout === 'compact'
              ? 'grid grid-cols-[1fr_auto] gap-x-2 p-2 items-start'
              : 'grid grid-cols-2 gap-x-4 gap-y-2 p-3'
          ]"
          @click="$emit('openEdit', product)"
        >
          <!-- IMAGE (Sticky Left) -->
          <td
            class="hidden md:table-cell p-0 md:px-3 md:py-2 text-center whitespace-nowrap md:border-b border-secondary/10 md:border-secondary/80 md:sticky md:left-0 z-20 group-hover:bg-gradient-to-r group-hover:from-secondary/10 group-hover:to-secondary/10 transition-colors md:shadow-[4px_0_8px_-4px_rgba(0,0,0,0.05)] bg-background w-16"
            :class="{ 'bg-gradient-to-r from-success/20 to-success/20': recentlyUpdatedProducts.has(product.id) }"
          >
            <div @click.stop>
              <ProductThumbnail :image-url="getImageUrl(product)" @click="$emit('view-image', product)" />
            </div>
          </td>

          <!-- NAME (Sticky Left next to Image) -->
          <td
            class="md:table-cell flex items-center justify-between p-0 md:px-3 md:py-2 whitespace-nowrap md:border-b border-secondary/10 md:border-secondary/80 md:sticky md:left-16 z-20 group-hover:bg-gradient-to-r group-hover:from-secondary/10 group-hover:to-secondary/10 transition-colors md:shadow-[4px_0_8px_-4px_rgba(0,0,0,0.05)] bg-background"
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
                  <span
                    @click.stop="copyToClipboard(product.name, t('common.label.product_name'))"
                    class="font-bold text-text cursor-pointer hover:text-primary transition-colors text-sm md:text-base w-full"
                    :title="product.name"
                  >
                    {{ product.name }}
                  </span>
                  <span
                    v-if="product.is_package"
                    @click.stop="togglePackageTooltip($event, product)"
                    class="package-badge-trigger shrink-0 inline-block px-1.5 py-0.5 rounded text-[9px] font-bold bg-accent/10 text-accent border border-accent/20 tracking-wide cursor-pointer hover:bg-accent/20 transition-colors"
                  >
                    {{ t('common.label.package') }}
                  </span>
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
            <button
              v-if="mobileLayout === 'card'"
              @click.stop="toggleMenu($event, product)"
              class="md:hidden action-btn w-8 h-8 flex items-center justify-center rounded-full hover:bg-secondary/20 text-text/60 hover:text-primary transition-colors ml-auto shrink-0"
            >
              <font-awesome-icon icon="fa-solid fa-ellipsis-vertical" />
            </button>
          </td>

          <!-- SKU -->
          <td
            v-if="visibleColumns.has('sku')"
            class="md:table-cell flex justify-between items-center px-4 py-2 md:px-3 md:py-2 whitespace-nowrap border-b border-secondary/10 md:border-secondary/80"
            :class="{ 'hidden md:flex': mobileLayout === 'compact' }"
          >
            <span class="md:hidden text-[10px] font-bold text-text/50 uppercase tracking-wide">SKU</span>
            <div class="text-left text-xs text-text/70 font-mono">
              <span
                @click.stop="copyToClipboard(product.sku, 'SKU')"
                class="cursor-pointer hover:text-primary bg-secondary/5 px-2 py-1 z-50 rounded border border-secondary/80 transition-colors"
              >
                {{ product.sku }}
              </span>
            </div>
          </td>

          <!-- CATEGORY -->
          <td
            v-if="visibleColumns.has('category')"
            class="md:table-cell flex justify-between items-center px-4 py-2 md:px-3 md:py-2 whitespace-nowrap border-b border-secondary/10 md:border-secondary/80"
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
            class="md:table-cell flex justify-between items-center px-4 py-2 md:px-3 md:py-2 text-right whitespace-nowrap text-xs text-text/70 font-mono border-b border-secondary/10 md:border-secondary/80"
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
            class="md:table-cell flex justify-between items-center px-4 py-2 md:px-3 md:py-2 text-right whitespace-nowrap text-xs text-text/70 font-mono border-b border-secondary/10 md:border-secondary/80"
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
            class="md:table-cell flex justify-between items-center px-4 py-2 md:px-3 md:py-2 text-right whitespace-nowrap text-sm text-text/70 font-mono border-b border-secondary/10 md:border-secondary/80"
            :class="{ 'hidden md:flex': mobileLayout === 'compact' }"
          >
            <span class="md:hidden text-[10px] font-bold text-text/50 uppercase tracking-wide">{{
              t('common.label.price')
            }}</span>
            <span
              @click.stop="copyToClipboard(product.price, t('common.label.price'))"
              @mouseenter="showPriceTooltip($event, product)"
              @mouseleave="hidePriceTooltip"
              class="cursor-pointer hover:text-primary transition-colors"
            >
              {{ formatCurrency(product.price) }}
            </span>
          </td>

          <!-- LOCATION -->
          <td
            v-if="visibleColumns.has('location')"
            class="md:table-cell flex justify-between items-center px-4 py-2 md:px-3 md:py-2 text-center whitespace-nowrap location-cell relative border-b border-secondary/10 md:border-secondary/80"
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
                  class="inline-flex items-center text-amber-500 hover:text-amber-600 transition-colors cursor-pointer"
                  :title="t('wms.table.no_rack_hint')"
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
            class="md:table-cell flex flex-col justify-start items-end md:justify-center md:items-center p-0 md:px-3 md:py-2 text-center whitespace-nowrap border-b-0 md:border-b border-secondary/80"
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
                <div v-if="product.is_package" class="text-[10px] text-text/50 font-normal leading-tight">
                  (Virtual: {{ getVirtualStock(product) }}
                  <span class="text-[9px] cursor-help" :title="t('wms.table.virtual_stock_hint')">[V]</span>)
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
              <span v-if="product.is_package" class="text-[10px] text-text/50 font-normal ml-1">
                ({{ t('wms.table.virtual_stock_badge', { count: getVirtualStock(product) }) }}
                <span class="text-[9px] cursor-help" :title="t('wms.table.virtual_stock_hint')">[V]</span>)
              </span>
            </span>
          </td>

          <!-- ACTIONS (Sticky Right) -->
          <td
            class="hidden md:table-cell p-3 w-[80px] text-center md:sticky md:right-0 z-20 bg-background group-hover:bg-gradient-to-r group-hover:from-secondary/10 group-hover:to-secondary/10 transition-colors shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.05)] border-b border-secondary/80"
            :class="{ 'bg-gradient-to-r from-success/20 to-success/20': recentlyUpdatedProducts.has(product.id) }"
          >
            <div class="flex justify-center items-center relative">
              <button
                @click.stop="toggleMenu($event, product)"
                class="action-btn w-8 h-8 flex items-center justify-center rounded-full hover:bg-secondary/20 text-text/60 hover:text-primary transition-colors"
              >
                <font-awesome-icon icon="fa-solid fa-ellipsis-vertical" />
              </button>
            </div>
          </td>
        </tr>
      </TransitionGroup>
    </table>

    <!-- SINGLETON FLOATING ELEMENTS -->
    <!-- Location Tooltip -->
    <FloatingTooltip
      class="tooltip-teleported"
      :show="isLocationTooltipVisible"
      :reference-el="locationTargetRef"
      :title="t('wms.table.location_rack_detail')"
      interactive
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
                class="shrink-0 text-[9px] font-bold px-1 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30"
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
              class="inline-flex items-center gap-1 text-[10px] text-primary hover:text-primary-focus font-medium pt-0.5 transition-colors cursor-pointer"
            >
              <font-awesome-icon icon="fa-solid fa-pencil" class="text-[9px]" />
              <span>{{ t('wms.table.manage_rack') }}</span>
            </button>
          </div>

          <!-- Unslotted State -->
          <div v-else class="pl-3.5 pt-0.5 flex flex-col items-start gap-1">
            <span class="text-[11px] text-amber-500 dark:text-amber-400 flex items-center gap-1 font-medium">
              <font-awesome-icon icon="fa-solid fa-exclamation-triangle" class="text-[10px]" />
              <span>{{ t('wms.table.no_rack_registered') }}</span>
            </span>
            <button
              type="button"
              @click.stop="handleOpenSlotting(activeProduct, loc.location_id)"
              class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-primary/10 hover:bg-primary/20 text-primary text-[10px] font-semibold transition-all border border-primary/20 active:scale-95 cursor-pointer"
            >
              <font-awesome-icon icon="fa-solid fa-plus" class="text-[9px]" />
              <span>{{ t('wms.table.setup_rack_now') }}</span>
            </button>
          </div>
        </div>
      </div>
      <div v-else class="text-center py-2 text-text/50 italic text-xs">
        {{ t('wms.table.no_active_location') }}
      </div>
    </FloatingTooltip>

    <!-- Package Components Tooltip -->
    <FloatingTooltip
      class="package-tooltip-teleported"
      :show="isPackageTooltipVisible"
      :reference-el="packageTargetRef"
      :title="t('wms.product_form.components_title')"
      :loading="isLoadingComponents"
      interactive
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
              <span
                @click.stop="copyToClipboard(comp.name, t('common.label.product_name'))"
                class="font-semibold text-text truncate leading-tight hover:text-primary cursor-pointer"
                >{{ comp.name }}</span
              >
              <span class="text-[10px] text-text/60 font-mono truncate">{{ comp.sku }}</span>
            </div>
          </li>
        </ul>
      </div>
      <div v-else class="text-center py-2 text-text/50 italic">{{ t('wms.table.no_components_data') }}</div>
    </FloatingTooltip>

    <!-- Price Tooltip -->
    <FloatingTooltip
      v-if="activeProduct"
      :show="isPriceTooltipVisible"
      :reference-el="priceTargetRef"
      :title="t('wms.table.price_with_vat')"
    >
      <div class="flex justify-between gap-4 min-w-[120px]">
        <span class="text-text/70">{{ t('wms.table.dpp_label') }}</span>
        <span class="font-mono">{{ formatCurrency(activeProduct.price) }}</span>
      </div>
      <div class="flex justify-between gap-4 font-bold text-primary mt-1 pt-1 border-t border-secondary/20">
        <span>{{ t('wms.table.final_vat_label') }}</span>
        <span class="font-mono">{{ formatCurrency(activeProduct.price * (1 + PPN_RATE)) }}</span>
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
    </FloatingTooltip>

    <!-- Action Menu -->
    <Teleport to="body">
      <Transition name="fade">
        <div
          v-if="isMenuVisible"
          ref="menuFloating"
          class="menu-teleported fixed z-[9999] bg-background text-text w-48 rounded-lg shadow-xl border border-secondary py-1 text-sm overflow-hidden"
          :style="menuFloatingStyles"
        >
          <button
            v-if="auth.hasPermission('stock_adjustment.manage')"
            @click="handleMenuAction('openAdjust')"
            class="w-full text-left px-4 py-2.5 hover:bg-primary/10 hover:text-primary flex items-center gap-3 transition-colors"
          >
            <font-awesome-icon icon="fa-solid fa-calculator" class="w-4 text-center" />
            {{ t('wms.action.adjust_stock') }}
          </button>

          <button
            @click="handleMenuAction('openTransfer')"
            class="w-full text-left px-4 py-2.5 hover:bg-primary/10 hover:text-primary flex items-center gap-3 transition-colors"
          >
            <font-awesome-icon icon="fa-solid fa-right-left" class="w-4 text-center" />
            {{ t('wms.action.transfer_stock') }}
          </button>

          <button
            @click="handleMenuAction('openSlotting')"
            class="w-full text-left px-4 py-2.5 hover:bg-primary/10 hover:text-primary flex items-center gap-3 transition-colors"
          >
            <font-awesome-icon icon="fa-solid fa-boxes-stacked" class="w-4 text-center" />
            {{ t('wms.action.slotting') }}
          </button>

          <button
            @click="handleMenuAction('openSticker')"
            class="w-full text-left px-4 py-2.5 hover:bg-primary/10 hover:text-primary flex items-center gap-3 transition-colors"
          >
            <font-awesome-icon icon="fa-solid fa-print" class="w-4 text-center" /> {{ t('common.btn.print_sticker') }}
          </button>

          <div class="h-px bg-primary/10 my-1"></div>

          <button
            v-if="auth.hasPermission('product.manage')"
            @click="handleMenuAction('openEdit')"
            class="w-full text-left px-4 py-2.5 hover:bg-warning/10 hover:text-warning flex items-center gap-3 transition-colors"
          >
            <font-awesome-icon icon="fa-solid fa-pencil" class="w-4 text-center" /> {{ t('wms.action.edit_product') }}
          </button>

          <button
            @click="handleMenuAction('openHistory')"
            class="w-full text-left px-4 py-2.5 hover:bg-accent/10 hover:text-accent flex items-center gap-3 transition-colors"
          >
            <font-awesome-icon icon="fa-solid fa-clock-rotate-left" class="w-4 text-center" />
            {{ t('wms.action.history') }}
          </button>

          <div v-if="auth.hasPermission('product.manage')" class="h-px bg-secondary/10 my-1"></div>

          <button
            v-if="auth.hasPermission('product.manage')"
            @click="handleMenuAction('delete')"
            class="w-full text-left px-4 py-2.5 text-danger hover:bg-danger/10 flex items-center gap-3 transition-colors"
          >
            <font-awesome-icon icon="fa-solid fa-trash" class="w-4 text-center" /> {{ t('wms.action.delete_product') }}
          </button>
        </div>
      </Transition>
    </Teleport>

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
