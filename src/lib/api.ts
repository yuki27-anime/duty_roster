import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  ApplicationSettings,
  AssignmentCode,
  AuditLogEntry,
  AuthUser,
  BackendCapabilities,
  DutyAssignment,
  MonthlyRoster,
  StaffMember,
  StaffStatus,
} from './types';

let memoryAuthToken: string | null = null;
let supabaseClient: SupabaseClient | null = null;

export function setMemoryAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getSupabaseClient(url?: string | null, anonKey?: string | null): SupabaseClient | null {
  if (supabaseClient) return supabaseClient;
  const resolvedUrl =
    url ||
    (import.meta.env.VITE_SUPABASE_URL as string | undefined) ||
    (import.meta.env.NEXT_PUBLIC_SUPABASE_URL as string | undefined);
  const resolvedKey =
    anonKey ||
    (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ||
    (import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string | undefined);

  if (resolvedUrl && resolvedKey) {
    supabaseClient = createClient(resolvedUrl, resolvedKey);
    return supabaseClient;
  }
  return null;
}

async function resolveBearerToken(): Promise<string | null> {
  if (memoryAuthToken) return memoryAuthToken;
  if (supabaseClient) {
    const { data } = await supabaseClient.auth.getSession();
    return data.session?.access_token ?? null;
  }
  return null;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await resolveBearerToken();
  const headers = new Headers(init?.headers);
  if (!headers.has('Content-Type') && init?.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(path, {
    ...init,
    headers,
  });

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export interface HealthResponse extends BackendCapabilities {
  ok: boolean;
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
}

export const api = {
  health: () => apiFetch<HealthResponse>('/api/health'),

  setupLocalAdmin: (email: string, full_name: string, password: string) =>
    apiFetch<{ token: string; user: AuthUser }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify({ email, full_name, password }),
    }),

  loginLocalAdmin: (email: string, password: string) =>
    apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  me: () => apiFetch<{ user: AuthUser }>('/api/auth/me'),

  listStaff: () => apiFetch<{ staff: StaffMember[] }>('/api/staff'),

  createStaff: (input: {
    employee_id: string;
    name: string;
    designation?: string | null;
    joining_date?: string | null;
    status?: StaffStatus;
  }) =>
    apiFetch<{ staff: StaffMember }>('/api/staff', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  updateStaff: (
    id: string,
    input: {
      employee_id?: string;
      name?: string;
      designation?: string | null;
      joining_date?: string | null;
      status?: StaffStatus;
    }
  ) =>
    apiFetch<{ staff: StaffMember }>(`/api/staff/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),

  listRosters: () =>
    apiFetch<{ rosters: Array<MonthlyRoster & { assignment_count: number }> }>('/api/rosters'),

  getRosterByPeriod: (month: number, year: number) =>
    apiFetch<{ roster: MonthlyRoster | null; assignments: DutyAssignment[] }>(
      `/api/rosters/by-period?month=${month}&year=${year}`
    ),

  createRoster: (month: number, year: number) =>
    apiFetch<{ roster: MonthlyRoster }>('/api/rosters', {
      method: 'POST',
      body: JSON.stringify({ month, year }),
    }),

  saveRosterAssignments: (
    rosterId: string,
    changes: Array<{ staff_id: string; duty_date: string; assignment_code: AssignmentCode | null }>
  ) =>
    apiFetch<{ roster: MonthlyRoster; assignments: DutyAssignment[]; recordedAuditCount: number }>(
      `/api/rosters/${encodeURIComponent(rosterId)}/assignments`,
      {
        method: 'PUT',
        body: JSON.stringify({ changes }),
      }
    ),

  publishRoster: (rosterId: string) =>
    apiFetch<{ roster: MonthlyRoster }>(`/api/rosters/${encodeURIComponent(rosterId)}/publish`, {
      method: 'POST',
    }),

  listAuditLogs: (filters: {
    month?: number;
    year?: number;
    staffId?: string;
    modifiedDate?: string;
  }) => {
    const params = new URLSearchParams();
    if (filters.month && filters.year) {
      params.set('month', String(filters.month));
      params.set('year', String(filters.year));
    }
    if (filters.staffId) params.set('staffId', filters.staffId);
    if (filters.modifiedDate) params.set('modifiedDate', filters.modifiedDate);
    const qs = params.toString();
    return apiFetch<{ logs: AuditLogEntry[] }>(`/api/audit-logs${qs ? `?${qs}` : ''}`);
  },

  getSettings: () => apiFetch<{ settings: ApplicationSettings }>('/api/settings'),

  updateSettings: (input: {
    organization_name: string;
    application_title: string;
    prepared_by_default: string;
    report_subtitle: string;
    logo_url: string | null;
  }) =>
    apiFetch<{ settings: ApplicationSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(input),
    }),
};
