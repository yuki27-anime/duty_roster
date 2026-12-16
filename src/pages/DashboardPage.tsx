import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Calendar,
  FileText,
  History,
  Moon,
  Sun,
  Sunset,
  Users,
} from 'lucide-react';
import React, { useMemo } from 'react';
import { AssignmentBadge } from '../components/AssignmentLegend';
import {
  buildRosterEmployeeList,
  calculateDailyShiftAnalysis,
  calculateMonthlySummaryTotals,
} from '../lib/calculations';
import { ASSIGNMENT_META, MONTH_NAMES } from '../lib/constants';
import type { AuditLogEntry, DutyAssignment, MonthlyRoster, StaffMember } from '../lib/types';

export type NavTab =
  | 'dashboard'
  | 'staff'
  | 'roster'
  | 'daily'
  | 'monthly'
  | 'reports'
  | 'history'
  | 'settings';

interface DashboardPageProps {
  month: number;
  year: number;
  roster: MonthlyRoster | null;
  assignments: DutyAssignment[];
  staffList: StaffMember[];
  recentLogs: AuditLogEntry[];
  loading: boolean;
  onNavigate: (tab: NavTab) => void;
  onChangePeriod: (month: number, year: number) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  month,
  year,
  roster,
  assignments,
  staffList,
  recentLogs,
  loading,
  onNavigate,
  onChangePeriod,
}) => {
  const activeStaffCount = useMemo(
    () => staffList.filter((s) => s.status === 'Active').length,
    [staffList]
  );

  const employees = useMemo(
    () =>
      buildRosterEmployeeList(staffList, assignments, {
        preferSnapshotNames: true,
        includeActiveWithoutAssignments: true,
      }),
    [staffList, assignments]
  );

  const summary = useMemo(
    () => calculateMonthlySummaryTotals(month, year, employees, assignments),
    [month, year, employees, assignments]
  );

  const dailyRows = useMemo(
    () => calculateDailyShiftAnalysis(month, year, assignments, staffList),
    [month, year, assignments, staffList]
  );

  const maxDailyTotal = useMemo(() => {
    let max = 1;
    for (const r of dailyRows) {
      const sum = r.morning + r.evening + r.night;
      if (sum > max) max = sum;
    }
    return max;
  }, [dailyRows]);

  const yearOptions = Array.from({ length: 11 }, (_, i) => new Date().getFullYear() - 5 + i);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-black">Operations Dashboard</h2>
          <p className="mt-1 text-xs text-neutral-600">
            Selected period: {MONTH_NAMES[month - 1]} {year} ·{' '}
            {roster
              ? roster.status === 'published'
                ? 'Published Roster'
                : 'Draft Roster'
              : 'Roster Not Created'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Dashboard month"
            value={month}
            onChange={(e) => onChangePeriod(Number(e.target.value), year)}
            className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-black focus:border-black focus:outline-none"
          >
            {MONTH_NAMES.map((mName, idx) => (
              <option key={mName} value={idx + 1}>
                {mName}
              </option>
            ))}
          </select>
          <select
            aria-label="Dashboard year"
            value={year}
            onChange={(e) => onChangePeriod(month, Number(e.target.value))}
            className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 font-mono text-xs font-medium text-black focus:border-black focus:outline-none"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => onNavigate('roster')}
            className="inline-flex items-center gap-1.5 rounded-md bg-black px-3.5 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 whitespace-nowrap"
          >
            Open Duty Roster
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Primary KPI Grid (Dashboard allows intentional subtle accent colors) */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
            <div key={n} className="h-24 animate-pulse rounded-md border border-neutral-200 bg-neutral-100" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-md border border-neutral-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-neutral-600">Active Staff</span>
              <Users className="h-4 w-4 text-neutral-800" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-black tabular-nums">
              {activeStaffCount}
            </div>
            <div className="mt-1 text-[11px] text-neutral-500 tabular-nums">
              {staffList.length} total registered
            </div>
          </div>

          <div className="rounded-md border border-neutral-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-neutral-600">Roster Status</span>
              <Calendar className="h-4 w-4 text-neutral-800" />
            </div>
            <div className="mt-2 text-xl font-bold text-black">
              {roster ? (roster.status === 'published' ? 'Published' : 'Draft') : 'Not Created'}
            </div>
            <div className="mt-1 text-[11px] text-neutral-500">
              {MONTH_NAMES[month - 1]} {year}
            </div>
          </div>

          <div className="rounded-md border border-sky-200 bg-sky-50/40 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-sky-900">Morning Shifts (M)</span>
              <Sun className="h-4 w-4 text-sky-700" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-sky-950 tabular-nums">
              {summary.totalMorning}
            </div>
            <div className="mt-1 text-[11px] text-sky-800">Assigned this month</div>
          </div>

          <div className="rounded-md border border-orange-200 bg-orange-50/40 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-orange-900">Evening Shifts (E)</span>
              <Sunset className="h-4 w-4 text-orange-700" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-orange-950 tabular-nums">
              {summary.totalEvening}
            </div>
            <div className="mt-1 text-[11px] text-orange-800">Assigned this month</div>
          </div>

          <div className="rounded-md border border-purple-200 bg-purple-50/40 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-purple-900">Night Shifts (N)</span>
              <Moon className="h-4 w-4 text-purple-700" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-purple-950 tabular-nums">
              {summary.totalNight}
            </div>
            <div className="mt-1 text-[11px] text-purple-800">Assigned this month</div>
          </div>

          <div className="rounded-md border border-neutral-200 bg-[#F7F7F7] p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-neutral-700">Normal Off (O)</span>
              <AssignmentBadge code="O" size="sm" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-black tabular-nums">
              {summary.totalOff}
            </div>
            <div className="mt-1 text-[11px] text-neutral-600 tabular-nums">
              Includes {summary.totalSundayOff} Sunday Off
            </div>
          </div>

          <div className="rounded-md border border-emerald-200 bg-emerald-50/40 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-emerald-900">Total Leave Days</span>
              <BarChart3 className="h-4 w-4 text-emerald-700" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-emerald-950 tabular-nums">
              {summary.totalLeave}
            </div>
            <div className="mt-1 text-[11px] text-emerald-800 tabular-nums">
              CL {summary.totalCL} · CCL {summary.totalCCL} · EL {summary.totalEL} · ML {summary.totalML}
            </div>
          </div>

          <div
            className={`rounded-md border p-4 ${
              summary.incompleteCellCount > 0
                ? 'border-amber-300 bg-amber-50/60'
                : 'border-neutral-200 bg-white'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-neutral-800">Incomplete Cells</span>
              <AlertTriangle
                className={`h-4 w-4 ${
                  summary.incompleteCellCount > 0 ? 'text-amber-700' : 'text-neutral-500'
                }`}
              />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-black tabular-nums">
              {summary.incompleteCellCount}
            </div>
            <div className="mt-1 text-[11px] text-neutral-600 tabular-nums">
              Out of {summary.totalExpectedCells} total cells
            </div>
          </div>
        </div>
      )}

      {/* Daily Staffing Chart + Quick Links */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-md border border-neutral-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-black">Daily Staffing Distribution</h3>
              <p className="text-xs text-neutral-600">
                Morning, Evening, and Night headcount per day in {MONTH_NAMES[month - 1]} {year}
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-neutral-700">
              <span className="inline-flex items-center gap-1">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-xs border"
                  style={{
                    backgroundColor: ASSIGNMENT_META.M.bgHex,
                    borderColor: ASSIGNMENT_META.M.textHex,
                  }}
                />
                M
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-xs border"
                  style={{
                    backgroundColor: ASSIGNMENT_META.E.bgHex,
                    borderColor: ASSIGNMENT_META.E.textHex,
                  }}
                />
                E
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-xs border"
                  style={{
                    backgroundColor: ASSIGNMENT_META.N.bgHex,
                    borderColor: ASSIGNMENT_META.N.textHex,
                  }}
                />
                N
              </span>
            </div>
          </div>

          <div className="mt-5 flex h-44 items-end gap-1 border-b border-neutral-200 pb-1">
            {dailyRows.map((d) => {
              const total = d.morning + d.evening + d.night;
              const mHeight = Math.round((d.morning / maxDailyTotal) * 140);
              const eHeight = Math.round((d.evening / maxDailyTotal) * 140);
              const nHeight = Math.round((d.night / maxDailyTotal) * 140);
              return (
                <div
                  key={d.date}
                  title={`${d.date} (${d.weekdayShort}): M=${d.morning}, E=${d.evening}, N=${d.night}`}
                  className="flex flex-1 flex-col items-center justify-end gap-0.5"
                >
                  <div className="flex w-full max-w-[16px] flex-col-reverse overflow-hidden rounded-t-xs">
                    {d.morning > 0 && (
                      <div
                        style={{ height: `${Math.max(3, mHeight)}px`, backgroundColor: '#38BDF8' }}
                      />
                    )}
                    {d.evening > 0 && (
                      <div
                        style={{ height: `${Math.max(3, eHeight)}px`, backgroundColor: '#FB923C' }}
                      />
                    )}
                    {d.night > 0 && (
                      <div
                        style={{ height: `${Math.max(3, nHeight)}px`, backgroundColor: '#A855F7' }}
                      />
                    )}
                    {total === 0 && <div className="h-[2px] w-full bg-neutral-200" />}
                  </div>
                  <span
                    className={`font-mono text-[9px] tabular-nums ${
                      d.isSunday ? 'font-bold text-black' : 'text-neutral-500'
                    }`}
                  >
                    {d.dayNumber}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Quick Navigation */}
        <div className="rounded-md border border-neutral-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-black">Quick Navigation</h3>
          <p className="mt-0.5 text-xs text-neutral-600">Jump directly to operational modules</p>
          <div className="mt-4 space-y-2">
            {[
              { tab: 'staff' as NavTab, label: 'Manage Staff Records', icon: Users },
              { tab: 'roster' as NavTab, label: 'Edit Monthly Roster', icon: Calendar },
              { tab: 'daily' as NavTab, label: 'Daily Shift Staffing', icon: BarChart3 },
              { tab: 'monthly' as NavTab, label: 'Individual Monthly Totals', icon: Sun },
              { tab: 'reports' as NavTab, label: 'Generate PDF Reports', icon: FileText },
              { tab: 'history' as NavTab, label: 'Historical Rosters & Audit', icon: History },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.tab}
                  type="button"
                  onClick={() => onNavigate(item.tab)}
                  className="flex w-full items-center justify-between rounded-md border border-neutral-200 px-3 py-2 text-xs font-medium text-black transition-colors hover:border-black hover:bg-[#F7F7F7]"
                >
                  <span className="flex items-center gap-2">
                    <Icon className="h-3.5 w-3.5 text-neutral-700" />
                    {item.label}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-neutral-400" />
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Recent Roster Changes */}
      <div className="rounded-md border border-neutral-200 bg-white">
        <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-semibold text-black">Recent Roster Changes</h3>
            <p className="text-xs text-neutral-600">Latest server-recorded assignment updates</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="text-xs font-medium text-black underline underline-offset-4 hover:text-neutral-700"
          >
            View full audit log
          </button>
        </div>

        {recentLogs.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-neutral-500">
            No assignment changes have been recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-neutral-200">
            {recentLogs.slice(0, 6).map((log) => (
              <div
                key={log.id}
                className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-black">{log.employee_name_snapshot}</span>
                  <span className="font-mono text-neutral-500">({log.employee_code_snapshot})</span>
                  <span className="text-neutral-400">·</span>
                  <span className="font-mono text-neutral-700">{log.duty_date}</span>
                  <span className="text-neutral-400">·</span>
                  <AssignmentBadge code={log.previous_assignment} size="sm" />
                  <span className="text-neutral-500">→</span>
                  <AssignmentBadge code={log.new_assignment} size="sm" />
                </div>
                <div className="font-mono text-[11px] text-neutral-500 tabular-nums">
                  {log.changed_by_email} · {new Date(log.changed_at).toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
