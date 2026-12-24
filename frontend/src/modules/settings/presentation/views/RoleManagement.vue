<script setup lang="ts">
import { cue } from '@/core/presentation/composables/useCue'
import { ref, onMounted, computed, watch } from 'vue'
import { useMagicKeys } from '@vueuse/core'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'
import BaseSelect from '@/core/presentation/components/ui/BaseSelect.vue'
import SearchInput from '@/core/presentation/components/ui/SearchInput.vue'
import TriStateSelect from '@/core/presentation/components/ui/TriStateSelect.vue'
import PageContainer from '@/core/presentation/components/ui/PageContainer.vue'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'
import { useMobile } from '@/core/presentation/composables/useMobile'
import { useI18n } from '@/core/infrastructure/localization'
import { useRoles } from '../../application/useRoles'
import type { Role, Permission, UpdateRolePayload } from '../../domain/role.entity'

// --- STATE ---
const { isMobile } = useMobile()
const { t } = useI18n()
const {
  roles: allRoles,
  permissions: allPermissions,
  isLoading: isLoadingRoles,
  fetchRoles,
  fetchPermissions,
  fetchRolePermissions,
  createRole,
  updateRole,
  deleteRole,
  updateRolePermissions
} = useRoles()

const selectedRole = ref<Role | null>(null)
const selectedPermissionIds = ref<number[]>([])
const originalPermissionIds = ref<number[]>([])
const isLoadingPermissions = ref(false)
const isSaving = ref(false)
const isRoleModalOpen = ref(false)
const isEditingRole = ref(false)
const roleForm = ref<UpdateRolePayload & { id: number | null }>({ id: null, name: '', description: '' })

// Filter State (Panel Kiri & Kanan)
const roleSearchQuery = ref('')
const permissionSearchQuery = ref('')
const selectedPermissionGroups = ref<{ include: string[]; exclude: string[] }>({ include: [], exclude: [] })
const permissionStatusFilter = ref<'all' | 'checked' | 'unchecked'>('all')

const selectedPermissionSet = computed(() => new Set(selectedPermissionIds.value))

const filteredRoles = computed(() => {
  const query = roleSearchQuery.value.trim().toLowerCase()
  if (!query) return allRoles.value
  return allRoles.value.filter(role => {
    const nameMatch = role.name.toLowerCase().includes(query)
    const descMatch = (role.description || '').toLowerCase().includes(query)
    return nameMatch || descMatch
  })
})

/**
 * Mengelompokkan izin (permissions) berdasarkan properti 'group'.
 */
const groupedPermissions = computed(() => {
  return allPermissions.value.reduce(
    (acc, permission) => {
      const group = permission.group || t('common.label.other')
      if (!acc[group]) {
        acc[group] = []
      }
      acc[group].push(permission)
      return acc
    },
    {} as Record<string, Permission[]>
  )
})

const permissionGroupOptions = computed(() => Object.keys(groupedPermissions.value).sort())

const permissionStatusOptions = computed(() => [
  { value: 'all', label: t('common.filter.all') },
  { value: 'checked', label: t('common.label.selected') },
  { value: 'unchecked', label: t('settings.roles.status_unchecked') }
])

const filteredGroupedPermissions = computed(() => {
  const query = permissionSearchQuery.value.trim().toLowerCase()
  const { include, exclude } = selectedPermissionGroups.value
  const checkedSet = selectedPermissionSet.value

  const result: Record<string, Permission[]> = {}
  for (const [groupName, permissions] of Object.entries(groupedPermissions.value)) {
    if (include.length > 0 && !include.includes(groupName)) continue
    if (exclude.length > 0 && exclude.includes(groupName)) continue

    const groupMatchesQuery = query !== '' && groupName.toLowerCase().includes(query)

    const matching = permissions.filter(permission => {
      if (permissionStatusFilter.value === 'checked' && !checkedSet.has(permission.id)) return false
      if (permissionStatusFilter.value === 'unchecked' && checkedSet.has(permission.id)) return false

      if (query && !groupMatchesQuery) {
        const nameMatch = permission.name.toLowerCase().includes(query)
        const descMatch = (permission.description || '').toLowerCase().includes(query)
        if (!nameMatch && !descMatch) return false
      }
      return true
    })

    if (matching.length > 0) {
      result[groupName] = matching
    }
  }
  return result
})

/**
 * Mengecek apakah ada perubahan pada izin (permissions).
 */
const isDirty = computed(() => {
  if (isLoadingPermissions.value || !selectedRole.value) return false
  const currentIds = new Set(selectedPermissionIds.value)
  const originalIds = new Set(originalPermissionIds.value)
  return currentIds.size !== originalIds.size || [...currentIds].some(id => !originalIds.has(id))
})

// --- METHODS ---

/**
 * Memuat semua data awal.
 */
