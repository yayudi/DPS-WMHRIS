<script setup lang="ts">
import { computed, defineAsyncComponent, inject, ref, shallowRef, watch } from 'vue'
import { routeLocationKey } from 'vue-router'
import { getRegistryGuideTopicById, getRegistryGuideTopics } from '@/core/application/helpRegistry'
import type { HelpModuleGroup } from '@/core/domain/contextualHelp.types'
import BaseTabs, { type BaseTabItem } from '@/core/presentation/components/ui/BaseTabs.vue'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import GuideRegistryArticle from '../content/guide/GuideRegistryArticle.vue'
import type {
  GuidePermissions,
  GuideStructuredContent,
  GuideTopicId
} from '../content/guide/guide.types'

interface SidebarTopicItem {
  id: GuideTopicId
  labelKey: string
  icon: string
  visible: boolean
}

interface SidebarTopicGroup {
  id: string
  labelKey: string
  items: SidebarTopicItem[]
}

const GuideArticlesId = defineAsyncComponent(() => import('../content/guide/GuideArticlesId.vue'))
const GuideArticlesEn = defineAsyncComponent(() => import('../content/guide/GuideArticlesEn.vue'))

const auth = useAuthStore()
const { t, activeLocale } = useI18n()
const route = inject(routeLocationKey, null)

const activeTab = ref<'panduan' | 'faq'>('panduan')
const activeGuide = ref<GuideTopicId>('pwa')
const openFaqIndex = ref<string | null>(null)
const guideData = shallowRef<GuideStructuredContent | null>(null)

let loadSeq = 0

watch(
  activeLocale,
  async locale => {
    const seq = ++loadSeq
    const mod =
      locale === 'en-US'
        ? await import('../content/guide/guideData.en')
        : await import('../content/guide/guideData.id')
    if (seq === loadSeq) {
      guideData.value = mod.default
    }
  },
  { immediate: true }
)

const activeArticlesComponent = computed(() =>
  activeLocale.value === 'en-US' ? GuideArticlesEn : GuideArticlesId
)

const tabs = computed<BaseTabItem[]>(() => [
  { value: 'panduan', label: t('settings.guide.tab_guide'), icon: 'fa-solid fa-book-open' },
  { value: 'faq', label: t('settings.guide.tab_faq'), icon: 'fa-solid fa-circle-question' }
])

const permissions = computed<GuidePermissions>(() => ({
  canMoveStock: auth.hasPermission('stock_batch.move'),
  canManageAdjustment: auth.hasPermission('stock_adjustment.manage'),
  canManageProduct: auth.hasPermission('product.manage'),
  canViewProductImage: auth.hasPermission('product_image.view'),
  canManageUser: auth.hasPermission('user.manage'),
  canViewReports: auth.hasPermission('report.view')
}))

const getRegistrySidebarItems = (moduleGroup: HelpModuleGroup): SidebarTopicItem[] =>
  getRegistryGuideTopics()
    .filter(topic => topic.moduleGroup === moduleGroup)
    .map(topic => ({
      id: topic.id,
      labelKey: topic.titleKey,
      icon: topic.icon,
      visible: topic.requiredPermission ? auth.hasPermission(topic.requiredPermission) : true
    }))

const activeRegistryTopic = computed(() => getRegistryGuideTopicById(activeGuide.value))

