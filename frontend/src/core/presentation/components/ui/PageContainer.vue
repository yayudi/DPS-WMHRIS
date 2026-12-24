<script setup lang="ts">
import { computed } from 'vue'
import {
  resolvePageContainerClasses,
  type PageContainerMaxWidth,
  type PageContainerMode
} from './surfaceStyles'

export interface PageContainerProps {
  /** Layout sizing strategy: `scroll` grows with content; `viewport` locks to `<main>` height for inner scrolling. */
  mode?: PageContainerMode
  /** Optional centered max-width constraint for forms, settings, and focused content routes. */
  maxWidth?: PageContainerMaxWidth
  /** Enable subtle fade-in transition on route entry. */
  animate?: boolean
}

const props = withDefaults(defineProps<PageContainerProps>(), {
  mode: 'scroll',
  maxWidth: 'full',
  animate: true
})

const containerClasses = computed<string[]>(() =>
  resolvePageContainerClasses({
    mode: props.mode,
    maxWidth: props.maxWidth,
    animate: props.animate
  })
)
</script>

<template>
  <div :class="containerClasses">
    <slot />
  </div>
</template>
