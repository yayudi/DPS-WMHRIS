<template>
  <PageContainer max-width="2xl">
    <div>
      <BaseButton size="sm" variant="ghost" tone="neutral" icon="fa-solid fa-arrow-left" class="mb-3" @click="router.back()">
        {{ t('common.btn.back') }}
      </BaseButton>
      <h1 class="text-2xl font-bold text-text">{{ t('settings.notifications.pref_title') }}</h1>
      <p class="text-muted mt-1 text-sm">{{ t('settings.notifications.pref_subtitle') }}</p>
    </div>

    <SurfaceCard variant="table">
      <div v-if="loading" class="flex justify-center items-center h-32 text-muted">
        <font-awesome-icon icon="fa-solid fa-spinner" class="fa-spin fa-2x" />
      </div>

      <div v-else class="divide-y divide-border/60">
        <div
          v-for="(pref, index) in preferences"
          :key="pref.type"
          class="p-5 flex items-center justify-between"
        >
          <div class="pr-4">
            <h3 class="font-semibold text-text flex items-center">
              <font-awesome-icon
                :icon="['fas', getIconClass(pref.type).split(' ')[0].replace('fa-', '')]"
                class="mr-2 w-5 text-center"
                :class="getIconClass(pref.type).split(' ')[1]"
              />
              {{ getTitle(pref.type) }}
            </h3>
            <p class="text-sm text-muted mt-1">{{ getDescription(pref.type) }}</p>
          </div>

          <div class="flex-shrink-0">
            <BaseSwitch
              :model-value="Boolean(pref.is_enabled)"
              :aria-label="t('settings.notifications.use_setting')"
              tone="primary"
              @update:model-value="() => togglePreference(index)"
            />
          </div>
        </div>
      </div>

      <template #footer>
        <div class="px-5 py-3 flex justify-end">
          <BaseButton
            variant="solid"
            tone="primary"
            :loading="saving"
            :loading-text="t('common.status.saving')"
            @click="savePreferences"
          >
            {{ t('common.btn.save_changes') }}
          </BaseButton>
        </div>
      </template>
    </SurfaceCard>
  </PageContainer>
</template>

<script setup>
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseSwitch from '@/core/presentation/components/ui/BaseSwitch.vue'
import PageContainer from '@/core/presentation/components/ui/PageContainer.vue'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'
import { notificationApi } from '../../../infrastructure/notification.api'
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useToast } from '@/core/presentation/composables/useToast'
import { useI18n } from '@/core/presentation/composables/useI18n'

const { t } = useI18n()
const router = useRouter()
const loading = ref(true)
const saving = ref(false)
const preferences = ref([])
const { toast } = useToast()

onMounted(async () => {
  try {
    const data = await notificationApi.getPreferences()
    preferences.value = data
  } catch {
    toast(t('settings.notifications.load_pref_error'), 'error')
  } finally {
    loading.value = false
  }
})

const togglePreference = index => {
  preferences.value[index].is_enabled = !preferences.value[index].is_enabled
}

const savePreferences = async () => {
  saving.value = true
  try {
    const res = await notificationApi.updatePreferences(preferences.value)
    toast(res?.message || t('common.status.success'), 'success')
  } catch {
    toast(t('auth.profile.toast_preferences_failed'), 'error')
  } finally {
    saving.value = false
  }
}

const getTitle = type => {
  const titles = {
    WMS: t('settings.notifications.title_wms'),
    HRIS: t('settings.notifications.title_hris'),
    SYSTEM: t('settings.notifications.title_system')
  }
  return titles[type] || type
}

const getDescription = type => {
  const descs = {
    WMS: t('settings.notifications.desc_wms'),
    HRIS: t('settings.notifications.desc_hris'),
    SYSTEM: t('settings.notifications.desc_system')
  }
  return descs[type] || ''
}

const getIconClass = type => {
  if (type === 'WMS') return 'fa-box text-accent'
  if (type === 'HRIS') return 'fa-users text-primary'
  return 'fa-server text-muted'
}
</script>
