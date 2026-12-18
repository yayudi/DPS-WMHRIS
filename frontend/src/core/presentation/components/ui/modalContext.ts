import type { ComputedRef, InjectionKey, Ref } from 'vue'

/**
 * Contextual metadata and boundary handles provided by a host `BaseModal`
 * to descendant overlays (nested modals, context menus, popovers).
 */
export interface ModalContext {
  readonly zIndex: ComputedRef<number>
  readonly panelEl: Ref<HTMLElement | null>
  readonly scrollEl: Ref<HTMLElement | null>
  readonly isMobile: Ref<boolean>
  readonly isTop: () => boolean
  readonly close: () => void
}

/**
 * Vue injection key for locating the nearest enclosing `BaseModal` context.
 */
export const MODAL_CONTEXT: InjectionKey<ModalContext> = Symbol('ModalContext')
