import * as shiftRepository from '../repositories/shiftRepository.js';
import * as scheduleRepository from '../repositories/scheduleRepository.js';
import * as attendanceRepository from '../repositories/attendanceRepository.js'; // Ensure this is imported if used (e.g. at step 3)
import { signals } from "./firebaseSignalService.js";
import { timeToMinutes } from "../utils/dateUtils.js";
import { withConnection } from "../utils/dbUtils.js";
import { loadHolidays } from "./helpers/fileHelpers.js";
import { LATE_FINE_RULES } from "../config/wmsConstants.js";

// ... existing code ...

/**
 * @param {any} username
 * @param {any} date
 * @param {any} payload
 * @returns {Promise<any>}
 */
export const updateAttendance = async (username, date, payload) => {
  // 1. Prepare Data
  const { timeIn, timeOut, status, notes } = payload;

  const check_in = timeIn || null;
  const check_out = timeOut || null;
  const finalNotes = notes || null;

  // 2. Determine Effective Shift
  let shift;
  const userId = await shiftRepository.getUserIdByUsername(username);

  // Check for Schedule Override
  if (userId) {
    const schedule = await scheduleRepository.getScheduleByDate(userId, date);
    if (schedule) {
      shift = schedule; // The schedule object already contains joined shift details (start_time, end_time, flexible_minutes)
    }
  }

  // Fallback to Default User Shift if no schedule
  if (!shift) {
    shift = await shiftRepository.getUserShift(username);
  }

  // Default values
  const shiftStartMin = timeToMinutes(shift.start_time); // e.g. 08:00 = 480
  const shiftEndMin = timeToMinutes(shift.end_time);     // e.g. 16:00 = 960
  const tolerance = shift.flexible_minutes || 0;

  // 3. Recalculate Logic
  let lateness_minutes = 0;
  let overtime_minutes = 0;

  if (check_in) {
    const inMinutes = timeToMinutes(check_in);

    // Dynamic Lateness
    // Late if CheckIn > Shift Start + Tolerance
    if (inMinutes > (shiftStartMin + tolerance)) {
      lateness_minutes = inMinutes - shiftStartMin; // Calculate from Start Time (not incl tolerance)
    }
  }

  if (check_out) {
    const outMinutes = timeToMinutes(check_out);

    // Dynamic Overtime
    // Overtime if CheckOut > Shift End
    if (outMinutes > shiftEndMin) {
      overtime_minutes = outMinutes - shiftEndMin;
    }
  }

  // 3. Call Repo
  const result = await attendanceRepository.upsertLog(username, date, {
    check_in,
    check_out,
    notes: finalNotes,
    lateness_minutes,
    overtime_minutes,
    status // Pass status explicitly
  });

  signals.refreshAttendance();

  return result;
};

const VALID_ATTENDANCE_STATUSES = new Set(['HADIR', 'SAKIT', 'IZIN', 'LIBUR', 'ALPHA']);

/**
 * Calculate late fine amount in IDR from lateness minutes using LATE_FINE_RULES.
 * @param {number|null|undefined} minutes
 * @returns {number}
 */
export const calculateLateFine = (minutes) => {
  const mins = Number(minutes) || 0;
  if (mins <= 0) return 0;
  const matched = LATE_FINE_RULES.find((rule) => mins <= rule.maxMinutes);
  return matched ? matched.fine : 0;
};

/**
 * Resolve effective attendance status from DB status column with safe fallback heuristics.
 * @param {Object} row
 * @returns {'HADIR'|'SAKIT'|'IZIN'|'LIBUR'|'ALPHA'}
 */
export const resolveEffectiveStatus = (row) => {
  const rawStatus = typeof row?.status === 'string' ? row.status.trim().toUpperCase() : '';
  if (VALID_ATTENDANCE_STATUSES.has(rawStatus)) {
    return rawStatus;
  }

  const notesUpper = String(row?.notes || '').toUpperCase();
  if (notesUpper.includes('SAKIT')) return 'SAKIT';
  if (notesUpper.includes('IZIN')) return 'IZIN';
  if (row?.check_in || row?.check_out) return 'HADIR';
  return 'ALPHA';
};

/**
 * Normalize a SQL DATE string or JS Date object to 'YYYY-MM-DD' without UTC shift.
 * @param {string|Date|null|undefined} val
 * @returns {string}
 */
export const normalizeDateString = (val) => {
  if (!val) return '';
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      return trimmed.slice(0, 10);
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return '';
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return '';
};

/**
 * Build workday calendar for an entire year excluding Sundays and registered holidays.
 * Iterates in UTC to prevent DST/timezone off-by-one errors.
 * @param {number} year
 * @param {Record<string, boolean>} [holidayMap={}]
 * @param {Date} [referenceDate=new Date()]
 * @returns {{
 *   year: number,
 *   cutoffDate: string|null,
 *   totalCalendarWorkDays: number,
 *   elapsedWorkDays: number,
 *   workDaysPerMonth: number[],
 *   elapsedWorkDateSet: Set<string>
 * }}
 */
