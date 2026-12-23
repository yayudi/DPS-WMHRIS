<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterView, useRouter, useRoute } from 'vue-router'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'
import { resolveRouteDocumentTitle } from '@/app/router'
import AppHeader from '@/app/layouts/components/AppHeader.vue'
import GlobalSidebar from '@/app/layouts/components/GlobalSidebar.vue'
import { useTheme } from '@/core/presentation/composables/useTheme'
import { useLanguageHotkey } from '@/core/presentation/composables/useAppHotkeys'
import PwaUpdatePrompt from '@/core/presentation/components/ui/PwaUpdatePrompt.vue'
import PwaInstallBanner from '@/core/presentation/components/ui/PwaInstallBanner.vue'
import ToastContainer from '@/core/presentation/components/ui/ToastContainer.vue'
import DialogContainer from '@/core/presentation/components/ui/DialogContainer.vue'
import HelpWalkthroughOverlay from '@/core/presentation/components/ui/HelpWalkthroughOverlay.vue'
import JobManager from '@/core/presentation/components/shared/JobManager.vue'
import { useMobile } from '@/core/presentation/composables/useMobile'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const localeStore = useLocaleStore()
const { initTheme } = useTheme()
useLanguageHotkey()
const { isMobile } = useMobile()
const showHeader = computed(() => route.name && route.name !== 'Login' && auth.isAuthenticated)
const showLayout = computed(() => showHeader.value && !route.meta.hideLayout)
const isSidebarCollapsed = ref(true)
const isLoggingOut = ref(false)

watch(
  [() => route.meta.titleKey, () => localeStore.dictionary],
  () => {
    if (typeof document !== 'undefined') {
      document.title = resolveRouteDocumentTitle(route.meta, localeStore.dictionary)
    }
  },
  { immediate: true }
)

onMounted(() => {
  initTheme()
})

async function handleLogout(): Promise<void> {
  if (isLoggingOut.value) return
  isLoggingOut.value = true
  try {
    await auth.logout()
    await router.replace('/login')
  } finally {
    isLoggingOut.value = false
  }
}
</script>

<template>
  <div class="bg-background text-text h-screen font-sans flex overflow-hidden w-full">
    <PwaUpdatePrompt />
    <PwaInstallBanner />
    <ToastContainer />
    <DialogContainer />
    <HelpWalkthroughOverlay v-if="showHeader" />

    <template v-if="showLayout">
      <GlobalSidebar :is-collapsed="isSidebarCollapsed" @toggle="isSidebarCollapsed = !isSidebarCollapsed" />

      <div class="flex-1 flex flex-col min-w-0 h-screen overflow-hidden">
        <AppHeader @logout="handleLogout" />
        <JobManager />

        <main class="flex-1 overflow-y-auto bg-secondary/5 relative flex flex-col" :class="isMobile ? 'p-2' : 'p-6'">
          <div class="mx-auto w-full flex-1 flex flex-col min-h-0">
            <RouterView />
          </div>
        </main>
      </div>
    </template>

    <template v-else>
      <div class="flex-1 h-screen overflow-y-auto custom-scrollbar">
        <AppHeader v-if="showHeader" @logout="handleLogout" />
        <JobManager v-if="showHeader" />
        <RouterView />
      </div>
    </template>
  </div>
</template>