async function loadInitialData() {
  await Promise.all([fetchRoles(), fetchPermissions()])
  if (allRoles.value.length > 0) {
    // Pilih peran pertama secara otomatis
    selectRole(allRoles.value[0])
  }
}

onMounted(loadInitialData)

/**
 * Memilih peran dan memuat izin (permissions) yang terkait.
 */
async function selectRole(role: Role) {
  if (isSaving.value || (isDirty.value && !(await cue.confirm(t('settings.roles.unsaved_changes'))))) {
    return
  }
  selectedRole.value = role
  isLoadingPermissions.value = true
  try {
    const permissionIds = await fetchRolePermissions(role.id)
    selectedPermissionIds.value = permissionIds
    originalPermissionIds.value = [...permissionIds] // Simpan state asli
  } catch {
    selectedPermissionIds.value = []
    originalPermissionIds.value = []
  } finally {
    isLoadingPermissions.value = false
  }
}

/**
 * Menyimpan perubahan izin (permissions) untuk peran yang dipilih.
 */
async function handleSavePermissions() {
  if (!selectedRole.value || !isDirty.value) return
  isSaving.value = true
  try {
    const success = await updateRolePermissions(selectedRole.value.id, selectedPermissionIds.value)
    if (success) {
      originalPermissionIds.value = [...selectedPermissionIds.value] // Set state asli baru
    }
  } finally {
    isSaving.value = false
  }
}

/**
 * Membuka modal untuk membuat peran baru.
 */
function openCreateRoleModal() {
  isEditingRole.value = false
  roleForm.value = { id: null, name: '', description: '' }
  isRoleModalOpen.value = true
}

/**
 * Membuka modal untuk mengedit peran yang ada.
 */
function openEditRoleModal(role: Role) {
  isEditingRole.value = true
  roleForm.value = { ...role }
  isRoleModalOpen.value = true
}

/**
 * Menyimpan peran (baik baru maupun editan).
 */
async function handleSaveRole() {
  isSaving.value = true
  try {
    if (isEditingRole.value && roleForm.value.id) {
      // Update
      const success = await updateRole(roleForm.value.id, {
        name: roleForm.value.name,
        description: roleForm.value.description
      })
      if (success && selectedRole.value?.id === roleForm.value.id) {
        // reload selection
        selectedRole.value = allRoles.value.find(r => r.id === roleForm.value.id) || null
      }
    } else {
      // Create
      await createRole({
        name: roleForm.value.name as string,
        description: roleForm.value.description
      })
    }
    isRoleModalOpen.value = false
    roleForm.value = { id: null, name: '', description: '' } // Reset form
  } finally {
    isSaving.value = false
  }
}

/**
 * Menghapus peran (setelah konfirmasi).
 */
async function handleDeleteRole(role: Role) {
  if (!(await cue.confirm({ title: t('settings.roles.confirm_delete_named', { name: role.name }), variant: 'danger' }))) {
    return
  }
  isSaving.value = true
  try {
    const success = await deleteRole(role.id)
    if (success && selectedRole.value?.id === role.id) {
      selectedRole.value = allRoles.value[0] || null
    }
  } finally {
    isSaving.value = false
  }
}

/**
 * Memilih semua izin dalam satu grup (mengikuti filter aktif).
 */
function toggleGroup(groupName: string, value: boolean) {
  const groupPermissionIds = (filteredGroupedPermissions.value[groupName] || []).map(p => p.id)
  const currentPermissionSet = new Set(selectedPermissionIds.value)

  if (value) {
    // Select all in group
    groupPermissionIds.forEach(id => currentPermissionSet.add(id))
  } else {
    // Deselect all in group
    groupPermissionIds.forEach(id => currentPermissionSet.delete(id))
  }
  selectedPermissionIds.value = [...currentPermissionSet]
}

// --- LOCAL HOTKEYS ---
const { Alt_N, Alt_S, Slash } = useMagicKeys()

watch(Alt_N, pressed => {
  if (pressed && !isRoleModalOpen.value) {
    openCreateRoleModal()
  }
})

watch(Alt_S, pressed => {
  if (pressed) {
    if (isRoleModalOpen.value && roleForm.value.name && roleForm.value.description && !isSaving.value) {
      handleSaveRole()
    } else if (!isRoleModalOpen.value && selectedRole.value && isDirty.value && !isSaving.value) {
      handleSavePermissions()
    }
  }
})

watch(Slash, pressed => {
  if (pressed && !isRoleModalOpen.value) {
    setTimeout(() => {
      const el = document.getElementById('global-search-input')
      if (el) el.focus()
    }, 10)
  }
})
</script>

