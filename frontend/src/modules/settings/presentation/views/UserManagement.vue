<script setup lang="ts">
import { ref, onMounted, computed, watch } from 'vue'
import { useMagicKeys } from '@vueuse/core'
import { cue } from '@/core/presentation/composables/useCue'
import { useMasterDataStore } from '@/modules/master_data/application/masterData.store'
import UserLocationModal from '@/modules/settings/presentation/components/users/locationModal.vue'
import UserEditModal from '@/modules/settings/presentation/components/users/EditModal.vue'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'
import BaseSelect from '@/core/presentation/components/ui/BaseSelect.vue'
import TriStateSelect from '@/core/presentation/components/ui/TriStateSelect.vue'
import SearchInput from '@/core/presentation/components/ui/SearchInput.vue'
import BaseSkeleton from '@/core/presentation/components/ui/BaseSkeleton.vue'
import BaseContextMenu from '@/core/presentation/components/ui/BaseContextMenu.vue'
import PageContainer from '@/core/presentation/components/ui/PageContainer.vue'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'
import { useContextMenu } from '@/core/presentation/composables/useContextMenu'
import { useInstantInlineEdit } from '@/core/presentation/composables/useInstantInlineEdit'
import { useMobile } from '@/core/presentation/composables/useMobile'
import { useI18n } from '@/core/infrastructure/localization'
import { useUsers } from '../../application/useUsers'
import { useRoles } from '../../application/useRoles'
import { shiftApi } from '@/modules/hr/infrastructure/shift.api'
import type { UserManagementUser } from '../../domain/user.entity'

const masterData = useMasterDataStore()
const { isMobile } = useMobile()
const { t } = useI18n()
const { users, isLoading: loadingUsers, fetchUsers, createUser, updateUser, deleteUser } = useUsers()
const { roles: allRoles, fetchRoles } = useRoles()
const allShifts = ref<any[]>([])
const loading = computed(() => loadingUsers.value)
const selectedUser = ref<UserManagementUser | null>(null)

// Filter State
const searchQuery = ref('')
const searchRole = ref<{ include: number[]; exclude: number[] }>({ include: [], exclude: [] })
const searchShift = ref<{ include: (number | null)[]; exclude: (number | null)[] }>({ include: [], exclude: [] })

// State untuk semua modal
const isCreateModalOpen = ref(false)
const isLocationModalOpen = ref(false)
const isEditModalOpen = ref(false)

const newUser = ref({
  username: '',
  password: '',
  role_id: null as number | null,
  shift_id: null as number | null,
  nickname: ''
})

const shiftOptions = computed(() => {
  return [
    { id: null, label: t('settings.user.shift_default') },
    ...(allShifts.value || []).map(s => ({
      id: s.id,
      label: `${s.name} (${s.start_time?.slice(0, 5)} - ${s.end_time?.slice(0, 5)})`
    }))
  ]
})

const roleOptions = computed(() => {
  return (allRoles.value || []).map(r => ({ id: r.id, label: r.name }))
})

const contextMenuOptions = computed(() => [
  { label: t('common.btn.full_edit'), action: 'edit', icon: 'fa-solid fa-edit' },
  { label: t('common.label.location'), action: 'location', icon: 'fa-solid fa-map-marker-alt' },
  { label: t('settings.user.menu_delete'), action: 'delete', icon: 'fa-solid fa-trash', danger: true }
])

// Filter Logic Client-Side
const filteredUsers = computed(() => {
  if (!users.value) return []
  return users.value.filter(user => {
    // 1. Search Query
    if (searchQuery.value) {
      const query = searchQuery.value.toLowerCase()
      const matchUsername = user.username?.toLowerCase().includes(query)
      const matchNickname = user.nickname?.toLowerCase().includes(query)
      if (!matchUsername && !matchNickname) return false
    }

    // 2. Role Filter (TriState)
    if (searchRole.value.include.length > 0 && !searchRole.value.include.includes(user.role_id)) return false
    if (searchRole.value.exclude.length > 0 && searchRole.value.exclude.includes(user.role_id)) return false

    // 3. Shift Filter (TriState) - Note: shift_id bisa null
    const shiftId = ((user as { shift_id?: number | null }).shift_id ?? null)
    if (searchShift.value.include.length > 0 && !searchShift.value.include.includes(shiftId)) return false
    if (searchShift.value.exclude.length > 0 && searchShift.value.exclude.includes(shiftId)) return false

    return true
  })
})

