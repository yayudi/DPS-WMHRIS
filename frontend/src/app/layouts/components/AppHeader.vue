<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { RouterLink } from 'vue-router'
import ThemeSwitcher from '@/core/presentation/components/ui/ThemeSwitcher.vue'
import LanguageSwitcher from '@/core/presentation/components/ui/LanguageSwitcher.vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'
import NotificationQuickView from './NotificationQuickView.vue'
import JobManager from '@/core/presentation/components/shared/JobManager.vue'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import { usePwaInstall } from '@/core/presentation/composables/usePwaInstall'
import { useAppHotkeys, isCheatSheetOpen } from '@/core/presentation/composables/useAppHotkeys'
import { useContextualHelp } from '@/core/presentation/composables/useContextualHelp'
import { getPageHelpByRoute } from '@/core/application/helpRegistry'
import HotkeyCheatSheet from '@/core/presentation/components/ui/HotkeyCheatSheet.vue'
import ContextualHelpDrawer from '@/core/presentation/components/ui/ContextualHelpDrawer.vue'
import { defineAsyncComponent } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from '@/core/presentation/composables/useI18n'

const { t } = useI18n()

const StickerGeneratorModal = defineAsyncComponent(() => import('@/modules/master_data/presentation/components/stickers/StickerGeneratorModal.vue'))
const SalesSimulationModal = defineAsyncComponent(() => import('@/modules/wms/presentation/components/shared/SalesSimulationModal.vue'))

const route = useRoute()

const SEGMENT_ACRONYMS: Record<string, string> = {
  wms: 'WMS'
}

