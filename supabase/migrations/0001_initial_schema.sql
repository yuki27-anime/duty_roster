-- Duty Roster Management — Initial PostgreSQL / Supabase Migration
-- Creates profiles, staff, monthly_rosters, duty_assignments, audit_logs, and hospital_settings
-- with strict constraints, indexes, triggers, and Row Level Security (RLS).

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. PROFILES TABLE (Duty Manager / Administrator accounts linked to Supabase Auth)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT 'Duty Manager',
  role TEXT NOT NULL DEFAULT 'duty_manager' CHECK (role IN ('duty_manager')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. STAFF TABLE
CREATE TABLE IF NOT EXISTS public.staff (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  designation TEXT,
  joining_date DATE,
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_staff_status ON public.staff(status);
CREATE INDEX IF NOT EXISTS idx_staff_employee_id ON public.staff(employee_id);

-- 3. MONTHLY ROSTERS TABLE (Unique per month/year)
CREATE TABLE IF NOT EXISTS public.monthly_rosters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  year INTEGER NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at TIMESTAMPTZ,
  CONSTRAINT uq_monthly_rosters_month_year UNIQUE (month, year)
);

CREATE INDEX IF NOT EXISTS idx_monthly_rosters_year_month ON public.monthly_rosters(year DESC, month DESC);

-- 4. DUTY ASSIGNMENTS TABLE (Single source of truth for all calculations)
CREATE TABLE IF NOT EXISTS public.duty_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  roster_id UUID NOT NULL REFERENCES public.monthly_rosters(id) ON DELETE CASCADE,
  staff_id UUID NOT NULL REFERENCES public.staff(id) ON DELETE RESTRICT,
  duty_date DATE NOT NULL,
  assignment_code TEXT NOT NULL CHECK (assignment_code IN ('M', 'E', 'N', 'O', 'CL', 'CCL', 'EL', 'ML')),
  employee_name_snapshot TEXT NOT NULL,
  employee_code_snapshot TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_duty_assignments_roster_staff_date UNIQUE (roster_id, staff_id, duty_date)
);

CREATE INDEX IF NOT EXISTS idx_duty_assignments_roster_date ON public.duty_assignments(roster_id, duty_date);
CREATE INDEX IF NOT EXISTS idx_duty_assignments_roster_staff ON public.duty_assignments(roster_id, staff_id);

-- 5. AUDIT LOGS TABLE (Immutable server-recorded change history)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id UUID NOT NULL REFERENCES public.staff(id) ON DELETE RESTRICT,
  roster_id UUID NOT NULL REFERENCES public.monthly_rosters(id) ON DELETE CASCADE,
  duty_date DATE NOT NULL,
  employee_name_snapshot TEXT NOT NULL,
  employee_code_snapshot TEXT NOT NULL,
  previous_assignment TEXT CHECK (previous_assignment IS NULL OR previous_assignment IN ('M', 'E', 'N', 'O', 'CL', 'CCL', 'EL', 'ML')),
  new_assignment TEXT CHECK (new_assignment IS NULL OR new_assignment IN ('M', 'E', 'N', 'O', 'CL', 'CCL', 'EL', 'ML')),
  changed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  changed_by_email TEXT NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_roster ON public.audit_logs(roster_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_staff ON public.audit_logs(staff_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_changed_at ON public.audit_logs(changed_at DESC);

-- 6. HOSPITAL / APPLICATION SETTINGS TABLE
CREATE TABLE IF NOT EXISTS public.hospital_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  organization_name TEXT NOT NULL DEFAULT 'Central Duty Operations',
  application_title TEXT NOT NULL DEFAULT 'Duty Roster Management',
  prepared_by_default TEXT NOT NULL DEFAULT 'Duty Manager',
  report_subtitle TEXT NOT NULL DEFAULT 'Monthly Shift & Leave Schedule',
  logo_url TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.hospital_settings (id, organization_name, application_title, prepared_by_default, report_subtitle)
VALUES (1, 'Central Duty Operations', 'Duty Roster Management', 'Duty Manager', 'Monthly Shift & Leave Schedule')
ON CONFLICT (id) DO NOTHING;

-- Updated-at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_staff_updated_at ON public.staff;
CREATE TRIGGER trg_staff_updated_at BEFORE UPDATE ON public.staff FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_rosters_updated_at ON public.monthly_rosters;
CREATE TRIGGER trg_rosters_updated_at BEFORE UPDATE ON public.monthly_rosters FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_assignments_updated_at ON public.duty_assignments;
CREATE TRIGGER trg_assignments_updated_at BEFORE UPDATE ON public.duty_assignments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_settings_updated_at ON public.hospital_settings;
CREATE TRIGGER trg_settings_updated_at BEFORE UPDATE ON public.hospital_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Auto-create profile when Supabase Auth user is created
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data->>'full_name', 'Duty Manager'),
    'duty_manager'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Enforce audit_logs immutability at database level
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Audit logs are immutable and cannot be modified or deleted.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_no_update ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_no_update BEFORE UPDATE ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

DROP TRIGGER IF EXISTS trg_audit_logs_no_delete ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_no_delete BEFORE DELETE ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

-- ROW LEVEL SECURITY (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_rosters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.duty_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hospital_settings ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_duty_manager()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'duty_manager'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

-- Profiles policies
CREATE POLICY "Duty managers can read own profile" ON public.profiles
  FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Duty managers can update own profile" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- Staff policies
CREATE POLICY "Duty managers can read staff" ON public.staff
  FOR SELECT USING (public.is_duty_manager());
CREATE POLICY "Duty managers can insert staff" ON public.staff
  FOR INSERT WITH CHECK (public.is_duty_manager());
CREATE POLICY "Duty managers can update staff" ON public.staff
  FOR UPDATE USING (public.is_duty_manager()) WITH CHECK (public.is_duty_manager());

-- Monthly rosters policies
CREATE POLICY "Duty managers can read rosters" ON public.monthly_rosters
  FOR SELECT USING (public.is_duty_manager());
CREATE POLICY "Duty managers can insert rosters" ON public.monthly_rosters
  FOR INSERT WITH CHECK (public.is_duty_manager());
CREATE POLICY "Duty managers can update rosters" ON public.monthly_rosters
  FOR UPDATE USING (public.is_duty_manager()) WITH CHECK (public.is_duty_manager());

-- Duty assignments policies
CREATE POLICY "Duty managers can read assignments" ON public.duty_assignments
  FOR SELECT USING (public.is_duty_manager());
CREATE POLICY "Duty managers can insert assignments" ON public.duty_assignments
  FOR INSERT WITH CHECK (public.is_duty_manager());
CREATE POLICY "Duty managers can update assignments" ON public.duty_assignments
  FOR UPDATE USING (public.is_duty_manager()) WITH CHECK (public.is_duty_manager());
CREATE POLICY "Duty managers can delete assignments" ON public.duty_assignments
  FOR DELETE USING (public.is_duty_manager());

-- Audit logs policies (Append-only: SELECT and INSERT only; NO UPDATE or DELETE)
CREATE POLICY "Duty managers can read audit logs" ON public.audit_logs
  FOR SELECT USING (public.is_duty_manager());
CREATE POLICY "Duty managers can insert audit logs" ON public.audit_logs
  FOR INSERT WITH CHECK (public.is_duty_manager());

-- Settings policies
CREATE POLICY "Duty managers can read settings" ON public.hospital_settings
  FOR SELECT USING (public.is_duty_manager());
CREATE POLICY "Duty managers can update settings" ON public.hospital_settings
  FOR UPDATE USING (public.is_duty_manager()) WITH CHECK (public.is_duty_manager());
