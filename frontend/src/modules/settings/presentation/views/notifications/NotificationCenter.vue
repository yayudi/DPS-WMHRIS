<template>
  <PageContainer max-width="4xl">
    <div class="flex justify-between items-center">
      <h1 class="text-2xl font-bold text-text">{{ t('settings.notifications.center_title') }}</h1>
      <div class="flex gap-2">
        <BaseButton size="sm" variant="soft" tone="primary" @click="markAllAsDone">
          {{ t('settings.notifications.mark_all_done') }}
        </BaseButton>
        <BaseButton size="sm" variant="outline" tone="neutral" icon="fa-solid fa-gear" to="/notifications/preferences">
          {{ t('common.btn.settings') }}
        </BaseButton>
      </div>
    </div>

    <SurfaceCard variant="table" class="min-h-[400px]">
      <template #toolbar>
        <div class="flex overflow-x-auto -my-1" role="tablist">
          <button
            v-for="tab in tabs"
            :key="tab.value"
            type="button"
            role="tab"
            :aria-selected="activeTab === tab.value"
            @click="activeTab = tab.value"
            class="px-5 py-2.5 font-medium text-sm border-b-2 whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50"
            :class="
              activeTab === tab.value
                ? 'border-primary text-primary-ink'
                : 'border-transparent text-muted hover:text-text hover:border-border'
            "
          >
            <font-awesome-icon :icon="['fas', tab.icon.replace('fa-', '')]" class="mr-2" /> {{ tab.label }}
          </button>
        </div>
      </template>

      <div v-if="loading" class="flex justify-center items-center h-48 text-muted">
        <font-awesome-icon icon="fa-solid fa-spinner" class="fa-spin fa-2x" />
      </div>

      <div v-else-if="notifications.length === 0" class="flex flex-col items-center justify-center h-64 text-muted">
        <font-awesome-icon icon="fa-solid fa-bell-slash" class="fa-3x mb-4 opacity-50" />
        <p class="text-lg">{{ t('settings.notifications.empty_category') }}</p>
      </div>

      <div v-else class="divide-y divide-border/60">
        <div
          v-for="notif in notifications"
          :key="notif.id"
          class="p-5 hover:bg-primary/5 transition-colors flex flex-col sm:flex-row gap-4"
          :class="{ 'bg-primary/5': !notif.is_done }"
        >
          <div class="flex-shrink-0 pt-1">
            <div class="w-10 h-10 rounded-full flex items-center justify-center" :class="getIconBgClass(notif.type)">
              <font-awesome-icon
                :icon="['fas', getIconClass(notif.type).split(' ')[0].replace('fa-', '')]"
                :class="getIconClass(notif.type).split(' ')[1]"
              />
            </div>
          </div>

          <div class="flex-1">
            <div class="flex justify-between items-start mb-1">
              <h3 class="text-base font-semibold" :class="!notif.is_done ? 'text-text' : 'text-text/80'">
                {{ notif.title }}
                <span v-if="!notif.is_done" class="ml-2 inline-flex w-2 h-2 rounded-full bg-danger"></span>
              </h3>
              <span class="text-xs text-muted whitespace-nowrap ml-4">{{ formatTime(notif.created_at) }}</span>
            </div>

            <p class="text-sm mb-3" :class="!notif.is_done ? 'text-text' : 'text-muted'">
              {{ notif.message }}
            </p>

            <div
              v-if="notif.is_done && notif.completed_by_name"
              class="mb-3 text-xs text-primary bg-primary/10 inline-block px-2 py-1 rounded border border-primary/20"
            >
              <font-awesome-icon icon="fa-solid fa-check-circle" class="mr-1" />
              {{ t('settings.notifications.completed_by', { name: notif.completed_by_name, time: formatTime(notif.completed_at) }) }}
            </div>

            <div
              v-if="!notif.is_done && notif.claimed_by && notif.claimed_by !== currentUser?.id"
              class="mb-3 text-xs text-warning-ink bg-warning/10 inline-block px-2 py-1 rounded border border-warning/20"
            >
              <font-awesome-icon icon="fa-solid fa-hourglass-half" class="mr-1" />
              {{ t('settings.notifications.claimed_by_user', { name: notif.claimed_by_name }) }}
            </div>

            <div
              class="flex flex-wrap gap-2"
              v-if="!notif.is_done && (!notif.claimed_by || notif.claimed_by === currentUser?.id)"
            >
              <BaseButton
                v-if="!notif.claimed_by && notif.target_permission"
                size="xs"
                variant="solid"
                tone="warning"
                icon="fa-solid fa-hand-paper"
                @click="claimTask(notif.id)"
              >
                {{ t('settings.notifications.claim_task') }}
              </BaseButton>

              <BaseButton
                v-if="notif.action_payload && (!notif.target_permission || notif.claimed_by === currentUser?.id)"
                size="xs"
                variant="solid"
                tone="primary"
                icon="fa-solid fa-arrow-right"
                @click="handleAction(notif)"
              >
                {{ t('settings.notifications.follow_up') }}
              </BaseButton>
            </div>
          </div>

          <div
            class="flex-shrink-0 flex items-center sm:items-start mt-2 sm:mt-0"
            v-if="!notif.is_done && (!notif.claimed_by || notif.claimed_by === currentUser?.id)"
          >
            <BaseIconButton
              v-if="!notif.target_permission || notif.claimed_by === currentUser?.id"
              size="xs"
              variant="ghost"
              tone="primary"
              icon="fa-solid fa-check"
              :title="t('settings.notifications.mark_done')"
              :aria-label="t('settings.notifications.mark_done')"
              @click="markAsDone(notif.id)"
            />
          </div>
        </div>
      </div>
    </SurfaceCard>
  </PageContainer>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'
