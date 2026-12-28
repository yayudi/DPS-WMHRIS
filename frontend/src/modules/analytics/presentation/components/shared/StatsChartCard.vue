<script setup lang="ts">
import type { HelpMetricId } from '@/core/domain/contextualHelp.types'
import ContextualHelpBanner from '@/core/presentation/components/ui/ContextualHelpBanner.vue'
import ContextualHelpTip from '@/core/presentation/components/ui/ContextualHelpTip.vue'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'

/**
 * Standardized card container for charts in statistics pages, with optional
 * contextual metric popover (`helpMetricId`) and dismissible 1-line `#insight` takeaway bar.
 */
withDefaults(
  defineProps<{
    title: string
    subtitle?: string
    minHeight?: string
    helpMetricId?: HelpMetricId
    /** Optional persistent dismissal ID for the `#insight` bar. Falls back to local session dismissal when omitted. */
    insightId?: string
  }>(),
  {
    subtitle: '',
    minHeight: '400px',
    insightId: undefined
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

      <ContextualHelpBanner
        v-if="$slots.insight"
        :hint-id="insightId || 'chart-insight'"
        :persist="Boolean(insightId)"
        data-testid="chart-insight"
        icon="fa-solid fa-lightbulb"
        icon-class="text-warning"
        tone="muted"
        align="start"
        class="text-text/85"
      >
        <slot name="insight" />
      </ContextualHelpBanner>
    </div>

    <div class="flex-1 relative flex flex-col justify-center">
      <slot />
    </div>
  </SurfaceCard>
</template>
