<script setup>
import { ref, watch, computed } from 'vue'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseSwitch from '@/core/presentation/components/ui/BaseSwitch.vue'
import ContextualHelpBanner from '@/core/presentation/components/ui/ContextualHelpBanner.vue'
import { useMasterDataStore } from '@/modules/master_data/application/masterData.store'
import { userApi } from '@/modules/settings/infrastructure/user.api'
import { useToast } from '@/core/presentation/composables/useToast'
import { useI18n } from '@/core/presentation/composables/useI18n'

const { t } = useI18n()
const masterData = useMasterDataStore()

const props = defineProps({
  isOpen: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['close', 'updated'])

const { toast } = useToast()
const users = ref([])
const loading = ref(false)
const searchQuery = ref('')
const updatingId = ref(null)

const filteredUsers = computed(() => {
  if (!searchQuery.value) return users.value
  const q = searchQuery.value.toLowerCase()
  return users.value.filter(
    u => u.username.toLowerCase().includes(q) || (u.nickname && u.nickname.toLowerCase().includes(q))
  )
})

async function loadUsers() {
  loading.value = true
  try {
    users.value = await masterData.getUsers()
  } catch (err) {
    console.error('Error loading users for exclusions:', err)
  } finally {
    loading.value = false
  }
}

watch(
  () => props.isOpen,
  newVal => {
    if (newVal) {
      searchQuery.value = ''
      loadUsers()
    }
  }
)

async function toggleExclusion(user) {
  if (updatingId.value) return

  updatingId.value = user.id
  const newValue = !user.exclude_from_attendance

  try {
    const payload = {
      username: user.username,
      nickname: user.nickname,
      role_id: user.role_id,
      shift_id: user.shift_id,
      exclude_from_attendance: newValue
    }

    await userApi.updateUser(user.id, payload)

    // Update local state to reflect UI change instantly
    user.exclude_from_attendance = newValue
    toast(t('hris.attendance.exclusion_toggle_success', { user: user.username }), 'success')
    emit('updated')
  } catch (error) {
    console.error(error) // Auto-added to prevent unused var
    console.error(error)
  } finally {
    updatingId.value = null
  }
}
</script>

<template>
  <BaseModal :show="isOpen" @close="$emit('close')" :title="t('hris.attendance.exclusion_title')">
    <div class="space-y-4">
      <ContextualHelpBanner
        hint-id="hris.attendance.exclusion_info"
        data-testid="attendance-exclusion-info"
        tone="info"
        align="start"
        class="mb-4 bg-primary/10 text-sm text-text/80"
      >
        {{ t('hris.attendance.exclusion_info') }}
      </ContextualHelpBanner>

      <div class="relative">
        <font-awesome-icon
          icon="fa-solid fa-search"
          class="absolute left-3 top-1/2 transform -translate-y-1/2 text-text/40"
        />
        <input
          v-model="searchQuery"
          type="text"
          :placeholder="t('hris.attendance.exclusion_search_placeholder')"
          class="w-full pl-9 pr-4 py-2 bg-surface border border-border rounded-lg text-sm focus:outline-none focus:border-primary transition-colors text-text"
        />
      </div>

      <div class="border border-secondary/20 rounded-xl overflow-hidden bg-background">
        <div v-if="loading" class="p-8 text-center text-text/50">
          <font-awesome-icon icon="fa-solid fa-spinner" class="animate-spin text-2xl mb-2" />
          <p>{{ t('common.status.loading') }}</p>
        </div>

        <div v-else-if="filteredUsers.length === 0" class="p-8 text-center text-text/50">
          {{ t('hris.attendance.exclusion_empty') }}
        </div>

        <div v-else class="max-h-[50vh] overflow-y-auto custom-scrollbar">
          <table class="w-full text-sm text-left">
            <thead class="sticky top-0 bg-secondary/10 border-b border-secondary/20 z-10 backdrop-blur-md">
              <tr class="text-xs text-text/60 font-semibold uppercase">
                <th class="px-4 py-3">{{ t('common.label.user') }}</th>
                <th class="px-4 py-3 text-center w-24">{{ t('hris.attendance.exclusion_col') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-secondary/10">
              <tr
                v-for="user in filteredUsers"
                :key="user.id"
                class="hover:bg-secondary/5 transition-colors"
                :class="{ 'opacity-50': updatingId === user.id }"
              >
                <td class="px-4 py-3">
                  <div class="font-medium text-text">{{ user.nickname || user.username }}</div>
                  <div class="text-xs text-text/50 font-mono">{{ user.username }} • {{ user.role_name }}</div>
                </td>
                <td class="px-4 py-3 text-center">
                  <BaseSwitch
                    :model-value="Boolean(user.exclude_from_attendance)"
                    :aria-label="user.nickname || user.username"
                    :disabled="updatingId !== null"
                    tone="danger"
                    @update:model-value="() => toggleExclusion(user)"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <template #footer>
      <BaseButton variant="outline" tone="neutral" @click="$emit('close')">
        {{ t('common.btn.close') }}
      </BaseButton>
    </template>
  </BaseModal>
</template>