const formatSegment = (segment: string): string => {
  if (!segment) return ''
  return segment
    .split('-')
    .map(word => SEGMENT_ACRONYMS[word.toLowerCase()] ?? word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

const breadcrumbs = computed(() => {
  const paths = route.path.split('/').filter(p => p)
  let currentPath = ''
  return paths.map((p, index) => {
    currentPath += `/${p}`
    return {
      path: currentPath,
      name: formatSegment(p),
      isLast: index === paths.length - 1
    }
  })
})
const dropdownContainer = ref<HTMLElement | null>(null)
const isDropdownOpen = ref(false)
const isStickerModalOpen = ref(false)
const isSimulationModalOpen = ref(false)
const emit = defineEmits<{ logout: [] }>()
const auth = useAuthStore()
const { isInstallable, installPwa } = usePwaInstall()
const { isDrawerOpen, toggleDrawer, closeDrawer, endTour } = useContextualHelp()

const hasPageHelp = computed(() => Boolean(getPageHelpByRoute(typeof route.name === 'string' ? route.name : undefined)))

useAppHotkeys(handleLogout)

const displayName = computed(() => {
  if (auth.user && auth.user.nickname) {
    const nickname = auth.user.nickname
    return nickname.charAt(0).toUpperCase() + nickname.slice(1)
  }
  return t('auth.profile.my_account')
})

function handleLogout(): void {
  isDropdownOpen.value = false
  isCheatSheetOpen.value = false
  closeDrawer()
  endTour(false)
  emit('logout')
}

function handleClickOutside(event: MouseEvent): void {
  const target = event.target instanceof Element ? event.target : null
  if (!target) return
  const teleportedDropdown = target.closest('.z-\\[9999\\]')
  if (teleportedDropdown) return

  if (dropdownContainer.value && !dropdownContainer.value.contains(target)) {
    isDropdownOpen.value = false
  }
}

onMounted(() => {
  document.addEventListener('mousedown', handleClickOutside)
})

onUnmounted(() => {
  document.removeEventListener('mousedown', handleClickOutside)
  isCheatSheetOpen.value = false
  closeDrawer()
  endTour(false)
})
</script>

<template>
  <header class="bg-surface py-1 md:py-2 px-3 sm:px-6 border-b border-border/70 shadow-md z-40 shrink-0 w-full">
    <nav class="w-full flex justify-between items-center">
      <div class="flex items-center gap-4">
        <nav
          class="hidden md:flex items-center text-sm font-medium text-muted"
          :aria-label="t('common.a11y.breadcrumb')"
        >
          <ol class="inline-flex items-center">
            <li class="inline-flex items-center">
              <router-link
                to="/"
                :aria-label="t('nav.wms')"
                class="rounded-md p-1 hover:text-primary transition-colors inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              >
                <font-awesome-icon icon="fa-solid fa-home" class="text-lg" aria-hidden="true" />
              </router-link>
            </li>
            <li v-for="crumb in breadcrumbs" :key="crumb.path" class="flex items-center">
              <font-awesome-icon icon="fa-solid fa-chevron-right" class="text-text/40 mx-2 text-[10px]" aria-hidden="true" />
              <router-link
                v-if="!crumb.isLast"
                :to="crumb.path"
                class="rounded px-1 py-0.5 hover:text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              >
                {{ crumb.name }}
              </router-link>
              <span v-else class="text-primary font-bold">{{ crumb.name }}</span>
            </li>
          </ol>
        </nav>
      </div>

      <div class="flex items-center gap-1 sm:gap-1.5 shrink-0" data-testid="header-actions">
        <!-- Quick Tools -->
        <BaseIconButton
          v-if="auth.hasPermission('product_price.view')"
          size="sm"
          variant="ghost"
          tone="neutral"
          icon="fa-solid fa-calculator"
          icon-class="text-lg"
          :aria-label="t('nav.price_simulation')"
          :title="t('nav.price_simulation')"
          class="hidden sm:inline-flex"
          @click="isSimulationModalOpen = true"
        />

        <BaseIconButton
          size="sm"
          variant="ghost"
          tone="neutral"
          icon="fa-solid fa-print"
          icon-class="text-lg"
          :aria-label="t('nav.batch_sticker_generator')"
          :title="t('nav.batch_sticker_generator')"
          class="hidden sm:inline-flex"
          @click="isStickerModalOpen = true"
        />

        <span class="hidden sm:block h-5 w-px bg-border/60 mx-0.5" aria-hidden="true"></span>

        <!-- Contextual Help -->
        <BaseIconButton
          size="sm"
          variant="ghost"
          tone="neutral"
          icon="fa-solid fa-circle-question"
          icon-class="text-lg"
          data-testid="header-help-button"
          :active="isDrawerOpen"
          :dot="hasPageHelp"
          dot-test-id="header-help-dot"
          :title="t('help.drawer.title')"
          :aria-label="t('help.drawer.title')"
          :aria-expanded="isDrawerOpen"
          @click="toggleDrawer"
        />

        <span class="hidden sm:block h-5 w-px bg-border/60 mx-0.5" aria-hidden="true"></span>

        <!-- Live Activity & Alerts -->
        <JobManager />
        <NotificationQuickView />

        <span class="hidden sm:block h-5 w-px bg-border/60 mx-0.5" aria-hidden="true"></span>

        <!-- Account & Preferences -->
        <div class="relative" ref="dropdownContainer">
          <BaseButton
            size="sm"
            variant="ghost"
            tone="neutral"
            data-testid="header-user-menu-button"
            :active="isDropdownOpen"
            :aria-expanded="isDropdownOpen"
            aria-haspopup="menu"
            :title="t('nav.user_dropdown')"
            @click="isDropdownOpen = !isDropdownOpen"
          >
            <template #icon>
              <font-awesome-icon icon="fa-solid fa-user-circle" class="text-lg shrink-0" aria-hidden="true" />
            </template>
            <span class="hidden sm:inline font-medium">{{ displayName }}</span>
            <template #trailing>
              <font-awesome-icon
                icon="fa-solid fa-chevron-down"
                class="text-[11px] transition-transform duration-200 shrink-0"
                :class="isDropdownOpen && 'rotate-180'"
                aria-hidden="true"
              />
            </template>
          </BaseButton>

          <div
            v-if="isDropdownOpen"
            role="menu"
            class="absolute right-0 mt-2 w-64 bg-surface border border-border rounded-lg shadow-xl py-2 z-40"
          >
            <RouterLink
              to="/account"
              role="menuitem"
              @click="isDropdownOpen = false"
              class="w-full text-left px-4 py-2 text-sm text-text/90 hover:bg-secondary/40 focus-visible:outline-none focus-visible:bg-secondary/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50 flex items-center gap-3 transition-colors"
            >
              <font-awesome-icon icon="fa-solid fa-user-cog" class="w-4 text-muted" aria-hidden="true" />
              <span>{{ t('auth.profile.title') }}</span>
            </RouterLink>

            <RouterLink
              to="/guide"
              role="menuitem"
              @click="isDropdownOpen = false"
              class="w-full text-left px-4 py-2 text-sm text-text/90 hover:bg-secondary/40 focus-visible:outline-none focus-visible:bg-secondary/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50 flex items-center gap-3 transition-colors"
            >
              <font-awesome-icon icon="fa-solid fa-book" class="w-4 text-muted" aria-hidden="true" />
              <span>{{ t('settings.guide.title') }}</span>
            </RouterLink>

            <button
              type="button"
              role="menuitem"
              data-testid="header-shortcuts-menuitem"
              @click="isDropdownOpen = false; isCheatSheetOpen = true"
              class="w-full text-left px-4 py-2 text-sm text-text/90 hover:bg-secondary/40 focus-visible:outline-none focus-visible:bg-secondary/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50 flex items-center gap-3 transition-colors cursor-pointer"
            >
              <font-awesome-icon icon="fa-solid fa-keyboard" class="w-4 text-muted" aria-hidden="true" />
              <span>{{ t('nav.keyboard_shortcuts') }}</span>
            </button>

            <div class="px-4 py-2 border-t border-border/60 mt-2 flex flex-col gap-3">
              <!-- Install PWA Button (Visible only if available) -->
              <BaseButton
                v-if="isInstallable"
                size="sm"
                variant="solid"
                tone="primary"
                :block="true"
                icon="fa-solid fa-download"
                @click="installPwa"
              >
                {{ t('common.pwa.install') }}
              </BaseButton>
              <LanguageSwitcher variant="inline" />
              <ThemeSwitcher />
            </div>

            <div class="border-t border-border/60 mt-2 pt-2">
              <button
                type="button"
                role="menuitem"
                data-testid="header-logout-button"
                @click="handleLogout"
                class="w-full text-left px-4 py-2 text-sm font-medium text-danger-ink hover:bg-danger/10 focus-visible:outline-none focus-visible:bg-danger/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-danger/50 flex items-center gap-3 transition-colors cursor-pointer"
              >
                <font-awesome-icon icon="fa-solid fa-sign-out-alt" class="w-4" aria-hidden="true" />
                <span>{{ t('auth.logout.btn') }}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </nav>

    <!-- Hotkey Cheat Sheet Modal & Contextual Help Drawer -->
    <HotkeyCheatSheet />
    <ContextualHelpDrawer />

    <SalesSimulationModal :show="isSimulationModalOpen" @close="isSimulationModalOpen = false" />
    <StickerGeneratorModal :show="isStickerModalOpen" :initialProduct="null" @close="isStickerModalOpen = false" />
  </header>
</template>
