export type GuideTopicId =
  | 'pwa'
  | 'hotkeys'
  | 'search'
  | 'theme'
  | 'movement'
  | 'opname'
  | 'return'
  | 'sticker'
  | 'package'
  | 'media'
  | 'attendance'
  | 'shift'

export interface GuidePermissions {
  canMoveStock: boolean
  canManageAdjustment: boolean
  canManageProduct: boolean
  canViewProductImage: boolean
  canManageUser: boolean
}

export interface PwaStep {
  step: number
  title: string
  desc: string
}

export interface HotkeyItem {
  keys: string[]
  desc: string
}

export interface HotkeyGroup {
  label: string
  items: HotkeyItem[]
}

export interface FaqItem {
  q: string
  a: string
}

export interface FaqCategory {
  label: string
  icon: string
  items: FaqItem[]
}

export interface GuideStructuredContent {
  pwaSteps: PwaStep[]
  hotkeyGroups: HotkeyGroup[]
  faqCategories: FaqCategory[]
}
