<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useFirebaseSync } from '@/core/presentation/composables/useFirebaseSync'
import { useToast } from '@/core/presentation/composables/useToast'
import { cue } from '@/core/presentation/composables/useCue'
import BaseModal from '@/core/presentation/components/ui/BaseModal.vue'
import BasePagination from '@/core/presentation/components/ui/BasePagination.vue'
import BaseSkeleton from '@/core/presentation/components/ui/BaseSkeleton.vue'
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
  <div class="space-y-6 animate-fade-in">
    <!-- Header -->
    <div class="flex flex-col sm:flex-row items-center justify-end gap-4 w-full mb-4">
      <button
        @click="openModal('add')"
        class="bg-primary text-on-primary text-sm font-semibold px-4 py-2 rounded-lg hover:bg-primary/90 transition-colors flex items-center gap-2 shadow-md shadow-primary/20"
      >
        <font-awesome-icon icon="fa-solid fa-plus" />
        <span>{{ t('master_data.channel.add_btn') }}</span>
      </button>
    </div>

    <!-- Table Content -->
    <div>
      <div
        class="bg-background shadow-md rounded-xl border border-secondary/20 overflow-x-auto overflow-y-auto relative custom-scrollbar h-[calc(95vh-100px)] table-container"
      >
        <table class="w-full text-sm text-left text-text border-collapse" :class="isMobile ? 'block' : 'min-w-[600px]'">
          <thead
            class="bg-background/95 backdrop-blur-md shadow-sm ring-1 ring-secondary/5"
            :class="isMobile ? 'hidden' : 'sticky top-0 z-30'"
          >
            <tr class="text-xs text-text/80 uppercase">
              <th class="px-6 py-3 border-b border-secondary/10">{{ t('master_data.channel.col_platform') }}</th>
              <th class="px-6 py-3 border-b border-secondary/10">{{ t('master_data.channel.col_store_name') }}</th>
              <th class="px-6 py-3 border-b border-secondary/10">{{ t('master_data.channel.col_notes') }}</th>
              <th class="px-6 py-3 border-b border-secondary/10 text-center">{{ t('common.label.status') }}</th>
              <th class="px-6 py-3 border-b border-secondary/10 w-16 text-center">{{ t('common.label.action') }}</th>
            </tr>
          </thead>
          <TransitionGroup
            tag="tbody"
            name="list"
            class="relative"
            :class="isMobile ? 'block' : 'divide-y divide-secondary/5'"
          >
            <!-- Loading State -->
            <template v-if="isLoading">
              <tr v-for="n in 5" :key="`skeleton-${n}`" class="border-b border-secondary/20 animate-pulse">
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
              <td colspan="5" class="py-12 text-center text-text/50 italic">
                <font-awesome-icon icon="fa-solid fa-store-slash" class="text-3xl text-text/20 mb-3 block" />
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
                  ? 'block mb-3 p-4 bg-background/50 rounded-xl border border-secondary/20 shadow-sm mx-4 mt-4'
                  : 'border-b border-secondary/20 hover:bg-secondary/5'
              "
              @contextmenu.prevent.stop="openContextMenu($event, item)"
            >
              <td
                :class="isMobile ? 'flex justify-between items-center py-2 border-b border-secondary/10' : 'px-6 py-4'"
              >
                <span v-if="isMobile" class="text-text/60 text-xs uppercase font-semibold">{{ t('master_data.channel.col_platform') }}</span>
                <select
                  class="outline-none focus:ring-2 focus:ring-primary focus:bg-background/80 px-1 -mx-1 rounded text-xs text-background font-bold cursor-pointer"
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
                  class="text-background outline-none focus:ring-2 focus:ring-primary focus:bg-background/80 px-1 -mx-1 rounded text-xs font-bold cursor-pointer"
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
                  <button
                    type="button"
                    @click.stop="openContextMenu($event, item)"
                    class="w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center rounded-full hover:bg-primary/10 text-text/50 hover:text-primary transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                    :title="t('common.table.advanced_options')"
                    :aria-label="t('common.table.advanced_options')"
                  >
                    <font-awesome-icon icon="fa-solid fa-ellipsis-vertical" />
                  </button>
                </div>
              </td>
            </tr>
          </TransitionGroup>
        </table>
      </div>

      <!-- Pagination -->
      <div v-if="!isLoading && channels.length > 0" class="mt-4 rounded-xl overflow-hidden">
        <BasePagination
          :pagination="pagination"
          :show-limit-picker="true"
          @changePage="changePage"
          @update:limit="changePageSize"
          class="bg-transparent mb-0 pb-1"
        />
      </div>
    </div>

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
              class="w-full bg-background border border-secondary/30 rounded-lg px-3 py-2 text-sm text-text focus:border-primary/50 focus:ring-1 focus:ring-primary/50 outline-none"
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
              class="w-full bg-background border border-secondary/30 rounded-lg px-3 py-2 text-sm text-text focus:border-primary/50 focus:ring-1 focus:ring-primary/50 outline-none"
            />
          </div>

          <div>
            <label class="block text-xs font-bold text-text/70 mb-1">{{ t('master_data.channel.notes_label') }}</label>
            <textarea
              v-model="formData.description"
              rows="2"
              :placeholder="t('master_data.channel.notes_placeholder')"
              class="w-full bg-background border border-secondary/30 rounded-lg px-3 py-2 text-sm text-text focus:border-primary/50 focus:ring-1 focus:ring-primary/50 outline-none resize-none"
            ></textarea>
          </div>

          <div class="pt-2">
            <label class="flex items-center gap-3 cursor-pointer group">
              <div class="relative flex items-center">
                <input type="checkbox" v-model="formData.isActive" class="peer sr-only" />
                <div
                  class="w-10 h-5 bg-secondary/30 rounded-full peer-checked:bg-success transition-colors duration-200"
                ></div>
                <div
                  class="absolute left-1 top-1 w-3 h-3 bg-secondary rounded-full transition-transform duration-200 peer-checked:translate-x-5 shadow-sm"
                ></div>
              </div>
              <div>
                <span class="text-sm font-bold text-text group-hover:text-primary transition-colors"
                  >{{ t('master_data.channel.active_label') }}</span
                >
                <p class="text-[10px] text-text/50">{{ t('master_data.channel.active_hint') }}</p>
              </div>
            </label>
          </div>
        </div>

        <template #footer>
          <div class="flex justify-end gap-3 w-full">
            <button
              @click="closeModal"
              class="px-4 py-2 text-sm font-bold text-text/60 hover:text-text transition-colors"
            >
              {{ t('common.btn.cancel') }}
            </button>
            <button
              @click="saveChannel"
              :disabled="isSaving"
              class="px-6 py-2 bg-primary text-on-primary text-sm font-bold rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-50 flex items-center gap-2"
            >
              <font-awesome-icon v-if="isSaving" icon="fa-solid fa-spinner" spin />
              {{ t('common.btn.save') }}
            </button>
          </div>
        </template>
      </BaseModal>
    </Teleport>
  </div>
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
