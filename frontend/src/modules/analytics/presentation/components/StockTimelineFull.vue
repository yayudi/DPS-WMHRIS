<script setup>
import { ref, onMounted, computed } from 'vue'
import { useMasterDataStore } from '@/modules/master_data/application/masterData.store'
import { useProductSearch } from '@/modules/wms/application/useProductSearch'
import { useI18n } from '@/core/presentation/composables/useI18n'
import BaseSelect from '@/core/presentation/components/ui/BaseSelect.vue'
import BaseFilterPanel from '@/core/presentation/components/ui/BaseFilterPanel.vue'
import PageContainer from '@/core/presentation/components/ui/PageContainer.vue'
import ContextualHelpBanner from '@/core/presentation/components/ui/ContextualHelpBanner.vue'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'
import StockTimelineSlider from './StockTimelineSlider.vue'

const { t } = useI18n()

const { query, results, isSearching, selectedProduct, selectProduct, clear } = useProductSearch({
  debounceMs: 400,
  maxResults: 10
})

const masterData = useMasterDataStore()

const selectedBuildings = ref([])

const reportFilters = ref({
  allBuildings: []
})

const availableBuildings = computed(() => reportFilters.value.allBuildings)

const activeProductId = computed(() => selectedProduct.value?.id || null)

onMounted(async () => {
  try {
    const response = await masterData.getReportFilters()
    if (response) {
      reportFilters.value.allBuildings = response.allBuildings || []
    }
  } catch (error) {
    console.error('Gagal memuat filter:', error)
  }
})

const handleSelect = product => {
  selectProduct(product)
}

const handleClear = () => {
  clear()
  selectedBuildings.value = []
}
</script>

<template>
  <PageContainer class="gap-5">
    <!-- Filter Section -->
    <SurfaceCard padding="md" overflow="visible">
      <BaseFilterPanel :title="t('analytics.timeline.investigation_filter')">
        <template #filters>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-5 w-full">
            <!-- Product Search -->
            <div class="relative">
              <label class="block text-xs font-bold text-muted uppercase mb-1.5">{{ t('analytics.timeline.search_product_required') }}</label>
              <div class="relative">
                <input
                  type="text"
                  v-model="query"
                  :placeholder="t('analytics.timeline.search_product_placeholder')"
                  class="w-full pl-9 pr-8 py-2.5 bg-surface border border-border rounded-lg text-sm text-text focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-all shadow-sm font-medium placeholder:text-muted/75"
                />
                <div class="absolute left-3 top-3 text-muted text-xs">
                  <font-awesome-icon v-if="isSearching" icon="fa-solid fa-circle-notch" spin class="text-primary" />
                  <font-awesome-icon v-else icon="fa-solid fa-search" />
                </div>
                <button
                  v-if="query"
                  type="button"
                  :aria-label="t('common.btn.clear_search')"
                  @click="handleClear"
                  class="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-danger-ink transition-colors rounded p-0.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                >
                  <font-awesome-icon icon="fa-solid fa-times" />
                </button>
              </div>

              <!-- Dropdown Search Results -->
              <div
                v-if="results.length > 0"
                @mousedown.prevent
                class="absolute z-[9999] w-full mt-1 bg-surface border border-border shadow-xl rounded-lg max-h-60 overflow-y-auto custom-scrollbar"
              >
                <button
                  v-for="product in results"
                  :key="product.id"
                  type="button"
                  @click="handleSelect(product)"
                  class="w-full text-left px-4 py-3 hover:bg-primary/10 focus-visible:outline-none focus-visible:bg-primary/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50 border-b border-border/50 last:border-0 cursor-pointer transition-colors group"
                >
                  <div class="font-bold text-sm text-text group-hover:text-primary-ink">{{ product.sku }}</div>
                  <div class="text-xs text-muted truncate">{{ product.name }}</div>
                </button>
              </div>
            </div>

            <!-- Building Filter -->
            <div>
              <label class="block text-xs font-bold text-muted uppercase mb-1.5">{{ t('analytics.timeline.select_building_optional') }}</label>
              <BaseSelect
                v-model="selectedBuildings"
                :options="availableBuildings"
                :multiple="true"
                :searchable="false"
                :placeholder="t('analytics.timeline.all_buildings_global')"
              />
            </div>
          </div>
        </template>
      </BaseFilterPanel>
    </SurfaceCard>

    <!-- Slider Section -->
    <div v-if="activeProductId" class="min-h-[500px]">
      <StockTimelineSlider :productId="String(activeProductId)" :buildings="selectedBuildings" />
    </div>

    <SurfaceCard
      v-else
      padding="lg"
      class="py-16 flex flex-col items-center justify-center text-center min-h-[500px]"
    >
      <div
        class="w-20 h-20 bg-secondary/20 rounded-full flex items-center justify-center mb-6 border border-border/70"
      >
        <font-awesome-icon icon="fa-solid fa-magnifying-glass" class="text-4xl text-muted/60" />
      </div>
      <h4 class="font-bold text-text text-xl mb-2">{{ t('analytics.timeline.empty_select_prompt') }}</h4>
      <p class="text-muted text-sm max-w-md">
        {{ t('analytics.timeline.empty_select_desc') }}
      </p>
      <ContextualHelpBanner
        hint-id="analytics.timeline.capabilities_strip"
        data-testid="timeline-capabilities-strip"
        icon=""
        tone="muted"
        rounded="xl"
        class="mt-6 max-w-2xl"
        content-class="flex-wrap justify-center gap-2"
      >
        <span
          class="inline-flex items-center gap-2 rounded-full border border-border/70 bg-surface/80 px-3 py-1 text-xs font-medium text-text/85"
        >
          <font-awesome-icon icon="fa-solid fa-clock-rotate-left" class="text-primary-ink" aria-hidden="true" />
          {{ t('analytics.timeline.capability_history') }}
        </span>
        <span
          class="inline-flex items-center gap-2 rounded-full border border-border/70 bg-surface/80 px-3 py-1 text-xs font-medium text-text/85"
        >
          <font-awesome-icon icon="fa-solid fa-bolt" class="text-warning" aria-hidden="true" />
          {{ t('analytics.timeline.capability_anomaly') }}
        </span>
        <span
          class="inline-flex items-center gap-2 rounded-full border border-border/70 bg-surface/80 px-3 py-1 text-xs font-medium text-text/85"
        >
          <font-awesome-icon icon="fa-solid fa-arrow-right-arrow-left" class="text-success-ink" aria-hidden="true" />
          {{ t('analytics.timeline.capability_compare') }}
        </span>
      </ContextualHelpBanner>
    </SurfaceCard>
  </PageContainer>
</template>