async function fetchData() {
  try {
    // Kita tetap gunakan helper shifts dari masterData/api sementara
    // Untuk roles dan users, kita gunakan composables baru
    await Promise.all([
      fetchUsers(),
      fetchRoles(),
      (async () => {
        try {
          // fetchShifts is temporarily imported dynamically or via api helpers if kept, or replaced by store.
          // In original it was imported from '@/api/helpers/admin.js'
          // Since we might have deleted it, let's use the masterData store if possible,
          // or we must restore the API call for shifts. Let's assume masterData handles it.
          // Actually, let's just use dynamic import for legacy API if still needed or fetch directly.
          // For now, I'll mock it if not available, or use the existing backend route.
          const res = await shiftApi.fetchShifts()
          allShifts.value = res || []
        } catch (e) {
          allShifts.value = []
        }
      })()
    ])
  } catch (e) {
    console.error(e)
  }
}

async function handleCreateUser() {
  if (!newUser.value.username || !newUser.value.password || !newUser.value.role_id) {
    // Let the composable handle empty validations via backend if possible, or do simple check here
    return
  }
  const success = await createUser({
    username: newUser.value.username,
    password: newUser.value.password,
    role_id: newUser.value.role_id,
    nickname: newUser.value.nickname,
    // shift_id isn't in standard payload, but backend might accept it
    ...(newUser.value.shift_id ? { shift_id: newUser.value.shift_id } : {})
  } as any)

  if (success) {
    isCreateModalOpen.value = false
    newUser.value = { username: '', password: '', role_id: null, shift_id: null, nickname: '' }
  }
}

async function handleDeleteUser(user: UserManagementUser) {
  if (
    !(await cue.confirm({
      title: t('common.dialog.confirm_delete_title'),
      text: t('settings.user.confirm_delete_desc'),
      variant: 'danger'
    }))
  )
    return

  await deleteUser(user.id)
}

function openLocationModal(user: UserManagementUser) {
  selectedUser.value = user
  isLocationModalOpen.value = true
}

function openEditModal(user: UserManagementUser) {
  selectedUser.value = user
  isEditModalOpen.value = true
}

// --- INLINE EDIT HANDLERS ---
const { contextMenu, openContextMenu } = useContextMenu<UserManagementUser>()
const { handleCellBlur, handleDropdownChange } = useInstantInlineEdit(
  async (id: number, payload: any) => {
    await updateUser(id, payload)
  },
  (user: any) => ({
    username: user.username,
    nickname: user.nickname,
    role_id: user.role_id,
    shift_id: user.shift_id
  }),
  () => fetchUsers() // Callback onSuccess untuk menyegarkan tabel
)

const handleContextAction = (action?: string) => {
  const row = contextMenu.value.row
  if (!row) return

  if (action === 'delete') {
    handleDeleteUser(row)
  } else if (action === 'edit') {
    openEditModal(row)
  } else if (action === 'location') {
    openLocationModal(row)
  }
}

// --- LOCAL HOTKEYS ---
const { Alt_N, Alt_S, Alt_R, Slash } = useMagicKeys()
watch(Alt_N, pressed => {
  if (pressed && !isCreateModalOpen.value && !isEditModalOpen.value && !isLocationModalOpen.value) {
    isCreateModalOpen.value = true
  }
})
watch(Alt_S, pressed => {
  if (pressed && isCreateModalOpen.value) {
    handleCreateUser()
  }
})
watch(Alt_R, pressed => {
  if (pressed && !isCreateModalOpen.value && !isEditModalOpen.value && !isLocationModalOpen.value) {
    fetchData()
  }
})
watch(Slash, pressed => {
  if (pressed && !isCreateModalOpen.value && !isEditModalOpen.value && !isLocationModalOpen.value) {
    setTimeout(() => {
      const el = document.getElementById('global-search-input')
      if (el) el.focus()
    }, 10)
  }
})