<template>
  <PageContainer>
    <div class="grid grid-cols-1 md:grid-cols-4 gap-4 items-start">
      <!-- Kolom Kiri: Daftar Peran -->
      <SurfaceCard variant="default" padding="sm" class="md:col-span-1">
      <div class="flex justify-between items-center mb-3">
        <h3 class="font-semibold text-text">{{ t('settings.roles.list_title') }}</h3>
        <BaseButton size="xs" variant="solid" tone="primary" icon="fa-solid fa-plus" @click="openCreateRoleModal">
          {{ t('common.action.new') }}
        </BaseButton>
      </div>
      <SearchInput v-model="roleSearchQuery" :placeholder="t('settings.roles.search_role_placeholder')" class="mb-3" />
      <div v-if="isLoadingRoles" class="text-center text-text/60">{{ t('settings.roles.loading_roles') }}</div>
      <div v-else-if="filteredRoles.length === 0" class="text-center text-sm text-text/50 italic py-6">
        {{ t('settings.roles.no_matching_roles') }}
      </div>
      <ul v-else class="space-y-1 max-h-[65vh] overflow-y-auto custom-scrollbar p-1">
        <li
          v-for="role in filteredRoles"
          :key="role.id"
          :class="[
            'group w-full rounded-md transition-colors text-sm flex justify-between items-center pr-1',
            selectedRole?.id === role.id
              ? 'bg-primary/10 text-primary font-semibold ring-1 ring-primary'
              : 'text-text/80 hover:bg-secondary/20'
          ]"
        >
          <button
            type="button"
            @click="selectRole(role)"
            class="flex-1 min-w-0 text-left px-3 py-2 rounded-md truncate cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          >
            {{ role.name }}
          </button>
          <div
            :class="[
              'flex-shrink-0 flex items-center gap-0.5',
              isMobile || selectedRole?.id === role.id
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity'
            ]"
          >
            <BaseIconButton
              size="xs"
              variant="ghost"
              :tone="selectedRole?.id === role.id ? 'accent' : 'primary'"
              icon="fa-solid fa-edit"
              :aria-label="t('settings.roles.edit_title')"
              :title="t('settings.roles.edit_title')"
              @click.stop="openEditRoleModal(role)"
            />
            <BaseIconButton
              size="xs"
              variant="ghost"
              tone="danger"
              icon="fa-solid fa-trash"
              :aria-label="t('common.btn.delete')"
              :title="t('common.btn.delete')"
              @click.stop="handleDeleteRole(role)"
            />
          </div>
        </li>
      </ul>
    </SurfaceCard>

    <!-- Kolom Kanan: Daftar Izin -->
    <SurfaceCard variant="default" padding="md" class="md:col-span-3">
      <div v-if="!selectedRole" class="text-center text-muted py-16">
        {{ t('settings.roles.select_role_hint') }}
      </div>
      <div v-else>
        <div
          class="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-4 pb-4 border-b border-border/70"
        >
          <div>
            <h3 class="text-lg font-bold text-text">
              {{ t('settings.roles.permissions_for') }} <span class="text-primary">{{ selectedRole.name }}</span>
            </h3>
            <p class="text-sm text-text/60">{{ selectedRole.description }}</p>
          </div>
          <BaseButton
            size="sm"
            variant="solid"
            tone="primary"
            icon="fa-solid fa-save"
            :loading="isSaving"
            :loading-text="t('common.status.saving')"
            :disabled="!isDirty"
            class="w-full sm:w-auto"
            :class="isDirty ? 'ring-2 ring-primary/50 ring-offset-2' : ''"
            @click="handleSavePermissions"
          >
            {{ t('common.btn.save_changes') }}
          </BaseButton>
        </div>

        <!-- Toolbar Filter Permission -->
        <div class="flex flex-col sm:flex-row sm:flex-wrap lg:flex-nowrap sm:items-center gap-3 mb-4">
          <div class="w-full sm:flex-1 sm:min-w-[200px] sm:max-w-xs min-w-0">
            <SearchInput
              v-model="permissionSearchQuery"
              input-id="global-search-input"
              :placeholder="t('settings.roles.search_permission_placeholder')"
            />
          </div>

          <div class="w-full sm:w-auto sm:max-w-[200px] shrink-0">
            <TriStateSelect
              v-model="selectedPermissionGroups"
              :options="permissionGroupOptions"
              :placeholder="t('settings.roles.filter_group')"
              :label-prefix="t('settings.roles.group_label')"
              :searchable="true"
            />
          </div>

          <div class="w-full sm:w-auto sm:max-w-[210px] shrink-0">
            <BaseSelect
              v-model="permissionStatusFilter"
              :options="permissionStatusOptions"
              class="w-full h-[42px]"
              :class="[permissionStatusFilter !== 'all' ? 'ring-1 ring-primary/50 rounded-lg' : '']"
              :placeholder="t('settings.roles.filter_status')"
              :label-prefix="t('settings.roles.filter_status')"
              prefer-placeholder
              label="label"
              track-by="value"
              :searchable="false"
              emit-value
            />
          </div>
        </div>

        <div v-if="isLoadingPermissions" class="text-center py-16">{{ t('settings.roles.loading_permissions') }}</div>
        <div
          v-else-if="Object.keys(filteredGroupedPermissions).length === 0"
          class="text-center text-sm text-muted italic py-12 border border-dashed border-border rounded-lg bg-secondary/10"
        >
          {{ t('settings.roles.no_matching_permissions') }}
        </div>
        <div v-else class="space-y-4 custom-scrollbar max-h-[60vh] overflow-y-auto pr-1">
          <!-- v-for untuk Grup Izin -->
          <div
            v-for="(permissionsInGroup, groupName) in filteredGroupedPermissions"
            :key="groupName"
            class="border border-border/80 rounded-lg overflow-hidden bg-surface"
          >
            <div
              class="bg-secondary/15 px-4 py-2 flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-border/70 gap-3"
            >
              <h4 class="font-bold text-text/90">{{ groupName }}</h4>
              <div class="flex gap-2">
                <BaseButton
                  size="xs"
                  variant="ghost"
                  tone="primary"
                  icon="fa-solid fa-check-double"
                  @click="toggleGroup(String(groupName), true)"
                >
                  {{ t('common.select.select_all') }}
                </BaseButton>
                <BaseButton
                  size="xs"
                  variant="ghost"
                  tone="danger"
                  icon="fa-solid fa-times"
                  @click="toggleGroup(String(groupName), false)"
                >
                  {{ t('settings.roles.deselect_all') }}
                </BaseButton>
              </div>
            </div>
            <div class="p-4 space-y-3">
              <!-- v-for untuk setiap Izin dalam Grup -->
              <div
                v-for="permission in permissionsInGroup"
                :key="permission.id"
                class="flex items-start p-2 rounded-md hover:bg-secondary/10"
              >
                <input
                  type="checkbox"
                  :id="`perm-${permission.id}`"
                  :value="permission.id"
                  v-model="selectedPermissionIds"
                  class="h-4 w-4 mt-1 rounded border-secondary/30 text-primary focus:ring-primary cursor-pointer"
                />
                <div class="ml-3">
                  <label
                    :for="`perm-${permission.id}`"
                    class="font-mono text-sm font-semibold text-text cursor-pointer"
                    >{{ permission.name }}</label
                  >
                  <p class="text-xs text-text/70">{{ permission.description }}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </SurfaceCard>
    </div>
  </PageContainer>

  <!-- Modal untuk Tambah/Edit Peran -->
  <Teleport to="body">
    <BaseModal
      :show="isRoleModalOpen"
      @close="isRoleModalOpen = false"
      :title="isEditingRole ? t('settings.roles.edit_title') : t('settings.roles.create_title')"
    >
      <form @submit.prevent="handleSaveRole" class="p-6 space-y-4">
        <div>
          <label for="roleName" class="block text-sm font-medium text-text/80 mb-1">{{
            t('settings.roles.name_label')
          }}</label>
          <input
            id="roleName"
            v-model="roleForm.name"
            type="text"
            required
            class="w-full input-field"
            :placeholder="t('settings.roles.placeholder_code')"
          />
          <p class="text-xs text-text/60 mt-1">{{ t('settings.roles.name_hint') }}</p>
        </div>
        <div>
          <label for="roleDesc" class="block text-sm font-medium text-text/80 mb-1">{{
            t('settings.roles.desc_label')
          }}</label>
          <input
            id="roleDesc"
            v-model="roleForm.description"
            type="text"
            required
            class="w-full input-field"
            :placeholder="t('settings.roles.placeholder_name')"
          />
          <p class="text-xs text-text/60 mt-1">{{ t('settings.roles.desc_hint') }}</p>
        </div>
      </form>
      <template #footer>
        <div class="flex gap-3 justify-center pb-6 px-4">
          <BaseButton variant="outline" tone="neutral" icon="fa-solid fa-times" @click="isRoleModalOpen = false">
            {{ t('common.btn.cancel') }}
          </BaseButton>
          <BaseButton
            type="submit"
            variant="solid"
            tone="primary"
            icon="fa-solid fa-save"
            :loading="isSaving"
            :loading-text="t('common.status.saving')"
            :disabled="!roleForm.name || !roleForm.description"
            @click="handleSaveRole"
          >
            {{ t('common.btn.save') }}
          </BaseButton>
        </div>
      </template>
    </BaseModal>
  </Teleport>
</template>

<style lang="postcss" scoped>
.input-field {
  @apply w-full px-3 py-2 bg-surface border border-border rounded-lg focus:ring-primary focus:border-primary;
}
</style>