const visibleTopicGroups = computed<SidebarTopicGroup[]>(() => {
  const perms = permissions.value
  const groups: SidebarTopicGroup[] = [
    {
      id: 'main',
      labelKey: 'settings.guide.group_main',
      items: [
        { id: 'pwa', labelKey: 'settings.guide.topic_pwa', icon: 'fa-solid fa-mobile-screen', visible: true },
        { id: 'hotkeys', labelKey: 'common.hotkey.modal_title', icon: 'fa-solid fa-keyboard', visible: true },
        { id: 'search', labelKey: 'settings.guide.topic_search', icon: 'fa-solid fa-search', visible: true },
        { id: 'theme', labelKey: 'common.hotkey.toggle_theme', icon: 'fa-solid fa-palette', visible: true }
      ]
    },
    {
      id: 'analytics',
      labelKey: 'help.guide.group_analytics',
      items: getRegistrySidebarItems('analytics')
    },
    {
      id: 'wms',
      labelKey: 'settings.guide.group_wms',
      items: [
        {
          id: 'movement',
          labelKey: 'settings.guide.topic_movement',
          icon: 'fa-solid fa-truck-fast',
          visible: perms.canMoveStock
        },
        {
          id: 'opname',
          labelKey: 'settings.guide.topic_opname',
          icon: 'fa-solid fa-boxes-stacked',
          visible: perms.canManageAdjustment
        },
        {
          id: 'return',
          labelKey: 'wms.return.manual_return',
          icon: 'fa-solid fa-rotate-left',
          visible: perms.canManageAdjustment
        },
        ...getRegistrySidebarItems('wms')
      ]
    },
    {
      id: 'catalog',
      labelKey: 'settings.guide.group_catalog',
      items: [
        {
          id: 'sticker',
          labelKey: 'settings.guide.topic_sticker',
          icon: 'fa-solid fa-barcode',
          visible: perms.canManageProduct
        },
        {
          id: 'package',
          labelKey: 'settings.guide.topic_package',
          icon: 'fa-solid fa-cubes-stacked',
          visible: perms.canManageProduct
        },
        {
          id: 'media',
          labelKey: 'settings.guide.topic_media',
          icon: 'fa-solid fa-image',
          visible: perms.canViewProductImage
        },
        ...getRegistrySidebarItems('catalog')
      ]
    },
    {
      id: 'hris',
      labelKey: 'settings.guide.group_hris',
      items: [
        {
          id: 'attendance',
          labelKey: 'settings.guide.topic_attendance',
          icon: 'fa-solid fa-clock',
          visible: true
        },
        {
          id: 'shift',
          labelKey: 'settings.guide.topic_shift',
          icon: 'fa-solid fa-calendar-alt',
          visible: perms.canManageUser
        }
      ]
    },
    {
      id: 'settings',
      labelKey: 'help.guide.group_settings',
      items: getRegistrySidebarItems('settings')
    }
  ]

  return groups
    .map(group => ({
      ...group,
      items: group.items.filter(item => item.visible)
    }))
    .filter(group => group.items.length > 0)
})

const visibleTopicIds = computed<Set<GuideTopicId>>(() => {
  const ids = new Set<GuideTopicId>()
  for (const group of visibleTopicGroups.value) {
    for (const item of group.items) {
      ids.add(item.id)
    }
  }
  return ids
})

watch(
  [() => route?.query?.topic, visibleTopicIds],
  ([rawTopic, validIds]) => {
    const requested = typeof rawTopic === 'string' ? rawTopic : null
    if (requested && validIds.has(requested as GuideTopicId)) {
      activeTab.value = 'panduan'
      activeGuide.value = requested as GuideTopicId
      return
    }
    if (!validIds.has(activeGuide.value)) {
      activeGuide.value = 'pwa'
    }
  },
  { immediate: true }
)

const toggleFaq = (index: string): void => {
  openFaqIndex.value = openFaqIndex.value === index ? null : index
}
</script>

