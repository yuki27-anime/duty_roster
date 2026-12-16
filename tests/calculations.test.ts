import { describe, expect, it } from 'vitest';
import {
  buildRosterEmployeeList,
  calculateDailyShiftAnalysis,
  calculateIndividualMonthlyAnalysis,
  calculateMonthlySummaryTotals,
  countSundayOffAssignments,
  countTotalOffAssignments,
  getDaysInMonth,
  getMonthCalendarDays,
  isSundayDate,
} from '../src/lib/calculations';
import type { AssignmentCode, DutyAssignment, StaffMember } from '../src/lib/types';

function makeStaff(id: string, empId: string, name: string, status: 'Active' | 'Inactive' = 'Active'): StaffMember {
  return {
    id,
    employee_id: empId,
    name,
    designation: 'Staff Nurse',
    joining_date: '2024-01-01',
    status,
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
  };
}

function makeAssignment(
  staff: StaffMember,
  date: string,
  code: AssignmentCode,
  rosterId = 'r1',
  nameSnapshot?: string
): DutyAssignment {
  return {
    id: `${staff.id}-${date}`,
    roster_id: rosterId,
    staff_id: staff.id,
    duty_date: date,
    assignment_code: code,
    employee_name_snapshot: nameSnapshot ?? staff.name,
    employee_code_snapshot: staff.employee_id,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  };
}

describe('Calendar & Month Calculations', () => {
  it('1. handles February with 28 days (non-leap year 2025)', () => {
    expect(getDaysInMonth(2, 2025)).toBe(28);
    expect(getMonthCalendarDays(2, 2025)).toHaveLength(28);
  });

  it('2 & 5. handles February with 29 days in leap years (2024, 2028) and rejects 2100 non-leap', () => {
    expect(getDaysInMonth(2, 2024)).toBe(29);
    expect(getMonthCalendarDays(2, 2024)).toHaveLength(29);
    expect(getDaysInMonth(2, 2028)).toBe(29);
    expect(getDaysInMonth(2, 2100)).toBe(28);
  });

  it('3. handles 30-day months (April, June, September, November)', () => {
    expect(getDaysInMonth(4, 2026)).toBe(30);
    expect(getDaysInMonth(6, 2026)).toBe(30);
    expect(getDaysInMonth(9, 2026)).toBe(30);
    expect(getDaysInMonth(11, 2026)).toBe(30);
  });

  it('4. handles 31-day months (January, March, May, July, August, October, December)', () => {
    for (const m of [1, 3, 5, 7, 8, 10, 12]) {
      expect(getDaysInMonth(m, 2026)).toBe(31);
    }
  });

  it('6. detects months with 4 Sundays (February 2026: Feb 1, 8, 15, 22)', () => {
    const days = getMonthCalendarDays(2, 2026);
    const sundays = days.filter((d) => d.isSunday);
    expect(sundays.map((s) => s.date)).toEqual([
      '2026-02-01',
      '2026-02-08',
      '2026-02-15',
      '2026-02-22',
    ]);
  });

  it('7. detects months with 5 Sundays (March 2026: Mar 1, 8, 15, 22, 29)', () => {
    const days = getMonthCalendarDays(3, 2026);
    const sundays = days.filter((d) => d.isSunday);
    expect(sundays.map((s) => s.date)).toEqual([
      '2026-03-01',
      '2026-03-08',
      '2026-03-15',
      '2026-03-22',
      '2026-03-29',
    ]);
  });
});

