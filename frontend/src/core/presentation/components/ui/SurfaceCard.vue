<script setup lang="ts">
import { computed, useSlots } from 'vue'
import {
  TABLE_CHROME,
  resolveSurfaceCardBodyClasses,
  resolveSurfaceCardClasses,
  type SurfaceCardOverflow,
  type SurfaceCardPadding,
  type SurfaceCardVariant
} from './surfaceStyles'

export interface SurfaceCardProps {
  /** Visual elevation role: `default`, `table` (zero-padding shell with docked bands), or `recessed` nested well. */
  variant?: SurfaceCardVariant
  /** Inner body padding. Defaults to `none` for `table`, `md` for `default` and `recessed`. */
  padding?: SurfaceCardPadding
  /** Clip overflow to rounded corners (`table` default) or allow non-teleported popovers (`default`/`recessed` default). */
  overflow?: SurfaceCardOverflow
  /** Stretch inside a `PageContainer mode="viewport"` flex parent with `flex-1 min-h-0`. */
  fillHeight?: boolean
  /** Enable inner scroll area on the body wrapper (useful for tables and bounded lists). */
  scrollable?: boolean
  /** Optional HTML element tag for semantic landmarks (`section`, `header`, `article`, `aside`). */
  as?: 'div' | 'section' | 'header' | 'article' | 'aside'
  /** Optional extra classes on the toolbar band (e.g., `z-20` for stacking above scroll regions). */
  toolbarClass?: string
  /** Optional extra classes on the body wrapper. */
  bodyClass?: string
}

const props = withDefaults(defineProps<SurfaceCardProps>(), {
  variant: 'default',
  padding: undefined,
  overflow: undefined,
  fillHeight: false,
  scrollable: false,
  as: 'div',
  toolbarClass: '',
  bodyClass: ''
})

const slots = useSlots()

const hasStructuredSlots = computed<boolean>(() => Boolean(slots.header || slots.toolbar || slots.footer))

const resolvedPadding = computed<SurfaceCardPadding>(() => {
  if (props.padding !== undefined) return props.padding
  return props.variant === 'table' ? 'none' : 'md'
})

const resolvedOverflow = computed<SurfaceCardOverflow>(() => {
  if (props.overflow !== undefined) return props.overflow
  return props.variant === 'table' ? 'hidden' : 'visible'
})

const cardClasses = computed<string[]>(() =>
  resolveSurfaceCardClasses({
    variant: props.variant,
    overflow: resolvedOverflow.value,
    fillHeight: props.fillHeight,
    hasStructuredSlots: hasStructuredSlots.value
  })
)

const bodyClasses = computed<string[]>(() =>
  resolveSurfaceCardBodyClasses({
    padding: resolvedPadding.value,
    fillHeight: props.fillHeight,
    scrollable: props.scrollable
  })
)

const toolbarCornerClass = computed<string>(() => (slots.header ? '' : 'rounded-t-xl'))
</script>

<template>
  <component
    :is="as"
    :class="[
      cardClasses,
      !hasStructuredSlots && !scrollable ? bodyClasses : '',
      !hasStructuredSlots && !scrollable ? bodyClass : ''
    ]"
  >
    <template v-if="hasStructuredSlots || scrollable">
      <div v-if="$slots.header" :class="TABLE_CHROME.headerBand">
        <slot name="header" />
      </div>

      <div v-if="$slots.toolbar" :class="[TABLE_CHROME.toolbarBand, toolbarCornerClass, toolbarClass]">
        <slot name="toolbar" />
      </div>

      <div :class="[bodyClasses, bodyClass]">
        <slot />
      </div>

      <div v-if="$slots.footer" :class="TABLE_CHROME.footerBand">
        <slot name="footer" />
      </div>
    </template>

    <slot v-else />
  </component>
</template>
