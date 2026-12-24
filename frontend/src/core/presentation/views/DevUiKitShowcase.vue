<script setup lang="ts">
import { ref } from 'vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'
import BasePagination from '@/core/presentation/components/ui/BasePagination.vue'
import BaseTabs, { type BaseTabItem } from '@/core/presentation/components/ui/BaseTabs.vue'
import SearchInput from '@/core/presentation/components/ui/SearchInput.vue'
import BaseSelect from '@/core/presentation/components/ui/BaseSelect.vue'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'
import { TABLE_CHROME } from '@/core/presentation/components/ui/surfaceStyles'
import {
  BUTTON_SIZES,
  BUTTON_TONES,
  BUTTON_VARIANTS,
  type ButtonDotTone,
  type ButtonShape,
  type ButtonTone,
  type ButtonVariant
} from '@/core/presentation/components/ui/buttonStyles'
import { useTheme } from '@/core/presentation/composables/useTheme'

const { themes, currentTheme, applyTheme } = useTheme()

const simulateLoading = ref(false)
const simulateDisabled = ref(false)
const usePillShape = ref(false)
const toggleFilterActive = ref(true)
const toggleHelpActive = ref(false)
const toggleBoldActive = ref(true)
const toggleItalicActive = ref(false)

const sampleSearch = ref('')
const sampleSelect = ref('all')
const sampleSelectOptions = [
  { id: 'all', label: 'All Warehouses' },
  { id: 'wh-a', label: 'Building A — Display' },
  { id: 'wh-b', label: 'Building B — Storage' }
]
const sampleTab = ref('ready')
const sampleTabs: BaseTabItem[] = [
  { value: 'ready', label: 'Ready', badge: 12 },
  { value: 'shortage', label: 'Shortage', badge: 4 },
  { value: 'anomaly', label: 'Anomaly', badge: 1 }
]

const clickCount = ref(0)
const dotTones: readonly ButtonDotTone[] = ['primary', 'danger', 'success', 'warning', 'accent']

const variantLabels: Record<ButtonVariant, string> = {
  solid: 'Solid',
  soft: 'Soft',
  outline: 'Outline',
  ghost: 'Ghost',
  link: 'Link'
}

const toneLabels: Record<ButtonTone, string> = {
  primary: 'Primary',
  neutral: 'Neutral',
  danger: 'Danger',
  success: 'Success',
  warning: 'Warning',
  accent: 'Accent'
}

const sizeNotes: Record<(typeof BUTTON_SIZES)[number], string> = {
  xs: '28px · Table rows, chips, mini inspector',
  sm: '34px · Compact toolbars, BaseTabs alignment',
  md: '42px · Default CTA, SearchInput/BaseSelect alignment',
  lg: '44px · Mobile touch targets, auth/sheet CTA'
}

const currentShape = (): ButtonShape => (usePillShape.value ? 'pill' : 'default')
</script>

