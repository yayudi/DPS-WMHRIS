// backend/tests/attendanceAnnualService.test.js
import { jest, describe, test, expect, beforeEach } from "@jest/globals";

const mockFindActiveAttendanceUsers = jest.fn();
const mockFindAnnualLogsByYear = jest.fn();
const mockLoadHolidays = jest.fn();
const mockWithConnection = jest.fn(async (fn) => fn({}));

await jest.unstable_mockModule("../repositories/shiftRepository.js", () => ({
  getUserIdByUsername: jest.fn(),
  getUserShift: jest.fn(),
}));

await jest.unstable_mockModule("../repositories/scheduleRepository.js", () => ({
  getScheduleByDate: jest.fn(),
}));

await jest.unstable_mockModule("../repositories/attendanceRepository.js", () => ({
  upsertLog: jest.fn(),
  findActiveAttendanceUsers: mockFindActiveAttendanceUsers,
  findAnnualLogsByYear: mockFindAnnualLogsByYear,
}));

await jest.unstable_mockModule("../services/firebaseSignalService.js", () => ({
  signals: { refreshAttendance: jest.fn() },
}));

await jest.unstable_mockModule("../utils/dbUtils.js", () => ({
  withConnection: mockWithConnection,
}));

await jest.unstable_mockModule("../services/helpers/fileHelpers.js", () => ({
  loadHolidays: mockLoadHolidays,
}));

const {
  calculateLateFine,
  resolveEffectiveStatus,
  normalizeDateString,
  buildYearWorkdayCalendar,
  aggregateAnnualAttendance,
  getAnnualAttendanceSummary,
} = await import("../services/attendanceService.js");

