<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { useI18n } from '@/core/presentation/composables/useI18n'

const props = withDefaults(
  defineProps<{
    compact?: boolean
    variant?: 'dropdown' | 'inline'
  }>(),
  {
    compact: false,
    variant: 'dropdown'
  }
)

const { currentLocale, availableLocales, setLocale, isLoading, t } = useI18n()
const isOpen = ref(false)
const dropdownRef = ref<HTMLElement | null>(null)

function toggleDropdown() {
  isOpen.value = !isOpen.value
}

function selectLocale(code: string) {
  setLocale(code)
  isOpen.value = false
}

function handleClickOutside(event: MouseEvent) {
  if (dropdownRef.value && !dropdownRef.value.contains(event.target as Node)) {
    isOpen.value = false
  }
}

onMounted(() => {
  document.addEventListener('mousedown', handleClickOutside)
})

onUnmounted(() => {
  document.removeEventListener('mousedown', handleClickOutside)
})
</script>

<template>
  <div v-if="variant === 'inline'" class="w-full">
    <div class="text-sm font-medium text-text/80 mb-1 flex items-center justify-between">
      <span>{{ t('core.locale.select_language') }}</span>
      <span class="text-[10px] text-muted font-mono">Alt + L</span>
    </div>
    <div class="grid grid-cols-2 gap-1 p-1 rounded-lg bg-secondary/20 border border-border/60" role="radiogroup">
      <button
        v-for="loc in availableLocales"
        :key="loc.code"
        type="button"
        role="radio"
        :aria-checked="currentLocale === loc.code"
        :disabled="isLoading"
        @click="selectLocale(loc.code)"
        class="px-2 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
        :class="
          currentLocale === loc.code
            ? 'bg-surface text-primary-ink shadow-sm border border-border/70'
            : 'text-text/70 hover:text-text hover:bg-secondary/30'
        "
      >
        {{ loc.code === 'id-ID' ? 'ID' : 'EN' }} · {{ loc.name }}
      </button>
    </div>
  </div>

  <div v-else class="relative inline-block text-left" ref="dropdownRef">
    <!-- Trigger Button -->
    <button
      type="button"
      aria-haspopup="menu"
      :aria-expanded="isOpen"
      @click="toggleDropdown"
      class="h-[34px] inline-flex items-center gap-1.5 px-2.5 rounded-lg text-sm font-medium text-text/80 hover:text-text hover:bg-secondary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-1 focus-visible:ring-offset-background active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
      :class="isOpen ? 'bg-primary/10 text-primary-ink' : ''"
      :title="`${t('core.locale.select_language')} (${currentLocale}) — Alt + L`"
      :disabled="isLoading"
    >
      <font-awesome-icon icon="fa-solid fa-language" class="text-base text-primary" aria-hidden="true" />
      <span v-if="!compact" class="text-xs font-semibold tracking-wider uppercase">
        {{ currentLocale === 'id-ID' ? 'ID' : 'EN' }}
      </span>
      <font-awesome-icon
        icon="fa-solid fa-chevron-down"
        class="text-[10px] text-muted transition-transform duration-150"
        :class="{ 'rotate-180': isOpen }"
        aria-hidden="true"
      />
    </button>

    <!-- Dropdown Menu -->
    <div
      v-if="isOpen"
      role="menu"
      class="absolute right-0 mt-1.5 w-44 bg-surface border border-border rounded-lg shadow-xl py-1 z-50 text-xs font-medium focus:outline-none"
    >
      <div class="px-3 py-1.5 text-[11px] font-semibold text-muted uppercase tracking-wider border-b border-border/60">
        Pilih Bahasa / Language
      </div>
      <button
        v-for="loc in availableLocales"
        :key="loc.code"
        type="button"
        role="menuitemradio"
        :aria-checked="currentLocale === loc.code"
        @click="selectLocale(loc.code)"
        class="w-full text-left px-3 py-2 flex items-center justify-between hover:bg-secondary/40 focus-visible:outline-none focus-visible:bg-secondary/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50 transition-colors cursor-pointer"
        :class="{ 'text-primary-ink font-bold bg-primary/10': currentLocale === loc.code, 'text-text/85': currentLocale !== loc.code }"
      >
        <span class="flex items-center gap-2">
          <span class="w-5 text-center font-bold text-[10px] px-1 py-0.5 rounded bg-secondary/20 text-text/90 uppercase">
            {{ loc.code === 'id-ID' ? 'ID' : 'EN' }}
          </span>
          <span>{{ loc.name }}</span>
        </span>
        <font-awesome-icon
          v-if="currentLocale === loc.code"
          icon="fa-solid fa-check"
          class="text-primary text-xs"
        />
      </button>
    </div>
  </div>
</template>

