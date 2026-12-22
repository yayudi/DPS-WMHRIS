<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { getHelpMetric } from '@/core/application/helpRegistry'
import type { HelpMetricDefinition, PageHelpTopic } from '@/core/domain/contextualHelp.types'
import { useI18n } from '@/core/presentation/composables/useI18n'

const props = defineProps<{
  topic: PageHelpTopic
}>()

const { t } = useI18n()

const metrics = computed<HelpMetricDefinition[]>(() => {
  const ids = props.topic.metricIds
  if (!ids || ids.length === 0) return []
  return ids.map(id => getHelpMetric(id))
})
</script>

<template>
  <section
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 animate-fade-in shadow-sm space-y-8"
  >
    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-secondary/10 pb-5">
      <div class="space-y-3">
        <h2 class="text-2xl font-bold text-text flex items-center gap-3">
          <span class="bg-primary/10 text-primary w-10 h-10 rounded-xl flex items-center justify-center shrink-0">
            <font-awesome-icon :icon="topic.icon" aria-hidden="true" />
          </span>
          <span>{{ t(topic.titleKey) }}</span>
        </h2>
        <p v-if="topic.summaryKey" class="text-text/80 max-w-3xl text-sm leading-relaxed">
          {{ t(topic.summaryKey) }}
        </p>
      </div>

      <RouterLink
        v-if="topic.primaryRoutePath"
        :to="topic.primaryRoutePath"
        class="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2 text-xs font-bold text-primary hover:bg-primary/20 transition-colors"
      >
        <span>{{ t('help.guide.open_page') }}</span>
        <font-awesome-icon icon="fa-solid fa-arrow-right" class="text-[10px]" aria-hidden="true" />
      </RouterLink>
    </div>

    <!-- How to Use Steps -->
    <div v-if="topic.howToKeys && topic.howToKeys.length > 0" class="space-y-4">
      <h3 class="text-xs font-bold uppercase tracking-wider text-text/45">
        {{ t('help.drawer.section_how_to') }}
      </h3>
      <ol class="grid grid-cols-1 gap-3">
        <li
          v-for="(key, index) in topic.howToKeys"
          :key="key"
          class="bg-background rounded-xl p-4 shadow-sm border border-secondary/10 flex gap-4 items-start"
        >
          <span
            class="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold shrink-0 text-sm border border-primary/20"
          >
            {{ index + 1 }}
          </span>
          <p class="text-sm text-text/80 leading-relaxed pt-1">{{ t(key) }}</p>
        </li>
      </ol>
    </div>

    <!-- Metrics Reference -->
    <div v-if="metrics.length > 0" class="space-y-4">
      <h3 class="text-xs font-bold uppercase tracking-wider text-text/45">
        {{ t('help.drawer.section_metrics') }}
      </h3>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <article
          v-for="metric in metrics"
          :key="metric.id"
          class="bg-background rounded-xl p-4 shadow-sm border border-secondary/15 space-y-2.5"
        >
          <h4 class="text-sm font-bold text-text flex items-center gap-2">
            <font-awesome-icon icon="fa-solid fa-info-circle" class="text-primary text-xs" aria-hidden="true" />
            <span>{{ t(metric.titleKey) }}</span>
          </h4>
          <p class="text-xs text-text/75 leading-relaxed">{{ t(metric.summaryKey) }}</p>
          <p
            v-if="metric.formulaKey"
            class="rounded-lg border border-secondary/25 bg-secondary/10 px-2.5 py-1.5 text-[11px] font-mono text-text/85"
          >
            {{ t(metric.formulaKey) }}
          </p>
          <p v-if="metric.readingGuideKey" class="text-[11px] leading-relaxed text-primary flex items-start gap-1.5">
            <font-awesome-icon icon="fa-solid fa-lightbulb" class="text-warning mt-0.5 shrink-0" aria-hidden="true" />
            <span>{{ t(metric.readingGuideKey) }}</span>
          </p>
        </article>
      </div>
    </div>

    <!-- Walkthrough Note -->
    <div
      v-if="topic.tourId"
      class="rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-xs text-text/80 flex items-center gap-3"
    >
      <font-awesome-icon icon="fa-solid fa-play-circle" class="text-primary text-base shrink-0" aria-hidden="true" />
      <span>{{ t('help.guide.tour_available_note') }}</span>
    </div>
  </section>
</template>
