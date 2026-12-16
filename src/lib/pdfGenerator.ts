import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  buildRosterEmployeeList,
  calculateDailyShiftAnalysis,
  calculateIndividualMonthlyAnalysis,
  getMonthCalendarDays,
} from './calculations';
import { ASSIGNMENT_CODES, ASSIGNMENT_META, MONTH_NAMES } from './constants';
import type {
  ApplicationSettings,
  AssignmentCode,
  DutyAssignment,
  MonthlyRoster,
  StaffMember,
} from './types';

export type PdfReportType =
  | 'monthly_roster'
  | 'individual_analysis'
  | 'daily_analysis'
  | 'complete_report';

export interface GeneratePdfParams {
  reportType: PdfReportType;
  month: number;
  year: number;
  roster: MonthlyRoster | null;
  staffList: StaffMember[];
  assignments: DutyAssignment[];
  settings: ApplicationSettings;
  preparedBy?: string;
}

function drawPageHeader(
  doc: jsPDF,
  title: string,
  subtitle: string,
  settings: ApplicationSettings,
  monthName: string,
  year: number,
  preparedBy: string,
  rosterStatus: string
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 12;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(0, 0, 0);
  doc.text(settings.application_title || 'Duty Roster Management', margin, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(60, 60, 60);
  doc.text(`${settings.organization_name}  •  ${title}`, margin, 18.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(0, 0, 0);
  doc.text(`${monthName} ${year}`, pageWidth - margin, 13, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(80, 80, 80);
  doc.text(
    `Status: ${rosterStatus.toUpperCase()}  |  Prepared by: ${preparedBy}`,
    pageWidth - margin,
    18.5,
    { align: 'right' }
  );

  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.4);
  doc.line(margin, 21.5, pageWidth - margin, 21.5);

  if (subtitle) {
    doc.setFontSize(8.5);
    doc.setTextColor(70, 70, 70);
    doc.text(subtitle, margin, 26);
    return 29;
  }

  return 25;
}

function drawAssignmentLegend(doc: jsPDF, startY: number): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 12;
  let y = startY;
  const pageHeight = doc.internal.pageSize.getHeight();
  if (y + 18 > pageHeight - 14) {
    doc.addPage();
    y = 16;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(0, 0, 0);
  doc.text('Assignment Legend:', margin, y);

  let x = margin + 32;
  const rowY = y - 3.2;
  const boxH = 4.6;

  for (const code of ASSIGNMENT_CODES) {
    const meta = ASSIGNMENT_META[code];
    const labelText = `${code} = ${meta.label}`;
    const chipW = Math.max(12, doc.getTextWidth(code) + 4);
    const fullW = chipW + doc.getTextWidth(` ${meta.label}`) + 5;

    if (x + fullW > pageWidth - margin) {
      x = margin;
      y += 6.5;
    }

    doc.setFillColor(...meta.rgbBg);
    doc.setDrawColor(190, 190, 190);
    doc.rect(x, y - 3.2, chipW, boxH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...meta.rgbText);
    doc.text(code, x + chipW / 2, y, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(40, 40, 40);
    doc.text(meta.label, x + chipW + 1.5, y);

    x += chipW + doc.getTextWidth(meta.label) + 6.5;
  }

  void rowY;
  return y + 7;
}

function addRosterSection(
  doc: jsPDF,
  params: GeneratePdfParams,
  monthName: string,
  preparedBy: string
): void {
  const { month, year, roster, staffList, assignments, settings } = params;
  const calendarDays = getMonthCalendarDays(month, year);
  const employees = buildRosterEmployeeList(staffList, assignments, {
    preferSnapshotNames: true,
    includeActiveWithoutAssignments: roster?.status !== 'published',
  });

  const assignmentMap = new Map<string, AssignmentCode>();
  for (const a of assignments) {
    assignmentMap.set(`${a.staff_id}|${a.duty_date}`, a.assignment_code);
  }

  const startY = drawPageHeader(
    doc,
    'Report A: Monthly Duty Roster',
    settings.report_subtitle || 'Monthly Shift & Leave Schedule',
    settings,
    monthName,
    year,
    preparedBy,
    roster?.status ?? 'draft'
  );

  const headRow = [
    'Emp ID',
    'Employee Name',
    ...calendarDays.map((d) => `${d.dayNumber}\n${d.weekdayShort.slice(0, 2)}`),
  ];

  const bodyRows = employees.map((emp) => [
    emp.employee_id,
    emp.name,
    ...calendarDays.map((d) => assignmentMap.get(`${emp.staff_id}|${d.date}`) ?? '-'),
  ]);

  const margin = 12;
  const pageWidth = doc.internal.pageSize.getWidth();
  const usableWidth = pageWidth - margin * 2;
  const idColW = 18;
  const nameColW = 36;
  const dayColW = (usableWidth - idColW - nameColW) / calendarDays.length;

  const columnStyles: Record<number, { cellWidth: number; halign?: 'left' | 'center' | 'right' }> = {
    0: { cellWidth: idColW, halign: 'left' },
    1: { cellWidth: nameColW, halign: 'left' },
  };
  for (let i = 0; i < calendarDays.length; i++) {
    columnStyles[i + 2] = { cellWidth: dayColW, halign: 'center' };
  }

  autoTable(doc, {
    startY,
    head: [headRow],
    body: bodyRows,
    margin: { left: margin, right: margin, top: 14, bottom: 16 },
    showHead: 'everyPage',
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 6.5,
      cellPadding: 1.1,
      lineColor: [215, 215, 215],
      lineWidth: 0.15,
      textColor: [20, 20, 20],
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [17, 17, 17],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 6.2,
      halign: 'center',
      valign: 'middle',
    },
    columnStyles,
    didParseCell: (data) => {
      if (data.section === 'head' && data.column.index >= 2) {
        const dayInfo = calendarDays[data.column.index - 2];
        if (dayInfo?.isSunday) {
          data.cell.styles.fillColor = [55, 55, 55];
        }
      }
      if (data.section === 'body' && data.column.index >= 2) {
        const val = String(data.cell.raw ?? '').trim();
        if (val in ASSIGNMENT_META) {
          const meta = ASSIGNMENT_META[val as AssignmentCode];
          data.cell.styles.fillColor = meta.rgbBg;
          data.cell.styles.textColor = meta.rgbText;
          data.cell.styles.fontStyle = 'bold';
        } else {
          data.cell.styles.textColor = [160, 160, 160];
        }
      }
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? startY + 20;
  drawAssignmentLegend(doc, finalY + 7);
}

function addIndividualAnalysisSection(
  doc: jsPDF,
  params: GeneratePdfParams,
  monthName: string,
  preparedBy: string
): void {
  const { month, year, roster, staffList, assignments, settings } = params;
  const employees = buildRosterEmployeeList(staffList, assignments, {
    preferSnapshotNames: true,
    includeActiveWithoutAssignments: roster?.status !== 'published',
  });
  const metrics = calculateIndividualMonthlyAnalysis(month, year, employees, assignments);

  const startY = drawPageHeader(
    doc,
    'Report B: Individual Monthly Staff Analysis',
    'Automated monthly shift, off, Sunday Off (subset of Total O), and leave summary',
    settings,
    monthName,
    year,
    preparedBy,
    roster?.status ?? 'draft'
  );

  const head = [['Emp ID', 'Employee', 'M', 'E', 'N', 'O', 'Sunday Off', 'EL', 'CL', 'CCL', 'ML']];
  const body = metrics.map((m) => [
    m.employee_id,
    m.name,
    String(m.M),
    String(m.E),
    String(m.N),
    String(m.O),
    String(m.sundayOff),
    String(m.EL),
    String(m.CL),
    String(m.CCL),
    String(m.ML),
  ]);

  const totals = metrics.reduce(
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
  );

  body.push([
    'TOTAL',
    `${metrics.length} Staff`,
    String(totals.M),
    String(totals.E),
    String(totals.N),
    String(totals.O),
    String(totals.sundayOff),
    String(totals.EL),
    String(totals.CL),
    String(totals.CCL),
    String(totals.ML),
  ]);

  autoTable(doc, {
    startY,
    head,
    body,
    margin: { left: 12, right: 12, top: 14, bottom: 16 },
    showHead: 'everyPage',
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.2,
      lineColor: [220, 220, 220],
      lineWidth: 0.2,
      textColor: [20, 20, 20],
      halign: 'right',
    },
    headStyles: {
      fillColor: [17, 17, 17],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'right',
    },
    columnStyles: {
      0: { halign: 'left', cellWidth: 24 },
      1: { halign: 'left' },
    },
    didParseCell: (data) => {
      if (data.section === 'head' && (data.column.index === 0 || data.column.index === 1)) {
        data.cell.styles.halign = 'left';
      }
      if (data.section === 'body' && data.row.index === body.length - 1) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [245, 245, 245];
      }
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? startY + 20;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(90, 90, 90);
  doc.text(
    'Note: Sunday Off represents Normal Off (O) assignments falling on Sundays and is included within Total O.',
    12,
    finalY + 6
  );
}

function addDailyAnalysisSection(
  doc: jsPDF,
  params: GeneratePdfParams,
  monthName: string,
  preparedBy: string
): void {
  const { month, year, roster, staffList, assignments, settings } = params;
  const rows = calculateDailyShiftAnalysis(month, year, assignments, staffList);

  const startY = drawPageHeader(
    doc,
    'Report C: Daily Shift Staffing Analysis',
    'Daily operational shift counts (Morning, Evening, Night; excludes O and Leave codes)',
    settings,
    monthName,
    year,
    preparedBy,
    roster?.status ?? 'draft'
  );

  const head = [['Date', 'Day', 'Morning (M)', 'Evening (E)', 'Night (N)', 'Total Working']];
  const body = rows.map((r) => [
    r.date,
    r.weekdayLong,
    String(r.morning),
    String(r.evening),
    String(r.night),
    String(r.morning + r.evening + r.night),
  ]);

  autoTable(doc, {
    startY,
    head,
    body,
    margin: { left: 12, right: 12, top: 14, bottom: 16 },
    showHead: 'everyPage',
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2,
      lineColor: [220, 220, 220],
      lineWidth: 0.2,
      textColor: [20, 20, 20],
      halign: 'right',
    },
    headStyles: {
      fillColor: [17, 17, 17],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'right',
    },
    columnStyles: {
      0: { halign: 'left', cellWidth: 32 },
      1: { halign: 'left', cellWidth: 34 },
    },
    didParseCell: (data) => {
      if (data.section === 'head' && (data.column.index === 0 || data.column.index === 1)) {
        data.cell.styles.halign = 'left';
      }
      if (data.section === 'body') {
        const rowData = rows[data.row.index];
        if (rowData?.isSunday) {
          data.cell.styles.fillColor = [247, 247, 247];
        }
        if (data.column.index === 2) {
          data.cell.styles.fillColor = ASSIGNMENT_META.M.rgbBg;
          data.cell.styles.textColor = ASSIGNMENT_META.M.rgbText;
          data.cell.styles.fontStyle = 'bold';
        } else if (data.column.index === 3) {
          data.cell.styles.fillColor = ASSIGNMENT_META.E.rgbBg;
          data.cell.styles.textColor = ASSIGNMENT_META.E.rgbText;
          data.cell.styles.fontStyle = 'bold';
        } else if (data.column.index === 4) {
          data.cell.styles.fillColor = ASSIGNMENT_META.N.rgbBg;
          data.cell.styles.textColor = ASSIGNMENT_META.N.rgbText;
          data.cell.styles.fontStyle = 'bold';
        }
      }
    },
  });
}

function applyPageFooters(doc: jsPDF, settings: ApplicationSettings): void {
  const totalPages = doc.getNumberOfPages();
  const generatedText = `Generated: ${new Date().toLocaleString('en-GB', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })}`;

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 12;

    doc.setDrawColor(215, 215, 215);
    doc.setLineWidth(0.2);
    doc.line(margin, pageHeight - 11, pageWidth - margin, pageHeight - 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 100, 100);
    doc.text(`${settings.application_title || 'Duty Roster Management'}  •  ${generatedText}`, margin, pageHeight - 6.5);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 6.5, { align: 'right' });
  }
}

export function buildDutyRosterPdf(params: GeneratePdfParams): { doc: jsPDF; filename: string } {
  const monthName = MONTH_NAMES[params.month - 1];
  const preparedBy = params.preparedBy?.trim() || params.settings.prepared_by_default || 'Duty Manager';
  const isLandscape = params.reportType === 'monthly_roster' || params.reportType === 'complete_report';

  const doc = new jsPDF({
    orientation: isLandscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  if (params.reportType === 'monthly_roster') {
    addRosterSection(doc, params, monthName, preparedBy);
  } else if (params.reportType === 'individual_analysis') {
    addIndividualAnalysisSection(doc, params, monthName, preparedBy);
  } else if (params.reportType === 'daily_analysis') {
    addDailyAnalysisSection(doc, params, monthName, preparedBy);
  } else {
    addRosterSection(doc, params, monthName, preparedBy);
    doc.addPage('a4', 'portrait');
    addIndividualAnalysisSection(doc, params, monthName, preparedBy);
    doc.addPage('a4', 'portrait');
    addDailyAnalysisSection(doc, params, monthName, preparedBy);
  }

  applyPageFooters(doc, params.settings);

  const slug = params.reportType.replace(/_/g, '-');
  const filename = `duty-roster-${slug}-${params.year}-${String(params.month).padStart(2, '0')}.pdf`;

  return { doc, filename };
}

export function downloadDutyRosterPdf(params: GeneratePdfParams): string {
  const { doc, filename } = buildDutyRosterPdf(params);
  doc.save(filename);
  return filename;
}
