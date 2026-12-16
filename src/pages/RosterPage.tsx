import {
  AlertCircle,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eraser,
  RotateCcw,
  Save,
  Send,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { AssignmentBadge, AssignmentLegend } from '../components/AssignmentLegend';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { api } from '../lib/api';
import {
  buildRosterEmployeeList,
  calculateMonthlySummaryTotals,
  getMonthCalendarDays,
} from '../lib/calculations';
import { ASSIGNMENT_CODES, ASSIGNMENT_META, MONTH_NAMES } from '../lib/constants';
import type { AssignmentCode, DutyAssignment, MonthlyRoster, StaffMember } from '../lib/types';

interface RosterPageProps {
  month: number;
  year: number;
  roster: MonthlyRoster | null;
  assignments: DutyAssignment[];
  staffList: StaffMember[];
  loading: boolean;
  pendingChanges: Record<string, AssignmentCode | null>;
  onChangePeriod: (month: number, year: number) => void;
  onUpdatePendingChange: (key: string, value: AssignmentCode | null, original: AssignmentCode | null) => void;
  onResetPendingChanges: () => void;
  onRosterSynced: (roster: MonthlyRoster, assignments: DutyAssignment[]) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const RosterPage: React.FC<RosterPageProps> = ({
  month,
  year,
  roster,
  assignments,
  staffList,
  loading,
  pendingChanges,
  onChangePeriod,
  onUpdatePendingChange,
  onResetPendingChanges,
  onRosterSynced,
  onNotify,
}) => {
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [showPublishWarning, setShowPublishWarning] = useState(false);
  const [quickBrush, setQuickBrush] = useState<AssignmentCode | 'CLEAR' | 'DROPDOWN'>('DROPDOWN');
  const [activeCell, setActiveCell] = useState<{ staffId: string; date: string } | null>(null);

  const calendarDays = useMemo(() => getMonthCalendarDays(month, year), [month, year]);

  const employees = useMemo(
    () =>
      buildRosterEmployeeList(staffList, assignments, {
        preferSnapshotNames: true,
        includeActiveWithoutAssignments: true,
      }),
    [staffList, assignments]
  );

  // Original DB map
  const originalMap = useMemo(() => {
    const map = new Map<string, AssignmentCode>();
    for (const a of assignments) {
      map.set(`${a.staff_id}|${a.duty_date}`, a.assignment_code);
    }
    return map;
  }, [assignments]);

  // Effective live map combining DB + pending edits
  const effectiveAssignments = useMemo(() => {
    const merged = new Map<string, AssignmentCode>(originalMap);
    for (const [k, v] of Object.entries(pendingChanges)) {
      if (v === null) merged.delete(k);
      else merged.set(k, v);
    }
    return merged;
  }, [originalMap, pendingChanges]);

  // Convert merged map into virtual DutyAssignment[] for incomplete count calculation
  const effectiveAssignmentArray = useMemo<DutyAssignment[]>(() => {
    if (!roster) return [];
    const list: DutyAssignment[] = [];
    for (const [key, code] of effectiveAssignments.entries()) {
      const [staff_id, duty_date] = key.split('|');
      list.push({
        id: key,
        roster_id: roster.id,
        staff_id,
        duty_date,
        assignment_code: code,
        employee_name_snapshot: '',
        employee_code_snapshot: '',
        created_at: '',
        updated_at: '',
      });
    }
    return list;
  }, [effectiveAssignments, roster]);

  const summaryTotals = useMemo(
    () => calculateMonthlySummaryTotals(month, year, employees, effectiveAssignmentArray),
    [month, year, employees, effectiveAssignmentArray]
  );

  const dirtyCount = Object.keys(pendingChanges).length;

  const handlePrevMonth = () => {
    const prevMonth = month === 1 ? 12 : month - 1;
    const prevYear = month === 1 ? year - 1 : year;
    onChangePeriod(prevMonth, prevYear);
  };

  const handleNextMonth = () => {
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    onChangePeriod(nextMonth, nextYear);
  };

  const handleCreateRoster = async () => {
    setCreating(true);
    try {
      const res = await api.createRoster(month, year);
      onRosterSynced(res.roster, []);
      onNotify('success', `Created draft roster for ${MONTH_NAMES[month - 1]} ${year}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to create roster.');
    } finally {
      setCreating(false);
    }
  };

  const handleSave = async (): Promise<boolean> => {
    if (!roster || dirtyCount === 0) return true;
    setSaving(true);
    try {
      const changes = Object.entries(pendingChanges).map(([key, assignment_code]) => {
        const [staff_id, duty_date] = key.split('|');
        return { staff_id, duty_date, assignment_code };
      });
      const res = await api.saveRosterAssignments(roster.id, changes);
      onResetPendingChanges();
      onRosterSynced(res.roster, res.assignments);
      onNotify(
        'success',
        `Saved ${res.recordedAuditCount} assignment change${res.recordedAuditCount === 1 ? '' : 's'}.`
      );
      return true;
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save assignments.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const executePublish = async () => {
    if (!roster) return;
    setPublishing(true);
    try {
      if (dirtyCount > 0) {
        const ok = await handleSave();
        if (!ok) return;
      }
      const res = await api.publishRoster(roster.id);
      onRosterSynced(res.roster, assignments);
      onNotify('success', `${MONTH_NAMES[month - 1]} ${year} roster published.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to publish roster.');
    } finally {
      setPublishing(false);
      setShowPublishWarning(false);
    }
  };

  const handlePublishClick = () => {
    if (!roster) return;
    if (summaryTotals.incompleteCellCount > 0) {
      setShowPublishWarning(true);
    } else {
      void executePublish();
    }
  };

  const handleCellSelect = (staffId: string, date: string, nextValue: AssignmentCode | null) => {
    const key = `${staffId}|${date}`;
    const original = originalMap.get(key) ?? null;
    onUpdatePendingChange(key, nextValue, original);
    setActiveCell(null);
  };

  const handleCellClick = (staffId: string, date: string) => {
    if (quickBrush === 'DROPDOWN') {
      setActiveCell((prev) =>
        prev?.staffId === staffId && prev?.date === date ? null : { staffId, date }
      );
      return;
    }
    const nextVal = quickBrush === 'CLEAR' ? null : quickBrush;
    handleCellSelect(staffId, date, nextVal);
  };

  const yearOptions = Array.from({ length: 11 }, (_, i) => new Date().getFullYear() - 5 + i);

  return (
    <div className="space-y-5">
      {/* Header & Month Selector */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-xl font-bold tracking-tight text-black">
              {MONTH_NAMES[month - 1]} {year} Duty Roster
            </h2>
            {roster && (
              <span className="text-xs font-medium text-neutral-700">
                · {roster.status === 'published' ? 'Published' : 'Draft'}
              </span>
            )}
            {dirtyCount > 0 && (
              <span className="text-xs font-semibold text-amber-700 tabular-nums">
                · {dirtyCount} unsaved change{dirtyCount === 1 ? '' : 's'}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-neutral-600 tabular-nums">
            {employees.length} staff · {calendarDays.length} calendar days ·{' '}
            {summaryTotals.incompleteCellCount} unassigned cells
          </p>
        </div>

        {/* Period & Save/Publish Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-md border border-neutral-300 bg-white">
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

          {roster && (
            <>
              {dirtyCount > 0 && (
                <button
                  type="button"
                  onClick={onResetPendingChanges}
                  className="inline-flex items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-3 py-2 text-xs font-medium text-neutral-800 hover:bg-neutral-100 whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Discard
                </button>
              )}

              <button
                type="button"
                disabled={saving || dirtyCount === 0}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1.5 rounded-md border border-black bg-white px-3.5 py-2 text-xs font-medium text-black hover:bg-neutral-100 disabled:border-neutral-200 disabled:text-neutral-400 whitespace-nowrap"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Saving...' : 'Save Changes'}
              </button>

              {roster.status === 'draft' ? (
                <button
                  type="button"
                  disabled={publishing || employees.length === 0}
                  onClick={handlePublishClick}
                  className="inline-flex items-center gap-1.5 rounded-md bg-black px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-40 whitespace-nowrap"
                >
                  <Send className="h-3.5 w-3.5" />
                  {publishing ? 'Publishing...' : 'Publish Roster'}
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-neutral-300 bg-[#F7F7F7] px-3 py-2 text-xs font-medium text-black whitespace-nowrap">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                  Published (Editable)
                </span>
              )}
            </>
          )}
        </div>
      </div>

      {/* Permanent Assignment Legend */}
      <AssignmentLegend compact />

      {loading ? (
        <div className="rounded-md border border-neutral-200 bg-white p-8 space-y-3">
          {[1, 2, 3, 4, 5].map((r) => (
            <div key={r} className="h-9 w-full animate-pulse rounded bg-neutral-100" />
          ))}
        </div>
      ) : !roster ? (
        <div className="rounded-md border border-neutral-200 bg-white px-6 py-16 text-center">
          <CalendarPlus className="mx-auto h-8 w-8 text-neutral-400" />
          <h3 className="mt-3 text-base font-semibold text-black">
            No roster created for {MONTH_NAMES[month - 1]} {year}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs text-neutral-600">
            Create a monthly duty roster sheet to begin assigning shifts, weekly offs, and leaves for your active staff.
          </p>
          <button
            type="button"
            disabled={creating}
            onClick={() => void handleCreateRoster()}
            className="mt-5 inline-flex items-center gap-2 rounded-md bg-black px-5 py-2.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
          >
            <CalendarPlus className="h-4 w-4" />
            {creating ? 'Creating Roster...' : `Create ${MONTH_NAMES[month - 1]} ${year} Roster`}
          </button>
        </div>
      ) : employees.length === 0 ? (
        <div className="rounded-md border border-neutral-200 bg-white px-6 py-14 text-center">
          <AlertCircle className="mx-auto h-7 w-7 text-neutral-400" />
          <h3 className="mt-3 text-base font-semibold text-black">No Active Staff Available</h3>
          <p className="mt-1 text-xs text-neutral-600">
            Add active employees in Staff Management before filling out the {MONTH_NAMES[month - 1]} {year} duty roster.
          </p>
        </div>
      ) : (
        <>
          {/* Fast Entry Brush Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-neutral-200 bg-white px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-black whitespace-nowrap">Entry Mode:</span>
              <button
                type="button"
                onClick={() => setQuickBrush('DROPDOWN')}
                className={`rounded border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  quickBrush === 'DROPDOWN'
                    ? 'border-black bg-black text-white'
                    : 'border-neutral-200 bg-white text-neutral-700 hover:border-black'
                }`}
              >
                Cell Selector
              </button>
              <span className="text-xs text-neutral-400">|</span>
              <span className="text-xs text-neutral-600 whitespace-nowrap">Quick Paint:</span>
              {ASSIGNMENT_CODES.map((code) => {
                const meta = ASSIGNMENT_META[code];
                const isSelected = quickBrush === code;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setQuickBrush(code)}
                    style={
                      isSelected
                        ? { backgroundColor: meta.bgHex, color: meta.textHex, borderColor: '#000000' }
                        : { backgroundColor: meta.bgHex, color: meta.textHex, borderColor: meta.borderHex }
                    }
                    className={`rounded border px-2 py-0.5 font-mono text-xs font-semibold transition-transform ${
                      isSelected ? 'ring-2 ring-black ring-offset-1' : 'opacity-85 hover:opacity-100'
                    }`}
                  >
                    {code}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setQuickBrush('CLEAR')}
                className={`inline-flex items-center gap-1 rounded border px-2.5 py-0.5 text-xs font-medium ${
                  quickBrush === 'CLEAR'
                    ? 'border-black bg-black text-white'
                    : 'border-neutral-300 bg-white text-neutral-700 hover:border-black'
                }`}
              >
                <Eraser className="h-3 w-3" />
                Clear
              </button>
            </div>
            <p className="text-[11px] text-neutral-500">
              {quickBrush === 'DROPDOWN'
                ? 'Click any cell to choose or clear a duty code.'
                : `Quick Paint active (${quickBrush}): click cells directly to apply.`}
            </p>
          </div>

          {/* Spreadsheet Grid */}
          <div className="relative rounded-md border border-neutral-200 bg-white">
            <div className="roster-scroll overflow-x-auto">
              <table className="w-max min-w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 bg-[#F7F7F7]">
                    <th className="sticky left-0 z-20 w-[88px] min-w-[88px] border-r border-neutral-200 bg-[#F7F7F7] px-3 py-2.5 text-left font-semibold text-black">
                      Emp ID
                    </th>
                    <th className="sticky left-[88px] z-20 w-[176px] min-w-[176px] border-r border-neutral-300 bg-[#F7F7F7] px-3 py-2.5 text-left font-semibold text-black shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]">
                      Employee Name
                    </th>
                    {calendarDays.map((day) => (
                      <th
                        key={day.date}
                        className={`w-[46px] min-w-[46px] border-r border-neutral-200 px-1 py-2 text-center font-mono ${
                          day.isSunday ? 'bg-neutral-200/75 text-black' : 'text-neutral-800'
                        }`}
                      >
                        <div className="text-[11px] font-bold tabular-nums">{day.dayNumber}</div>
                        <div className="text-[10px] font-normal text-neutral-600">{day.weekdayShort}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {employees.map((emp) => (
                    <tr key={emp.staff_id} className="group hover:bg-neutral-50">
                      <td className="sticky left-0 z-10 w-[88px] min-w-[88px] border-r border-neutral-200 bg-white px-3 py-2 font-mono text-[11px] font-semibold text-black group-hover:bg-neutral-50 tabular-nums">
                        {emp.employee_id}
                      </td>
                      <td className="sticky left-[88px] z-10 w-[176px] min-w-[176px] border-r border-neutral-300 bg-white px-3 py-2 font-medium text-black group-hover:bg-neutral-50 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]">
                        <div className="truncate max-w-[152px]" title={emp.name}>
                          {emp.name}
                          {emp.status === 'Inactive' && (
                            <span className="ml-1.5 text-[10px] text-neutral-400">(Inactive)</span>
                          )}
                        </div>
                      </td>
                      {calendarDays.map((day) => {
                        const key = `${emp.staff_id}|${day.date}`;
                        const code = effectiveAssignments.get(key) ?? null;
                        const isDirty = Object.prototype.hasOwnProperty.call(pendingChanges, key);
                        const isOpen =
                          activeCell?.staffId === emp.staff_id && activeCell?.date === day.date;

                        return (
                          <td
                            key={day.date}
                            className={`relative border-r border-neutral-200 p-1 text-center align-middle ${
                              day.isSunday ? 'bg-neutral-100/70' : ''
                            } ${isDirty ? 'ring-1 ring-inset ring-black' : ''}`}
                          >
                            <button
                              type="button"
                              onClick={() => handleCellClick(emp.staff_id, day.date)}
                              aria-label={`${emp.name} on ${day.date}: ${code ?? 'Unassigned'}`}
                              className="flex h-8 w-full items-center justify-center rounded transition-colors hover:bg-neutral-200/50 focus-visible:outline-2 focus-visible:outline-black"
                            >
                              {code ? (
                                <AssignmentBadge code={code} size="sm" />
                              ) : (
                                <span className="text-[11px] text-neutral-300">·</span>
                              )}
                            </button>

                            {isOpen && (
                              <div className="absolute left-1/2 top-full z-30 mt-1 w-44 -translate-x-1/2 rounded-md border border-neutral-300 bg-white p-1.5 shadow-lg">
                                <div className="mb-1 flex items-center justify-between border-b border-neutral-100 px-1.5 pb-1 text-[10px] font-medium text-neutral-500">
                                  <span>{day.date}</span>
                                  <button
                                    type="button"
                                    onClick={() => setActiveCell(null)}
                                    className="text-neutral-500 hover:text-black"
                                  >
                                    Close
                                  </button>
                                </div>
                                <div className="grid grid-cols-2 gap-1">
                                  {ASSIGNMENT_CODES.map((c) => {
                                    const m = ASSIGNMENT_META[c];
                                    return (
                                      <button
                                        key={c}
                                        type="button"
                                        onClick={() => handleCellSelect(emp.staff_id, day.date, c)}
                                        style={{
                                          backgroundColor: m.bgHex,
                                          color: m.textHex,
                                          borderColor: m.borderHex,
                                        }}
                                        className="rounded border px-2 py-1 text-left font-mono text-[11px] font-semibold hover:ring-1 hover:ring-black"
                                      >
                                        {c}
                                      </button>
                                    );
                                  })}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleCellSelect(emp.staff_id, day.date, null)}
                                  className="mt-1.5 flex w-full items-center justify-center gap-1 rounded border border-neutral-200 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-100"
                                >
                                  <Eraser className="h-3 w-3" />
                                  Clear Cell
                                </button>
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Incomplete Roster Warning on Publish */}
      <ConfirmDialog
        open={showPublishWarning}
        title="Publish Incomplete Duty Roster?"
        description={`There are ${summaryTotals.incompleteCellCount} unassigned employee-day cells remaining in the ${
          MONTH_NAMES[month - 1]
        } ${year} roster. Do you want to publish this roster now? You can still edit assignments after publishing.`}
        confirmLabel="Publish Anyway"
        onConfirm={() => void executePublish()}
        onCancel={() => setShowPublishWarning(false)}
      />
    </div>
  );
};
