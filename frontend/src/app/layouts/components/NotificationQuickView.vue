<template>
  <div ref="containerRef" class="relative">
    <BaseIconButton
      size="sm"
      variant="ghost"
      tone="neutral"
      :active="isOpen"
      :aria-label="t('settings.notifications.title')"
      :title="t('settings.notifications.title')"
      :aria-expanded="isOpen"
      aria-haspopup="true"
      @click="togglePopover"
    >
      <font-awesome-icon icon="fa-solid fa-bell" class="text-lg" aria-hidden="true" />
      <span
        v-if="pendingCount > 0"
        class="absolute -top-0.5 -right-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold leading-none text-on-danger bg-danger rounded-full ring-2 ring-surface pointer-events-none"
      >
        {{ pendingCount > 99 ? '99+' : pendingCount }}
      </span>
    </BaseIconButton>

    <!-- Popover -->
    <div
      v-if="isOpen"
      class="absolute right-0 z-[200] mt-2 w-80 bg-surface rounded-lg shadow-xl overflow-hidden border border-border"
    >
      <div class="px-4 py-3 border-b border-border/70 bg-secondary/40 flex justify-between items-center">
        <h3 class="text-sm font-semibold text-text">{{ t('settings.notifications.title') }}</h3>
        <BaseButton
          v-if="pendingCount > 0"
          size="xs"
          variant="link"
          tone="primary"
          @click="markAllAsDone"
        >
          {{ t('settings.notifications.mark_all_done') }}
        </BaseButton>
      </div>

      <div class="max-h-96 overflow-y-auto custom-scrollbar">
        <div v-if="loading" class="p-4 text-center text-muted">
          <font-awesome-icon icon="fa-solid fa-circle-notch" class="animate-spin mr-2" aria-hidden="true" /> {{ t('common.status.loading') }}
        </div>
        <div v-else-if="notifications.length === 0" class="p-4 text-center text-muted text-sm">
          {{ t('settings.notifications.empty') }}
        </div>
        <div v-else>
          <button
            v-for="notif in notifications"
            :key="notif.id"
            type="button"
            class="w-full text-left p-4 border-b border-border/60 hover:bg-secondary/30 focus-visible:outline-none focus-visible:bg-secondary/30 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50 cursor-pointer transition-colors block"
            @click="handleNotificationClick(notif)"
          >
            <div class="flex items-start">
              <div class="flex-shrink-0 mr-3 mt-1">
                <!-- Icon based on type -->
                <font-awesome-icon v-if="notif.type === 'WMS'" icon="fa-solid fa-box" class="text-accent" aria-hidden="true" />
                <font-awesome-icon v-else-if="notif.type === 'HRIS'" icon="fa-solid fa-users" class="text-primary" aria-hidden="true" />
                <font-awesome-icon v-else icon="fa-solid fa-circle-info" class="text-muted" aria-hidden="true" />
              </div>
              <div class="flex-1 min-w-0">
                <p class="text-sm font-semibold text-text truncate">{{ notif.title }}</p>
                <p class="text-sm text-muted line-clamp-2">{{ notif.message }}</p>
                <div
                  v-if="notif.claimed_by && notif.claimed_by !== currentUser?.id"
                  class="mt-1 text-[10px] text-warning-ink bg-warning/10 inline-block px-1.5 py-0.5 rounded border border-warning/20"
                >
                  <font-awesome-icon icon="fa-solid fa-hourglass-half" class="mr-1" aria-hidden="true" /> {{ t('settings.notifications.claimed_by') }}
                  {{ notif.claimed_by_name }}
                </div>
                <p class="text-xs text-muted/70 mt-1">{{ formatTime(notif.created_at) }}</p>
              </div>
            </div>
          </button>
        </div>
      </div>

      <div class="p-2 border-t border-border/70 bg-secondary/40 text-center">
        <BaseButton
          to="/notifications"
          size="sm"
          variant="link"
          tone="primary"
          :block="true"
          @click="isOpen = false"
        >
          {{ t('settings.notifications.view_all') }}
        </BaseButton>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { notificationApi } from '@/modules/settings/infrastructure/notification.api'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import { useFirebaseSync } from '@/core/presentation/composables/useFirebaseSync'
import { useI18n } from '@/core/presentation/composables/useI18n'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'

const { t, d } = useI18n()
const router = useRouter()
const authStore = useAuthStore()
const currentUser = computed(() => authStore.user)
const containerRef = ref(null)
const isOpen = ref(false)
const notifications = ref([])
const pendingCount = ref(0)
const loading = ref(false)

const togglePopover = () => {
  isOpen.value = !isOpen.value
  if (isOpen.value && notifications.value.length === 0) {
    fetchNotifications()
  }
}

const fetchNotifications = async () => {
  try {
    loading.value = true
    const data = await notificationApi.getRecentNotifications(5)
    notifications.value = Array.isArray(data) ? data : data?.data || []
    pendingCount.value = notifications.value.length
  } catch (error) {
    console.error('Failed to fetch notifications:', error)
  } finally {
    loading.value = false
  }
}

const markAllAsDone = async () => {
  try {
    await notificationApi.markAllAsDone()
    notifications.value = []
    pendingCount.value = 0
  } catch (error) {
    console.error('Failed to mark all as done:', error)
  }
}

const markAsDone = async id => {
  try {
    await notificationApi.markAsDone(id)
    notifications.value = notifications.value.filter(n => n.id !== id)
    pendingCount.value = notifications.value.length
  } catch (error) {
    console.error('Failed to mark as done:', error)
  }
}

const handleNotificationClick = async notif => {
  isOpen.value = false

  if (notif.claimed_by && notif.claimed_by !== currentUser.value?.id) {
    return
  }

  if (!notif.claimed_by && notif.target_permission) {
    router.push('/notifications')
    return
  }

  await markAsDone(notif.id)

  if (notif.action_payload && notif.action_payload.url) {
    router.push(notif.action_payload.url)
  }
}

const formatTime = dateString => {
  if (!dateString) return ''
  const date = new Date(dateString)
  const now = new Date()
  const diffInMinutes = Math.floor((now.getTime() - date.getTime()) / 60000)

  if (diffInMinutes < 1) return t('common.time.just_now')
  if (diffInMinutes < 60) return t('common.time.minutes_ago', { n: diffInMinutes })
  if (diffInMinutes < 1440) return t('common.time.hours_ago', { n: Math.floor(diffInMinutes / 60) })
  return d(date)
}

// Firebase Realtime Listener
onMounted(() => {
  fetchNotifications()

  // Close popover when clicking outside (basic implementation)
  document.addEventListener('click', closeOnOutsideClick)
})

onUnmounted(() => {
  document.removeEventListener('click', closeOnOutsideClick)
})

useFirebaseSync(currentUser.value?.permissions || [], 'REFRESH_NOTIFICATIONS', () => {
  // Silent fetch
  notificationApi
    .getRecentNotifications(5)
    .then(data => {
      notifications.value = Array.isArray(data) ? data : data?.data || []
      pendingCount.value = notifications.value.length
    })
    .catch(err => console.error('Silent fetch failed:', err))
})

const closeOnOutsideClick = e => {
  if (containerRef.value && !containerRef.value.contains(e.target) && isOpen.value) {
    isOpen.value = false
  }
}
</script>