describe("attendanceService annual helpers", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("calculateLateFine applies LATE_FINE_RULES accurately", () => {
    expect(calculateLateFine(0)).toBe(0);
    expect(calculateLateFine(5)).toBe(0);
    expect(calculateLateFine(6)).toBe(10000);
    expect(calculateLateFine(15)).toBe(10000);
    expect(calculateLateFine(20)).toBe(25000);
    expect(calculateLateFine(45)).toBe(50000);
    expect(calculateLateFine(90)).toBe(100000);
  });

  test("resolveEffectiveStatus handles DB statuses and fallback heuristics", () => {
    expect(resolveEffectiveStatus({ status: "hadir" })).toBe("HADIR");
    expect(resolveEffectiveStatus({ status: "SAKIT" })).toBe("SAKIT");
    expect(resolveEffectiveStatus({ status: "IZIN" })).toBe("IZIN");
    expect(resolveEffectiveStatus({ status: "LIBUR" })).toBe("LIBUR");
    expect(resolveEffectiveStatus({ status: "ALPHA" })).toBe("ALPHA");
    expect(resolveEffectiveStatus({ status: null, notes: "surat sakit" })).toBe("SAKIT");
    expect(resolveEffectiveStatus({ status: "", notes: "IZIN keluarga" })).toBe("IZIN");
    expect(resolveEffectiveStatus({ status: null, check_in: "08:00:00" })).toBe("HADIR");
    expect(resolveEffectiveStatus({ status: null, check_in: null, check_out: null })).toBe("ALPHA");
  });

  test("normalizeDateString handles strings and Date objects without off-by-one shift", () => {
    expect(normalizeDateString("2026-01-05")).toBe("2026-01-05");
    expect(normalizeDateString("2026-01-05T00:00:00.000Z")).toBe("2026-01-05");
    expect(normalizeDateString(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect(normalizeDateString(null)).toBe("");
  });

  test("buildYearWorkdayCalendar handles past, current mid-year cutoff, future years, Sundays and holidays", () => {
    // 2025-01-01 is Wednesday; 2025-01-05 is Sunday
    const holidayMap = { "2025-01-01": true };

    const pastCal = buildYearWorkdayCalendar(2025, holidayMap, new Date(2026, 5, 15));
    expect(pastCal.cutoffDate).toBe("2025-12-31");
    expect(pastCal.elapsedWorkDays).toBe(pastCal.totalCalendarWorkDays);
    expect(pastCal.elapsedWorkDateSet.has("2025-01-01")).toBe(false); // holiday
    expect(pastCal.elapsedWorkDateSet.has("2025-01-05")).toBe(false); // Sunday
    expect(pastCal.elapsedWorkDateSet.has("2025-01-02")).toBe(true); // Thursday

    const currentCal = buildYearWorkdayCalendar(2025, holidayMap, new Date(2025, 0, 6));
    expect(currentCal.cutoffDate).toBe("2025-01-06");
    // Jan 1 (holiday), Jan 2, 3, 4 (workdays), Jan 5 (Sunday), Jan 6 (workday) => 4 elapsed
    expect(currentCal.elapsedWorkDays).toBe(4);
    expect(currentCal.workDaysPerMonth[0]).toBe(4);
    expect(currentCal.workDaysPerMonth[1]).toBe(0);
    expect(currentCal.totalCalendarWorkDays).toBeGreaterThan(currentCal.elapsedWorkDays);

    const futureCal = buildYearWorkdayCalendar(2027, {}, new Date(2026, 5, 15));
    expect(futureCal.cutoffDate).toBeNull();
    expect(futureCal.elapsedWorkDays).toBe(0);
  });

  test("aggregateAnnualAttendance separates Alpha/Sakit/Izin, excludes LIBUR, handles Sunday work & shift-aware lateness", () => {
    // 2025-01-01 Wed (holiday), Jan 2 Thu, Jan 3 Fri, Jan 4 Sat, Jan 5 Sun, Jan 6 Mon, Jan 7 Tue, Jan 8 Wed
    const holidayMap = { "2025-01-01": true };
    const calendar = buildYearWorkdayCalendar(2025, holidayMap, new Date(2025, 0, 8));
    // Elapsed workdays: Jan 2, 3, 4, 6, 7, 8 => 6 days

    const users = [{ id: 1, username: "budi", nickname: "Budi S" }];
    const logRows = [
      // Jan 2: HADIR & late 20m with NULL check_out (must still count late!)
      { user_id: 1, date: "2025-01-02", status: "HADIR", check_in: "08:20:00", check_out: null, lateness_minutes: 20 },
      // Jan 3: SAKIT with stale lateness (must NOT count late)
      { user_id: 1, date: "2025-01-03", status: "SAKIT", check_in: null, check_out: null, lateness_minutes: 30 },
      // Jan 4: IZIN
      { user_id: 1, date: "2025-01-04", status: "IZIN", check_in: null, check_out: null, lateness_minutes: 0 },
      // Jan 5 (Sunday): HADIR — adds hadirDays, does NOT reduce missing weekday alpha
      { user_id: 1, date: "2025-01-05", status: "HADIR", check_in: "09:00:00", check_out: "14:00:00", lateness_minutes: 0 },
      // Jan 6: Explicit ALPHA (must NOT be double-counted with missing workday!)
      { user_id: 1, date: "2025-01-06", status: "ALPHA", check_in: null, check_out: null, lateness_minutes: 0 },
      // Jan 7: Explicit LIBUR on workday (must NOT count as Alpha)
      { user_id: 1, date: "2025-01-07", status: "LIBUR", check_in: null, check_out: null, lateness_minutes: 0 },
      // Jan 8: missing completely => 1 missing workday Alpha
    ];

    const result = aggregateAnnualAttendance(users, logRows, calendar);
    expect(result.elapsedWorkDays).toBe(6);
    expect(result.employees).toHaveLength(1);

    const emp = result.employees[0];
    expect(emp.displayName).toBe("Budi S");
    expect(emp.monthly).toHaveLength(12);
    expect(emp.hadirDays).toBe(2); // Jan 2 + Jan 5 (Sunday)
    expect(emp.sakitDays).toBe(1); // Jan 3
    expect(emp.izinDays).toBe(1); // Jan 4
    expect(emp.alphaDays).toBe(2); // Jan 6 (explicit ALPHA) + Jan 8 (missing)
    expect(emp.totalAbsentDays).toBe(4); // 2 + 1 + 1
    expect(emp.lateDays).toBe(1); // Jan 2 only
    expect(emp.lateMinutes).toBe(20);
    expect(emp.lateFine).toBe(25000);

    // Monthly sums match annual totals
    const sumAlpha = emp.monthly.reduce((s, m) => s + m.alphaDays, 0);
    const sumLate = emp.monthly.reduce((s, m) => s + m.lateMinutes, 0);
    expect(sumAlpha).toBe(emp.alphaDays);
    expect(sumLate).toBe(emp.lateMinutes);
    expect(result.totals.alphaDays).toBe(2);
    expect(result.totals.lateFine).toBe(25000);
  });

  test("getAnnualAttendanceSummary enforces RBAC when user lacks view-other-attendance", async () => {
    mockLoadHolidays.mockResolvedValueOnce({});
    mockFindActiveAttendanceUsers.mockResolvedValueOnce([{ id: 42, username: "self", nickname: null }]);
    mockFindAnnualLogsByYear.mockResolvedValueOnce([]);

    const res = await getAnnualAttendanceSummary({
      year: 2025,
      userIds: [1, 2, 3],
      requestingUser: { id: 42, permissions: [] },
    });

    expect(mockFindActiveAttendanceUsers).toHaveBeenCalledWith(expect.anything(), [42]);
    expect(mockFindAnnualLogsByYear).toHaveBeenCalledWith(expect.anything(), 2025, [42]);
    expect(res.employees).toHaveLength(1);
    expect(res.employees[0].userId).toBe(42);
  });
});
