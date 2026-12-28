import { computed, ref } from 'vue'
import { getHelpTour } from '@/core/application/helpRegistry'
import type {
  HelpTourId,
  HelpWalkthroughDefinition,
  HelpWalkthroughStep
} from '@/core/domain/contextualHelp.types'

const STORAGE_KEY = 'dps_contextual_help_v1'

interface PersistedHelpState {
  completedTours: string[]
  dismissedPrompts: string[]
  dismissedHints: string[]
}

function readPersistedState(): PersistedHelpState {
  if (typeof window === 'undefined') {
    return { completedTours: [], dismissedPrompts: [], dismissedHints: [] }
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return { completedTours: [], dismissedPrompts: [], dismissedHints: [] }
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) {
      return { completedTours: [], dismissedPrompts: [], dismissedHints: [] }
    }
    const candidate = parsed as Partial<Record<keyof PersistedHelpState, unknown>>
    const completedTours = Array.isArray(candidate.completedTours)
      ? candidate.completedTours.filter((item): item is string => typeof item === 'string')
      : []
    const dismissedPrompts = Array.isArray(candidate.dismissedPrompts)
      ? candidate.dismissedPrompts.filter((item): item is string => typeof item === 'string')
      : []
    const dismissedHints = Array.isArray(candidate.dismissedHints)
      ? candidate.dismissedHints.filter((item): item is string => typeof item === 'string')
      : []
    return { completedTours, dismissedPrompts, dismissedHints }
  } catch {
    return { completedTours: [], dismissedPrompts: [], dismissedHints: [] }
  }
}

function writePersistedState(state: PersistedHelpState): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Ignore storage quota or privacy-mode failures cleanly.
  }
}

const initialState = readPersistedState()

const isDrawerOpen = ref(false)
const activeTourId = ref<HelpTourId | null>(null)
const activeStepIndex = ref(0)
const completedTours = ref<string[]>(initialState.completedTours)
const dismissedPrompts = ref<string[]>(initialState.dismissedPrompts)
const dismissedHints = ref<string[]>(initialState.dismissedHints)

function syncFromStorage(): void {
  const next = readPersistedState()
  completedTours.value = next.completedTours
  dismissedPrompts.value = next.dismissedPrompts
  dismissedHints.value = next.dismissedHints
}

function persistState(): void {
  writePersistedState({
    completedTours: completedTours.value,
    dismissedPrompts: dismissedPrompts.value,
    dismissedHints: dismissedHints.value
  })
}

function resolveMountedSteps(tourId: HelpTourId): HelpWalkthroughStep[] {
  if (typeof document === 'undefined') return []
  const tour = getHelpTour(tourId)
  return tour.steps.filter(step => document.querySelector(step.targetSelector) !== null)
}

/**
 * Shared singleton composable coordinating the Embedded Help Drawer,
 * interactive Walkthrough state, and `localStorage` prompt/completion persistence.
 */
export function useContextualHelp() {
  const activeTour = computed<HelpWalkthroughDefinition | null>(() => {
    if (!activeTourId.value) return null
    return getHelpTour(activeTourId.value)
  })

  const openDrawer = (): void => {
    isDrawerOpen.value = true
  }

  const closeDrawer = (): void => {
    isDrawerOpen.value = false
  }

  const toggleDrawer = (): void => {
    isDrawerOpen.value = !isDrawerOpen.value
  }

  const hasMountedTourTargets = (tourId: HelpTourId): boolean => {
    return resolveMountedSteps(tourId).length > 0
  }

  const getMountedTourSteps = (tourId: HelpTourId): HelpWalkthroughStep[] => {
    return resolveMountedSteps(tourId)
  }

  const startTour = (tourId: HelpTourId): boolean => {
    if (resolveMountedSteps(tourId).length === 0) {
      return false
    }
    isDrawerOpen.value = false
    activeTourId.value = tourId
    activeStepIndex.value = 0
    return true
  }

  const setActiveStepIndex = (index: number): void => {
    if (!activeTourId.value) return
    const steps = resolveMountedSteps(activeTourId.value)
    if (steps.length === 0) {
      endTour(false)
      return
    }
    activeStepIndex.value = Math.min(Math.max(index, 0), steps.length - 1)
  }

  const nextStep = (): void => {
    if (!activeTourId.value) return
    const steps = resolveMountedSteps(activeTourId.value)
    if (steps.length === 0) {
      endTour(false)
      return
    }
    if (activeStepIndex.value >= steps.length - 1) {
      endTour(true)
      return
    }
    activeStepIndex.value += 1
  }

  const prevStep = (): void => {
    if (!activeTourId.value) return
    if (activeStepIndex.value > 0) {
      activeStepIndex.value -= 1
    }
  }

  const endTour = (markCompleted: boolean = false): void => {
    const finishedId = activeTourId.value
    activeTourId.value = null
    activeStepIndex.value = 0

    if (markCompleted && finishedId && !completedTours.value.includes(finishedId)) {
      completedTours.value = [...completedTours.value, finishedId]
      persistState()
    }
  }

  const dismissPrompt = (tourId: HelpTourId): void => {
    if (!dismissedPrompts.value.includes(tourId)) {
      dismissedPrompts.value = [...dismissedPrompts.value, tourId]
      persistState()
    }
  }

  const shouldShowTourPrompt = (tourId: HelpTourId): boolean => {
    return !completedTours.value.includes(tourId) && !dismissedPrompts.value.includes(tourId)
  }

  const dismissHint = (hintId: string): void => {
    if (!hintId || dismissedHints.value.includes(hintId)) return
    dismissedHints.value = [...dismissedHints.value, hintId]
    persistState()
  }

  const shouldShowHint = (hintId: string): boolean => {
    return !dismissedHints.value.includes(hintId)
  }

  const restoreDismissedHelp = (): void => {
    if (dismissedHints.value.length === 0 && dismissedPrompts.value.length === 0) return
    dismissedHints.value = []
    dismissedPrompts.value = []
    persistState()
  }

  const dismissedHelpCount = computed<number>(
    () => dismissedHints.value.length + dismissedPrompts.value.length
  )

  return {
    isDrawerOpen,
    activeTourId,
    activeStepIndex,
    activeTour,
    completedTours: computed<readonly string[]>(() => completedTours.value),
    dismissedPrompts: computed<readonly string[]>(() => dismissedPrompts.value),
    dismissedHints: computed<readonly string[]>(() => dismissedHints.value),
    dismissedHelpCount,
    openDrawer,
    closeDrawer,
    toggleDrawer,
    hasMountedTourTargets,
    getMountedTourSteps,
    startTour,
    setActiveStepIndex,
    nextStep,
    prevStep,
    endTour,
    dismissPrompt,
    shouldShowTourPrompt,
    dismissHint,
    shouldShowHint,
    restoreDismissedHelp,
    syncFromStorage
  }
}

/**
 * Resets all in-memory contextual help state and optionally clears persisted `localStorage`.
 * Intended for deterministic test teardown.
 */
export function resetContextualHelpState(clearStorage: boolean = true): void {
  isDrawerOpen.value = false
  activeTourId.value = null
  activeStepIndex.value = 0
  if (clearStorage && typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(STORAGE_KEY)
    } catch {
      // Ignore storage failures cleanly.
    }
  }
  syncFromStorage()
}