import PageContainer from '@/core/presentation/components/ui/PageContainer.vue'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'
import { useRouter } from 'vue-router'
import { notificationApi } from '../../../infrastructure/notification.api'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import { useFirebaseSync } from '@/core/presentation/composables/useFirebaseSync'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { cue } from '@/core/presentation/composables/useCue'

const { t, d } = useI18n()
const router = useRouter()
const authStore = useAuthStore()
const currentUser = computed(() => authStore.user)

const loading = ref(true)
const notifications = ref([])
const activeTab = ref('ALL')

const tabs = computed(() => [
  { label: t('common.filter.all'), value: 'ALL', icon: 'fa-inbox' },
  { label: 'WMS', value: 'WMS', icon: 'fa-box' },
  { label: 'HRIS', value: 'HRIS', icon: 'fa-users' },
  { label: t('settings.notifications.tab_system'), value: 'SYSTEM', icon: 'fa-server' }
])

const fetchNotifications = async () => {
  loading.value = true
  try {
    const data = await notificationApi.getNotifications(1, 100, activeTab.value)
    notifications.value = data.data
  } catch (error) {
    console.error('Failed to fetch notifications:', error)
  } finally {
    loading.value = false
  }
}

watch(activeTab, () => {
  fetchNotifications()
})

onMounted(() => {
  fetchNotifications()
})
useFirebaseSync(currentUser.value?.permissions || [], 'REFRESH_NOTIFICATIONS', () => {
  notificationApi.getNotifications(1, 100, activeTab.value)
    .then(data => {
      notifications.value = data.data
    })
    .catch(err => console.error('Silent fetch failed:', err))
})

const markAllAsDone = async () => {
  try {
    await notificationApi.markAllAsDone()
    notifications.value.forEach(n => (n.is_done = 1))
  } catch (error) {
    console.error('Failed to mark all as done:', error)
  }
}

const markAsDone = async id => {
  try {
    await notificationApi.markAsDone(id)
    const notif = notifications.value.find(n => n.id === id)
    if (notif) notif.is_done = 1
  } catch (error) {
    console.error('Failed to mark as done:', error)
  }
}

const handleAction = async notif => {
  await markAsDone(notif.id)
  if (notif.action_payload && notif.action_payload.url) {
    router.push(notif.action_payload.url)
  }
}

const claimTask = async id => {
  try {
    const data = await notificationApi.claimNotification(id)
    if (data.success) {
      fetchNotifications()
    }
  } catch (error) {
    console.error('Failed to claim task:', error)
    await cue.alert(error.response?.data?.message || t('settings.notifications.claim_failed'), '', 'error')
    fetchNotifications()
  }
}

const getIconClass = type => {
  if (type === 'WMS') return 'fa-box text-accent'
  if (type === 'HRIS') return 'fa-users text-primary'
  return 'fa-circle-info text-text'
}

const getIconBgClass = type => {
  if (type === 'WMS') return 'bg-accent/10'
  if (type === 'HRIS') return 'bg-primary/10'
  return 'bg-secondary'
}

const formatTime = dateString => {
  if (!dateString) return ''
  const date = new Date(dateString)
  const now = new Date()
  const diffInMinutes = Math.floor((now.getTime() - date.getTime()) / 60000)

  if (diffInMinutes < 1) return t('common.time.just_now')
  if (diffInMinutes < 60) return t('common.time.minutes_ago', { n: diffInMinutes })
  if (diffInMinutes < 1440) return t('common.time.hours_ago', { n: Math.floor(diffInMinutes / 60) })
  if (diffInMinutes < 2880) return t('common.time.yesterday')

  return d(date, { day: 'numeric', month: 'short' })
}
</script>
