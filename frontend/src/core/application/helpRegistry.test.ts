import { describe, it, expect } from 'vitest'
import { findIconDefinition, type IconName } from '@fortawesome/fontawesome-svg-core'
import '@/plugins/fontawesome'
import { DEFAULT_EN_DICTIONARY, DEFAULT_ID_DICTIONARY } from '@/core/domain/defaultDictionaries'
import {
  HELP_METRICS,
  HELP_TOURS,
  PAGE_HELP_TOPICS,
  getHelpMetric,
  getHelpTour,
  getPageHelpByRoute,
  getRegistryGuideTopicById,
  getRegistryGuideTopics
} from './helpRegistry'

function collectAllRegistryKeys(): string[] {
  const keys: string[] = []

  for (const metric of Object.values(HELP_METRICS)) {
    keys.push(metric.titleKey, metric.summaryKey)
    if (metric.formulaKey) keys.push(metric.formulaKey)
    if (metric.readingGuideKey) keys.push(metric.readingGuideKey)
  }

  for (const tour of Object.values(HELP_TOURS)) {
    keys.push(tour.titleKey)
    for (const step of tour.steps) {
      keys.push(step.titleKey, step.bodyKey)
    }
  }

  for (const topic of PAGE_HELP_TOPICS) {
    keys.push(topic.titleKey)
    if (topic.summaryKey) keys.push(topic.summaryKey)
    if (topic.howToKeys) keys.push(...topic.howToKeys)
  }

  return keys
}

describe('helpRegistry', () => {
  it('references existing non-empty bilingual keys in both ID and EN dictionaries', () => {
    const keys = collectAllRegistryKeys()
    expect(keys.length).toBeGreaterThan(0)

    for (const key of keys) {
      expect(DEFAULT_ID_DICTIONARY[key], `Missing id-ID key: ${key}`).toBeTruthy()
      expect(DEFAULT_EN_DICTIONARY[key], `Missing en-US key: ${key}`).toBeTruthy()
    }
  })

  it('caps walkthrough step counts between 1 and 4 steps', () => {
    for (const tour of Object.values(HELP_TOURS)) {
      expect(tour.steps.length).toBeGreaterThanOrEqual(1)
      expect(tour.steps.length).toBeLessThanOrEqual(4)
      const stepIds = new Set(tour.steps.map(s => s.id))
      expect(stepIds.size).toBe(tour.steps.length)
    }
  })

  it('keeps route mappings unique and links valid metrics and tours', () => {
    const seenRoutes = new Set<string>()
    for (const topic of PAGE_HELP_TOPICS) {
      for (const routeName of topic.routeNames) {
        expect(seenRoutes.has(routeName), `Duplicate routeName mapping: ${routeName}`).toBe(false)
        seenRoutes.add(routeName)
      }
      if (topic.metricIds) {
        for (const metricId of topic.metricIds) {
          expect(getHelpMetric(metricId).id).toBe(metricId)
        }
      }
      if (topic.tourId) {
        expect(getHelpTour(topic.tourId).id).toBe(topic.tourId)
      }
    }
  })

  it('resolves routes and registry-backed guide topics accurately', () => {
    expect(getPageHelpByRoute('StockMovement')?.id).toBe('analytics_stock_movement')
    expect(getPageHelpByRoute('StockTimeline')?.tourId).toBe('stock_timeline')
    expect(getPageHelpByRoute('WMS')?.id).toBe('wms_dashboard')
    expect(getPageHelpByRoute('WMSBatchMovement')?.guideTopicId).toBe('movement')
    expect(getPageHelpByRoute('WMSBatchAdjustment')?.guideTopicId).toBe('opname')
    expect(getPageHelpByRoute('ProductManagement')?.guideTopicId).toBe('sticker')
    expect(getPageHelpByRoute('LocalizationManagement')?.id).toBe('settings_localization')
    expect(getPageHelpByRoute('UnknownRoute')).toBeNull()
    expect(getPageHelpByRoute(null)).toBeNull()
    expect(getPageHelpByRoute(undefined)).toBeNull()
    expect(getPageHelpByRoute(Symbol('test'))).toBeNull()

    const registryTopics = getRegistryGuideTopics()
    expect(registryTopics.map(t => t.id)).toEqual([
      'analytics_stock_timeline',
      'analytics_stock_movement',
      'analytics_dashboard',
      'analytics_inventory_value',
      'analytics_channel_performance',
      'analytics_location_capacity',
      'analytics_package_analysis',
      'analytics_stock_distribution',
      'analytics_time_performance',
      'wms_dashboard',
      'wms_replenishment',
      'wms_investigation',
      'wms_spreadsheet',
      'wms_stock_requests',
      'catalog_locations',
      'analytics_export_stock',
      'analytics_reports',
      'wms_batch_log',
      'settings_localization'
    ])
    expect(getRegistryGuideTopicById('analytics_stock_movement')?.primaryRoutePath).toBe('/analytics/stock-movement')
    expect(getRegistryGuideTopicById('opname')).toBeNull()
  })

  it('uses only FontAwesome solid icons registered in plugins/fontawesome.ts', () => {
    for (const topic of PAGE_HELP_TOPICS) {
      const match = topic.icon.match(/^fa-solid fa-([a-z0-9-]+)$/)
      expect(match, `Unexpected icon format on ${topic.id}: ${topic.icon}`).not.toBeNull()
      const iconName = match![1] as IconName
      const def = findIconDefinition({ prefix: 'fas', iconName })
      expect(def, `Unregistered FontAwesome icon on ${topic.id}: ${topic.icon}`).toBeDefined()
    }
  })
})
