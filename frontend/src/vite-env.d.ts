/// <reference types="vite/client" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>
  export default component
}

declare module 'nprogress' {
  export interface NProgressOptions {
    minimum: number
    template: string
    easing: string
    speed: number
    trickle: boolean
    trickleSpeed: number
    trickleRate: number
    showSpinner: boolean
    parent: string
    positionUsing: string
    barSelector: string
    spinnerSelector: string
  }

  export interface NProgressStatic {
    version: string
    status: number | null
    settings: NProgressOptions
    configure(options: Partial<NProgressOptions>): NProgressStatic
    set(progress: number): NProgressStatic
    isStarted(): boolean
    start(): NProgressStatic
    done(force?: boolean): NProgressStatic
    inc(amount?: number): NProgressStatic
    trickle(): NProgressStatic
    render(fromStart?: boolean): HTMLDivElement | null
    remove(): void
    isRendered(): boolean
    getPositioningCSS(): 'translate3d' | 'translate' | 'margin'
  }

  const NProgress: NProgressStatic
  export default NProgress
}

