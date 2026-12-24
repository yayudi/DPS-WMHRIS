<script setup lang="ts">
import type { HelpMetricId } from '@/core/domain/contextualHelp.types'
import ContextualHelpTip from '@/core/presentation/components/ui/ContextualHelpTip.vue'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'

/**
 * Standardized card container for charts in statistics pages, with optional
 * contextual metric popover (`helpMetricId`) and 1-line `#insight` takeaway bar.
 */
withDefaults(
  defineProps<{
    title: string
    subtitle?: string
    minHeight?: string
    helpMetricId?: HelpMetricId
  }>(),
  {
    subtitle: '',
    minHeight: '400px'
  }
)
</script>

<template>
  <SurfaceCard
    padding="md"
    class="flex flex-col"
    :style="{ minHeight }"
  >
    <div class="mb-4 space-y-2">
      <div>
        <div class="flex items-center gap-1.5">
          <h4 class="font-bold text-text text-sm">{{ title }}</h4>
          <ContextualHelpTip v-if="helpMetricId" :metric-id="helpMetricId" />
        </div>
        <p v-if="subtitle" class="text-xs text-muted mt-1">{{ subtitle }}</p>
      </div>

      <div
        v-if="$slots.insight"
        data-testid="chart-insight"
        class="rounded-lg border border-border/70 bg-secondary/15 px-3 py-2 text-xs text-text/85 flex items-start gap-2 leading-relaxed"
      >
        <font-awesome-icon icon="fa-solid fa-lightbulb" class="text-warning mt-0.5 shrink-0" aria-hidden="true" />
        <span><slot name="insight" /></span>
      </div>
    </div>

    <div class="flex-1 relative flex flex-col justify-center">
      <slot />
    </div>
  </SurfaceCard>
</template>
