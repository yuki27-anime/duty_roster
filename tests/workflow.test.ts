import { describe, expect, it } from 'vitest';
import { SqliteDataStore } from '../server/sqliteStore';
import {
  buildRosterEmployeeList,
  calculateDailyShiftAnalysis,
  calculateIndividualMonthlyAnalysis,
} from '../src/lib/calculations';
import { buildDutyRosterPdf } from '../src/lib/pdfGenerator';

describe('End-to-End Duty Roster Persistence, Audit & PDF Workflow', () => {
  it('completes full workflow: admin setup, login, staff, roster, save, publish, edit, deactivate, audit, and PDF output', async () => {
    const store = new SqliteDataStore(':memory:');

    // 1. Admin setup & login
    expect(await store.needsAdminSetup()).toBe(true);
    const setup = await store.setupLocalAdmin('manager@hospital.org', 'Chief Matron', 'SecurePass123!');
    expect(setup.user.role).toBe('duty_manager');
    expect(await store.needsAdminSetup()).toBe(false);

    const verified = await store.verifyToken(setup.token);
    expect(verified?.email).toBe('manager@hospital.org');

    const login = await store.loginLocalAdmin('manager@hospital.org', 'SecurePass123!');
    expect(login.user.email).toBe('manager@hospital.org');

    // 2. Add staff & duplicate employee_id prevention
    const anita = await store.createStaff({
      employee_id: 'EMP-101',
      name: 'Anita Rao',
      designation: 'Senior Nurse',
      joining_date: '2023-05-10',
      status: 'Active',
    });
    const rahul = await store.createStaff({
      employee_id: 'EMP-102',
      name: 'Rahul Nair',
      designation: 'Staff Nurse',
      status: 'Active',
    });

    await expect(
      store.createStaff({ employee_id: 'emp-101', name: 'Duplicate Person' })
    ).rejects.toThrow(/already exists/i);

    // 3. Create monthly roster (Jan 2026) & prevent duplicate
    const roster = await store.createRoster(1, 2026, setup.user.id);
    expect(roster.status).toBe('draft');
    await expect(store.createRoster(1, 2026, setup.user.id)).rejects.toThrow(/already exists/i);

    // 4 & 5. Assign duties (including Sunday O on 2026-01-04 and 2026-01-11, weekday O on 2026-01-05)
    const save1 = await store.saveRosterAssignments(
      roster.id,
      [
        { staff_id: anita.id, duty_date: '2026-01-01', assignment_code: 'M' },
        { staff_id: anita.id, duty_date: '2026-01-02', assignment_code: 'E' },
        { staff_id: anita.id, duty_date: '2026-01-03', assignment_code: 'N' },
        { staff_id: anita.id, duty_date: '2026-01-04', assignment_code: 'O' }, // Sunday
        { staff_id: anita.id, duty_date: '2026-01-05', assignment_code: 'O' }, // Monday
        { staff_id: anita.id, duty_date: '2026-01-11', assignment_code: 'O' }, // Sunday
        { staff_id: anita.id, duty_date: '2026-01-12', assignment_code: 'CL' },
        { staff_id: rahul.id, duty_date: '2026-01-01', assignment_code: 'M' },
        { staff_id: rahul.id, duty_date: '2026-01-04', assignment_code: 'EL' }, // Leave on Sunday (not Sunday Off)
      ],
      setup.user
    );
    expect(save1.recordedAuditCount).toBe(9);

    // 6. Publish roster
    const published = await store.publishRoster(roster.id);
    expect(published.status).toBe('published');
    expect(published.published_at).toBeTruthy();

    // Edit after publishing (change Anita 2026-01-04 from O -> M)
    const save2 = await store.saveRosterAssignments(
      roster.id,
      [{ staff_id: anita.id, duty_date: '2026-01-04', assignment_code: 'M' }],
      setup.user
    );
    expect(save2.recordedAuditCount).toBe(1);

    // 7 & 8. Verify daily & monthly calculations from persisted DB
    const staffList = await store.listStaff();
    const { roster: loadedRoster, assignments } = await store.getRosterByMonthYear(1, 2026);
    expect(loadedRoster?.status).toBe('published');

    const employees = buildRosterEmployeeList(staffList, assignments);
    const monthly = calculateIndividualMonthlyAnalysis(1, 2026, employees, assignments);
    const anitaMetrics = monthly.find((m) => m.staff_id === anita.id)!;
    const rahulMetrics = monthly.find((m) => m.staff_id === rahul.id)!;

    // Anita had 2 Sunday O initially, 1 changed to M => M=2, O=2, sundayOff=1
    expect(anitaMetrics.M).toBe(2);
    expect(anitaMetrics.O).toBe(2);
    expect(anitaMetrics.sundayOff).toBe(1);
    expect(anitaMetrics.sundayOff).toBeLessThanOrEqual(anitaMetrics.O);
    expect(anitaMetrics.CL).toBe(1);

    // Rahul had EL on Sunday -> sundayOff=0, O=0
    expect(rahulMetrics.EL).toBe(1);
    expect(rahulMetrics.O).toBe(0);
    expect(rahulMetrics.sundayOff).toBe(0);

    const daily = calculateDailyShiftAnalysis(1, 2026, assignments, staffList);
    expect(daily[0]).toMatchObject({ date: '2026-01-01', morning: 2, evening: 0, night: 0 });
    expect(daily[3]).toMatchObject({ date: '2026-01-04', morning: 1, evening: 0, night: 0 });

    // 9. Rename & deactivate Anita, verify historical snapshot preserved
    await store.updateStaff(anita.id, { name: 'Anita Rao-Deshmukh', status: 'Inactive' });
    const afterDeactivateStaff = await store.listStaff();
    const historicalData = await store.getRosterByMonthYear(1, 2026);
    const historicalEmps = buildRosterEmployeeList(afterDeactivateStaff, historicalData.assignments, {
      preferSnapshotNames: true,
      includeActiveWithoutAssignments: false,
    });
    const histAnita = historicalEmps.find((e) => e.staff_id === anita.id)!;
    expect(histAnita.name).toBe('Anita Rao'); // Snapshot preserved!
    expect(histAnita.status).toBe('Inactive');

    // 10. Audit logs inspection
    const logs = await store.listAuditLogs({ month: 1, year: 2026, staffId: anita.id });
    expect(logs.length).toBe(8);
    expect(logs[0].previous_assignment).toBe('O');
    expect(logs[0].new_assignment).toBe('M');
    expect(logs[0].changed_by_email).toBe('manager@hospital.org');

    // 11. Genuine PDF generation check
    const settings = await store.getSettings();
    const { doc, filename } = buildDutyRosterPdf({
      reportType: 'complete_report',
      month: 1,
      year: 2026,
      roster: historicalData.roster,
      staffList: afterDeactivateStaff,
      assignments: historicalData.assignments,
      settings,
      preparedBy: 'Chief Matron',
    });

    expect(filename).toBe('duty-roster-complete-report-2026-01.pdf');
    const pdfBytes = doc.output('arraybuffer');
    expect(pdfBytes.byteLength).toBeGreaterThan(2000);
    const headerStr = new TextDecoder().decode(new Uint8Array(pdfBytes.slice(0, 8)));
    expect(headerStr.startsWith('%PDF-')).toBe(true);
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(3);
  });
});