export const buildYearWorkdayCalendar = (year, holidayMap = {}, referenceDate = new Date()) => {
  const numYear = Number(year);
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const refYear = refDate.getFullYear();
  const refYmd = `${refYear}-${String(refDate.getMonth() + 1).padStart(2, '0')}-${String(refDate.getDate()).padStart(2, '0')}`;

  let cutoffDate = null;
  if (numYear < refYear) {
    cutoffDate = `${numYear}-12-31`;
  } else if (numYear === refYear) {
    cutoffDate = refYmd;
  }

  let totalCalendarWorkDays = 0;
  let elapsedWorkDays = 0;
  const workDaysPerMonth = new Array(12).fill(0);
  const elapsedWorkDateSet = new Set();

  const endMs = Date.UTC(numYear, 11, 31);
  for (let ms = Date.UTC(numYear, 0, 1); ms <= endMs; ms += 86400000) {
    const d = new Date(ms);
    const dayOfWeek = d.getUTCDay();
    const monthIdx = d.getUTCMonth();
    const ymd = `${d.getUTCFullYear()}-${String(monthIdx + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;

    if (dayOfWeek === 0 || Boolean(holidayMap?.[ymd])) {
      continue;
    }

    totalCalendarWorkDays += 1;

    if (cutoffDate && ymd <= cutoffDate) {
      elapsedWorkDays += 1;
      workDaysPerMonth[monthIdx] += 1;
      elapsedWorkDateSet.add(ymd);
    }
  }

  return {
    year: numYear,
    cutoffDate,
    totalCalendarWorkDays,
    elapsedWorkDays,
    workDaysPerMonth,
    elapsedWorkDateSet,
  };
};

/**
 * Aggregate annual attendance logs per employee and per month in a single O(L + U * 12) pass.
 * Separates Alpha (explicit ALPHA + missing elapsed workdays), Sakit, and Izin.
 * Uses DB lateness_minutes (shift-aware) even when check_out is null.
 * @param {Array<{id: number, username: string, nickname?: string|null}>} users
 * @param {Array<Object>} logRows
 * @param {ReturnType<typeof buildYearWorkdayCalendar>} calendar
 * @returns {Object}
 */
export const aggregateAnnualAttendance = (users, logRows, calendar) => {
  const safeUsers = Array.isArray(users) ? users : [];
  const safeLogs = Array.isArray(logRows) ? logRows : [];

  const userMap = new Map();
  for (const u of safeUsers) {
    const monthly = Array.from({ length: 12 }, (_, idx) => ({
      month: idx + 1,
      workDays: calendar.workDaysPerMonth[idx],
      hadirDays: 0,
      alphaDays: 0,
      sakitDays: 0,
      izinDays: 0,
      totalAbsentDays: 0,
      lateDays: 0,
      lateMinutes: 0,
      lateFine: 0,
      _loggedWorkdays: 0,
      _explicitAlpha: 0,
    }));

    userMap.set(u.id, {
      userId: u.id,
      username: u.username,
      nickname: u.nickname || null,
      displayName: u.nickname || u.username,
      monthly,
      _seenDates: new Set(),
    });
  }

  for (const row of safeLogs) {
    const userAcc = userMap.get(row.user_id);
    if (!userAcc) continue;

    const dateStr = normalizeDateString(row.date);
    if (!dateStr || userAcc._seenDates.has(dateStr)) continue;
    userAcc._seenDates.add(dateStr);

    const monthIdx = Number(dateStr.slice(5, 7)) - 1;
    if (monthIdx < 0 || monthIdx > 11) continue;

    const bucket = userAcc.monthly[monthIdx];
    const effectiveStatus = resolveEffectiveStatus(row);

    if (calendar.elapsedWorkDateSet.has(dateStr)) {
      bucket._loggedWorkdays += 1;
    }

    switch (effectiveStatus) {
      case 'HADIR':
        bucket.hadirDays += 1;
        break;
      case 'SAKIT':
        bucket.sakitDays += 1;
        break;
      case 'IZIN':
        bucket.izinDays += 1;
        break;
      case 'ALPHA':
        bucket._explicitAlpha += 1;
        break;
      case 'LIBUR':
        break;
      default:
        break;
    }

    const lateness = Number(row.lateness_minutes) || 0;
    if (effectiveStatus === 'HADIR' && lateness > 0) {
      bucket.lateDays += 1;
      bucket.lateMinutes += lateness;
      bucket.lateFine += calculateLateFine(lateness);
    }
  }

  const monthlyTotals = Array.from({ length: 12 }, (_, idx) => ({
    month: idx + 1,
    workDays: calendar.workDaysPerMonth[idx],
    hadirDays: 0,
    alphaDays: 0,
    sakitDays: 0,
    izinDays: 0,
    totalAbsentDays: 0,
    lateDays: 0,
    lateMinutes: 0,
    lateFine: 0,
  }));

  const totals = {
    employeeCount: safeUsers.length,
    hadirDays: 0,
    alphaDays: 0,
    sakitDays: 0,
    izinDays: 0,
    totalAbsentDays: 0,
    lateDays: 0,
    lateMinutes: 0,
    lateFine: 0,
  };

  const employees = [];
  for (const userAcc of userMap.values()) {
    let hadirDays = 0;
    let alphaDays = 0;
    let sakitDays = 0;
    let izinDays = 0;
    let totalAbsentDays = 0;
    let lateDays = 0;
    let lateMinutes = 0;
    let lateFine = 0;

    const cleanMonthly = userAcc.monthly.map((bucket, idx) => {
      const missingWorkdays = Math.max(0, bucket.workDays - bucket._loggedWorkdays);
      const finalAlphaDays = bucket._explicitAlpha + missingWorkdays;
      const finalTotalAbsentDays = finalAlphaDays + bucket.sakitDays + bucket.izinDays;

      hadirDays += bucket.hadirDays;
      alphaDays += finalAlphaDays;
      sakitDays += bucket.sakitDays;
      izinDays += bucket.izinDays;
      totalAbsentDays += finalTotalAbsentDays;
      lateDays += bucket.lateDays;
      lateMinutes += bucket.lateMinutes;
      lateFine += bucket.lateFine;

      const mt = monthlyTotals[idx];
      mt.hadirDays += bucket.hadirDays;
      mt.alphaDays += finalAlphaDays;
      mt.sakitDays += bucket.sakitDays;
      mt.izinDays += bucket.izinDays;
      mt.totalAbsentDays += finalTotalAbsentDays;
      mt.lateDays += bucket.lateDays;
      mt.lateMinutes += bucket.lateMinutes;
      mt.lateFine += bucket.lateFine;

      return {
        month: bucket.month,
        workDays: bucket.workDays,
        hadirDays: bucket.hadirDays,
        alphaDays: finalAlphaDays,
        sakitDays: bucket.sakitDays,
        izinDays: bucket.izinDays,
        totalAbsentDays: finalTotalAbsentDays,
        lateDays: bucket.lateDays,
        lateMinutes: bucket.lateMinutes,
        lateFine: bucket.lateFine,
      };
    });

    totals.hadirDays += hadirDays;
    totals.alphaDays += alphaDays;
    totals.sakitDays += sakitDays;
    totals.izinDays += izinDays;
    totals.totalAbsentDays += totalAbsentDays;
    totals.lateDays += lateDays;
    totals.lateMinutes += lateMinutes;
    totals.lateFine += lateFine;

    employees.push({
      userId: userAcc.userId,
      username: userAcc.username,
      nickname: userAcc.nickname,
      displayName: userAcc.displayName,
      workDays: calendar.elapsedWorkDays,
      hadirDays,
      alphaDays,
      sakitDays,
      izinDays,
      totalAbsentDays,
      lateDays,
      lateMinutes,
      lateFine,
      monthly: cleanMonthly,
    });
  }

  return {
    year: calendar.year,
    cutoffDate: calendar.cutoffDate,
    totalWorkDays: calendar.totalCalendarWorkDays,
    elapsedWorkDays: calendar.elapsedWorkDays,
    totals,
    monthlyTotals,
    employees,
  };
};

/**
 * Retrieve RBAC-scoped annual attendance summary ("Gak Masuk & Telat").
 * @param {Object} params
 * @param {number} params.year
 * @param {number[]|null} [params.userIds=null]
 * @param {Object} params.requestingUser
 * @returns {Promise<Object>}
 */
export const getAnnualAttendanceSummary = async ({ year, userIds = null, requestingUser }) => {
  const canViewAll =
    Array.isArray(requestingUser?.permissions) &&
    requestingUser.permissions.includes('view-other-attendance');

  const effectiveUserIds = canViewAll
    ? (Array.isArray(userIds) && userIds.length > 0 ? userIds : null)
    : [requestingUser.id];

  const holidayMap = await loadHolidays(year);

  const { users, logRows } = await withConnection(async (connection) => {
    const fetchedUsers = await attendanceRepository.findActiveAttendanceUsers(connection, effectiveUserIds);
    const fetchedLogs = await attendanceRepository.findAnnualLogsByYear(connection, year, effectiveUserIds);
    return { users: fetchedUsers, logRows: fetchedLogs };
  });

  const calendar = buildYearWorkdayCalendar(year, holidayMap);
  return aggregateAnnualAttendance(users, logRows, calendar);
};
