<script setup lang="ts">
import type { HelpMetricId } from '@/core/domain/contextualHelp.types'
import ContextualHelpTip from '@/core/presentation/components/ui/ContextualHelpTip.vue'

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
  <div
    class="bg-background border border-secondary p-5 rounded-xl shadow-sm flex flex-col"
    :style="{ minHeight }"
  >
    <div class="mb-4 space-y-2">
      <div>
        <div class="flex items-center gap-1.5">
          <h4 class="font-bold text-text text-sm">{{ title }}</h4>
          <ContextualHelpTip v-if="helpMetricId" :metric-id="helpMetricId" />
        </div>
        <p v-if="subtitle" class="text-xs text-text/50 mt-1">{{ subtitle }}</p>
      </div>

      <div
        v-if="$slots.insight"
        data-testid="chart-insight"
        class="rounded-lg border border-secondary/30 bg-secondary/10 px-3 py-2 text-xs text-text/80 flex items-start gap-2 leading-relaxed"
      >
        <font-awesome-icon icon="fa-solid fa-lightbulb" class="text-warning mt-0.5 shrink-0" aria-hidden="true" />
        <span><slot name="insight" /></span>
      </div>
    </div>

    <div class="flex-1 relative flex flex-col justify-center">
      <slot />
    </div>
  </div>
</template>
