import type { App } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 2,
      staleTime: 5 * 60 * 1000 // Data is fresh for 5 mins by default
    }
  }
})

export default {
  install(app: App): void {
    app.use(VueQueryPlugin, { queryClient })
  }
}
