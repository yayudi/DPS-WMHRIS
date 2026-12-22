import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import AttendanceStats from './AttendanceStats.vue'
import { calculateSummaryForUser } from '@/modules/hr/application/utils/summary'
import { getBaselineDictionary } from '@/core/domain/defaultDictionaries'
import { useLocaleStore } from '@/core/presentation/stores/localeStore'

describe('AttendanceStats & summary numeric duration fix', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('exposes numeric minute counters and does not count punctual users as late', () => {
    const punctualUser = {
      id: 1,
      nama: 'Punctual User',
      r: [20, 0, 0, 0],
      logs: [
        {
          tanggal: 2,
          fullDate: '2026-04-02',
          isEmpty: false,
          status: 1,
          jamMasuk: 8 * 60, // 08:00 (on time)
          jamKeluar: 16 * 60, // 16:00 (on time)
          breaks: []
        }
      ]
    }
    const lateUser = {
      id: 2,
      nama: 'Late User',
      r: [20, 0, 0, 0],
      logs: [
        {
          tanggal: 2,
          fullDate: '2026-04-02',
          isEmpty: false,
          status: 1,
          jamMasuk: 8 * 60 + 30, // 08:30 -> 30m late
          jamKeluar: 17 * 60, // 17:00 -> 60m overtime
          breaks: []
        }
      ]
    }

    const punctualSummary = calculateSummaryForUser(punctualUser, 2026, 4, { workDays: 20 }, { isAdmin: false })
    expect(punctualSummary.telatMinutes).toBe(0)
    expect(punctualSummary.earlyOutMinutes).toBe(0)
    expect(punctualSummary.lemburMinutes).toBe(0)
    expect(punctualSummary.telatHours).toBe('0:00')

    const lateSummary = calculateSummaryForUser(lateUser, 2026, 4, { workDays: 20 }, { isAdmin: false })
    expect(lateSummary.telatMinutes).toBe(30)
    expect(lateSummary.lemburMinutes).toBe(60)

    const localeStore = useLocaleStore()
    localeStore.currentLocale = 'en-US'
    localeStore.dictionary = getBaselineDictionary('en-US')

    const wrapper = mount(AttendanceStats, {
      props: {
        users: [punctualUser, lateUser],
        summaryInfo: { workDays: 20 },
        year: 2026,
        month: 4
      },
      global: {
        stubs: {
          VueApexCharts: true,
          BaseModal: true,
          Teleport: true,
          'font-awesome-icon': true
        }
      }
    })

    const text = wrapper.text()
    // Exactly 1 late employee -> singular '1 Late User' (NOT '2 Late Users' from the old !== '0j 0m' bug)
    expect(text).toContain('1 Late User')
    expect(text).not.toContain('1 Late Users')
    expect(text).not.toContain('2 Late Users')
    // Zero-duration mobile fallback uses formatJamMenit(0) = '0:00', never hardcoded '0j 0m'
    expect(text).not.toContain('0j 0m')
    expect(text).toContain('0:00')
    expect(wrapper.findAll('button[aria-haspopup="dialog"]').length).toBeGreaterThanOrEqual(3)
  })
})
