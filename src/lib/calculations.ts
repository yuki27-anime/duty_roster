import { WEEKDAY_LONG, WEEKDAY_SHORT } from './constants.ts';
import type {
  AssignmentCode,
  DailyShiftAnalysisRow,
  DutyAssignment,
  EmployeeMonthlyMetrics,
  MonthlySummaryTotals,
  StaffMember,
} from './types.ts';

export interface CalendarDayInfo {
  date: string; // YYYY-MM-DD
  dayNumber: number;
  weekdayIndex: number; // 0 = Sun ... 6 = Sat
  weekdayShort: string;
  weekdayLong: string;
  isSunday: boolean;
}

/**
 * Validates month (1-12) and year (2000-2100).
 */
export function assertValidMonthYear(month: number, year: number): void {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error(`Invalid month: ${month}. Expected integer 1-12.`);
  }
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new Error(`Invalid year: ${year}. Expected integer 2000-2100.`);
  }
}

/**
 * Returns the exact number of days in a given month and year using UTC calendar rules.
 * Properly handles 28-day Feb, 29-day leap-year Feb, 30-day, and 31-day months.
 */
export function getDaysInMonth(month: number, year: number): number {
  assertValidMonthYear(month, year);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Formats YYYY-MM-DD cleanly.
 */
export function formatIsoDate(year: number, month: number, day: number): string {
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

/**
 * Parses YYYY-MM-DD in pure UTC without local timezone shift.
 */
export function parseIsoDateUTC(dateStr: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) {
    throw new Error(`Invalid ISO date string: ${dateStr}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    throw new Error(`Non-existent calendar date: ${dateStr}`);
  }
  return dt;
}

/**
 * Determines whether a YYYY-MM-DD date falls on a Sunday using UTC calendar day.
 */
export function isSundayDate(dateStr: string): boolean {
  return parseIsoDateUTC(dateStr).getUTCDay() === 0;
}

/**
 * Generates all calendar days for the requested month and year.
 */
export function getMonthCalendarDays(month: number, year: number): CalendarDayInfo[] {
  const daysCount = getDaysInMonth(month, year);
  const days: CalendarDayInfo[] = [];

  for (let day = 1; day <= daysCount; day++) {
    const date = formatIsoDate(year, month, day);
    const weekdayIndex = parseIsoDateUTC(date).getUTCDay();
    days.push({
      date,
      dayNumber: day,
      weekdayIndex,
      weekdayShort: WEEKDAY_SHORT[weekdayIndex],
      weekdayLong: WEEKDAY_LONG[weekdayIndex],
      isSunday: weekdayIndex === 0,
    });
  }

  return days;
}

export function countCode(assignments: readonly DutyAssignment[], code: AssignmentCode): number {
  let count = 0;
  for (const item of assignments) {
    if (item.assignment_code === code) count++;
  }
  return count;
}

export function countMorningAssignments(assignments: readonly DutyAssignment[]): number {
  return countCode(assignments, 'M');
}

export function countEveningAssignments(assignments: readonly DutyAssignment[]): number {
  return countCode(assignments, 'E');
}

export function countNightAssignments(assignments: readonly DutyAssignment[]): number {
  return countCode(assignments, 'N');
}

/**
 * Counts TOTAL Normal Off ('O') assignments, including those on Sundays.
 */
export function countTotalOffAssignments(assignments: readonly DutyAssignment[]): number {
  return countCode(assignments, 'O');
}

/**
 * Counts Sunday Off as a strict subset of Total 'O'.
 * Only increments when assignment_code === 'O' AND the actual date is Sunday.
 * Never counts M, E, N, CL, CCL, EL, or ML as Sunday Off.
 */
export function countSundayOffAssignments(assignments: readonly DutyAssignment[]): number {
  let count = 0;
  for (const item of assignments) {
    if (item.assignment_code === 'O' && isSundayDate(item.duty_date)) {
      count++;
    }
  }
  return count;
}

export function countELAssignments(assignments: readonly DutyAssignment[]): number {
  return countCode(assignments, 'EL');
}

export function countCLAssignments(assignments: readonly DutyAssignment[]): number {
  return countCode(assignments, 'CL');
}

export function countCCLAssignments(assignments: readonly DutyAssignment[]): number {
  return countCode(assignments, 'CCL');
}

export function countMLAssignments(assignments: readonly DutyAssignment[]): number {
  return countCode(assignments, 'ML');
}

export interface RosterDisplayEmployee {
  staff_id: string;
  employee_id: string;
  name: string;
  designation: string | null;
  status: 'Active' | 'Inactive';
}

/**
 * Builds the canonical list of employees for a given month/roster:
 * - Includes all Active staff (unless includeAllActive is false, e.g. archived month with no active overlap? Wait: active staff should appear on current/editable rosters, while historical rosters include staff who have assignments OR are active).
 * - Preserves deactivated employees who have assignments in this month.
 * - Preserves historical `employee_name_snapshot` and `employee_code_snapshot` from assignments when present so historical reports stay faithful even if profile was edited later.
 */
export function buildRosterEmployeeList(
  staffList: readonly StaffMember[],
  assignments: readonly DutyAssignment[],
  options?: { preferSnapshotNames?: boolean; includeActiveWithoutAssignments?: boolean }
): RosterDisplayEmployee[] {
  const preferSnapshot = options?.preferSnapshotNames ?? true;
  const includeActive = options?.includeActiveWithoutAssignments ?? true;

  const assignmentsByStaff = new Map<string, DutyAssignment[]>();
  for (const a of assignments) {
    const bucket = assignmentsByStaff.get(a.staff_id);
    if (bucket) bucket.push(a);
    else assignmentsByStaff.set(a.staff_id, [a]);
  }

  const staffMap = new Map<string, StaffMember>();
  for (const s of staffList) {
    staffMap.set(s.id, s);
  }

  const result: RosterDisplayEmployee[] = [];
  const seen = new Set<string>();

  // First process known staff sorted by employee_id
  const sortedStaff = [...staffList].sort((a, b) =>
    a.employee_id.localeCompare(b.employee_id, undefined, { numeric: true })
  );

  for (const s of sortedStaff) {
    const staffAssignments = assignmentsByStaff.get(s.id);
    const hasAssignments = Boolean(staffAssignments && staffAssignments.length > 0);
    if (!hasAssignments && !(includeActive && s.status === 'Active')) {
      continue;
    }

    const snapshot = hasAssignments ? staffAssignments![0] : undefined;
    const displayName =
      preferSnapshot && snapshot?.employee_name_snapshot
        ? snapshot.employee_name_snapshot
        : s.name;
    const displayCode =
      preferSnapshot && snapshot?.employee_code_snapshot
        ? snapshot.employee_code_snapshot
        : s.employee_id;

    result.push({
      staff_id: s.id,
      employee_id: displayCode,
      name: displayName,
      designation: s.designation,
      status: s.status,
    });
    seen.add(s.id);
  }

  // Fallback for any orphaned snapshot assignments if a staff record wasn't in staffList
  for (const [staffId, staffAssignments] of assignmentsByStaff.entries()) {
    if (seen.has(staffId) || staffAssignments.length === 0) continue;
    const first = staffAssignments[0];
    result.push({
      staff_id: staffId,
      employee_id: first.employee_code_snapshot,
      name: first.employee_name_snapshot,
      designation: null,
      status: staffMap.get(staffId)?.status ?? 'Inactive',
    });
  }

  return result.sort((a, b) =>
    a.employee_id.localeCompare(b.employee_id, undefined, { numeric: true })
  );
}

/**
 * Calculates Individual Monthly Staff Analysis metrics for every employee in the month.
 * Single centralized calculation engine shared across Dashboard, Monthly Analysis, and PDF Reports.
 */
export function calculateIndividualMonthlyAnalysis(
  month: number,
  year: number,
  employees: readonly RosterDisplayEmployee[],
  assignments: readonly DutyAssignment[]
): EmployeeMonthlyMetrics[] {
  const daysInMonth = getDaysInMonth(month, year);
  const monthPrefix = `${year}-${String(month).padStart(2, '0')}-`;

  const byStaff = new Map<string, DutyAssignment[]>();
  for (const a of assignments) {
    if (!a.duty_date.startsWith(monthPrefix)) continue;
    const list = byStaff.get(a.staff_id);
    if (list) list.push(a);
    else byStaff.set(a.staff_id, [a]);
  }

  return employees.map((emp) => {
    const empAssignments = byStaff.get(emp.staff_id) ?? [];
    const M = countMorningAssignments(empAssignments);
    const E = countEveningAssignments(empAssignments);
    const N = countNightAssignments(empAssignments);
    const O = countTotalOffAssignments(empAssignments);
    const sundayOff = countSundayOffAssignments(empAssignments);
    const EL = countELAssignments(empAssignments);
    const CL = countCLAssignments(empAssignments);
    const CCL = countCCLAssignments(empAssignments);
    const ML = countMLAssignments(empAssignments);

    return {
      staff_id: emp.staff_id,
      employee_id: emp.employee_id,
      name: emp.name,
      status: emp.status,
      M,
      E,
      N,
      O,
      sundayOff,
      EL,
      CL,
      CCL,
      ML,
      assignedDays: empAssignments.length,
      totalDaysInMonth: daysInMonth,
    };
  });
}

/**
 * Calculates Daily Shift Analysis for every calendar day of the month.
 * Only counts M, E, and N. Explicitly excludes O, CL, CCL, EL, and ML from shift staffing counts.
 */
export function calculateDailyShiftAnalysis(
  month: number,
  year: number,
  assignments: readonly DutyAssignment[],
  staffList?: readonly StaffMember[]
): DailyShiftAnalysisRow[] {
  const calendarDays = getMonthCalendarDays(month, year);
  const staffMap = new Map<string, StaffMember>();
  if (staffList) {
    for (const s of staffList) staffMap.set(s.id, s);
  }

  const byDate = new Map<string, DutyAssignment[]>();
  for (const a of assignments) {
    const bucket = byDate.get(a.duty_date);
    if (bucket) bucket.push(a);
    else byDate.set(a.duty_date, [a]);
  }

  return calendarDays.map((day) => {
    const dayAssignments = byDate.get(day.date) ?? [];
    const morningStaff: DailyShiftAnalysisRow['morningStaff'] = [];
    const eveningStaff: DailyShiftAnalysisRow['eveningStaff'] = [];
    const nightStaff: DailyShiftAnalysisRow['nightStaff'] = [];

    for (const a of dayAssignments) {
      const snap = {
        staff_id: a.staff_id,
        employee_id: a.employee_code_snapshot || staffMap.get(a.staff_id)?.employee_id || '',
        name: a.employee_name_snapshot || staffMap.get(a.staff_id)?.name || 'Unknown',
      };
      if (a.assignment_code === 'M') morningStaff.push(snap);
      else if (a.assignment_code === 'E') eveningStaff.push(snap);
      else if (a.assignment_code === 'N') nightStaff.push(snap);
    }

    const byEmpId = (a: { employee_id: string }, b: { employee_id: string }) =>
      a.employee_id.localeCompare(b.employee_id, undefined, { numeric: true });

    morningStaff.sort(byEmpId);
    eveningStaff.sort(byEmpId);
    nightStaff.sort(byEmpId);

    return {
      date: day.date,
      dayNumber: day.dayNumber,
      weekdayShort: day.weekdayShort,
      weekdayLong: day.weekdayLong,
      isSunday: day.isSunday,
      morning: morningStaff.length,
      evening: eveningStaff.length,
      night: nightStaff.length,
      morningStaff,
      eveningStaff,
      nightStaff,
    };
  });
}

/**
 * Calculates aggregate monthly totals and incomplete cell count for Dashboard and Roster validation.
 */
export function calculateMonthlySummaryTotals(
  month: number,
  year: number,
  employees: readonly RosterDisplayEmployee[],
  assignments: readonly DutyAssignment[]
): MonthlySummaryTotals {
  const daysInMonth = getDaysInMonth(month, year);
  const metrics = calculateIndividualMonthlyAnalysis(month, year, employees, assignments);

  let totalMorning = 0;
  let totalEvening = 0;
  let totalNight = 0;
  let totalOff = 0;
  let totalSundayOff = 0;
  let totalEL = 0;
  let totalCL = 0;
  let totalCCL = 0;
  let totalML = 0;
  let totalAssigned = 0;

  for (const row of metrics) {
    totalMorning += row.M;
    totalEvening += row.E;
    totalNight += row.N;
    totalOff += row.O;
    totalSundayOff += row.sundayOff;
    totalEL += row.EL;
    totalCL += row.CL;
    totalCCL += row.CCL;
    totalML += row.ML;
    totalAssigned += row.assignedDays;
  }

  const totalExpectedCells = employees.length * daysInMonth;
  const incompleteCellCount = Math.max(0, totalExpectedCells - totalAssigned);

  return {
    totalMorning,
    totalEvening,
    totalNight,
    totalOff,
    totalSundayOff,
    totalLeave: totalEL + totalCL + totalCCL + totalML,
    totalEL,
    totalCL,
    totalCCL,
    totalML,
    incompleteCellCount,
    totalExpectedCells,
  };
}
