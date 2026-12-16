import { ChevronLeft, ChevronRight, Eye, Search, X } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { AssignmentBadge } from '../components/AssignmentLegend';
import {
  buildRosterEmployeeList,
  calculateIndividualMonthlyAnalysis,
  getMonthCalendarDays,
} from '../lib/calculations';
import { ASSIGNMENT_META, MONTH_NAMES } from '../lib/constants';
import type {
  AssignmentCode,
  DutyAssignment,
  EmployeeMonthlyMetrics,
  MonthlyRoster,
  StaffMember,
} from '../lib/types';

interface MonthlyAnalysisPageProps {
  month: number;
  year: number;
  roster: MonthlyRoster | null;
  assignments: DutyAssignment[];
  staffList: StaffMember[];
  loading: boolean;
  onChangePeriod: (month: number, year: number) => void;
}

export const MonthlyAnalysisPage: React.FC<MonthlyAnalysisPageProps> = ({
  month,
  year,
  roster,
  assignments,
  staffList,
  loading,
  onChangePeriod,
}) => {
  const [search, setSearch] = useState('');
  const [selectedEmployee, setSelectedEmployee] = useState<EmployeeMonthlyMetrics | null>(null);

  const calendarDays = useMemo(() => getMonthCalendarDays(month, year), [month, year]);

  const employees = useMemo(
    () =>
      buildRosterEmployeeList(staffList, assignments, {
        preferSnapshotNames: true,
        includeActiveWithoutAssignments: roster?.status !== 'published',
      }),
    [staffList, assignments, roster?.status]
  );

  const metrics = useMemo(
    () => calculateIndividualMonthlyAnalysis(month, year, employees, assignments),
    [month, year, employees, assignments]
  );

  const filteredMetrics = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return metrics;
    return metrics.filter(
      (m) => m.name.toLowerCase().includes(q) || m.employee_id.toLowerCase().includes(q)
    );
  }, [metrics, search]);

  const grandTotals = useMemo(
    () =>
      filteredMetrics.reduce(
        (acc, m) => ({
          M: acc.M + m.M,
          E: acc.E + m.E,
          N: acc.N + m.N,
          O: acc.O + m.O,
          sundayOff: acc.sundayOff + m.sundayOff,
          EL: acc.EL + m.EL,
          CL: acc.CL + m.CL,
          CCL: acc.CCL + m.CCL,
          ML: acc.ML + m.ML,
        }),
        { M: 0, E: 0, N: 0, O: 0, sundayOff: 0, EL: 0, CL: 0, CCL: 0, ML: 0 }
      ),
    [filteredMetrics]
  );

  const selectedEmployeeCalendar = useMemo(() => {
    if (!selectedEmployee) return [];
    const empMap = new Map<string, AssignmentCode>();
    for (const a of assignments) {
      if (a.staff_id === selectedEmployee.staff_id) {
        empMap.set(a.duty_date, a.assignment_code);
      }
    }
    return calendarDays.map((d) => ({
      ...d,
      code: empMap.get(d.date) ?? null,
    }));
  }, [selectedEmployee, assignments, calendarDays]);

  const handlePrevMonth = () => {
    onChangePeriod(month === 1 ? 12 : month - 1, month === 1 ? year - 1 : year);
  };

  const handleNextMonth = () => {
    onChangePeriod(month === 12 ? 1 : month + 1, month === 12 ? year + 1 : year);
  };

  const yearOptions = Array.from({ length: 11 }, (_, i) => new Date().getFullYear() - 5 + i);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-black">
            Individual Monthly Staff Analysis
          </h2>
          <p className="mt-1 text-xs text-neutral-600">
            {MONTH_NAMES[month - 1]} {year} · Sunday Off is a strict subset of Total O (never added separately)
          </p>
        </div>

        <div className="inline-flex items-center rounded-md border border-neutral-300 bg-white self-start">
          <button
            type="button"
            onClick={handlePrevMonth}
            aria-label="Previous month"
            className="p-2 text-neutral-700 hover:bg-neutral-100 hover:text-black"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <select
            aria-label="Select month"
            value={month}
            onChange={(e) => onChangePeriod(Number(e.target.value), year)}
            className="border-x border-neutral-200 bg-transparent px-2.5 py-1.5 text-xs font-medium text-black focus:outline-none"
          >
            {MONTH_NAMES.map((mName, idx) => (
              <option key={mName} value={idx + 1}>
                {mName}
              </option>
            ))}
          </select>
          <select
            aria-label="Select year"
            value={year}
            onChange={(e) => onChangePeriod(month, Number(e.target.value))}
            className="border-r border-neutral-200 bg-transparent px-2.5 py-1.5 font-mono text-xs font-medium text-black focus:outline-none"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleNextMonth}
            aria-label="Next month"
            className="p-2 text-neutral-700 hover:bg-neutral-100 hover:text-black"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border border-neutral-200 bg-white p-3 rounded-md">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by employee name or ID..."
            className="w-full rounded-md border border-neutral-200 bg-[#F7F7F7] py-1.5 pl-9 pr-3 text-sm text-black placeholder:text-neutral-400 focus:border-black focus:bg-white focus:outline-none"
          />
        </div>
        <span className="text-xs text-neutral-600 tabular-nums">
          Showing {filteredMetrics.length} of {metrics.length} staff
        </span>
      </div>

      {/* Main Analysis Table */}
      <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
        {loading ? (
          <div className="p-6 space-y-2.5">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-10 w-full animate-pulse rounded bg-neutral-100" />
            ))}
          </div>
        ) : !roster ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-black">
              No roster created for {MONTH_NAMES[month - 1]} {year}
            </p>
            <p className="mt-1 text-xs text-neutral-600">
              Create a roster and assign duties to calculate monthly totals automatically.
            </p>
          </div>
        ) : filteredMetrics.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-black">No matching employees</p>
            <p className="mt-1 text-xs text-neutral-600">
              Adjust your search filter or add staff members to this roster.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-neutral-200 bg-[#F7F7F7] text-xs font-semibold text-neutral-800">
                  <th className="px-4 py-3 text-left whitespace-nowrap">Employee</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">
                    <span
                      style={{ backgroundColor: ASSIGNMENT_META.M.bgHex, color: ASSIGNMENT_META.M.textHex }}
                      className="rounded px-1.5 py-0.5 font-mono"
                    >
                      M
                    </span>
                  </th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">
                    <span
                      style={{ backgroundColor: ASSIGNMENT_META.E.bgHex, color: ASSIGNMENT_META.E.textHex }}
                      className="rounded px-1.5 py-0.5 font-mono"
                    >
                      E
                    </span>
                  </th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">
                    <span
                      style={{ backgroundColor: ASSIGNMENT_META.N.bgHex, color: ASSIGNMENT_META.N.textHex }}
                      className="rounded px-1.5 py-0.5 font-mono"
                    >
                      N
                    </span>
                  </th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">
                    <span
                      style={{ backgroundColor: ASSIGNMENT_META.O.bgHex, color: ASSIGNMENT_META.O.textHex }}
                      className="rounded px-1.5 py-0.5 font-mono"
                    >
                      O
                    </span>
                  </th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">Sunday Off</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">
                    <span
                      style={{ backgroundColor: ASSIGNMENT_META.EL.bgHex, color: ASSIGNMENT_META.EL.textHex }}
                      className="rounded px-1.5 py-0.5 font-mono"
                    >
                      EL
                    </span>
                  </th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">
                    <span
                      style={{ backgroundColor: ASSIGNMENT_META.CL.bgHex, color: ASSIGNMENT_META.CL.textHex }}
                      className="rounded px-1.5 py-0.5 font-mono"
                    >
                      CL
                    </span>
                  </th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">
                    <span
                      style={{ backgroundColor: ASSIGNMENT_META.CCL.bgHex, color: ASSIGNMENT_META.CCL.textHex }}
                      className="rounded px-1.5 py-0.5 font-mono"
                    >
                      CCL
                    </span>
                  </th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">
                    <span
                      style={{ backgroundColor: ASSIGNMENT_META.ML.bgHex, color: ASSIGNMENT_META.ML.textHex }}
                      className="rounded px-1.5 py-0.5 font-mono"
                    >
                      ML
                    </span>
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {filteredMetrics.map((m) => (
                  <tr key={m.staff_id} className="hover:bg-[#F7F7F7]/70 transition-colors">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-medium text-black">{m.name}</div>
                      <div className="font-mono text-[11px] text-neutral-500">
                        {m.employee_id}
                        {m.status === 'Inactive' ? ' · Inactive' : ''}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs font-semibold text-black tabular-nums">
                      {m.M}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs font-semibold text-black tabular-nums">
                      {m.E}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs font-semibold text-black tabular-nums">
                      {m.N}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs font-semibold text-black tabular-nums">
                      {m.O}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs font-bold text-black tabular-nums">
                      {m.sundayOff}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs text-neutral-800 tabular-nums">
                      {m.EL}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs text-neutral-800 tabular-nums">
                      {m.CL}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs text-neutral-800 tabular-nums">
                      {m.CCL}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs text-neutral-800 tabular-nums">
                      {m.ML}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedEmployee(m)}
                        className="inline-flex items-center gap-1 rounded border border-neutral-200 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:border-black hover:text-black"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-neutral-300 bg-[#F7F7F7] font-semibold text-black">
                  <td className="px-4 py-3 text-xs">TOTAL ({filteredMetrics.length} Staff)</td>
                  <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">{grandTotals.M}</td>
                  <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">{grandTotals.E}</td>
                  <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">{grandTotals.N}</td>
                  <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">{grandTotals.O}</td>
                  <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
                    {grandTotals.sundayOff}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">{grandTotals.EL}</td>
                  <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">{grandTotals.CL}</td>
                  <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">{grandTotals.CCL}</td>
                  <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">{grandTotals.ML}</td>
                  <td className="px-4 py-3" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Individual Employee Detail Modal */}
      {selectedEmployee && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-lg border border-neutral-200 bg-white p-6 text-black shadow-lg">
            <div className="flex items-start justify-between border-b border-neutral-200 pb-4">
              <div>
                <h3 className="text-base font-semibold">{selectedEmployee.name}</h3>
                <p className="mt-0.5 font-mono text-xs text-neutral-600">
                  {selectedEmployee.employee_id} · {MONTH_NAMES[month - 1]} {year} ·{' '}
                  {selectedEmployee.assignedDays} / {selectedEmployee.totalDaysInMonth} days assigned
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEmployee(null)}
                aria-label="Close detail"
                className="rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-black"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-9 text-center">
              {[
                { label: 'M', val: selectedEmployee.M, code: 'M' as AssignmentCode },
                { label: 'E', val: selectedEmployee.E, code: 'E' as AssignmentCode },
                { label: 'N', val: selectedEmployee.N, code: 'N' as AssignmentCode },
                { label: 'Total O', val: selectedEmployee.O, code: 'O' as AssignmentCode },
                { label: 'Sun Off', val: selectedEmployee.sundayOff, code: 'O' as AssignmentCode },
                { label: 'EL', val: selectedEmployee.EL, code: 'EL' as AssignmentCode },
                { label: 'CL', val: selectedEmployee.CL, code: 'CL' as AssignmentCode },
                { label: 'CCL', val: selectedEmployee.CCL, code: 'CCL' as AssignmentCode },
                { label: 'ML', val: selectedEmployee.ML, code: 'ML' as AssignmentCode },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded border border-neutral-200 bg-[#F7F7F7] px-2 py-2"
                >
                  <div className="text-[10px] font-medium text-neutral-600">{item.label}</div>
                  <div className="mt-1 font-mono text-base font-bold text-black tabular-nums">
                    {item.val}
                  </div>
                </div>
              ))}
            </div>

            <p className="mt-3 text-[11px] text-neutral-600">
              Total O is {selectedEmployee.O}, of which {selectedEmployee.sundayOff} occurred on Sundays.
            </p>

            <div className="mt-4 grid grid-cols-7 gap-1.5 max-h-60 overflow-y-auto">
              {selectedEmployeeCalendar.map((day) => (
                <div
                  key={day.date}
                  className={`flex flex-col items-center justify-between rounded border p-1.5 ${
                    day.isSunday ? 'border-neutral-400 bg-neutral-100' : 'border-neutral-200 bg-white'
                  }`}
                >
                  <span className="font-mono text-[10px] text-neutral-600">
                    {day.dayNumber} {day.weekdayShort.slice(0, 2)}
                  </span>
                  <div className="mt-1">
                    <AssignmentBadge code={day.code} size="sm" />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedEmployee(null)}
                className="rounded-md bg-black px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
