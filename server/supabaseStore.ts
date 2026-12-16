import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { assertValidMonthYear, getDaysInMonth, parseIsoDateUTC } from '../src/lib/calculations.ts';
import { isValidAssignmentCode } from '../src/lib/constants.ts';
import type {
  ApplicationSettings,
  AssignmentCode,
  AuditLogEntry,
  AuthUser,
  DutyAssignment,
  MonthlyRoster,
  StaffMember,
} from '../src/lib/types.ts';
import {
  AppError,
  type AssignmentChangeInput,
  type AuditLogFilter,
  type DataStore,
  type RosterWithStats,
  type SettingsUpdateInput,
  type StaffCreateInput,
  type StaffUpdateInput,
} from './types.ts';

export class SupabaseDataStore implements DataStore {
  mode: 'supabase' = 'supabase';
  private admin: SupabaseClient;

  constructor(supabaseUrl: string, serviceRoleKey: string) {
    this.admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }

  async needsAdminSetup(): Promise<boolean> {
    return false;
  }

  async setupLocalAdmin(): Promise<{ token: string; user: AuthUser }> {
    throw new AppError('Local admin setup is disabled when Supabase Auth is active.', 400);
  }

  async loginLocalAdmin(): Promise<{ token: string; user: AuthUser }> {
    throw new AppError('Use Supabase Auth client login when Supabase is configured.', 400);
  }

  async verifyToken(token: string): Promise<AuthUser | null> {
    const { data, error } = await this.admin.auth.getUser(token);
    if (error || !data.user) return null;

    const { data: profile } = await this.admin
      .from('profiles')
      .select('id, email, full_name, role')
      .eq('id', data.user.id)
      .single();

    if (profile && profile.role !== 'duty_manager') {
      return null;
    }

    return {
      id: data.user.id,
      email: profile?.email ?? data.user.email ?? '',
      full_name:
        profile?.full_name ??
        (typeof data.user.user_metadata?.full_name === 'string'
          ? data.user.user_metadata.full_name
          : 'Duty Manager'),
      role: 'duty_manager',
    };
  }

  async listStaff(): Promise<StaffMember[]> {
    const { data, error } = await this.admin
      .from('staff')
      .select('*')
      .order('employee_id', { ascending: true });
    if (error) throw new AppError(error.message, 500);
    return (data ?? []) as StaffMember[];
  }

