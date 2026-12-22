<script setup lang="ts">
import { computed, inject, nextTick, ref, watch } from 'vue'
import { RouterLink, routeLocationKey } from 'vue-router'
import { getHelpMetric, getPageHelpByRoute } from '@/core/application/helpRegistry'
import type { HelpMetricDefinition } from '@/core/domain/contextualHelp.types'
import { isCheatSheetOpen } from '@/core/presentation/composables/useAppHotkeys'
import { useContextualHelp } from '@/core/presentation/composables/useContextualHelp'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useOverlayLayer } from '@/core/presentation/composables/useOverlayStack'
import { Z_LAYER } from '@/core/presentation/constants/zLayers'
import { useAuthStore } from '@/modules/auth/application/auth.store'

const { t } = useI18n()
const auth = useAuthStore()
const route = inject(routeLocationKey, null)

const { isDrawerOpen, closeDrawer, startTour, hasMountedTourTargets } = useContextualHelp()

const tourAvailable = ref(false)

const activeTopic = computed(() => getPageHelpByRoute(route?.name))

const canOpenTopicGuide = computed(() => {
  const perm = activeTopic.value?.requiredPermission
  if (!perm) return true
  return auth.hasPermission(perm)
})

const activeMetrics = computed<HelpMetricDefinition[]>(() => {
  const ids = activeTopic.value?.metricIds
  if (!ids || ids.length === 0) return []
  return ids.map(id => getHelpMetric(id))
})

const hasFullContent = computed(() => Boolean(activeTopic.value?.summaryKey))

const isVisibleTopic = computed(() => Boolean(activeTopic.value && (hasFullContent.value || canOpenTopicGuide.value)))

const guideLink = computed(() => {
  const topicId = activeTopic.value?.guideTopicId
  if (topicId && canOpenTopicGuide.value) {
    return { path: '/guide', query: { topic: topicId } }
  }
  return { path: '/guide' }
})

const drawerZIndex = Z_LAYER.popover

useOverlayLayer(isDrawerOpen, {
  kind: 'menu',
  onDismiss: closeDrawer,
  getZIndex: () => drawerZIndex
})

async function syncTourAvailability(): Promise<void> {
  await nextTick()
  const tourId = activeTopic.value?.tourId
  if (!tourId) {
    tourAvailable.value = false
    return
  }
  tourAvailable.value = hasMountedTourTargets(tourId)
}

watch(
  [isDrawerOpen, () => route?.fullPath],
  ([open]) => {
    if (!open) return
    isCheatSheetOpen.value = false
    void syncTourAvailability()
  },
  { immediate: true }
)

function handleStartTour(): void {
  const tourId = activeTopic.value?.tourId
  if (!tourId) return
  startTour(tourId)
}

function handleOpenCheatSheet(): void {
  closeDrawer()
  isCheatSheetOpen.value = true
}
</script>

