export type AssignmentCode = 'M' | 'E' | 'N' | 'O' | 'CL' | 'CCL' | 'EL' | 'ML';

export type StaffStatus = 'Active' | 'Inactive';

export type RosterStatus = 'draft' | 'published';

export interface StaffMember {
  id: string;
  employee_id: string;
  name: string;
  designation: string | null;
  joining_date: string | null;
  status: StaffStatus;
  created_at: string;
  updated_at: string;
}

export interface MonthlyRoster {
  id: string;
  month: number; // 1-12
  year: number;
  status: RosterStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  published_at: string | null;
}

export interface DutyAssignment {
  id: string;
  roster_id: string;
  staff_id: string;
  duty_date: string; // YYYY-MM-DD
  assignment_code: AssignmentCode;
  employee_name_snapshot: string;
  employee_code_snapshot: string;
  created_at: string;
  updated_at: string;
}

export interface AuditLogEntry {
  id: string;
  staff_id: string;
  roster_id: string;
  duty_date: string; // YYYY-MM-DD
  employee_name_snapshot: string;
  employee_code_snapshot: string;
  previous_assignment: AssignmentCode | null;
  new_assignment: AssignmentCode | null;
  changed_by: string | null;
  changed_by_email: string;
  changed_at: string;
}

export interface ApplicationSettings {
  id: number;
  organization_name: string;
  application_title: string;
  prepared_by_default: string;
  report_subtitle: string;
  logo_url: string | null;
  updated_at: string;
}

export interface EmployeeMonthlyMetrics {
  staff_id: string;
  employee_id: string;
  name: string;
  status: StaffStatus;
  M: number;
  E: number;
  N: number;
  O: number;
  sundayOff: number;
  EL: number;
  CL: number;
  CCL: number;
  ML: number;
  assignedDays: number;
  totalDaysInMonth: number;
}

export interface DailyShiftStaffSnapshot {
  staff_id: string;
  employee_id: string;
  name: string;
}

export interface DailyShiftAnalysisRow {
  date: string; // YYYY-MM-DD
  dayNumber: number;
  weekdayShort: string;
  weekdayLong: string;
  isSunday: boolean;
  morning: number;
  evening: number;
  night: number;
  morningStaff: DailyShiftStaffSnapshot[];
  eveningStaff: DailyShiftStaffSnapshot[];
  nightStaff: DailyShiftStaffSnapshot[];
}

export interface MonthlySummaryTotals {
  totalMorning: number;
  totalEvening: number;
  totalNight: number;
  totalOff: number;
  totalSundayOff: number;
  totalLeave: number;
  totalEL: number;
  totalCL: number;
  totalCCL: number;
  totalML: number;
  incompleteCellCount: number;
  totalExpectedCells: number;
}

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  role: 'duty_manager';
}

export interface BackendCapabilities {
  authProvider: 'supabase' | 'local';
  supabaseConfigured: boolean;
  needsAdminSetup: boolean;
}