<template>
  <div class="min-h-screen bg-background text-text pb-16">
    <!-- Sticky Theme & State Bar -->
    <div class="sticky top-0 z-30 bg-surface/95 backdrop-blur border-b border-border px-4 md:px-8 py-3 shadow-sm">
      <div class="max-w-7xl mx-auto flex flex-col gap-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <span class="px-2 py-0.5 rounded-md bg-primary/10 text-primary-ink border border-primary/25 text-xs font-bold uppercase tracking-wider">
              Dev Only
            </span>
            <h1 class="text-base md:text-lg font-bold text-text">
              Interactive Primitives Showcase
            </h1>
            <span class="text-xs text-muted hidden sm:inline">
              Use <kbd class="px-1.5 py-0.5 rounded bg-secondary text-text font-mono text-[11px]">Tab</kbd> to verify focus rings
            </span>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <BaseButton
              size="sm"
              variant="outline"
              tone="neutral"
              :active="simulateLoading"
              icon="fa-solid fa-spinner"
              @click="simulateLoading = !simulateLoading"
            >
              Loading: {{ simulateLoading ? 'ON' : 'OFF' }}
            </BaseButton>
            <BaseButton
              size="sm"
              variant="outline"
              tone="neutral"
              :active="simulateDisabled"
              icon="fa-solid fa-ban"
              @click="simulateDisabled = !simulateDisabled"
            >
              Disabled: {{ simulateDisabled ? 'ON' : 'OFF' }}
            </BaseButton>
            <BaseButton
              size="sm"
              variant="outline"
              tone="neutral"
              :active="usePillShape"
              icon="fa-solid fa-shapes"
              @click="usePillShape = !usePillShape"
            >
              Shape: {{ usePillShape ? 'Pill' : 'Default' }}
            </BaseButton>
          </div>
        </div>

        <!-- 11-Theme One-Click Switcher -->
        <div class="flex items-center gap-1.5 overflow-x-auto custom-scrollbar pb-0.5">
          <span class="text-xs font-semibold text-muted mr-1 shrink-0">Theme:</span>
          <BaseButton
            v-for="theme in themes"
            :key="theme"
            size="xs"
            shape="pill"
            :variant="currentTheme === theme ? 'solid' : 'ghost'"
            :tone="currentTheme === theme ? 'primary' : 'neutral'"
            @click="applyTheme(theme)"
          >
            {{ theme }}
          </BaseButton>
        </div>
      </div>
    </div>

    <div class="max-w-7xl mx-auto px-4 md:px-8 pt-6 space-y-8">
      <!-- Section 1: Variant x Tone Matrix on Surface Card -->
      <section class="bg-surface border border-border rounded-xl p-5 shadow-sm space-y-4">
        <div>
          <h2 class="text-base font-bold text-text">1. BaseButton — Variant × Tone Matrix (on <code>bg-surface</code>)</h2>
          <p class="text-xs text-muted mt-0.5">
            Solid uses <code>text-on-*</code>; soft/outline/ghost/link use <code>text-*-ink</code> for WCAG legibility across all 11 themes.
          </p>
        </div>

        <div class="overflow-x-auto custom-scrollbar">
          <table class="w-full border-collapse text-left">
            <thead>
              <tr class="border-b border-border/70 text-xs text-muted uppercase tracking-wider">
                <th class="py-2 pr-4 font-semibold w-24">Variant</th>
                <th v-for="tone in BUTTON_TONES" :key="tone" class="py-2 px-2 font-semibold">
                  {{ toneLabels[tone] }}
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-border/40">
              <tr v-for="variant in BUTTON_VARIANTS" :key="variant">
                <td class="py-3 pr-4 text-xs font-semibold text-muted">{{ variantLabels[variant] }}</td>
                <td v-for="tone in BUTTON_TONES" :key="`${variant}-${tone}`" class="py-3 px-2">
                  <BaseButton
                    :variant="variant"
                    :tone="tone"
                    :shape="currentShape()"
                    :loading="simulateLoading"
                    :disabled="simulateDisabled"
                    size="sm"
                    @click="clickCount++"
                  >
                    {{ toneLabels[tone] }}
                  </BaseButton>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- Section 1B: Direct on bg-background Canvas -->
      <section class="rounded-xl border border-dashed border-border p-5 space-y-3 bg-background">
        <div class="flex items-center justify-between">
          <h2 class="text-sm font-bold text-text">Canvas Check (directly on <code>bg-background</code>)</h2>
          <span class="text-xs text-muted">Clicks recorded: <strong class="text-text tabular-nums">{{ clickCount }}</strong></span>
        </div>
        <div class="flex flex-wrap items-center gap-2.5">
          <BaseButton
            v-for="variant in BUTTON_VARIANTS"
            :key="`canvas-${variant}`"
            :variant="variant"
            tone="primary"
            :shape="currentShape()"
            :loading="simulateLoading"
            :disabled="simulateDisabled"
            size="md"
            icon="fa-solid fa-bolt"
          >
            {{ variantLabels[variant] }} Primary
          </BaseButton>
          <BaseButton
            variant="outline"
            tone="neutral"
            :shape="currentShape()"
            :loading="simulateLoading"
            :disabled="simulateDisabled"
            size="md"
            icon="fa-solid fa-sliders"
          >
            Outline Neutral
          </BaseButton>
          <BaseButton
            variant="soft"
            tone="warning"
            :shape="currentShape()"
            :loading="simulateLoading"
            :disabled="simulateDisabled"
            size="md"
            icon="fa-solid fa-exclamation-triangle"
          >
            Soft Warning
          </BaseButton>
        </div>
      </section>

      <!-- Section 2: Size Scale & Form Control Pixel Alignment -->
      <section class="bg-surface border border-border rounded-xl p-5 shadow-sm space-y-5">
        <div>
          <h2 class="text-base font-bold text-text">2. Size Scale & Control Alignment</h2>
          <p class="text-xs text-muted mt-0.5">
            <code>md</code> (42px) matches <code>SearchInput</code> and <code>BaseSelect</code>; <code>sm</code> (34px) matches <code>BaseTabs</code>.
          </p>
        </div>

        <div class="space-y-3">
          <div
            v-for="size in BUTTON_SIZES"
            :key="size"
            class="flex flex-wrap items-center gap-3 pb-3 border-b border-border/40 last:border-b-0 last:pb-0"
          >
            <div class="w-56 shrink-0">
              <span class="text-xs font-mono font-bold text-primary-ink uppercase">{{ size }}</span>
              <p class="text-[11px] text-muted">{{ sizeNotes[size] }}</p>
            </div>
            <BaseButton :size="size" :shape="currentShape()" variant="solid" tone="primary" icon="fa-solid fa-plus">
              Add Product
            </BaseButton>
            <BaseButton :size="size" :shape="currentShape()" variant="outline" tone="neutral" trailing-icon="fa-solid fa-chevron-down">
              Export
            </BaseButton>
            <BaseButton :size="size" :shape="currentShape()" variant="soft" tone="accent" icon="fa-solid fa-print">
              Print Label
            </BaseButton>
            <BaseIconButton
              :size="size"
              :shape="currentShape()"
              variant="outline"
              tone="neutral"
              icon="fa-solid fa-rotate"
              :aria-label="`Refresh ${size}`"
            />
          </div>
        </div>

        <!-- Live 42px Alignment Strip -->
        <div class="pt-3 border-t border-border/70 space-y-2">
          <p class="text-xs font-semibold text-muted uppercase tracking-wider">42px Toolbar Alignment Check</p>
          <div class="flex flex-wrap items-center gap-2">
            <div class="w-56">
              <SearchInput v-model="sampleSearch" placeholder="Search SKU or name..." />
            </div>
            <div class="w-52">
              <BaseSelect
                v-model="sampleSelect"
                :options="sampleSelectOptions"
                :emit-value="true"
                :searchable="false"
                track-by="id"
                label="label"
              />
            </div>
            <BaseButton
              variant="outline"
              tone="neutral"
              :active="toggleFilterActive"
              :icon="toggleFilterActive ? 'fa-solid fa-filter-circle-xmark' : 'fa-solid fa-filter'"
              @click="toggleFilterActive = !toggleFilterActive"
            >
              Filters
            </BaseButton>
            <BaseButton variant="solid" tone="primary" icon="fa-solid fa-plus">
              Add Item
            </BaseButton>
            <BaseIconButton
              variant="outline"
              tone="neutral"
              icon="fa-solid fa-download"
              aria-label="Download report"
              title="Download report"
            />
          </div>
        </div>

        <!-- Live 34px Alignment Strip -->
        <div class="pt-3 border-t border-border/70 space-y-2">
          <p class="text-xs font-semibold text-muted uppercase tracking-wider">34px Compact Bar Alignment (with BaseTabs)</p>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <BaseTabs v-model="sampleTab" :tabs="sampleTabs" />
            <div class="flex items-center gap-2">
              <BaseButton size="sm" variant="outline" tone="neutral" icon="fa-solid fa-rotate">
                Refresh
              </BaseButton>
              <BaseButton size="sm" variant="solid" tone="primary" icon="fa-solid fa-print">
                Bulk Pick List
              </BaseButton>
            </div>
          </div>
        </div>
      </section>

      <!-- Section 3: Loading, Toggle Active, Icons, Links -->
      <section class="bg-surface border border-border rounded-xl p-5 shadow-sm space-y-4">
        <div>
          <h2 class="text-base font-bold text-text">3. Loading Modes, Toggle States & Polymorphic Links</h2>
          <p class="text-xs text-muted mt-0.5">
            Text-only buttons use a centered spinner overlay (zero layout shift); buttons with leading icons swap the icon in-place.
          </p>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div class="p-4 rounded-lg bg-background border border-border/70 space-y-3">
            <p class="text-xs font-semibold text-muted uppercase tracking-wider">Zero-Shift Loading</p>
            <div class="flex flex-wrap items-center gap-2">
              <BaseButton :loading="true" variant="solid" tone="primary">Save Changes</BaseButton>
              <BaseButton :loading="true" variant="soft" tone="success" icon="fa-solid fa-check">Approve</BaseButton>
              <BaseButton :loading="true" loading-text="Exporting..." variant="outline" tone="neutral">Export</BaseButton>
            </div>
          </div>

          <div class="p-4 rounded-lg bg-background border border-border/70 space-y-3">
            <p class="text-xs font-semibold text-muted uppercase tracking-wider">Toggle Active (Click Me)</p>
            <div class="flex flex-wrap items-center gap-2">
              <BaseButton
                size="sm"
                variant="outline"
                tone="neutral"
                :active="toggleFilterActive"
                icon="fa-solid fa-filter"
                @click="toggleFilterActive = !toggleFilterActive"
              >
                Filters
              </BaseButton>
              <BaseIconButton
                size="sm"
                variant="ghost"
                tone="neutral"
                icon="fa-solid fa-bold"
                aria-label="Toggle bold"
                :active="toggleBoldActive"
                @click="toggleBoldActive = !toggleBoldActive"
              />
              <BaseIconButton
                size="sm"
                variant="ghost"
                tone="neutral"
                icon="fa-solid fa-italic"
                aria-label="Toggle italic"
                :active="toggleItalicActive"
                @click="toggleItalicActive = !toggleItalicActive"
              />
              <BaseIconButton
                size="sm"
                variant="ghost"
                tone="neutral"
                icon="fa-solid fa-circle-question"
                aria-label="Toggle help drawer"
                :active="toggleHelpActive"
                :dot="true"
                @click="toggleHelpActive = !toggleHelpActive"
              />
            </div>
          </div>

          <div class="p-4 rounded-lg bg-background border border-border/70 space-y-3">
            <p class="text-xs font-semibold text-muted uppercase tracking-wider">Polymorphic Links</p>
            <div class="flex flex-wrap items-center gap-2">
              <BaseButton size="sm" variant="soft" tone="primary" to="/wms" icon="fa-solid fa-warehouse">
                RouterLink → WMS
              </BaseButton>
              <BaseButton
                size="sm"
                variant="link"
                tone="primary"
                href="https://example.com"
                target="_blank"
                trailing-icon="fa-solid fa-arrow-up-right-from-square"
              >
                External Link
              </BaseButton>
              <BaseButton size="sm" variant="outline" tone="neutral" to="/wms" :disabled="true">
                Disabled Route
              </BaseButton>
            </div>
          </div>
        </div>
      </section>

      <!-- Section 4: BaseIconButton Showcase -->
      <section class="bg-surface border border-border rounded-xl p-5 shadow-sm space-y-4">
        <div>
          <h2 class="text-base font-bold text-text">4. BaseIconButton — Variants, Sizes & Indicator Dots</h2>
          <p class="text-xs text-muted mt-0.5">
            Enforces <code>ariaLabel</code> at compile time. Covers header utilities, modal close, table row actions, and <code>MediaActionBar</code>.
          </p>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div class="p-4 rounded-lg bg-background border border-border/70 space-y-3">
            <p class="text-xs font-semibold text-muted uppercase tracking-wider">Variants × Tones (sm)</p>
            <div class="space-y-2">
              <div v-for="variant in (['solid', 'soft', 'outline', 'ghost'] as const)" :key="`icon-${variant}`" class="flex items-center gap-2">
                <span class="w-16 text-xs text-muted font-medium">{{ variantLabels[variant] }}</span>
                <BaseIconButton
                  v-for="tone in BUTTON_TONES"
                  :key="`icon-${variant}-${tone}`"
                  :variant="variant"
                  :tone="tone"
                  :shape="currentShape()"
                  :loading="simulateLoading"
                  :disabled="simulateDisabled"
                  size="sm"
                  icon="fa-solid fa-pen"
                  :aria-label="`${variant} ${tone} action`"
                  :title="`${variant} ${tone}`"
                />
              </div>
            </div>
          </div>

          <div class="p-4 rounded-lg bg-background border border-border/70 space-y-3">
            <p class="text-xs font-semibold text-muted uppercase tracking-wider">Media / Table Row & Header Utility Patterns</p>
            <div class="space-y-3">
              <div class="flex items-center gap-1.5">
                <span class="w-28 text-xs text-muted">MediaActionBar:</span>
                <BaseIconButton size="sm" variant="soft" tone="danger" icon="fa-solid fa-trash" aria-label="Delete media" title="Delete" />
                <BaseIconButton size="sm" variant="soft" tone="accent" icon="fa-solid fa-tags" aria-label="Edit tags" title="Tags" />
                <BaseIconButton size="sm" variant="soft" tone="primary" icon="fa-solid fa-download" aria-label="Download" title="Download" />
                <BaseIconButton size="sm" variant="soft" tone="success" icon="fa-solid fa-link" aria-label="Copy link" title="Copy Link" />
                <BaseIconButton size="sm" variant="soft" tone="warning" icon="fa-solid fa-copy" aria-label="Copy image" title="Copy Image" />
              </div>

              <div class="flex items-center gap-1.5">
                <span class="w-28 text-xs text-muted">Header Dots:</span>
                <BaseIconButton
                  v-for="dotTone in dotTones"
                  :key="`dot-${dotTone}`"
                  size="sm"
                  variant="ghost"
                  tone="neutral"
                  icon="fa-solid fa-bell"
                  :dot="true"
                  :dot-tone="dotTone"
                  :aria-label="`Notification (${dotTone})`"
                />
              </div>

              <div class="flex items-center gap-1.5">
                <span class="w-28 text-xs text-muted">Dense Row (xs):</span>
                <BaseIconButton size="xs" variant="ghost" tone="neutral" icon="fa-solid fa-eye" aria-label="View details" />
                <BaseIconButton size="xs" variant="ghost" tone="primary" icon="fa-solid fa-pen" aria-label="Edit item" />
                <BaseIconButton size="xs" variant="ghost" tone="accent" icon="fa-solid fa-copy" aria-label="Duplicate item" />
                <BaseIconButton size="xs" variant="ghost" tone="danger" icon="fa-solid fa-trash" aria-label="Delete item" />
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Section 5: Real-World ERP/WMS Compositions -->
      <section class="bg-surface border border-border rounded-xl p-5 shadow-sm space-y-4">
        <h2 class="text-base font-bold text-text">5. Realistic DPS-WMHRIS Compositions</h2>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <!-- Page Header Action Bar -->
          <div class="p-4 rounded-lg bg-background border border-border/70 space-y-3">
            <p class="text-xs font-semibold text-muted uppercase tracking-wider">Page Header Actions (ProductManagement)</p>
            <div class="flex flex-wrap items-center justify-end gap-2">
              <BaseButton variant="soft" tone="accent" icon="fa-solid fa-save">Save (3)</BaseButton>
              <BaseButton variant="outline" tone="neutral" icon="fa-solid fa-pen-to-square">Batch Edit</BaseButton>
              <BaseButton variant="soft" tone="primary" icon="fa-solid fa-print">Print Label</BaseButton>
              <BaseButton variant="solid" tone="primary" icon="fa-solid fa-plus">Add</BaseButton>
            </div>
          </div>

          <!-- Modal / Confirm Dialog Footer -->
          <div class="p-4 rounded-lg bg-background border border-border/70 space-y-3">
            <p class="text-xs font-semibold text-muted uppercase tracking-wider">Modal & Dialog Footer</p>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <BaseButton variant="link" tone="neutral" size="sm">Reset to defaults</BaseButton>
              <div class="flex items-center gap-2">
                <BaseButton variant="outline" tone="neutral">Cancel</BaseButton>
                <BaseButton variant="solid" tone="danger" icon="fa-solid fa-trash">Archive SKU</BaseButton>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Section 6: Containers & Surfaces -->
      <section class="bg-secondary/5 border border-border/60 rounded-xl p-5 space-y-4">
        <div class="space-y-1">
          <h2 class="text-base font-bold text-text">6. Containers & Surfaces (App Canvas Preview)</h2>
          <p class="text-xs text-muted">
            Rendered on <code class="font-mono text-text">bg-secondary/5</code> to match <code class="font-mono text-text">App.vue</code>. Primary cards elevate cleanly on <code class="font-mono text-text">bg-surface</code> across all 11 themes.
          </p>
        </div>

        <SurfaceCard variant="table" scrollable>
          <template #toolbar>
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="w-full sm:w-72">
                <SearchInput v-model="sampleSearch" placeholder="Search SKU or name..." />
              </div>
              <div class="flex items-center gap-2">
                <BaseButton size="sm" variant="outline" tone="neutral" icon="fa-solid fa-filter">Filters</BaseButton>
                <BaseButton size="sm" variant="solid" tone="primary" icon="fa-solid fa-plus">Add Item</BaseButton>
              </div>
            </div>
          </template>

          <table :class="TABLE_CHROME.table">
            <thead :class="TABLE_CHROME.thead">
              <tr>
                <th :class="TABLE_CHROME.th">SKU</th>
                <th :class="TABLE_CHROME.th">Product</th>
                <th :class="[TABLE_CHROME.th, 'text-right']">Stock</th>
              </tr>
            </thead>
            <tbody :class="TABLE_CHROME.tbody">
              <tr :class="TABLE_CHROME.tr">
                <td class="px-4 py-3 font-mono text-xs">PP0000552</td>
                <td class="px-4 py-3">100M-2F Terminal Block</td>
                <td class="px-4 py-3 text-right font-mono tabular-nums">20</td>
              </tr>
              <tr :class="TABLE_CHROME.tr">
                <td class="px-4 py-3 font-mono text-xs">PP0000556</td>
                <td class="px-4 py-3">200M-2F Terminal Block</td>
                <td class="px-4 py-3 text-right font-mono tabular-nums">80</td>
              </tr>
            </tbody>
          </table>

          <template #footer>
            <BasePagination
              :pagination="{ page: 1, limit: 10, total: 2, totalPages: 1 }"
              :docked="true"
            />
          </template>
        </SurfaceCard>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SurfaceCard variant="default" padding="md" class="space-y-2">
            <p class="text-xs font-bold uppercase tracking-wider text-muted">Default SurfaceCard</p>
            <p class="text-sm text-text">Elevated primary panel for settings, forms, and analytics cards.</p>
          </SurfaceCard>
          <SurfaceCard variant="recessed" padding="md" class="space-y-2">
            <p class="text-xs font-bold uppercase tracking-wider text-muted">Recessed SurfaceCard</p>
            <p class="text-sm text-text">Tinted inner well for sub-panels, hints, and grouped controls.</p>
          </SurfaceCard>
        </div>

        <BasePagination :pagination="{ page: 1, limit: 10, total: 0, totalPages: 0 }" />
      </section>
    </div>
  </div>
</template>
