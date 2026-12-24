<script setup lang="ts">
import { computed, ref, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useToast } from '@/core/presentation/composables/useToast'
import { useI18n } from '@/core/presentation/composables/useI18n'
import { useAuthStore } from '@/modules/auth/application/auth.store'
import { authApi } from '@/modules/auth/infrastructure/auth.api'
import { createLoginSchema } from '@/modules/auth/domain/auth.validator'
import BaseButton from '@/core/presentation/components/ui/BaseButton.vue'
import LanguageSwitcher from '@/core/presentation/components/ui/LanguageSwitcher.vue'

// --- Variabel untuk Form Login ---
const usernameInput = ref<HTMLInputElement | null>(null)
const username = ref('')
const password = ref('')
const error = ref('')
const loading = ref(false)

const auth = useAuthStore()
const route = useRoute()
const { toast } = useToast()
const { t } = useI18n()
const loginSchema = computed(() => createLoginSchema(t))

// --- Variabel untuk Tes Koneksi ---
const testResult = ref(null)
const isTestLoading = ref(true)

// --- Fungsi untuk Login ---
async function login() {
  loading.value = true
  error.value = ''

  const payload = {
    username: username.value,
    password: password.value
  }

  // Validate using Zod
  const result = loginSchema.value.safeParse(payload)
  if (!result.success) {
    const errorMessages = result.error.issues.map(e => e.message).join(' | ')
    toast(errorMessages, 'warning')
    error.value = errorMessages
    loading.value = false
    return
  }

  try {
    const res = await authApi.login(payload)

    if (res.success) {
      if (res.user) {
        auth.setUser(res.user)
      }
      auth.setToken() // trigger PWA check
      toast(t('auth.login.toast_success'), 'success')
      // Force hard navigation untuk memastikan PWA update terbaru diambil dari server
      window.location.href = '/'
    }
  } catch (err: any) {
    console.error(err)
    const message = err?.response?.data?.message || err?.message || t('auth.login.invalid_credentials')
    error.value = message
  } finally {
    loading.value = false
  }
}

// --- Fungsi untuk Tes Koneksi ---
async function runTest() {
  isTestLoading.value = true
  try {
    const response = await authApi.testConnection()
    testResult.value = response.success
  } catch {
    testResult.value = false
  } finally {
    isTestLoading.value = false
  }
}

onMounted(() => {
  if (route.query.expired) {
    toast(t('auth.login.session_expired'), 'info')
  }

  runTest()

  // Auto focus username input
  if (usernameInput.value) {
    usernameInput.value.focus()
  }
})
</script>

<template>
  <div class="min-h-screen flex items-center justify-center p-4 animate-fade-in relative">
    <!-- Quick Language Switcher on Login Page -->
    <div class="absolute top-4 right-4 z-20">
      <LanguageSwitcher />
    </div>

    <div class="w-full max-w-sm p-6 rounded-xl shadow-2xl relative z-10 bg-background border-2 border-primary/20">
      <!-- Indikator Tes Koneksi Server -->
      <div
        v-if="testResult === false"
        class="absolute -top-12 left-0 right-0 bg-danger text-on-danger text-xs font-bold py-2 px-4 rounded-lg text-center shadow-md animate-fade-in flex justify-between items-center"
      >
        <span>
          <font-awesome-icon icon="fa-solid fa-triangle-exclamation" class="mr-1" />
          {{ t('auth.login.server_offline') }}
        </span>
        <button
          type="button"
          @click="runTest"
          class="underline hover:text-text/80 cursor-pointer rounded px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-on-danger/60"
        >
          {{ t('common.btn.retry') }}
        </button>
      </div>

      <div class="text-center mb-6">
        <!-- Icon Loading saat Test -->
        <font-awesome-icon
          v-if="isTestLoading"
          icon="fa-solid fa-spinner"
          class="text-4xl mb-3 text-text/40 animate-spin"
        />
        <!-- Icon Hasil Test -->
        <font-awesome-icon
          v-else
          icon="fa-solid fa-user-lock"
          class="text-4xl mb-3 transition-colors duration-300"
          :class="{ 'text-primary': testResult === true, 'text-danger': testResult === false }"
        />
        <h2 class="text-2xl font-bold text-text">{{ t('auth.login.title') }}</h2>
        <p class="text-sm text-text/70">{{ t('auth.login.subtitle') }}</p>
      </div>

      <form @submit.prevent="login" class="space-y-4">
        <input
          ref="usernameInput"
          v-model="username"
          type="text"
          :placeholder="t('auth.login.username')"
          class="w-full px-3 py-2 bg-secondary/20 border-2 border-border text-text rounded-lg focus:ring-2 focus:ring-primary focus:border-primary transition"
          required
        />
        <input
          v-model="password"
          type="password"
          :placeholder="t('auth.login.password')"
          class="w-full px-3 py-2 bg-secondary/20 border-2 border-border text-text rounded-lg focus:ring-2 focus:ring-primary focus:border-primary transition"
          required
        />
        <!-- Tombol Login -->
        <BaseButton
          type="submit"
          size="lg"
          variant="solid"
          tone="primary"
          block
          :loading="loading"
          :loading-text="t('common.status.loading')"
          :disabled="isTestLoading || testResult === false"
          class="mt-2"
        >
          {{ testResult === false ? t('auth.login.server_offline') : t('auth.login.btn_submit') }}
        </BaseButton>
      </form>

      <p v-if="error" class="text-accent mt-4 text-center text-sm">{{ error }}</p>
    </div>
  </div>
</template>