<template>
  <Teleport to="body">
    <Transition name="help-drawer-fade">
      <div
        v-if="isDrawerOpen"
        class="fixed inset-0 flex justify-end"
        :style="{ zIndex: drawerZIndex }"
        role="dialog"
        aria-modal="true"
        :aria-label="t('help.drawer.title')"
      >
        <div
          class="absolute inset-0 bg-text/30 backdrop-blur-[1px]"
          aria-hidden="true"
          @click="closeDrawer"
        />

        <aside
          class="relative flex h-full w-full max-w-md flex-col border-l border-secondary/30 bg-background text-text shadow-2xl"
          @click.stop
        >
          <!-- Header -->
          <header class="flex items-start justify-between gap-3 border-b border-secondary/20 px-5 py-4 shrink-0">
            <div class="flex items-center gap-3 min-w-0">
              <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <font-awesome-icon
                  :icon="isVisibleTopic && activeTopic ? activeTopic.icon : 'fa-solid fa-circle-question'"
                  aria-hidden="true"
                />
              </span>
              <div class="min-w-0">
                <p class="text-[10px] font-bold uppercase tracking-wider text-text/45">
                  {{ t('help.drawer.title') }}
                </p>
                <h2 class="truncate text-base font-bold text-text">
                  {{ isVisibleTopic && activeTopic ? t(activeTopic.titleKey) : t('help.drawer.fallback_title') }}
                </h2>
              </div>
            </div>

            <button
              type="button"
              class="shrink-0 rounded-lg p-1.5 text-text/50 hover:bg-secondary/20 hover:text-text transition-colors"
              :aria-label="t('common.btn.close')"
              @click="closeDrawer"
            >
              <font-awesome-icon icon="fa-solid fa-xmark" class="text-base" aria-hidden="true" />
            </button>
          </header>

          <!-- Scrollable Body -->
          <div class="flex-1 overflow-y-auto px-5 py-5 space-y-6 custom-scrollbar">
            <template v-if="activeTopic && hasFullContent">
              <p v-if="activeTopic.summaryKey" class="text-sm leading-relaxed text-text/80">
                {{ t(activeTopic.summaryKey) }}
              </p>

              <!-- Walkthrough Action -->
              <div v-if="activeTopic.tourId">
                <button
                  v-if="tourAvailable"
                  type="button"
                  class="w-full flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-background shadow-sm hover:bg-primary/90 transition-colors"
                  @click="handleStartTour"
                >
                  <font-awesome-icon icon="fa-solid fa-play-circle" aria-hidden="true" />
                  <span>{{ t('help.drawer.start_tour') }}</span>
                </button>
                <p
                  v-else
                  class="rounded-xl border border-secondary/30 bg-secondary/10 px-3.5 py-2.5 text-xs text-text/65 leading-relaxed"
                >
                  <font-awesome-icon icon="fa-solid fa-info-circle" class="mr-1.5 text-primary" aria-hidden="true" />
                  {{ t('help.drawer.tour_waiting_target') }}
                </p>
              </div>

              <!-- How to Use -->
              <section v-if="activeTopic.howToKeys && activeTopic.howToKeys.length > 0" class="space-y-2.5">
                <h3 class="text-xs font-bold uppercase tracking-wider text-text/45">
                  {{ t('help.drawer.section_how_to') }}
                </h3>
                <ol class="space-y-2">
                  <li
                    v-for="(key, index) in activeTopic.howToKeys"
                    :key="key"
                    class="flex items-start gap-3 rounded-xl border border-secondary/20 bg-secondary/5 p-3 text-xs leading-relaxed text-text/80"
                  >
                    <span
                      class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-bold text-primary"
                    >
                      {{ index + 1 }}
                    </span>
                    <span>{{ t(key) }}</span>
                  </li>
                </ol>
              </section>

              <!-- Metrics Glossary -->
              <section v-if="activeMetrics.length > 0" class="space-y-2.5">
                <h3 class="text-xs font-bold uppercase tracking-wider text-text/45">
                  {{ t('help.drawer.section_metrics') }}
                </h3>
                <div class="space-y-2.5">
                  <article
                    v-for="metric in activeMetrics"
                    :key="metric.id"
                    class="rounded-xl border border-secondary/20 bg-secondary/5 p-3.5 space-y-2"
                  >
                    <h4 class="text-xs font-bold text-text">{{ t(metric.titleKey) }}</h4>
                    <p class="text-xs leading-relaxed text-text/75">{{ t(metric.summaryKey) }}</p>
                    <p
                      v-if="metric.formulaKey"
                      class="rounded-lg border border-secondary/30 bg-background px-2.5 py-1.5 text-[11px] font-mono text-text/85"
                    >
                      {{ t(metric.formulaKey) }}
                    </p>
                    <p v-if="metric.readingGuideKey" class="text-[11px] leading-relaxed text-primary">
                      <font-awesome-icon icon="fa-solid fa-lightbulb" class="mr-1 text-warning" aria-hidden="true" />
                      {{ t(metric.readingGuideKey) }}
                    </p>
                  </article>
                </div>
              </section>
            </template>

            <!-- Legacy /guide Topic Bridge -->
            <template v-else-if="activeTopic && activeTopic.guideTopicId && canOpenTopicGuide">
              <div class="rounded-xl border border-primary/20 bg-primary/5 p-4 space-y-2">
                <p class="text-sm font-bold text-text">{{ t(activeTopic.titleKey) }}</p>
                <p class="text-xs leading-relaxed text-text/75">
                  {{ t('help.drawer.legacy_guide_hint') }}
                </p>
              </div>
            </template>

            <!-- Generic Fallback for Unmapped Routes -->
            <template v-else>
              <div class="rounded-xl border border-secondary/20 bg-secondary/5 p-4 space-y-2">
                <p class="text-sm leading-relaxed text-text/80">
                  {{ t('help.drawer.fallback_desc') }}
                </p>
              </div>
            </template>

            <!-- Quick Global Tips -->
            <section class="space-y-2 pt-2 border-t border-secondary/20">
              <h3 class="text-xs font-bold uppercase tracking-wider text-text/45">
                {{ t('help.drawer.section_quick_tips') }}
              </h3>
              <button
                type="button"
                class="w-full flex items-center justify-between rounded-xl border border-secondary/20 bg-secondary/5 px-3.5 py-2.5 text-left text-xs font-medium text-text/80 hover:border-primary/40 hover:text-primary transition-colors"
                @click="handleOpenCheatSheet"
              >
                <span class="flex items-center gap-2.5">
                  <font-awesome-icon icon="fa-solid fa-keyboard" class="text-primary" aria-hidden="true" />
                  <span>{{ t('nav.keyboard_shortcuts') }}</span>
                </span>
                <kbd class="rounded border border-secondary/40 bg-background px-1.5 py-0.5 font-mono text-[10px] text-text/70">
                  Alt+Q
                </kbd>
              </button>
            </section>
          </div>

          <!-- Footer -->
          <footer class="border-t border-secondary/20 px-5 py-4 bg-background shrink-0">
            <RouterLink
              :to="guideLink"
              class="flex w-full items-center justify-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2.5 text-sm font-bold text-primary hover:bg-primary/20 transition-colors"
              @click="closeDrawer"
            >
              <font-awesome-icon icon="fa-solid fa-book-open" aria-hidden="true" />
              <span>{{ t('help.drawer.open_full_guide') }}</span>
            </RouterLink>
          </footer>
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.help-drawer-fade-enter-active,
.help-drawer-fade-leave-active {
  transition: opacity 0.2s ease;
}

.help-drawer-fade-enter-active aside,
.help-drawer-fade-leave-active aside {
  transition: transform 0.22s ease;
}

.help-drawer-fade-enter-from,
.help-drawer-fade-leave-to {
  opacity: 0;
}

.help-drawer-fade-enter-from aside,
.help-drawer-fade-leave-to aside {
  transform: translateX(100%);
}
</style>
