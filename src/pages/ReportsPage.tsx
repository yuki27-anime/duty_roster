import { Download, FileSpreadsheet, FileText, Layers, Table2 } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import {
  buildRosterEmployeeList,
  calculateMonthlySummaryTotals,
} from '../lib/calculations';
import { MONTH_NAMES } from '../lib/constants';
import { downloadDutyRosterPdf, type PdfReportType } from '../lib/pdfGenerator';
import type {
  ApplicationSettings,
  DutyAssignment,
  MonthlyRoster,
  StaffMember,
} from '../lib/types';

interface ReportsPageProps {
  month: number;
  year: number;
  roster: MonthlyRoster | null;
  assignments: DutyAssignment[];
  staffList: StaffMember[];
  settings: ApplicationSettings;
  onChangePeriod: (month: number, year: number) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

const REPORT_OPTIONS: Array<{
  type: PdfReportType;
  code: string;
  title: string;
  orientation: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    type: 'monthly_roster',
    code: 'Report A',
    title: 'Monthly Duty Roster',
    orientation: 'A4 Landscape',
    description:
      'Complete employee-by-date grid with color-coded assignment codes, repeating column headers on multi-page rosters, and legend.',
    icon: FileSpreadsheet,
  },
  {
    type: 'individual_analysis',
    code: 'Report B',
    title: 'Individual Monthly Staff Analysis',
    orientation: 'A4 Portrait',
    description:
      'Employee summary table covering M, E, N, Total O, Sunday Off (subset of O), EL, CL, CCL, and ML matching the Monthly Analysis page.',
    icon: Table2,
  },
  {
    type: 'daily_analysis',
    code: 'Report C',
    title: 'Daily Shift Analysis',
    orientation: 'A4 Portrait',
    description:
      'Day-by-day staffing breakdown showing Morning (M), Evening (E), and Night (N) staff counts for every calendar date.',
    icon: FileText,
  },
  {
    type: 'complete_report',
    code: 'Report D',
    title: 'Complete Monthly Report',
    orientation: 'A4 Landscape + Portrait',
    description:
      'Combines Reports A, B, and C into a single numbered PDF document ready for management sign-off and archival.',
    icon: Layers,
  },
];

export const ReportsPage: React.FC<ReportsPageProps> = ({
  month,
  year,
  roster,
  assignments,
  staffList,
  settings,
  onChangePeriod,
  onNotify,
}) => {
  const [preparedBy, setPreparedBy] = useState(settings.prepared_by_default || 'Duty Manager');
  const [generatingType, setGeneratingType] = useState<PdfReportType | null>(null);

  const employees = useMemo(
    () =>
      buildRosterEmployeeList(staffList, assignments, {
        preferSnapshotNames: true,
        includeActiveWithoutAssignments: roster?.status !== 'published',
      }),
    [staffList, assignments, roster?.status]
  );

  const summary = useMemo(
    () => calculateMonthlySummaryTotals(month, year, employees, assignments),
    [month, year, employees, assignments]
  );

  const handleGenerate = (reportType: PdfReportType) => {
    if (!roster) {
      onNotify('error', `No roster exists for ${MONTH_NAMES[month - 1]} ${year}.`);
      return;
    }
    setGeneratingType(reportType);
    try {
      const filename = downloadDutyRosterPdf({
        reportType,
        month,
        year,
        roster,
        staffList,
        assignments,
        settings,
        preparedBy,
      });
      onNotify('success', `Generated PDF: ${filename}`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'PDF generation failed.');
    } finally {
      setGeneratingType(null);
    }
  };

  const yearOptions = Array.from({ length: 11 }, (_, i) => new Date().getFullYear() - 5 + i);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-black">PDF Reporting System</h2>
          <p className="mt-1 text-xs text-neutral-600">
            Generate structured, multi-page PDF documents directly from database records
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Report month"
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
            aria-label="Report year"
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
        </div>
      </div>

      {/* Report Context & Prepared By */}
      <div className="grid grid-cols-1 gap-4 rounded-md border border-neutral-200 bg-white p-5 md:grid-cols-2">
        <div>
          <label htmlFor="pdf-prepared-by" className="block text-xs font-medium text-neutral-800">
            Prepared By (Printed on PDF Header)
          </label>
          <input
            id="pdf-prepared-by"
            type="text"
            value={preparedBy}
            onChange={(e) => setPreparedBy(e.target.value)}
            placeholder="Duty Manager"
            className="mt-1.5 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-black focus:border-black focus:outline-none"
          />
        </div>
        <div className="flex flex-col justify-center border-t border-neutral-100 pt-3 md:border-l md:border-t-0 md:pl-5 md:pt-0">
          <div className="text-xs font-semibold text-black">
            Selected Period: {MONTH_NAMES[month - 1]} {year}
          </div>
          {roster ? (
            <p className="mt-1 text-xs text-neutral-600 tabular-nums">
              Status: {roster.status.toUpperCase()} · {employees.length} employees ·{' '}
              {assignments.length} assignments · {summary.incompleteCellCount} unassigned
            </p>
          ) : (
            <p className="mt-1 text-xs text-red-700">
              No roster created for this period yet. Create a roster before exporting PDFs.
            </p>
          )}
        </div>
      </div>

      {/* 4 Report Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {REPORT_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const isGenerating = generatingType === opt.type;
          return (
            <div
              key={opt.type}
              className="flex flex-col justify-between rounded-md border border-neutral-200 bg-white p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-neutral-500">
                      {opt.code} · {opt.orientation}
                    </div>
                    <h3 className="mt-1 text-base font-bold text-black">{opt.title}</h3>
                  </div>
                  <div className="rounded-md border border-neutral-200 bg-[#F7F7F7] p-2 text-black">
                    <Icon className="h-4 w-4" />
                  </div>
                </div>
                <p className="mt-2.5 text-xs leading-relaxed text-neutral-600">{opt.description}</p>
              </div>

              <div className="mt-5 border-t border-neutral-100 pt-4">
                <button
                  type="button"
                  disabled={!roster || isGenerating}
                  onClick={() => handleGenerate(opt.type)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-black px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-neutral-800 disabled:bg-neutral-200 disabled:text-neutral-500"
                >
                  <Download className="h-3.5 w-3.5" />
                  {isGenerating ? 'Building PDF...' : `Download ${opt.code} PDF`}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