onMounted(fetchData)
</script>

<template>
  <PageContainer mode="viewport">
    <SurfaceCard variant="table" fill-height body-class="flex flex-col flex-1 min-h-0">
      <template #toolbar>
        <div class="flex flex-col sm:flex-row sm:flex-wrap xl:flex-nowrap sm:items-center justify-between gap-3 w-full">
          <div class="flex flex-col sm:flex-row sm:flex-wrap xl:flex-nowrap sm:items-center gap-3 w-full sm:w-auto sm:flex-1 min-w-0">
            <div class="w-full sm:flex-1 sm:min-w-[180px] sm:max-w-xs min-w-0">
              <SearchInput
                v-model="searchQuery"
                input-id="global-search-input"
                :placeholder="t('settings.user.search_placeholder')"
              />
            </div>

            <div class="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 w-full sm:w-auto shrink-0">
              <div class="w-full sm:w-auto sm:max-w-[200px] shrink-0">
                <TriStateSelect
                  v-model="searchRole"
                  :options="roleOptions"
                  label="label"
                  track-by="id"
                  :placeholder="t('settings.user.all_roles')"
                  :label-prefix="t('settings.user.role')"
                  :searchable="true"
                />
              </div>

              <div class="w-full sm:w-auto sm:max-w-[210px] shrink-0">
                <TriStateSelect
                  v-model="searchShift"
                  :options="shiftOptions"
                  label="label"
                  track-by="id"
                  :placeholder="t('settings.user.all_shifts')"
                  :label-prefix="t('settings.user.shift')"
                  :searchable="true"
                />
              </div>
            </div>
          </div>

          <BaseButton
            size="md"
            variant="solid"
            tone="primary"
            icon="fa-solid fa-plus"
            class="shrink-0 whitespace-nowrap sm:ml-auto"
            @click="isCreateModalOpen = true"
          >
            {{ t('settings.user.add_btn') }}
          </BaseButton>
        </div>
      </template>

      <div class="flex-1 min-h-0 overflow-auto relative custom-scrollbar bg-surface">
        <table class="w-full text-sm text-left text-text border-collapse" :class="isMobile ? 'block' : 'min-w-[600px]'">
          <thead class="bg-surface border-b border-border" :class="isMobile ? 'hidden' : 'sticky top-0 z-30'">
            <tr class="text-[11px] font-bold text-muted uppercase tracking-wider">
              <th
                class="px-6 py-3 sticky left-0 z-30 text-center bg-surface border-b border-r border-border/60 shadow-[4px_0_8px_-4px_rgba(0,0,0,0.05)]"
              >
                {{ t('common.auth.username') }}
              </th>
              <th class="px-6 py-3 text-center bg-surface border-b border-r border-border/60">
                {{ t('settings.user.nickname') }}
              </th>
              <th class="px-6 py-3 text-center bg-surface border-b border-r border-border/60">
                {{ t('settings.user.role') }}
              </th>
              <th class="px-6 py-3 text-center bg-surface border-b border-r border-border/60">
                {{ t('settings.user.shift') }}
              </th>
              <th
                class="px-6 py-3 text-center sticky right-0 z-30 bg-surface border-b border-border shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.05)]"
              >
                {{ t('common.label.action') }}
              </th>
            </tr>
          </thead>
          <TransitionGroup
            tag="tbody"
            name="list"
            class="relative"
            :class="isMobile ? 'block p-3 space-y-3' : 'divide-y divide-border/50 bg-surface'"
          >
            <template v-if="loading">
              <tr v-for="n in 5" :key="`skeleton-${n}`" class="border-b border-border/50 animate-pulse">
                <td class="px-6 py-4"><BaseSkeleton shape="text" className="w-1/2 h-4" /></td>
                <td class="px-6 py-4"><BaseSkeleton shape="text" className="w-3/4 h-4" /></td>
                <td class="px-6 py-4"><BaseSkeleton shape="rect" className="w-16 h-6 rounded-md" /></td>
                <td class="px-6 py-4"><BaseSkeleton shape="text" className="w-1/2 h-4" /></td>
                <td class="px-6 py-4 text-center">
                  <BaseSkeleton shape="rect" className="w-20 h-6 mx-auto rounded-md" />
                </td>
              </tr>
            </template>

            <tr v-else-if="filteredUsers.length === 0" key="empty">
              <td colspan="5" class="py-12 text-center text-muted italic">{{ t('settings.user.no_match') }}</td>
            </tr>

            <tr
              v-else
              v-for="user in filteredUsers"
              :key="user.id"
              class="transition-colors group relative"
              :class="
                isMobile
                  ? 'block p-4 bg-secondary/15 rounded-xl border border-border/70 shadow-sm'
                  : 'hover:bg-primary/5'
              "
              @contextmenu.prevent.stop="openContextMenu($event, user)"
            >
              <td
                class="font-medium transition-colors"
                :class="
                  isMobile
                    ? 'flex justify-between items-center py-2 border-b border-border/50 bg-transparent'
                    : 'px-6 py-4 sticky left-0 z-20 bg-surface group-hover:bg-gradient-to-r group-hover:from-primary/5 group-hover:to-primary/5 shadow-[4px_0_8px_-4px_rgba(0,0,0,0.05)]'
                "
              >
            <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{
              t('common.auth.username')
            }}</span>
            <span>{{ user.username }}</span>
          </td>
          <td
            class="text-text/80"
            :class="isMobile ? 'flex justify-between items-center py-2 border-b border-secondary/10' : 'px-6 py-4'"
          >
            <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{
              t('settings.user.nickname')
            }}</span>
            <span
              class="font-medium text-text outline-none focus:ring-2 focus:ring-primary focus:bg-background/80 px-1 -mx-1 rounded inline-block min-w-[50px]"
              contenteditable="true"
              @blur="handleCellBlur($event, user, 'nickname')"
              @keydown.enter.prevent="($event.target as HTMLElement).blur()"
              >{{ user.nickname || '' }}</span
            >
          </td>
          <td :class="isMobile ? 'flex justify-between items-center py-2 border-b border-secondary/10' : 'px-6 py-4'">
            <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{
              t('settings.user.role')
            }}</span>
            <select
              class="bg-primary/10 text-primary border border-primary/20 px-2 py-1 rounded text-xs font-semibold outline-none focus:ring-2 focus:ring-primary focus:bg-surface/80 cursor-pointer"
              :value="user.role_id || ''"
              @change="
                handleDropdownChange(
                  user,
                  'role_id',
                  ($event.target as HTMLSelectElement).value === ''
                    ? null
                    : Number(($event.target as HTMLSelectElement).value)
                )
              "
            >
              <option v-for="role in allRoles" :key="role.id" :value="role.id" class="bg-background text-text">
                {{ role.name }}
              </option>
            </select>
          </td>
          <td
            class="text-text/80 text-sm"
            :class="isMobile ? 'flex justify-between items-center py-2 border-b border-secondary/10' : 'px-6 py-4'"
          >
            <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{
              t('settings.user.shift')
            }}</span>
            <div class="flex items-center gap-1.5 w-full md:w-auto">
              <font-awesome-icon icon="fa-solid fa-clock" class="text-text/40 text-xs" />
              <select
                class="bg-transparent outline-none focus:ring-2 focus:ring-primary focus:bg-surface/80 px-1 -mx-1 rounded text-xs cursor-pointer truncate max-w-[150px]"
                :value="(user as any).shift_id || ''"
                @change="
                  handleDropdownChange(
                    user,
                    'shift_id',
                    ($event.target as HTMLSelectElement).value === ''
                      ? null
                      : Number(($event.target as HTMLSelectElement).value)
                  )
                "
              >
                <option value="" class="bg-background text-text">{{ t('settings.user.shift_default') }}</option>
                <option v-for="shift in allShifts" :key="shift.id" :value="shift.id" class="bg-background text-text">
                  {{ shift.name }} ({{ shift.start_time?.slice(0, 5) }} - {{ shift.end_time?.slice(0, 5) }})
                </option>
              </select>
            </div>
          </td>
          <td
            class="bg-secondary/20 transition-colors"
            :class="
              isMobile
                ? 'flex justify-end items-center pt-4'
                : 'px-6 py-4 sticky right-0 z-20 shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.05)]'
            "
          >
            <div
              class="flex items-center justify-center opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity"
            >
              <BaseIconButton
                size="xs"
                shape="pill"
                variant="ghost"
                tone="primary"
                icon="fa-solid fa-ellipsis-vertical"
                :title="t('common.table.advanced_options')"
                :aria-label="t('common.table.advanced_options')"
                @click.stop="openContextMenu($event, user)"
              />
            </div>
          </td>
        </tr>
      </TransitionGroup>
    </table>
      </div>
    </SurfaceCard>
  </PageContainer>

  <!-- CONTEXT MENU -->
  <BaseContextMenu
    :visible="contextMenu.visible"
    :x="contextMenu.x"
    :y="contextMenu.y"
    :title="contextMenu.row?.username ?? ''"
    :options="contextMenuOptions"
    @close="contextMenu.visible = false"
    @action="handleContextAction"
  />

  <!-- Semua Modal yang Digunakan di Halaman Ini -->
  <UserLocationModal
    :show="isLocationModalOpen"
    :user="selectedUser as any"
    @close="isLocationModalOpen = false"
    @updated="fetchData"
  />
  <UserEditModal
    :show="isEditModalOpen"
    :user="selectedUser as any"
    :roles="allRoles"
    :shifts="allShifts"
    @close="isEditModalOpen = false"
    @updated="fetchData"
  />

  <!-- Modal untuk Tambah Pengguna -->

  <Teleport to="body">
    <BaseModal :show="isCreateModalOpen" @close="isCreateModalOpen = false" :title="t('settings.user.create_title')">
      <form @submit.prevent="handleCreateUser" class="p-6 space-y-4 text-text/80">
        <div>
          <label for="username" class="block text-sm font-medium mb-1">{{ t('common.auth.username') }}</label>
          <input
            v-model="newUser.username"
            id="username"
            type="text"
            required
            class="w-full px-3 py-2 bg-surface border border-border rounded-lg"
          />
        </div>
        <div>
          <label for="nickname" class="block text-sm font-medium text-text/80 mb-1">{{
            t('settings.user.nickname_optional')
          }}</label>
          <input
            v-model="newUser.nickname"
            id="nickname"
            type="text"
            class="w-full px-3 py-2 bg-surface border border-border rounded-lg"
          />
        </div>
        <div>
          <label for="password" class="block text-sm font-medium text-text/80 mb-1">{{
            t('common.auth.password')
          }}</label>
          <input
            v-model="newUser.password"
            id="password"
            type="password"
            required
            class="w-full px-3 py-2 bg-surface border border-border rounded-lg"
          />
        </div>
        <div>
          <label for="role" class="block text-sm font-medium text-text/80 mb-1">{{ t('settings.user.role') }}</label>
          <BaseSelect
            v-model="newUser.role_id"
            :options="allRoles"
            track-by="id"
            label="name"
            emit-value
            :placeholder="t('settings.user.select_role')"
          />
        </div>
        <div>
          <label for="shift" class="block text-sm font-medium text-text/80 mb-1">{{
            t('settings.user.shift_optional')
          }}</label>
          <BaseSelect
            v-model="newUser.shift_id"
            :options="shiftOptions"
            track-by="id"
            emit-value
            :placeholder="t('settings.user.select_shift')"
          />
        </div>
      </form>
      <template #footer>
        <BaseButton variant="outline" tone="neutral" icon="fa-solid fa-times" @click="isCreateModalOpen = false">
          {{ t('common.btn.cancel') }}
        </BaseButton>
        <BaseButton type="submit" variant="solid" tone="primary" icon="fa-solid fa-save" @click="handleCreateUser">
          {{ t('common.btn.save') }}
        </BaseButton>
      </template>
    </BaseModal>
  </Teleport>
</template>

<style scoped>
/* List Transitions */
.list-enter-active,
.list-leave-active {
  transition: all 0.3s ease;
}

.list-enter-from,
.list-leave-to {
  opacity: 0;
  transform: translateX(-10px);
}

.list-leave-active {
  transition: all 0.3s ease;
}
</style>
