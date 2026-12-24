<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useFirebaseSync } from '@/core/presentation/composables/useFirebaseSync'
import { useToast } from '@/core/presentation/composables/useToast'
import { cue } from '@/core/presentation/composables/useCue'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import BaseIconButton from '@/core/presentation/components/ui/BaseIconButton.vue'
import BaseSwitch from '@/core/presentation/components/ui/BaseSwitch.vue'
import BasePagination from '@/core/presentation/components/ui/BasePagination.vue'
import BaseSkeleton from '@/core/presentation/components/ui/BaseSkeleton.vue'
import PageContainer from '@/core/presentation/components/ui/PageContainer.vue'
import SurfaceCard from '@/core/presentation/components/ui/SurfaceCard.vue'
import { useMobile } from '@/core/presentation/composables/useMobile'
import { usePagination } from '@/core/presentation/composables/usePagination'
import BaseContextMenu from '@/core/presentation/components/ui/BaseContextMenu.vue'
import { useContextMenu } from '@/core/presentation/composables/useContextMenu'
import { useInstantInlineEdit } from '@/core/presentation/composables/useInstantInlineEdit'
import { useI18n } from '@/core/presentation/composables/useI18n'

import { useSalesChannels } from '../../application/useSalesChannels'
import type { SalesChannel } from '../../domain/sales_channel.entity'

const { isMobile } = useMobile()
const { toast } = useToast()
const { t } = useI18n()

const {
  salesChannels: channels,
  isLoading,
  fetchSalesChannels,
  createSalesChannel,
  updateSalesChannel,
  deleteSalesChannel
} = useSalesChannels()

const isSaving = ref(false)

const isModalOpen = ref(false)
const modalMode = ref('add') // 'add' or 'edit'

const {
  paginatedData: visibleChannels,
  meta: pagination,
  changePage,
  changePageSize
} = usePagination({
  totalItems: channels,
  storageKey: 'channelPageSize',
  initialLimit: 10
})

const formData = ref<any>({
  id: null,
  platform: 'Shopee',
  name: '',
  description: '',
  isActive: true
})

const platformOptions = ['Shopee', 'Tokopedia', 'Offline', 'Lainnya']

onMounted(() => {
  fetchChannels()
})

useFirebaseSync('MASTER_DATA', 'REFRESH_CHANNELS', () => fetchChannels(true))

const fetchChannels = async (silent = false) => {
  // Silent loading ditangani internal
  await fetchSalesChannels()
}

const openModal = (mode: string, item: any = null) => {
  modalMode.value = mode
  if (mode === 'edit') {
    formData.value = {
      id: item.id,
      platform: item.platform,
      name: item.name,
      description: item.description || '',
      isActive: item.is_active === 1 || item.is_active === true
    }
  } else {
    formData.value = {
      id: null,
      platform: 'Shopee',
      name: '',
      description: '',
      isActive: true
    }
  }
  isModalOpen.value = true
}

const closeModal = () => {
  isModalOpen.value = false
}

const saveChannel = async () => {
  if (!formData.value.name) {
    toast(t('master_data.channel.empty_name_error'), 'warning')
    return
  }

  isSaving.value = true
  try {
    const payload = {
      platform: formData.value.platform,
      name: formData.value.name,
      description: formData.value.description,
      isActive: formData.value.isActive
    }

    if (modalMode.value === 'add') {
      await createSalesChannel(payload)
    } else {
      await updateSalesChannel(formData.value.id, payload)
    }

    closeModal()
  } catch (error) {
    console.error(error)
  } finally {
    isSaving.value = false
  }
}

const confirmDelete = async (item: any) => {
  if (
    !(await cue.confirm({
      title: t('common.dialog.confirm_delete_title'),
      text: t('master_data.channel.confirm_delete_desc', { name: item.name }),
      variant: 'danger'
    }))
  )
    return

  try {
    await deleteSalesChannel(item.id)
  } catch (error) {
    console.error(error)
  }
}