<template>
  <div class="p-6 md:p-8 bg-background min-h-[calc(100vh-64px)] overflow-y-auto">
    <div class="max-w-8xl mx-auto">
      <!-- Header Section -->
      <div class="mb-8 border-b border-secondary/20 pb-6">
        <h1 class="text-3xl font-bold text-text flex items-center gap-3">
          <span class="bg-primary/10 text-primary p-2 rounded-lg text-2xl leading-none">
            <font-awesome-icon icon="fa-solid fa-graduation-cap" />
          </span>
          <span>{{ t('settings.guide.title') }}</span>
        </h1>
        <p class="text-text/70 mt-3 max-w-2xl text-base leading-relaxed">
          {{ t('settings.guide.subtitle') }}
        </p>
      </div>

      <!-- Tab Navigation -->
      <div class="mb-8">
        <BaseTabs
          :tabs="tabs"
          :model-value="activeTab"
          @update:model-value="activeTab = $event as 'panduan' | 'faq'"
        />
      </div>

      <!-- TAB CONTENT: GUIDE -->
      <div v-show="activeTab === 'panduan'" class="animate-fade-in">
        <div class="flex flex-col md:flex-row gap-6 md:items-start">
          <!-- Navigation Sidebar -->
          <div class="w-full md:w-64 shrink-0">
            <div class="bg-secondary/5 border border-secondary/10 rounded-xl p-3 sticky top-24">
              <nav class="space-y-1">
                <template v-for="(group, groupIndex) in visibleTopicGroups" :key="group.id">
                  <h3
                    class="text-xs font-bold text-text/40 uppercase tracking-wider mb-3 px-3"
                    :class="groupIndex > 0 ? 'mt-6' : ''"
                  >
                    {{ t(group.labelKey) }}
                  </h3>
                  <button
                    v-for="item in group.items"
                    :key="item.id"
                    type="button"
                    :aria-current="activeGuide === item.id ? 'page' : undefined"
                    @click="activeGuide = item.id"
                    class="w-full text-left px-3 py-2 rounded-lg text-sm font-bold transition-all flex items-center gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                    :class="
                      activeGuide === item.id
                        ? 'bg-primary/10 text-primary border border-primary/20 shadow-sm'
                        : 'text-text/70 hover:bg-secondary/10 border border-transparent'
                    "
                  >
                    <font-awesome-icon :icon="item.icon" class="w-4 opacity-70" /> {{ t(item.labelKey) }}
                  </button>
                </template>
              </nav>
            </div>
          </div>

          <!-- Main Content Area -->
          <div class="flex-grow min-w-0">
            <GuideRegistryArticle v-if="activeRegistryTopic" :topic="activeRegistryTopic" />
            <component
              v-else-if="guideData"
              :is="activeArticlesComponent"
              :active-guide="activeGuide"
              :pwa-steps="guideData.pwaSteps"
              :hotkey-groups="guideData.hotkeyGroups"
              :permissions="permissions"
            />
            <div
              v-else
              class="bg-secondary/5 border border-secondary/20 rounded-2xl p-8 text-sm text-text/60"
            >
              {{ t('settings.guide.loading_content') }}
            </div>
          </div>
        </div>
      </div>

      <!-- TAB CONTENT: FAQ -->
      <div v-show="activeTab === 'faq'" class="animate-fade-in max-w-4xl space-y-8">
        <div v-for="(cat, catIdx) in guideData?.faqCategories ?? []" :key="catIdx">
          <h3 class="text-sm font-bold text-text/40 uppercase tracking-wider mb-4 flex items-center gap-2 px-1">
            <font-awesome-icon :icon="cat.icon" class="opacity-60" /> {{ cat.label }}
          </h3>

          <div class="space-y-3">
            <div
              v-for="(item, itemIdx) in cat.items"
              :key="itemIdx"
              class="bg-secondary/5 border border-secondary/10 rounded-xl overflow-hidden transition-all"
              :class="
                openFaqIndex === `${catIdx}-${itemIdx}` ? 'border-primary/30 shadow-sm' : 'hover:border-secondary/30'
              "
            >
              <!-- Question Button -->
              <button
                type="button"
                :aria-expanded="openFaqIndex === `${catIdx}-${itemIdx}`"
                @click="toggleFaq(`${catIdx}-${itemIdx}`)"
                class="w-full text-left px-5 py-4 flex items-center justify-between gap-4 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50"
              >
                <span class="font-bold text-text text-sm leading-relaxed">{{ item.q }}</span>
                <font-awesome-icon
                  icon="fa-solid fa-chevron-down"
                  class="text-text/30 shrink-0 transition-transform duration-300"
                  :class="
                    openFaqIndex === `${catIdx}-${itemIdx}` ? 'rotate-180 text-primary' : 'group-hover:text-text/50'
                  "
                />
              </button>

              <!-- Answer (Collapsible) -->
              <div
                class="grid transition-all duration-300 ease-in-out"
                :class="
                  openFaqIndex === `${catIdx}-${itemIdx}` ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                "
              >
                <div class="overflow-hidden">
                  <p class="px-5 pb-4 text-sm text-text/70 leading-relaxed border-t border-secondary/10 pt-3">
                    {{ item.a }}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.animate-fade-in {
  animation: fadeIn 0.3s ease-out forwards;
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(10px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