describe('Individual Monthly Calculations & Sunday Off Subset Rule', () => {
  const anita = makeStaff('s1', 'EMP-001', 'Anita');
  const rahul = makeStaff('s2', 'EMP-002', 'Rahul');

  it('8. handles employees with no assignments', () => {
    const employees = buildRosterEmployeeList([anita], []);
    const [res] = calculateIndividualMonthlyAnalysis(1, 2026, employees, []);
    expect(res).toMatchObject({
      M: 0,
      E: 0,
      N: 0,
      O: 0,
      sundayOff: 0,
      EL: 0,
      CL: 0,
      CCL: 0,
      ML: 0,
      assignedDays: 0,
      totalDaysInMonth: 31,
    });
  });

  it('9. handles employees with only leave assignments (never counts leaves as Sunday Off)', () => {
    // 2026-01-04 is a Sunday
    expect(isSundayDate('2026-01-04')).toBe(true);
    const assignments: DutyAssignment[] = [
      makeAssignment(anita, '2026-01-04', 'CL'),
      makeAssignment(anita, '2026-01-05', 'EL'),
      makeAssignment(anita, '2026-01-06', 'CCL'),
      makeAssignment(anita, '2026-01-07', 'ML'),
    ];
    const employees = buildRosterEmployeeList([anita], assignments);
    const [res] = calculateIndividualMonthlyAnalysis(1, 2026, employees, assignments);
    expect(res.O).toBe(0);
    expect(res.sundayOff).toBe(0);
    expect(res.CL).toBe(1);
    expect(res.EL).toBe(1);
    expect(res.CCL).toBe(1);
    expect(res.ML).toBe(1);
  });

  it('10 & 11. counts mixed assignments and verifies Sunday Off is a strict subset of Total O', () => {
    // Jan 2026 Sundays: 4, 11, 18, 25
    const assignments: DutyAssignment[] = [
      makeAssignment(anita, '2026-01-01', 'M'),
      makeAssignment(anita, '2026-01-02', 'E'),
      makeAssignment(anita, '2026-01-03', 'N'),
      makeAssignment(anita, '2026-01-04', 'O'), // Sunday O
      makeAssignment(anita, '2026-01-05', 'O'), // Monday O
      makeAssignment(anita, '2026-01-11', 'O'), // Sunday O
      makeAssignment(anita, '2026-01-12', 'O'), // Monday O
      makeAssignment(anita, '2026-01-18', 'O'), // Sunday O
      makeAssignment(anita, '2026-01-25', 'M'), // Sunday Morning (NOT Sunday Off)
      makeAssignment(anita, '2026-01-26', 'CL'),
      makeAssignment(anita, '2026-01-27', 'CL'),
      makeAssignment(anita, '2026-01-28', 'EL'),
      makeAssignment(anita, '2026-01-29', 'ML'),
    ];

    expect(countTotalOffAssignments(assignments)).toBe(5);
    expect(countSundayOffAssignments(assignments)).toBe(3);

    const employees = buildRosterEmployeeList([anita], assignments);
    const [res] = calculateIndividualMonthlyAnalysis(1, 2026, employees, assignments);
    expect(res.O).toBe(5);
    expect(res.sundayOff).toBe(3);
    expect(res.sundayOff).toBeLessThanOrEqual(res.O);
    expect(res.M).toBe(2);
    expect(res.E).toBe(1);
    expect(res.N).toBe(1);
    expect(res.CL).toBe(2);
    expect(res.EL).toBe(1);
    expect(res.ML).toBe(1);
    expect(res.CCL).toBe(0);
  });

  it('12 & 13. recalculates accurately when Sunday O is changed to M or M is changed to E', () => {
    const initial: DutyAssignment[] = [
      makeAssignment(rahul, '2026-01-04', 'O'), // Sunday
      makeAssignment(rahul, '2026-01-05', 'O'), // Monday
      makeAssignment(rahul, '2026-01-06', 'M'),
    ];
    const employees = buildRosterEmployeeList([rahul], initial);
    const [before] = calculateIndividualMonthlyAnalysis(1, 2026, employees, initial);
    expect(before.O).toBe(2);
    expect(before.sundayOff).toBe(1);
    expect(before.M).toBe(1);
    expect(before.E).toBe(0);

    // Change Sunday O (2026-01-04) to M, and M (2026-01-06) to E
    const updated: DutyAssignment[] = [
      makeAssignment(rahul, '2026-01-04', 'M'),
      makeAssignment(rahul, '2026-01-05', 'O'),
      makeAssignment(rahul, '2026-01-06', 'E'),
    ];
    const [after] = calculateIndividualMonthlyAnalysis(1, 2026, employees, updated);
    expect(after.O).toBe(1);
    expect(after.sundayOff).toBe(0);
    expect(after.sundayOff).toBeLessThanOrEqual(after.O);
    expect(after.M).toBe(1);
    expect(after.E).toBe(1);
  });

  it('14 & 15. preserves deactivated staff and historical name snapshots in historical rosters', () => {
    const deactivatedAfterwards = makeStaff('s3', 'EMP-003', 'Priya Verma (New Name)', 'Inactive');
    const historicalAssignments: DutyAssignment[] = [
      makeAssignment(deactivatedAfterwards, '2026-01-04', 'O', 'r1', 'Priya Sharma'),
      makeAssignment(deactivatedAfterwards, '2026-01-05', 'N', 'r1', 'Priya Sharma'),
    ];

    const rosterEmployees = buildRosterEmployeeList(
      [anita, deactivatedAfterwards],
      historicalAssignments,
      { preferSnapshotNames: true, includeActiveWithoutAssignments: false }
    );
    expect(rosterEmployees).toHaveLength(1);
    expect(rosterEmployees[0].name).toBe('Priya Sharma');
    expect(rosterEmployees[0].status).toBe('Inactive');

    const [metrics] = calculateIndividualMonthlyAnalysis(1, 2026, rosterEmployees, historicalAssignments);
    expect(metrics.name).toBe('Priya Sharma');
    expect(metrics.O).toBe(1);
    expect(metrics.sundayOff).toBe(1);
    expect(metrics.N).toBe(1);
  });
});

describe('Daily Shift Analysis & Monthly Totals', () => {
  it('counts only M, E, N per day and excludes O and leave codes from staffing counts', () => {
    const s1 = makeStaff('s1', 'EMP-001', 'Anita');
    const s2 = makeStaff('s2', 'EMP-002', 'Rahul');
    const s3 = makeStaff('s3', 'EMP-003', 'Kiran');
    const s4 = makeStaff('s4', 'EMP-004', 'Deepa');

    const assignments: DutyAssignment[] = [
      makeAssignment(s1, '2026-01-01', 'M'),
      makeAssignment(s2, '2026-01-01', 'E'),
      makeAssignment(s3, '2026-01-01', 'O'),
      makeAssignment(s4, '2026-01-01', 'CL'),
      makeAssignment(s1, '2026-01-02', 'N'),
      makeAssignment(s2, '2026-01-02', 'EL'),
      makeAssignment(s3, '2026-01-02', 'ML'),
      makeAssignment(s4, '2026-01-02', 'CCL'),
    ];

    const daily = calculateDailyShiftAnalysis(1, 2026, assignments, [s1, s2, s3, s4]);
    expect(daily).toHaveLength(31);
    expect(daily[0]).toMatchObject({ date: '2026-01-01', morning: 1, evening: 1, night: 0 });
    expect(daily[1]).toMatchObject({ date: '2026-01-02', morning: 0, evening: 0, night: 1 });

    const employees = buildRosterEmployeeList([s1, s2, s3, s4], assignments);
    const summary = calculateMonthlySummaryTotals(1, 2026, employees, assignments);
    expect(summary.totalMorning).toBe(1);
    expect(summary.totalEvening).toBe(1);
    expect(summary.totalNight).toBe(1);
    expect(summary.totalOff).toBe(1);
    expect(summary.totalLeave).toBe(4);
    expect(summary.incompleteCellCount).toBe(4 * 31 - 8);
  });
});
