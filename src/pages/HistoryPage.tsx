import { Calendar, Download, Filter, History, ShieldAlert } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { AssignmentBadge } from '../components/AssignmentLegend';
import { api } from '../lib/api';
import { MONTH_NAMES } from '../lib/constants';
import { downloadDutyRosterPdf } from '../lib/pdfGenerator';
import type {
  ApplicationSettings,
  AuditLogEntry,
  MonthlyRoster,
  StaffMember,
} from '../lib/types';
import type { NavTab } from './DashboardPage';

interface HistoryPageProps {
  staffList: StaffMember[];
  settings: ApplicationSettings;
  onOpenHistoricalPeriod: (month: number, year: number, targetTab: NavTab) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const HistoryPage: React.FC<HistoryPageProps> = ({
  staffList,
  settings,
  onOpenHistoricalPeriod,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'rosters' | 'audit'>('rosters');
  const [rosters, setRosters] = useState<Array<MonthlyRoster & { assignment_count: number }>>([]);
  const [rostersLoading, setRostersLoading] = useState(true);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  // Audit log filters
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [logsLoading, setLogsLoading] = useState(true);
  const [filterPeriod, setFilterPeriod] = useState<string>(''); // "YYYY-MM" or ""
  const [filterStaffId, setFilterStaffId] = useState<string>('');
  const [filterModifiedDate, setFilterModifiedDate] = useState<string>('');

  const loadRosters = useCallback(async () => {
    setRostersLoading(true);
    try {
      const res = await api.listRosters();
      setRosters(res.rosters);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load historical rosters.');
    } finally {
      setRostersLoading(false);
    }
  }, [onNotify]);

  const loadAuditLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      let month: number | undefined;
      let year: number | undefined;
      if (filterPeriod) {
        const [yStr, mStr] = filterPeriod.split('-');
        year = Number(yStr);
        month = Number(mStr);
      }
      const res = await api.listAuditLogs({
        month,
        year,
        staffId: filterStaffId || undefined,
        modifiedDate: filterModifiedDate || undefined,
      });
      setLogs(res.logs);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load audit logs.');
    } finally {
      setLogsLoading(false);
    }
  }, [filterPeriod, filterStaffId, filterModifiedDate, onNotify]);

  useEffect(() => {
    void loadRosters();
  }, [loadRosters]);

  useEffect(() => {
    void loadAuditLogs();
  }, [loadAuditLogs]);

  const handleDownloadHistoricalPdf = async (month: number, year: number) => {
    const key = `${year}-${month}`;
    setDownloadingKey(key);
    try {
      const data = await api.getRosterByPeriod(month, year);
      const filename = downloadDutyRosterPdf({
        reportType: 'complete_report',
        month,
        year,
        roster: data.roster,
        staffList,
        assignments: data.assignments,
        settings,
      });
      onNotify('success', `Downloaded ${filename}`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to download historical PDF.');
    } finally {
      setDownloadingKey(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-black">
            Historical Records & Audit Log
          </h2>
          <p className="mt-1 text-xs text-neutral-600">
            Access archived monthly rosters, historical reports, and immutable assignment change logs
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-md border border-neutral-200 bg-[#F7F7F7] p-1 self-start">
          <button
            type="button"
            onClick={() => setSubTab('rosters')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === 'rosters'
                ? 'bg-black text-white'
                : 'text-neutral-700 hover:bg-neutral-200/70 hover:text-black'
            }`}
          >
            <Calendar className="h-3.5 w-3.5" />
            Monthly Archive ({rosters.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('audit')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === 'audit'
                ? 'bg-black text-white'
                : 'text-neutral-700 hover:bg-neutral-200/70 hover:text-black'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Change Audit Log ({logs.length})
          </button>
        </div>
      </div>

      {subTab === 'rosters' ? (
        <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
          {rostersLoading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-10 w-full animate-pulse rounded bg-neutral-100" />
              ))}
            </div>
          ) : rosters.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="text-sm font-medium text-black">No historical rosters recorded yet</p>
              <p className="mt-1 text-xs text-neutral-600">
                Created monthly rosters will appear here automatically and remain preserved indefinitely.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-neutral-200 bg-[#F7F7F7] text-xs font-semibold text-neutral-800">
                    <th className="px-4 py-3">Period</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Assignments</th>
                    <th className="px-4 py-3">Published</th>
                    <th className="px-4 py-3">Last Updated</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {rosters.map((r) => {
                    const key = `${r.year}-${r.month}`;
                    return (
                      <tr key={r.id} className="hover:bg-[#F7F7F7]/70">
                        <td className="px-4 py-3 font-semibold text-black whitespace-nowrap">
                          {MONTH_NAMES[r.month - 1]} {r.year}
                        </td>
                        <td className="px-4 py-3 text-xs whitespace-nowrap">
                          <span className={r.status === 'published' ? 'font-semibold text-black' : 'text-neutral-600'}>
                            {r.status === 'published' ? 'Published' : 'Draft'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-black tabular-nums">
                          {r.assignment_count}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-neutral-600 whitespace-nowrap">
                          {r.published_at ? new Date(r.published_at).toLocaleDateString() : '—'}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-neutral-600 whitespace-nowrap">
                          {new Date(r.updated_at).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenHistoricalPeriod(r.month, r.year, 'roster')}
                              className="rounded border border-neutral-200 px-2.5 py-1 text-xs font-medium text-black hover:border-black"
                            >
                              Roster
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenHistoricalPeriod(r.month, r.year, 'monthly')}
                              className="rounded border border-neutral-200 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:border-black hover:text-black"
                            >
                              Monthly
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenHistoricalPeriod(r.month, r.year, 'daily')}
                              className="rounded border border-neutral-200 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:border-black hover:text-black"
                            >
                              Daily
                            </button>
                            <button
                              type="button"
                              disabled={downloadingKey === key}
                              onClick={() => void handleDownloadHistoricalPdf(r.month, r.year)}
                              className="inline-flex items-center gap-1 rounded bg-black px-2.5 py-1 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
                            >
                              <Download className="h-3 w-3" />
                              PDF
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Audit Filters */}
          <div className="flex flex-col gap-3 rounded-md border border-neutral-200 bg-white p-4 sm:flex-row sm:items-end">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-black sm:mb-2">
              <Filter className="h-3.5 w-3.5" />
              Filters
            </div>
            <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="audit-month" className="block text-[11px] font-medium text-neutral-600">
                  Duty Month
                </label>
                <input
                  id="audit-month"
                  type="month"
                  value={filterPeriod}
                  onChange={(e) => setFilterPeriod(e.target.value)}
                  className="mt-1 w-full rounded-md border border-neutral-300 px-2.5 py-1.5 font-mono text-xs text-black focus:border-black focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="audit-staff" className="block text-[11px] font-medium text-neutral-600">
                  Employee
                </label>
                <select
                  id="audit-staff"
                  value={filterStaffId}
                  onChange={(e) => setFilterStaffId(e.target.value)}
                  className="mt-1 w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-black focus:border-black focus:outline-none"
                >
                  <option value="">All Employees</option>
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.employee_id} · {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="audit-mod-date" className="block text-[11px] font-medium text-neutral-600">
                  Modification Date
                </label>
                <input
                  id="audit-mod-date"
                  type="date"
                  value={filterModifiedDate}
                  onChange={(e) => setFilterModifiedDate(e.target.value)}
                  className="mt-1 w-full rounded-md border border-neutral-300 px-2.5 py-1.5 font-mono text-xs text-black focus:border-black focus:outline-none"
                />
              </div>
            </div>
            {(filterPeriod || filterStaffId || filterModifiedDate) && (
              <button
                type="button"
                onClick={() => {
                  setFilterPeriod('');
                  setFilterStaffId('');
                  setFilterModifiedDate('');
                }}
                className="rounded-md border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:border-black hover:text-black whitespace-nowrap"
              >
                Clear Filters
              </button>
            )}
          </div>

          {/* Immutability Notice */}
          <div className="flex items-center gap-2 rounded-md border border-neutral-200 bg-[#F7F7F7] px-4 py-2 text-[11px] text-neutral-700">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-black" />
            Audit entries are automatically generated on the server for every saved assignment change and cannot be modified or deleted.
          </div>

          {/* Audit Table */}
          <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
            {logsLoading ? (
              <div className="p-6 space-y-2.5">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-9 w-full animate-pulse rounded bg-neutral-100" />
                ))}
              </div>
            ) : logs.length === 0 ? (
              <div className="px-6 py-12 text-center text-xs text-neutral-600">
                No audit log entries match the current filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-[#F7F7F7] font-semibold text-neutral-800">
                      <th className="px-4 py-3">Timestamp</th>
                      <th className="px-4 py-3">Employee</th>
                      <th className="px-4 py-3">Duty Date</th>
                      <th className="px-4 py-3">Previous</th>
                      <th className="px-4 py-3">New</th>
                      <th className="px-4 py-3">Modified By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200">
                    {logs.map((log) => (
                      <tr key={log.id} className="hover:bg-[#F7F7F7]/70">
                        <td className="px-4 py-2.5 font-mono text-[11px] text-neutral-600 whitespace-nowrap tabular-nums">
                          {new Date(log.changed_at).toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <span className="font-semibold text-black">{log.employee_name_snapshot}</span>
                          <span className="ml-1.5 font-mono text-neutral-500">
                            {log.employee_code_snapshot}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-black whitespace-nowrap tabular-nums">
                          {log.duty_date}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          {log.previous_assignment ? (
                            <AssignmentBadge code={log.previous_assignment} size="sm" />
                          ) : (
                            <span className="text-neutral-400">Unassigned</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          {log.new_assignment ? (
                            <AssignmentBadge code={log.new_assignment} size="sm" />
                          ) : (
                            <span className="text-neutral-400">Cleared</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-neutral-700 whitespace-nowrap">
                          {log.changed_by_email}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