// --- INLINE EDIT HANDLERS ---
const { contextMenu, openContextMenu } = useContextMenu<SalesChannel>()
const { handleCellBlur, handleDropdownChange } = useInstantInlineEdit(
  async (id: number, payload: any) => {
    await updateSalesChannel(id, payload)
  },
  (item: any) => ({
    platform: item.platform,
    name: item.name,
    description: item.description,
    isActive: item.is_active === 1 || item.is_active === true
  })
)

const validateChannelName = (val: string) => {
  if (!val) {
    toast(t('master_data.channel.empty_name_error'), 'warning')
    return false
  }
  return true
}

const handleContextAction = (action?: string) => {
  const row = contextMenu.value.row
  if (!row) return

  if (action === 'delete') {
    confirmDelete(row)
  } else if (action === 'edit') {
    openModal('edit', row)
  }
}
</script>

<template>
  <PageContainer mode="viewport">
    <SurfaceCard variant="table" fill-height body-class="flex flex-col flex-1 min-h-0">
      <template #toolbar>
        <div class="flex flex-col sm:flex-row items-center justify-end gap-3 w-full">
          <BaseButton variant="solid" tone="primary" size="md" icon="fa-solid fa-plus" @click="openModal('add')">
            {{ t('master_data.channel.add_btn') }}
          </BaseButton>
        </div>
      </template>

      <!-- Table Content -->
      <div class="flex-1 min-h-0 overflow-auto relative custom-scrollbar table-container bg-surface">
        <table class="w-full text-sm text-left text-text border-collapse" :class="isMobile ? 'block' : 'min-w-[600px]'">
          <thead
            class="bg-surface border-b border-border"
            :class="isMobile ? 'hidden' : 'sticky top-0 z-30'"
          >
            <tr class="text-[11px] font-bold text-muted uppercase tracking-wider">
              <th class="px-6 py-3">{{ t('master_data.channel.col_platform') }}</th>
              <th class="px-6 py-3">{{ t('master_data.channel.col_store_name') }}</th>
              <th class="px-6 py-3">{{ t('master_data.channel.col_notes') }}</th>
              <th class="px-6 py-3 text-center">{{ t('common.label.status') }}</th>
              <th class="px-6 py-3 w-16 text-center">{{ t('common.label.action') }}</th>
            </tr>
          </thead>
          <TransitionGroup
            tag="tbody"
            name="list"
            class="relative"
            :class="isMobile ? 'block p-3 space-y-3' : 'divide-y divide-border/50 bg-surface'"
          >
            <!-- Loading State -->
            <template v-if="isLoading">
              <tr v-for="n in 5" :key="`skeleton-${n}`" class="border-b border-border/50 animate-pulse">
                <td class="px-6 py-4"><BaseSkeleton shape="rect" className="w-16 h-6 rounded-lg" /></td>
                <td class="px-6 py-4"><BaseSkeleton shape="text" className="w-1/2 h-4" /></td>
                <td class="px-6 py-4"><BaseSkeleton shape="text" className="w-3/4 h-4" /></td>
                <td class="px-6 py-4 text-center">
                  <BaseSkeleton shape="rect" className="w-12 h-5 mx-auto rounded-lg" />
                </td>
                <td class="px-6 py-4">
                  <BaseSkeleton shape="rect" className="w-8 h-8 mx-auto rounded-full" />
                </td>
              </tr>
            </template>

            <tr v-else-if="channels.length === 0" key="empty">
              <td colspan="5" class="py-12 text-center text-muted italic">
                <font-awesome-icon icon="fa-solid fa-store-slash" class="text-3xl opacity-40 mb-3 block mx-auto" />
                {{ t('master_data.channel.empty_desc') }}
              </td>
            </tr>

            <tr
              v-else
              v-for="item in visibleChannels"
              :key="item.id"
              class="transition-colors group relative"
              :class="
                isMobile
                  ? 'block p-4 bg-secondary/15 rounded-xl border border-border/70 shadow-sm'
                  : 'hover:bg-primary/5'
              "
              @contextmenu.prevent.stop="openContextMenu($event, item)"
            >
              <td
                :class="isMobile ? 'flex justify-between items-center py-2 border-b border-secondary/10' : 'px-6 py-4'"
              >
                <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{ t('master_data.channel.col_platform') }}</span>
                <select
                  class="outline-none focus:ring-2 focus:ring-primary focus:bg-surface/80 px-1 -mx-1 rounded text-xs text-background font-bold cursor-pointer"
                  :class="
                    item.platform === 'Shopee'
                      ? 'bg-warning'
                      : item.platform === 'Tokopedia'
                        ? 'bg-success'
                        : 'bg-primary'
                  "
                  :value="item.platform"
                  @change="handleDropdownChange(item, 'platform', ($event.target as HTMLSelectElement).value)"
                >
                  <option v-for="opt in platformOptions" :key="opt" :value="opt" class="bg-background text-text">
                    {{ opt }}
                  </option>
                </select>
              </td>
              <td
                :class="isMobile ? 'flex justify-between items-center py-2 border-b border-secondary/10' : 'px-6 py-4'"
              >
                <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{ t('master_data.channel.col_store_name') }}</span>
                <span
                  class="font-medium text-text outline-none focus:ring-2 focus:ring-primary focus:bg-background/80 px-1 -mx-1 rounded inline-block min-w-[50px]"
                  contenteditable="true"
                  @blur="handleCellBlur($event, item, 'name', validateChannelName)"
                  @keydown.enter.prevent="($event.target as HTMLElement).blur()"
                  >{{ item.name }}</span
                >
              </td>
              <td
                :class="isMobile ? 'flex justify-between items-center py-2 border-b border-secondary/10' : 'px-6 py-4'"
              >
                <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{ t('master_data.channel.col_notes') }}</span>
                <span
                  class="text-text/60 truncate max-w-xs outline-none focus:ring-2 focus:ring-primary focus:bg-background/80 px-1 -mx-1 rounded inline-block min-w-[50px]"
                  contenteditable="true"
                  @blur="handleCellBlur($event, item, 'description')"
                  @keydown.enter.prevent="($event.target as HTMLElement).blur()"
                  >{{ item.description || '' }}</span
                >
              </td>
              <td
                :class="
                  isMobile
                    ? 'flex justify-between items-center py-2 border-b border-secondary/10'
                    : 'px-6 py-4 text-center'
                "
              >
                <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{ t('common.label.status') }}</span>
                <select
                  class="text-background outline-none focus:ring-2 focus:ring-primary focus:bg-surface/80 px-1 -mx-1 rounded text-xs font-bold cursor-pointer"
                  :class="item.is_active === 1 || item.is_active === true ? 'bg-success' : 'bg-danger'"
                  :value="item.is_active === 1 || item.is_active === true"
                  @change="handleDropdownChange(item, 'is_active', ($event.target as HTMLSelectElement).value === 'true')"
                >
                  <option :value="true" class="bg-background text-text">{{ t('common.status.active') }}</option>
                  <option :value="false" class="bg-background text-text">{{ t('common.status.inactive') }}</option>
                </select>
              </td>
              <td :class="isMobile ? 'flex justify-end items-center pt-2' : 'px-4 py-4 text-center'">
                <div
                  class="flex items-center justify-center opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity"
                >
                  <BaseIconButton
                    variant="ghost"
                    tone="primary"
                    shape="pill"
                    size="xs"
                    icon="fa-solid fa-ellipsis-vertical"
                    :title="t('common.table.advanced_options')"
                    :aria-label="t('common.table.advanced_options')"
                    @click.stop="openContextMenu($event, item)"
                  />
                </div>
              </td>
            </tr>
          </TransitionGroup>
        </table>
      </div>

      <!-- Pagination -->
      <template v-if="!isLoading && channels.length > 0" #footer>
        <BasePagination
          :pagination="pagination"
          :show-limit-picker="true"
          :docked="true"
          @changePage="changePage"
          @update:limit="changePageSize"
        />
      </template>
    </SurfaceCard>

    <!-- CONTEXT MENU -->
    <BaseContextMenu
      :visible="contextMenu.visible"
      :x="contextMenu.x"
      :y="contextMenu.y"
      :title="contextMenu.row?.name ?? ''"
      :options="[
        { label: t('common.btn.full_edit'), action: 'edit', icon: 'fa-solid fa-pen-to-square' },
        { label: t('master_data.channel.context_delete'), action: 'delete', icon: 'fa-solid fa-trash', danger: true }
      ]"
      @close="contextMenu.visible = false"
      @action="handleContextAction"
    />

    <!-- Form Modal -->
    <Teleport to="body">
      <BaseModal :show="isModalOpen" @close="closeModal" maxWidth="max-w-md" class="mt-[-10vh]">
        <template #title>
          <div class="-mt-1">
            <h3 class="font-bold text-text">
              {{ modalMode === 'add' ? t('master_data.channel.modal_title_add') : t('master_data.channel.modal_title_edit') }}
            </h3>
          </div>
        </template>

        <div class="space-y-4">
          <div>
            <label class="block text-xs font-bold text-text/70 mb-1">{{ t('master_data.channel.col_platform') }} <span class="text-danger">*</span></label>
            <select
              v-model="formData.platform"
              class="w-full bg-surface border border-border rounded-lg px-3 py-2 text-sm text-text focus:border-primary/50 focus:ring-1 focus:ring-primary/50 outline-none"
            >
              <option v-for="opt in platformOptions" :key="opt" :value="opt">{{ opt }}</option>
            </select>
          </div>

          <div>
            <label class="block text-xs font-bold text-text/70 mb-1"
              >{{ t('master_data.channel.col_store_name') }} <span class="text-danger">*</span></label
            >
            <input
              v-model="formData.name"
              type="text"
              :placeholder="t('master_data.channel.store_name_placeholder')"
              class="w-full bg-surface border border-border rounded-lg px-3 py-2 text-sm text-text focus:border-primary/50 focus:ring-1 focus:ring-primary/50 outline-none"
            />
          </div>

          <div>
            <label class="block text-xs font-bold text-text/70 mb-1">{{ t('master_data.channel.notes_label') }}</label>
            <textarea
              v-model="formData.description"
              rows="2"
              :placeholder="t('master_data.channel.notes_placeholder')"
              class="w-full bg-surface border border-border rounded-lg px-3 py-2 text-sm text-text focus:border-primary/50 focus:ring-1 focus:ring-primary/50 outline-none resize-none"
            ></textarea>
          </div>

          <div class="pt-2">
            <BaseSwitch v-model="formData.isActive" size="sm" tone="success" class="group">
              <span class="block text-sm font-bold text-text group-hover:text-primary transition-colors">
                {{ t('master_data.channel.active_label') }}
              </span>
              <span class="block text-[10px] font-normal text-text/50">
                {{ t('master_data.channel.active_hint') }}
              </span>
            </BaseSwitch>
          </div>
        </div>

        <template #footer>
          <div class="flex justify-end gap-3 w-full">
            <BaseButton variant="ghost" tone="neutral" @click="closeModal">
              {{ t('common.btn.cancel') }}
            </BaseButton>
            <BaseButton variant="solid" tone="primary" :loading="isSaving" @click="saveChannel">
              {{ t('common.btn.save') }}
            </BaseButton>
          </div>
        </template>
      </BaseModal>
    </Teleport>
  </PageContainer>
</template>

<style scoped>
.animate-fade-in {
  animation: fadeIn 0.3s ease-out forwards;
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(5px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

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
