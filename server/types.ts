import type {
  ApplicationSettings,
  AssignmentCode,
  AuditLogEntry,
  AuthUser,
  DutyAssignment,
  MonthlyRoster,
  StaffMember,
  StaffStatus,
} from '../src/lib/types.ts';

export interface StaffCreateInput {
  employee_id: string;
  name: string;
  designation?: string | null;
  joining_date?: string | null;
  status?: StaffStatus;
}

export interface StaffUpdateInput {
  employee_id?: string;
  name?: string;
  designation?: string | null;
  joining_date?: string | null;
  status?: StaffStatus;
}

export interface AssignmentChangeInput {
  staff_id: string;
  duty_date: string;
  assignment_code: AssignmentCode | null;
}

export interface AuditLogFilter {
  month?: number;
  year?: number;
  staffId?: string;
  modifiedDate?: string;
}

export interface SettingsUpdateInput {
  organization_name: string;
  application_title: string;
  prepared_by_default: string;
  report_subtitle: string;
  logo_url: string | null;
}

export interface RosterWithStats extends MonthlyRoster {
  assignment_count: number;
}

export interface DataStore {
  mode: 'supabase' | 'local';
  needsAdminSetup(): Promise<boolean>;
  setupLocalAdmin(email: string, fullName: string, password: string): Promise<{ token: string; user: AuthUser }>;
  loginLocalAdmin(email: string, password: string): Promise<{ token: string; user: AuthUser }>;
  verifyToken(token: string): Promise<AuthUser | null>;
  listStaff(): Promise<StaffMember[]>;
  createStaff(input: StaffCreateInput): Promise<StaffMember>;
  updateStaff(id: string, input: StaffUpdateInput): Promise<StaffMember>;
  listRosters(): Promise<RosterWithStats[]>;
  getRosterByMonthYear(month: number, year: number): Promise<{ roster: MonthlyRoster | null; assignments: DutyAssignment[] }>;
  getRosterById(rosterId: string): Promise<MonthlyRoster | null>;
  createRoster(month: number, year: number, userId: string | null): Promise<MonthlyRoster>;
  saveRosterAssignments(
    rosterId: string,
    changes: AssignmentChangeInput[],
    user: AuthUser
  ): Promise<{ roster: MonthlyRoster; assignments: DutyAssignment[]; recordedAuditCount: number }>;
  publishRoster(rosterId: string): Promise<MonthlyRoster>;
  listAuditLogs(filters: AuditLogFilter): Promise<AuditLogEntry[]>;
  getSettings(): Promise<ApplicationSettings>;
  updateSettings(input: SettingsUpdateInput): Promise<ApplicationSettings>;
}

export class AppError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}
