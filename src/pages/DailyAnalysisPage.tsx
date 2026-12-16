import { ChevronLeft, ChevronRight, Users, X } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { AssignmentBadge } from '../components/AssignmentLegend';
import { calculateDailyShiftAnalysis } from '../lib/calculations';
import { ASSIGNMENT_META, MONTH_NAMES } from '../lib/constants';
import type { DailyShiftAnalysisRow, DutyAssignment, MonthlyRoster, StaffMember } from '../lib/types';

interface DailyAnalysisPageProps {
  month: number;
  year: number;
  roster: MonthlyRoster | null;
  assignments: DutyAssignment[];
  staffList: StaffMember[];
  loading: boolean;
  onChangePeriod: (month: number, year: number) => void;
}

export const DailyAnalysisPage: React.FC<DailyAnalysisPageProps> = ({
  month,
  year,
  roster,
  assignments,
  staffList,
  loading,
  onChangePeriod,
}) => {
  const [selectedDay, setSelectedDay] = useState<DailyShiftAnalysisRow | null>(null);

  const dailyRows = useMemo(
    () => calculateDailyShiftAnalysis(month, year, assignments, staffList),
    [month, year, assignments, staffList]
  );

  const totals = useMemo(
    () =>
      dailyRows.reduce(
        (acc, r) => ({
          morning: acc.morning + r.morning,
          evening: acc.evening + r.evening,
          night: acc.night + r.night,
        }),
        { morning: 0, evening: 0, night: 0 }
      ),
    [dailyRows]
  );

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
          <h2 className="text-xl font-bold tracking-tight text-black">Daily Shift Analysis</h2>
          <p className="mt-1 text-xs text-neutral-600">
            Daily shift staffing counts for {MONTH_NAMES[month - 1]} {year} · Excludes Normal Off (O) and leaves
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

      {/* Summary strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-md border border-neutral-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-600">Morning Shift (M) Total</span>
            <AssignmentBadge code="M" size="sm" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-black tabular-nums">
            {totals.morning}
          </div>
        </div>
        <div className="rounded-md border border-neutral-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-600">Evening Shift (E) Total</span>
            <AssignmentBadge code="E" size="sm" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-black tabular-nums">
            {totals.evening}
          </div>
        </div>
        <div className="rounded-md border border-neutral-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-600">Night Shift (N) Total</span>
            <AssignmentBadge code="N" size="sm" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-black tabular-nums">
            {totals.night}
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
        {loading ? (
          <div className="p-6 space-y-2.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className="h-9 w-full animate-pulse rounded bg-neutral-100" />
            ))}
          </div>
        ) : !roster ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-black">
              No roster created for {MONTH_NAMES[month - 1]} {year}
            </p>
            <p className="mt-1 text-xs text-neutral-600">
              Create a roster in Duty Roster to view daily shift staffing figures.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-neutral-200 bg-[#F7F7F7] text-xs font-semibold text-neutral-800">
                  <th className="px-4 py-3 text-left">Date</th>
                  <th className="px-4 py-3 text-left">Day</th>
                  <th className="px-4 py-3 text-right">Morning (M)</th>
                  <th className="px-4 py-3 text-right">Evening (E)</th>
                  <th className="px-4 py-3 text-right">Night (N)</th>
                  <th className="px-4 py-3 text-right">Assigned Staff</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {dailyRows.map((row) => (
                  <tr
                    key={row.date}
                    className={`transition-colors hover:bg-[#F7F7F7] ${
                      row.isSunday ? 'bg-neutral-50/90' : ''
                    }`}
                  >
                    <td className="px-4 py-2.5 font-mono text-xs font-semibold text-black tabular-nums whitespace-nowrap">
                      {row.date}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-neutral-800 whitespace-nowrap">
                      <span className={row.isSunday ? 'font-semibold text-black' : ''}>
                        {row.weekdayLong}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                      <span
                        style={{
                          backgroundColor: ASSIGNMENT_META.M.bgHex,
                          color: ASSIGNMENT_META.M.textHex,
                        }}
                        className="inline-block min-w-[32px] rounded px-2 py-0.5 text-center font-semibold"
                      >
                        {row.morning}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                      <span
                        style={{
                          backgroundColor: ASSIGNMENT_META.E.bgHex,
                          color: ASSIGNMENT_META.E.textHex,
                        }}
                        className="inline-block min-w-[32px] rounded px-2 py-0.5 text-center font-semibold"
                      >
                        {row.evening}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                      <span
                        style={{
                          backgroundColor: ASSIGNMENT_META.N.bgHex,
                          color: ASSIGNMENT_META.N.textHex,
                        }}
                        className="inline-block min-w-[32px] rounded px-2 py-0.5 text-center font-semibold"
                      >
                        {row.night}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedDay(row)}
                        className="inline-flex items-center gap-1.5 rounded border border-neutral-200 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:border-black hover:text-black"
                      >
                        <Users className="h-3.5 w-3.5" />
                        View ({row.morning + row.evening + row.night})
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Date Staff Breakdown Modal */}
      {selectedDay && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-lg border border-neutral-200 bg-white p-6 text-black shadow-lg">
            <div className="flex items-center justify-between border-b border-neutral-200 pb-4">
              <div>
                <h3 className="text-base font-semibold">
                  Shift Staffing · {selectedDay.date} ({selectedDay.weekdayLong})
                </h3>
                <p className="mt-0.5 text-xs text-neutral-600 tabular-nums">
                  {selectedDay.morning} Morning · {selectedDay.evening} Evening · {selectedDay.night} Night
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDay(null)}
                aria-label="Close breakdown"
                className="rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-black"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 max-h-[60vh] overflow-y-auto">
              {(
                [
                  { code: 'M' as const, title: 'Morning Shift', list: selectedDay.morningStaff },
                  { code: 'E' as const, title: 'Evening Shift', list: selectedDay.eveningStaff },
                  { code: 'N' as const, title: 'Night Shift', list: selectedDay.nightStaff },
                ] as const
              ).map((group) => (
                <div key={group.code} className="rounded-md border border-neutral-200 p-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <AssignmentBadge code={group.code} size="sm" />
                      <span className="text-xs font-semibold text-black">{group.title}</span>
                    </div>
                    <span className="font-mono text-xs text-neutral-600 tabular-nums">
                      {group.list.length} staff
                    </span>
                  </div>
                  {group.list.length === 0 ? (
                    <p className="mt-2 text-xs text-neutral-400">No employees assigned to this shift.</p>
                  ) : (
                    <ul className="mt-2 divide-y divide-neutral-100 text-xs">
                      {group.list.map((s) => (
                        <li key={s.staff_id} className="flex items-center justify-between py-1.5">
                          <span className="font-medium text-black">{s.name}</span>
                          <span className="font-mono text-neutral-500">{s.employee_id}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedDay(null)}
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
