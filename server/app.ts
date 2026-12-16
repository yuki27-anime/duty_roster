import express, { type NextFunction, type Request, type Response } from 'express';
import type { AuthUser } from '../src/lib/types.ts';
import { SqliteDataStore } from './sqliteStore.ts';
import { SupabaseDataStore } from './supabaseStore.ts';
import { AppError, type DataStore } from './types.ts';

interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export function createDataStoreFromEnv(): DataStore {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';

  if (supabaseUrl.trim() && serviceRoleKey.trim() && anonKey.trim()) {
    return new SupabaseDataStore(supabaseUrl.trim(), serviceRoleKey.trim());
  }

  return new SqliteDataStore();
}

export function createApiApp(store: DataStore): express.Express {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  const asyncHandler =
    (fn: (req: AuthenticatedRequest, res: Response) => Promise<void>) =>
    (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      Promise.resolve(fn(req, res)).catch(next);
    };

  const requireAuth = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError('Authentication required.', 401);
    }
    const token = authHeader.slice('Bearer '.length).trim();
    const user = await store.verifyToken(token);
    if (!user) {
      throw new AppError('Invalid or expired session token.', 401);
    }
    req.user = user;
  });

  const withAuth =
    (handler: (req: AuthenticatedRequest, res: Response) => Promise<void>) =>
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      requireAuth(req, res, (err) => {
        if (err) return next(err);
        Promise.resolve(handler(req, res)).catch(next);
      });
    };

  // Health & public capabilities (never leaks secrets)
  app.get(
    '/api/health',
    asyncHandler(async (_req, res) => {
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
      const supabaseAnonKey =
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
      const needsAdminSetup = await store.needsAdminSetup();

      res.json({
        ok: true,
        authProvider: store.mode,
        supabaseConfigured: store.mode === 'supabase',
        needsAdminSetup,
        supabaseUrl: store.mode === 'supabase' ? supabaseUrl : null,
        supabaseAnonKey: store.mode === 'supabase' ? supabaseAnonKey : null,
      });
    })
  );

  // Local authentication routes (active only when Supabase is not configured)
  app.post(
    '/api/auth/setup',
    asyncHandler(async (req, res) => {
      const { email, full_name, password } = req.body ?? {};
      if (typeof email !== 'string' || typeof password !== 'string') {
        throw new AppError('Email and password are required.', 400);
      }
      const result = await store.setupLocalAdmin(
        email,
        typeof full_name === 'string' ? full_name : 'Duty Manager',
        password
      );
      res.status(201).json(result);
    })
  );

  app.post(
    '/api/auth/login',
    asyncHandler(async (req, res) => {
      const { email, password } = req.body ?? {};
      if (typeof email !== 'string' || typeof password !== 'string') {
        throw new AppError('Email and password are required.', 400);
      }
      const result = await store.loginLocalAdmin(email, password);
      res.json(result);
    })
  );

  app.get(
    '/api/auth/me',
    withAuth(async (req, res) => {
      res.json({ user: req.user });
    })
  );

  // Staff endpoints
  app.get(
    '/api/staff',
    withAuth(async (_req, res) => {
      const staff = await store.listStaff();
      res.json({ staff });
    })
  );

  app.post(
    '/api/staff',
    withAuth(async (req, res) => {
      const { employee_id, name, designation, joining_date, status } = req.body ?? {};
      if (typeof employee_id !== 'string' || typeof name !== 'string') {
        throw new AppError('employee_id and name must be strings.', 400);
      }
      const created = await store.createStaff({
        employee_id,
        name,
        designation: typeof designation === 'string' ? designation : null,
        joining_date: typeof joining_date === 'string' ? joining_date : null,
        status: status === 'Inactive' ? 'Inactive' : 'Active',
      });
      res.status(201).json({ staff: created });
    })
  );

  app.patch(
    '/api/staff/:id',
    withAuth(async (req, res) => {
      const id = String(req.params.id);
      const body = req.body ?? {};
      const updated = await store.updateStaff(id, {
        employee_id: typeof body.employee_id === 'string' ? body.employee_id : undefined,
        name: typeof body.name === 'string' ? body.name : undefined,
        designation:
          body.designation === null || typeof body.designation === 'string' ? body.designation : undefined,
        joining_date:
          body.joining_date === null || typeof body.joining_date === 'string' ? body.joining_date : undefined,
        status: body.status === 'Active' || body.status === 'Inactive' ? body.status : undefined,
      });
      res.json({ staff: updated });
    })
  );

  // Monthly Rosters endpoints
  app.get(
    '/api/rosters',
    withAuth(async (_req, res) => {
      const rosters = await store.listRosters();
      res.json({ rosters });
    })
  );

  app.get(
    '/api/rosters/by-period',
    withAuth(async (req, res) => {
      const month = Number(req.query.month);
      const year = Number(req.query.year);
      const result = await store.getRosterByMonthYear(month, year);
      res.json(result);
    })
  );

  app.post(
    '/api/rosters',
    withAuth(async (req, res) => {
      const month = Number(req.body?.month);
      const year = Number(req.body?.year);
      const userId = store.mode === 'supabase' ? req.user!.id : null;
      const roster = await store.createRoster(month, year, userId);
      res.status(201).json({ roster });
    })
  );

  app.put(
    '/api/rosters/:id/assignments',
    withAuth(async (req, res) => {
      const rosterId = String(req.params.id);
      const changes = req.body?.changes;
      if (!Array.isArray(changes)) {
        throw new AppError('changes array is required.', 400);
      }
      const result = await store.saveRosterAssignments(rosterId, changes, req.user!);
      res.json(result);
    })
  );

  app.post(
    '/api/rosters/:id/publish',
    withAuth(async (req, res) => {
      const rosterId = String(req.params.id);
      const roster = await store.publishRoster(rosterId);
      res.json({ roster });
    })
  );

  // Audit logs (read-only on API; written solely by server during assignment saves)
  app.get(
    '/api/audit-logs',
    withAuth(async (req, res) => {
      const month = req.query.month ? Number(req.query.month) : undefined;
      const year = req.query.year ? Number(req.query.year) : undefined;
      const staffId = typeof req.query.staffId === 'string' && req.query.staffId ? req.query.staffId : undefined;
      const modifiedDate =
        typeof req.query.modifiedDate === 'string' && req.query.modifiedDate ? req.query.modifiedDate : undefined;

      const logs = await store.listAuditLogs({ month, year, staffId, modifiedDate });
      res.json({ logs });
    })
  );

  // Application Settings
  app.get(
    '/api/settings',
    withAuth(async (_req, res) => {
      const settings = await store.getSettings();
      res.json({ settings });
    })
  );

  app.put(
    '/api/settings',
    withAuth(async (req, res) => {
      const body = req.body ?? {};
      const settings = await store.updateSettings({
        organization_name: String(body.organization_name ?? ''),
        application_title: String(body.application_title ?? ''),
        prepared_by_default: String(body.prepared_by_default ?? ''),
        report_subtitle: String(body.report_subtitle ?? ''),
        logo_url: typeof body.logo_url === 'string' ? body.logo_url : null,
      });
      res.json({ settings });
    })
  );

  // Centralized error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    const message = err instanceof Error ? err.message : 'Internal server error';
    const isValidation =
      message.startsWith('Invalid month') ||
      message.startsWith('Invalid year') ||
      message.startsWith('Invalid ISO date') ||
      message.startsWith('Non-existent calendar date');
    res.status(isValidation ? 400 : 500).json({ error: message });
  });

  return app;
}