  async createStaff(input: StaffCreateInput): Promise<StaffMember> {
    const empId = input.employee_id.trim();
    const name = input.name.trim();
    if (!empId) throw new AppError('Employee ID is required.', 400);
    if (!name) throw new AppError('Employee Name is required.', 400);
    if (input.joining_date) parseIsoDateUTC(input.joining_date);

    const { data: existing } = await this.admin
      .from('staff')
      .select('id')
      .ilike('employee_id', empId)
      .maybeSingle();
    if (existing) {
      throw new AppError(`Employee ID "${empId}" already exists.`, 409);
    }

    const { data, error } = await this.admin
      .from('staff')
      .insert({
        employee_id: empId,
        name,
        designation: input.designation?.trim() || null,
        joining_date: input.joining_date || null,
        status: input.status === 'Inactive' ? 'Inactive' : 'Active',
      })
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') throw new AppError(`Employee ID "${empId}" already exists.`, 409);
      throw new AppError(error.message, 500);
    }
    return data as StaffMember;
  }

  async updateStaff(id: string, input: StaffUpdateInput): Promise<StaffMember> {
    const { data: existing, error: fetchErr } = await this.admin
      .from('staff')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) throw new AppError(fetchErr.message, 500);
    if (!existing) throw new AppError('Employee record not found.', 404);

    const nextEmpId = input.employee_id !== undefined ? input.employee_id.trim() : existing.employee_id;
    const nextName = input.name !== undefined ? input.name.trim() : existing.name;
    if (!nextEmpId) throw new AppError('Employee ID cannot be empty.', 400);
    if (!nextName) throw new AppError('Employee Name cannot be empty.', 400);
    if (input.joining_date) parseIsoDateUTC(input.joining_date);

    if (nextEmpId.toLowerCase() !== String(existing.employee_id).toLowerCase()) {
      const { data: dup } = await this.admin
        .from('staff')
        .select('id')
        .ilike('employee_id', nextEmpId)
        .neq('id', id)
        .maybeSingle();
      if (dup) throw new AppError(`Employee ID "${nextEmpId}" is already assigned to another employee.`, 409);
    }

    const { data, error } = await this.admin
      .from('staff')
      .update({
        employee_id: nextEmpId,
        name: nextName,
        designation: input.designation !== undefined ? input.designation?.trim() || null : existing.designation,
        joining_date: input.joining_date !== undefined ? input.joining_date || null : existing.joining_date,
        status: input.status ?? existing.status,
      })
      .eq('id', id)
      .select('*')
      .single();

    if (error) throw new AppError(error.message, 500);
    return data as StaffMember;
  }

  async listRosters(): Promise<RosterWithStats[]> {
    const { data: rosters, error } = await this.admin
      .from('monthly_rosters')
      .select('*')
      .order('year', { ascending: false })
      .order('month', { ascending: false });
    if (error) throw new AppError(error.message, 500);

    const { data: counts, error: countErr } = await this.admin
      .from('duty_assignments')
      .select('roster_id');
    if (countErr) throw new AppError(countErr.message, 500);

    const countMap = new Map<string, number>();
    for (const row of counts ?? []) {
      const rId = String((row as { roster_id: string }).roster_id);
      countMap.set(rId, (countMap.get(rId) ?? 0) + 1);
    }

    return (rosters ?? []).map((r) => ({
      ...(r as MonthlyRoster),
      assignment_count: countMap.get(r.id) ?? 0,
    }));
  }

  async getRosterByMonthYear(
    month: number,
    year: number
  ): Promise<{ roster: MonthlyRoster | null; assignments: DutyAssignment[] }> {
    assertValidMonthYear(month, year);
    const { data: roster, error } = await this.admin
      .from('monthly_rosters')
      .select('*')
      .eq('month', month)
      .eq('year', year)
      .maybeSingle();

    if (error) throw new AppError(error.message, 500);
    if (!roster) return { roster: null, assignments: [] };

    const { data: assignments, error: aErr } = await this.admin
      .from('duty_assignments')
      .select('*')
      .eq('roster_id', roster.id)
      .order('duty_date', { ascending: true });

    if (aErr) throw new AppError(aErr.message, 500);
    return { roster: roster as MonthlyRoster, assignments: (assignments ?? []) as DutyAssignment[] };
  }

  async getRosterById(rosterId: string): Promise<MonthlyRoster | null> {
    const { data, error } = await this.admin
      .from('monthly_rosters')
      .select('*')
      .eq('id', rosterId)
      .maybeSingle();
    if (error) throw new AppError(error.message, 500);
    return (data as MonthlyRoster | null) ?? null;
  }

  async createRoster(month: number, year: number, userId: string | null): Promise<MonthlyRoster> {
    assertValidMonthYear(month, year);
    const { data: existing } = await this.admin
      .from('monthly_rosters')
      .select('id')
      .eq('month', month)
      .eq('year', year)
      .maybeSingle();
    if (existing) {
      throw new AppError(`A monthly roster for ${month}/${year} already exists.`, 409);
    }

    const { data, error } = await this.admin
      .from('monthly_rosters')
      .insert({ month, year, status: 'draft', created_by: userId })
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') throw new AppError(`A monthly roster for ${month}/${year} already exists.`, 409);
      throw new AppError(error.message, 500);
    }
    return data as MonthlyRoster;
  }

  async saveRosterAssignments(
    rosterId: string,
    changes: AssignmentChangeInput[],
    user: AuthUser
  ): Promise<{ roster: MonthlyRoster; assignments: DutyAssignment[]; recordedAuditCount: number }> {
    const roster = await this.getRosterById(rosterId);
    if (!roster) throw new AppError('Monthly roster not found.', 404);

    const daysInMonth = getDaysInMonth(roster.month, roster.year);
    const expectedPrefix = `${roster.year}-${String(roster.month).padStart(2, '0')}-`;

    for (const ch of changes) {
      if (!ch.staff_id) throw new AppError('staff_id is required.', 400);
      parseIsoDateUTC(ch.duty_date);
      if (!ch.duty_date.startsWith(expectedPrefix)) {
        throw new AppError(`Date ${ch.duty_date} does not belong to roster ${roster.month}/${roster.year}.`, 400);
      }
      const dayNum = Number(ch.duty_date.slice(8, 10));
      if (dayNum < 1 || dayNum > daysInMonth) {
        throw new AppError(`Invalid day in month: ${ch.duty_date}`, 400);
      }
      if (ch.assignment_code !== null && !isValidAssignmentCode(ch.assignment_code)) {
        throw new AppError(`Invalid assignment code: ${String(ch.assignment_code)}`, 400);
      }
    }

    const [{ data: staffRows }, { data: existingRows }] = await Promise.all([
      this.admin.from('staff').select('*'),
      this.admin.from('duty_assignments').select('*').eq('roster_id', rosterId),
    ]);

    const staffMap = new Map<string, StaffMember>();
    for (const s of (staffRows ?? []) as StaffMember[]) staffMap.set(s.id, s);

    const existingMap = new Map<string, DutyAssignment>();
    for (const a of (existingRows ?? []) as DutyAssignment[]) {
      existingMap.set(`${a.staff_id}|${a.duty_date}`, a);
    }

    const upserts: Array<{
      roster_id: string;
      staff_id: string;
      duty_date: string;
      assignment_code: AssignmentCode;
      employee_name_snapshot: string;
      employee_code_snapshot: string;
    }> = [];
    const deleteIds: string[] = [];
    const auditEntries: Array<{
      staff_id: string;
      roster_id: string;
      duty_date: string;
      employee_name_snapshot: string;
      employee_code_snapshot: string;
      previous_assignment: AssignmentCode | null;
      new_assignment: AssignmentCode | null;
      changed_by: string | null;
      changed_by_email: string;
    }> = [];

    for (const ch of changes) {
      const staff = staffMap.get(ch.staff_id);
      if (!staff) throw new AppError(`Referenced employee ${ch.staff_id} does not exist.`, 404);

      const existing = existingMap.get(`${ch.staff_id}|${ch.duty_date}`);
      const prevCode: AssignmentCode | null = existing ? existing.assignment_code : null;
      const nextCode: AssignmentCode | null = ch.assignment_code;

      if (prevCode === nextCode) continue;

      const nameSnapshot = existing?.employee_name_snapshot || staff.name;
      const codeSnapshot = existing?.employee_code_snapshot || staff.employee_id;

      if (nextCode === null && existing) {
        deleteIds.push(existing.id);
      } else if (nextCode !== null) {
        upserts.push({
          roster_id: rosterId,
          staff_id: ch.staff_id,
          duty_date: ch.duty_date,
          assignment_code: nextCode,
          employee_name_snapshot: nameSnapshot,
          employee_code_snapshot: codeSnapshot,
        });
      }

      auditEntries.push({
        staff_id: ch.staff_id,
        roster_id: rosterId,
        duty_date: ch.duty_date,
        employee_name_snapshot: nameSnapshot,
        employee_code_snapshot: codeSnapshot,
        previous_assignment: prevCode,
        new_assignment: nextCode,
        changed_by: user.id,
        changed_by_email: user.email,
      });
    }

    if (deleteIds.length > 0) {
      const { error } = await this.admin.from('duty_assignments').delete().in('id', deleteIds);
      if (error) throw new AppError(error.message, 500);
    }

    if (upserts.length > 0) {
      const { error } = await this.admin
        .from('duty_assignments')
        .upsert(upserts, { onConflict: 'roster_id,staff_id,duty_date' });
      if (error) throw new AppError(error.message, 500);
    }

    if (auditEntries.length > 0) {
      const { error } = await this.admin.from('audit_logs').insert(auditEntries);
      if (error) throw new AppError(error.message, 500);
    }

    const { data: updatedRoster, error: rErr } = await this.admin
      .from('monthly_rosters')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', rosterId)
      .select('*')
      .single();
    if (rErr) throw new AppError(rErr.message, 500);

    const { data: allAssignments, error: listErr } = await this.admin
      .from('duty_assignments')
      .select('*')
      .eq('roster_id', rosterId)
      .order('duty_date', { ascending: true });
    if (listErr) throw new AppError(listErr.message, 500);

    return {
      roster: updatedRoster as MonthlyRoster,
      assignments: (allAssignments ?? []) as DutyAssignment[],
      recordedAuditCount: auditEntries.length,
    };
  }

  async publishRoster(rosterId: string): Promise<MonthlyRoster> {
    const existing = await this.getRosterById(rosterId);
    if (!existing) throw new AppError('Monthly roster not found.', 404);

    const now = new Date().toISOString();
    const { data, error } = await this.admin
      .from('monthly_rosters')
      .update({
        status: 'published',
        published_at: existing.published_at ?? now,
        updated_at: now,
      })
      .eq('id', rosterId)
      .select('*')
      .single();

    if (error) throw new AppError(error.message, 500);
    return data as MonthlyRoster;
  }

  async listAuditLogs(filters: AuditLogFilter): Promise<AuditLogEntry[]> {
    let query = this.admin
      .from('audit_logs')
      .select('*')
      .order('changed_at', { ascending: false })
      .limit(500);

    if (filters.month && filters.year) {
      assertValidMonthYear(filters.month, filters.year);
      const start = `${filters.year}-${String(filters.month).padStart(2, '0')}-01`;
      const end = `${filters.year}-${String(filters.month).padStart(2, '0')}-${String(
        getDaysInMonth(filters.month, filters.year)
      ).padStart(2, '0')}`;
      query = query.gte('duty_date', start).lte('duty_date', end);
    }

    if (filters.staffId) {
      query = query.eq('staff_id', filters.staffId);
    }

    if (filters.modifiedDate) {
      parseIsoDateUTC(filters.modifiedDate);
      query = query
        .gte('changed_at', `${filters.modifiedDate}T00:00:00.000Z`)
        .lte('changed_at', `${filters.modifiedDate}T23:59:59.999Z`);
    }

    const { data, error } = await query;
    if (error) throw new AppError(error.message, 500);
    return (data ?? []) as AuditLogEntry[];
  }

  async getSettings(): Promise<ApplicationSettings> {
    const { data, error } = await this.admin
      .from('hospital_settings')
      .select('*')
      .eq('id', 1)
      .single();
    if (error) throw new AppError(error.message, 500);
    return data as ApplicationSettings;
  }

  async updateSettings(input: SettingsUpdateInput): Promise<ApplicationSettings> {
    const org = input.organization_name.trim();
    const title = input.application_title.trim();
    const prep = input.prepared_by_default.trim();
    const sub = input.report_subtitle.trim();
    if (!org || !title || !prep) {
      throw new AppError('Organization name, application title, and prepared by field are required.', 400);
    }

    let safeLogo: string | null = null;
    if (input.logo_url) {
      const trimmed = input.logo_url.trim();
      const validDataImg = /^data:image\/(png|jpeg|jpg|webp);base64,[a-zA-Z0-9+/=]+$/.test(trimmed);
      const validHttpUrl = /^https?:\/\/.+$/i.test(trimmed);
      if (!validDataImg && !validHttpUrl) {
        throw new AppError('Logo must be a valid PNG/JPEG/WEBP image or HTTP(S) URL.', 400);
      }
      safeLogo = trimmed;
    }

    const { data, error } = await this.admin
      .from('hospital_settings')
      .update({
        organization_name: org,
        application_title: title,
        prepared_by_default: prep,
        report_subtitle: sub,
        logo_url: safeLogo,
        updated_at: new Date().toISOString(),
      })
      .eq('id', 1)
      .select('*')
      .single();

    if (error) throw new AppError(error.message, 500);
    return data as ApplicationSettings;
  }
}
