import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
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

interface SqliteStatement {
  run(...params: unknown[]): { changes: number; lastInsertRowid: number | bigint };
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Array<Record<string, unknown>>;
}

interface SqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
}

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as {
  DatabaseSync: new (path: string) => SqliteDatabase;
};

function hashPassword(password: string, existingSalt?: string): string {
  const salt = existingSalt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  const candidateHex = crypto.scryptSync(password, salt, 64).toString('hex');
  const a = Buffer.from(originalHex, 'hex');
  const b = Buffer.from(candidateHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export class SqliteDataStore implements DataStore {
  mode: 'local' = 'local';
  private db: SqliteDatabase;
  private signingKey: Buffer;

  constructor(dbPath?: string) {
    const resolvedPath = dbPath ?? path.resolve(process.cwd(), 'data', 'duty_roster.sqlite');
    if (resolvedPath !== ':memory:') {
      fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    }
    this.db = new DatabaseSync(resolvedPath);
    this.signingKey = process.env.SESSION_SECRET
      ? crypto.createHash('sha256').update(process.env.SESSION_SECRET).digest()
      : crypto.randomBytes(32);
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS local_admins (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'duty_manager',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS staff (
        id TEXT PRIMARY KEY,
        employee_id TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        designation TEXT,
        joining_date TEXT,
        status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS monthly_rosters (
        id TEXT PRIMARY KEY,
        month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
        year INTEGER NOT NULL CHECK (year BETWEEN 2000 AND 2100),
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
        created_by TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        published_at TEXT,
        UNIQUE (month, year)
      );

      CREATE TABLE IF NOT EXISTS duty_assignments (
        id TEXT PRIMARY KEY,
        roster_id TEXT NOT NULL REFERENCES monthly_rosters(id) ON DELETE CASCADE,
        staff_id TEXT NOT NULL REFERENCES staff(id) ON DELETE RESTRICT,
        duty_date TEXT NOT NULL,
        assignment_code TEXT NOT NULL CHECK (assignment_code IN ('M','E','N','O','CL','CCL','EL','ML')),
        employee_name_snapshot TEXT NOT NULL,
        employee_code_snapshot TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (roster_id, staff_id, duty_date)
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        staff_id TEXT NOT NULL REFERENCES staff(id) ON DELETE RESTRICT,
        roster_id TEXT NOT NULL REFERENCES monthly_rosters(id) ON DELETE CASCADE,
        duty_date TEXT NOT NULL,
        employee_name_snapshot TEXT NOT NULL,
        employee_code_snapshot TEXT NOT NULL,
        previous_assignment TEXT,
        new_assignment TEXT,
        changed_by TEXT,
        changed_by_email TEXT NOT NULL,
        changed_at TEXT NOT NULL
      );

      CREATE TRIGGER IF NOT EXISTS trg_sqlite_audit_no_update
      BEFORE UPDATE ON audit_logs
      BEGIN
        SELECT RAISE(ABORT, 'Audit logs are immutable');
      END;

      CREATE TRIGGER IF NOT EXISTS trg_sqlite_audit_no_delete
      BEFORE DELETE ON audit_logs
      BEGIN
        SELECT RAISE(ABORT, 'Audit logs are immutable');
      END;

      CREATE TABLE IF NOT EXISTS hospital_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        organization_name TEXT NOT NULL,
        application_title TEXT NOT NULL,
        prepared_by_default TEXT NOT NULL,
        report_subtitle TEXT NOT NULL,
        logo_url TEXT,
        updated_at TEXT NOT NULL
      );
    `);

    const existingSettings = this.db.prepare('SELECT id FROM hospital_settings WHERE id = 1').get();
    if (!existingSettings) {
      this.db
        .prepare(
          `INSERT INTO hospital_settings (id, organization_name, application_title, prepared_by_default, report_subtitle, logo_url, updated_at)
           VALUES (1, ?, ?, ?, ?, NULL, ?)`
        )
        .run(
          'Central Duty Operations',
          'Duty Roster Management',
          'Duty Manager',
          'Monthly Shift & Leave Schedule',
          new Date().toISOString()
        );
    }
  }

  private signToken(user: AuthUser): string {
    const payload = Buffer.from(
      JSON.stringify({
        sub: user.id,
        email: user.email,
        full_name: user.full_name,
        role: user.role,
        exp: Date.now() + 1000 * 60 * 60 * 12,
      })
    ).toString('base64url');
    const sig = crypto.createHmac('sha256', this.signingKey).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  }

  async needsAdminSetup(): Promise<boolean> {
    if (process.env.DUTY_MANAGER_PASSCODE && process.env.DUTY_MANAGER_PASSCODE.trim().length > 0) {
      return false;
    }
    const row = this.db.prepare('SELECT COUNT(*) AS cnt FROM local_admins').get();
    return Number(row?.cnt ?? 0) === 0;
  }

  async setupLocalAdmin(
    email: string,
    fullName: string,
    password: string
  ): Promise<{ token: string; user: AuthUser }> {
    const needsSetup = await this.needsAdminSetup();
    if (!needsSetup) {
      throw new AppError('Administrator account has already been configured.', 409);
    }
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = fullName.trim() || 'Duty Manager';
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new AppError('Please enter a valid email address.', 400);
    }
    if (password.length < 8) {
      throw new AppError('Password must be at least 8 characters long.', 400);
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const passwordHash = hashPassword(password);

    this.db
      .prepare(
        `INSERT INTO local_admins (id, email, full_name, password_hash, role, created_at)
         VALUES (?, ?, ?, ?, 'duty_manager', ?)`
      )
      .run(id, cleanEmail, cleanName, passwordHash, now);

    const user: AuthUser = { id, email: cleanEmail, full_name: cleanName, role: 'duty_manager' };
    return { token: this.signToken(user), user };
  }

  async loginLocalAdmin(email: string, password: string): Promise<{ token: string; user: AuthUser }> {
    const cleanEmail = email.trim().toLowerCase();
    const envPasscode = process.env.DUTY_MANAGER_PASSCODE?.trim();

    if (envPasscode && envPasscode.length > 0) {
      const candidateBuf = Buffer.from(password);
      const expectedBuf = Buffer.from(envPasscode);
      if (candidateBuf.length === expectedBuf.length && crypto.timingSafeEqual(candidateBuf, expectedBuf)) {
        const user: AuthUser = {
          id: 'env-duty-manager',
          email: cleanEmail || 'manager@dutyroster.local',
          full_name: 'Duty Manager',
          role: 'duty_manager',
        };
        return { token: this.signToken(user), user };
      }
      throw new AppError('Invalid email or passcode.', 401);
    }

    const admin = this.db
      .prepare('SELECT id, email, full_name, password_hash, role FROM local_admins WHERE email = ?')
      .get(cleanEmail) as
      | { id: string; email: string; full_name: string; password_hash: string; role: 'duty_manager' }
      | undefined;

    if (!admin || !verifyPassword(password, admin.password_hash)) {
      throw new AppError('Invalid email or password.', 401);
    }

    const user: AuthUser = {
      id: admin.id,
      email: admin.email,
      full_name: admin.full_name,
      role: 'duty_manager',
    };
    return { token: this.signToken(user), user };
  }

  async verifyToken(token: string): Promise<AuthUser | null> {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', this.signingKey).update(payload).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    try {
      const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        sub: string;
        email: string;
        full_name: string;
        role: 'duty_manager';
        exp: number;
      };
      if (!decoded.exp || Date.now() > decoded.exp) return null;
      return {
        id: decoded.sub,
        email: decoded.email,
        full_name: decoded.full_name,
        role: decoded.role,
      };
    } catch {
      return null;
    }
  }

  async listStaff(): Promise<StaffMember[]> {
    const rows = this.db
      .prepare('SELECT * FROM staff ORDER BY employee_id ASC')
      .all() as unknown as StaffMember[];
    return rows;
  }

  async createStaff(input: StaffCreateInput): Promise<StaffMember> {
    const empId = input.employee_id.trim();
    const name = input.name.trim();
    if (!empId) throw new AppError('Employee ID is required.', 400);
    if (!name) throw new AppError('Employee Name is required.', 400);
    if (input.joining_date) parseIsoDateUTC(input.joining_date);

    const dup = this.db.prepare('SELECT id FROM staff WHERE LOWER(employee_id) = LOWER(?)').get(empId);
    if (dup) {
      throw new AppError(`Employee ID "${empId}" already exists.`, 409);
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const status = input.status === 'Inactive' ? 'Inactive' : 'Active';

    this.db
      .prepare(
        `INSERT INTO staff (id, employee_id, name, designation, joining_date, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, empId, name, input.designation?.trim() || null, input.joining_date || null, status, now, now);

    return this.db.prepare('SELECT * FROM staff WHERE id = ?').get(id) as unknown as StaffMember;
  }

  async updateStaff(id: string, input: StaffUpdateInput): Promise<StaffMember> {
    const existing = this.db.prepare('SELECT * FROM staff WHERE id = ?').get(id) as unknown as
      | StaffMember
      | undefined;
    if (!existing) throw new AppError('Employee record not found.', 404);

    const nextEmpId = input.employee_id !== undefined ? input.employee_id.trim() : existing.employee_id;
    const nextName = input.name !== undefined ? input.name.trim() : existing.name;
    if (!nextEmpId) throw new AppError('Employee ID cannot be empty.', 400);
    if (!nextName) throw new AppError('Employee Name cannot be empty.', 400);

    const nextJoining =
      input.joining_date !== undefined ? input.joining_date || null : existing.joining_date;
    if (nextJoining) parseIsoDateUTC(nextJoining);

    if (nextEmpId.toLowerCase() !== existing.employee_id.toLowerCase()) {
      const dup = this.db
        .prepare('SELECT id FROM staff WHERE LOWER(employee_id) = LOWER(?) AND id != ?')
        .get(nextEmpId, id);
      if (dup) throw new AppError(`Employee ID "${nextEmpId}" is already assigned to another employee.`, 409);
    }

    const nextDesignation =
      input.designation !== undefined ? input.designation?.trim() || null : existing.designation;
    const nextStatus = input.status ?? existing.status;
    if (nextStatus !== 'Active' && nextStatus !== 'Inactive') {
      throw new AppError('Invalid staff status.', 400);
    }

    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE staff SET employee_id = ?, name = ?, designation = ?, joining_date = ?, status = ?, updated_at = ? WHERE id = ?`
      )
      .run(nextEmpId, nextName, nextDesignation, nextJoining, nextStatus, now, id);

    return this.db.prepare('SELECT * FROM staff WHERE id = ?').get(id) as unknown as StaffMember;
  }

  async listRosters(): Promise<RosterWithStats[]> {
    const rows = this.db
      .prepare(
        `SELECT r.*, COUNT(a.id) AS assignment_count
         FROM monthly_rosters r
         LEFT JOIN duty_assignments a ON a.roster_id = r.id
         GROUP BY r.id
         ORDER BY r.year DESC, r.month DESC`
      )
      .all() as unknown as Array<RosterWithStats>;
    return rows.map((r) => ({ ...r, assignment_count: Number(r.assignment_count ?? 0) }));
  }

  async getRosterByMonthYear(
    month: number,
    year: number
  ): Promise<{ roster: MonthlyRoster | null; assignments: DutyAssignment[] }> {
    assertValidMonthYear(month, year);
    const roster = (this.db
      .prepare('SELECT * FROM monthly_rosters WHERE month = ? AND year = ?')
      .get(month, year) as unknown as MonthlyRoster | undefined) ?? null;

    if (!roster) {
      return { roster: null, assignments: [] };
    }

    const assignments = this.db
      .prepare('SELECT * FROM duty_assignments WHERE roster_id = ? ORDER BY duty_date ASC')
      .all(roster.id) as unknown as DutyAssignment[];

    return { roster, assignments };
  }

  async getRosterById(rosterId: string): Promise<MonthlyRoster | null> {
    return (
      (this.db.prepare('SELECT * FROM monthly_rosters WHERE id = ?').get(rosterId) as unknown as
        | MonthlyRoster
        | undefined) ?? null
    );
  }

  async createRoster(month: number, year: number, userId: string | null): Promise<MonthlyRoster> {
    assertValidMonthYear(month, year);
    const dup = this.db
      .prepare('SELECT id FROM monthly_rosters WHERE month = ? AND year = ?')
      .get(month, year);
    if (dup) {
      throw new AppError(`A monthly roster for ${month}/${year} already exists.`, 409);
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO monthly_rosters (id, month, year, status, created_by, created_at, updated_at, published_at)
         VALUES (?, ?, ?, 'draft', ?, ?, ?, NULL)`
      )
      .run(id, month, year, userId, now, now);

    return this.db.prepare('SELECT * FROM monthly_rosters WHERE id = ?').get(id) as unknown as MonthlyRoster;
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

    // Validate all inputs before mutating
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

    const now = new Date().toISOString();
    let recordedAuditCount = 0;

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const findStaff = this.db.prepare('SELECT * FROM staff WHERE id = ?');
      const findExisting = this.db.prepare(
        'SELECT * FROM duty_assignments WHERE roster_id = ? AND staff_id = ? AND duty_date = ?'
      );
      const insertAssignment = this.db.prepare(
        `INSERT INTO duty_assignments (id, roster_id, staff_id, duty_date, assignment_code, employee_name_snapshot, employee_code_snapshot, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const updateAssignment = this.db.prepare(
        `UPDATE duty_assignments SET assignment_code = ?, updated_at = ? WHERE id = ?`
      );
      const deleteAssignment = this.db.prepare(`DELETE FROM duty_assignments WHERE id = ?`);
      const insertAudit = this.db.prepare(
        `INSERT INTO audit_logs (id, staff_id, roster_id, duty_date, employee_name_snapshot, employee_code_snapshot, previous_assignment, new_assignment, changed_by, changed_by_email, changed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const ch of changes) {
        const staffRow = findStaff.get(ch.staff_id) as unknown as StaffMember | undefined;
        if (!staffRow) {
          throw new AppError(`Referenced employee ${ch.staff_id} does not exist.`, 404);
        }

        const existing = findExisting.get(rosterId, ch.staff_id, ch.duty_date) as unknown as
          | DutyAssignment
          | undefined;
        const prevCode: AssignmentCode | null = existing ? existing.assignment_code : null;
        const nextCode: AssignmentCode | null = ch.assignment_code;

        if (prevCode === nextCode) {
          continue;
        }

        const nameSnapshot = existing?.employee_name_snapshot || staffRow.name;
        const codeSnapshot = existing?.employee_code_snapshot || staffRow.employee_id;

        if (nextCode === null && existing) {
          deleteAssignment.run(existing.id);
        } else if (nextCode !== null && existing) {
          updateAssignment.run(nextCode, now, existing.id);
        } else if (nextCode !== null && !existing) {
          insertAssignment.run(
            crypto.randomUUID(),
            rosterId,
            ch.staff_id,
            ch.duty_date,
            nextCode,
            nameSnapshot,
            codeSnapshot,
            now,
            now
          );
        }

        insertAudit.run(
          crypto.randomUUID(),
          ch.staff_id,
          rosterId,
          ch.duty_date,
          nameSnapshot,
          codeSnapshot,
          prevCode,
          nextCode,
          user.id,
          user.email,
          now
        );
        recordedAuditCount++;
      }

      this.db.prepare('UPDATE monthly_rosters SET updated_at = ? WHERE id = ?').run(now, rosterId);
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    const updatedRoster = (await this.getRosterById(rosterId))!;
    const assignments = this.db
      .prepare('SELECT * FROM duty_assignments WHERE roster_id = ? ORDER BY duty_date ASC')
      .all(rosterId) as unknown as DutyAssignment[];

    return { roster: updatedRoster, assignments, recordedAuditCount };
  }

  async publishRoster(rosterId: string): Promise<MonthlyRoster> {
    const existing = await this.getRosterById(rosterId);
    if (!existing) throw new AppError('Monthly roster not found.', 404);

    const now = new Date().toISOString();
    this.db
      .prepare(`UPDATE monthly_rosters SET status = 'published', published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ?`)
      .run(now, now, rosterId);

    return (await this.getRosterById(rosterId))!;
  }

  async listAuditLogs(filters: AuditLogFilter): Promise<AuditLogEntry[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (filters.month && filters.year) {
      assertValidMonthYear(filters.month, filters.year);
      const prefix = `${filters.year}-${String(filters.month).padStart(2, '0')}-%`;
      clauses.push('duty_date LIKE ?');
      params.push(prefix);
    }
    if (filters.staffId) {
      clauses.push('staff_id = ?');
      params.push(filters.staffId);
    }
    if (filters.modifiedDate) {
      parseIsoDateUTC(filters.modifiedDate);
      clauses.push('substr(changed_at, 1, 10) = ?');
      params.push(filters.modifiedDate);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    return this.db
      .prepare(`SELECT * FROM audit_logs ${whereSql} ORDER BY changed_at DESC LIMIT 500`)
      .all(...params) as unknown as AuditLogEntry[];
  }

  async getSettings(): Promise<ApplicationSettings> {
    return this.db
      .prepare('SELECT * FROM hospital_settings WHERE id = 1')
      .get() as unknown as ApplicationSettings;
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
      if (trimmed.length > 1_500_000) {
        throw new AppError('Logo image is too large (max ~1 MB).', 400);
      }
      safeLogo = trimmed;
    }

    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE hospital_settings
         SET organization_name = ?, application_title = ?, prepared_by_default = ?, report_subtitle = ?, logo_url = ?, updated_at = ?
         WHERE id = 1`
      )
      .run(org, title, prep, sub, safeLogo, now);

    return this.getSettings();
  }
}
