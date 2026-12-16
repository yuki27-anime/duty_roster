import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { AuthScreen } from './components/AuthScreen';
import { ConfirmDialog } from './components/ConfirmDialog';
import { PWAInstallButton } from './components/PWAInstallButton';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { api, getSupabaseClient, setMemoryAuthToken, type HealthResponse } from './lib/api';
import type {
  ApplicationSettings,
  AssignmentCode,
  AuditLogEntry,
  AuthUser,
  DutyAssignment,
  MonthlyRoster,
  StaffMember,
} from './lib/types';
import { DailyAnalysisPage } from './pages/DailyAnalysisPage';
import { DashboardPage, type NavTab } from './pages/DashboardPage';
import { HistoryPage } from './pages/HistoryPage';
import { MonthlyAnalysisPage } from './pages/MonthlyAnalysisPage';
import { ReportsPage } from './pages/ReportsPage';
import { RosterPage } from './pages/RosterPage';
import { SettingsPage } from './pages/SettingsPage';
import { StaffPage } from './pages/StaffPage';

const DEFAULT_SETTINGS: ApplicationSettings = {
  id: 1,
  organization_name: 'Central Duty Operations',
  application_title: 'Duty Roster Management',
  prepared_by_default: 'Duty Manager',
  report_subtitle: 'Monthly Shift & Leave Schedule',
  logo_url: null,
  updated_at: new Date().toISOString(),
};

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'staff', label: 'Staff Management', icon: Users },
  { id: 'roster', label: 'Duty Roster', icon: ClipboardList },
  { id: 'daily', label: 'Daily Analysis', icon: BarChart3 },
  { id: 'monthly', label: 'Monthly Analysis', icon: CalendarDays },
  { id: 'reports', label: 'PDF Reports', icon: FileText },
  { id: 'history', label: 'History', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const isOnline = useOnlineStatus();
  const now = new Date();

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [bootLoading, setBootLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Selected working period
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());

  // Core state
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [roster, setRoster] = useState<MonthlyRoster | null>(null);
  const [assignments, setAssignments] = useState<DutyAssignment[]>([]);
  const [recentLogs, setRecentLogs] = useState<AuditLogEntry[]>([]);
  const [settings, setSettings] = useState<ApplicationSettings>(DEFAULT_SETTINGS);
  const [dataLoading, setDataLoading] = useState(false);

  // Unsaved roster changes guard
  const [pendingChanges, setPendingChanges] = useState<Record<string, AssignmentCode | null>>({});
  const [pendingNavigation, setPendingNavigation] = useState<
    | { type: 'tab'; tab: NavTab }
    | { type: 'period'; month: number; year: number }
    | null
  >(null);

  // Notification banner
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const notify = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  // Warn before closing tab if roster has unsaved edits
  const hasUnsavedChanges = Object.keys(pendingChanges).length > 0;
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [hasUnsavedChanges]);

  // Initial health & session bootstrap
  const refreshHealth = useCallback(async () => {
    const h = await api.health();
    setHealth(h);
    return h;
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const h = await refreshHealth();
        if (!active) return;

        if (h.authProvider === 'supabase') {
          const sb = getSupabaseClient(h.supabaseUrl, h.supabaseAnonKey);
          if (sb) {
            const { data } = await sb.auth.getSession();
            if (data.session) {
              const me = await api.me();
              if (active) setUser(me.user);
            }
          }
        }
      } catch (err) {
        console.error('Bootstrap error:', err);
      } finally {
        if (active) setBootLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshHealth]);

  const loadWorkspaceData = useCallback(
    async (targetMonth: number, targetYear: number) => {
      if (!user) return;
      setDataLoading(true);
      try {
        const [staffRes, rosterRes, settingsRes, logsRes] = await Promise.all([
          api.listStaff(),
          api.getRosterByPeriod(targetMonth, targetYear),
          api.getSettings(),
          api.listAuditLogs({ month: targetMonth, year: targetYear }),
        ]);
        setStaffList(staffRes.staff);
        setRoster(rosterRes.roster);
        setAssignments(rosterRes.assignments);
        setSettings(settingsRes.settings);
        setRecentLogs(logsRes.logs);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Failed to load workspace data.');
      } finally {
        setDataLoading(false);
      }
    },
    [user, notify]
  );

  useEffect(() => {
    if (user) {
      void loadWorkspaceData(month, year);
    }
  }, [user, month, year, loadWorkspaceData]);

  const refreshStaff = useCallback(async () => {
    const res = await api.listStaff();
    setStaffList(res.staff);
  }, []);

  const handleUpdatePendingChange = (
    key: string,
    value: AssignmentCode | null,
    original: AssignmentCode | null
  ) => {
    setPendingChanges((prev) => {
      const next = { ...prev };
      if (value === original) {
        delete next[key];
      } else {
        next[key] = value;
      }
      return next;
    });
  };

  const requestTabChange = (nextTab: NavTab) => {
    setMobileMenuOpen(false);
    if (nextTab === activeTab) return;
    if (hasUnsavedChanges) {
      setPendingNavigation({ type: 'tab', tab: nextTab });
      return;
    }
    setActiveTab(nextTab);
  };

  const requestPeriodChange = (nextMonth: number, nextYear: number) => {
    if (nextMonth === month && nextYear === year) return;
    if (hasUnsavedChanges) {
      setPendingNavigation({ type: 'period', month: nextMonth, year: nextYear });
      return;
    }
    setMonth(nextMonth);
    setYear(nextYear);
  };

  const handleOpenHistoricalPeriod = (targetMonth: number, targetYear: number, targetTab: NavTab) => {
    if (hasUnsavedChanges) {
      setPendingNavigation({ type: 'period', month: targetMonth, year: targetYear });
      return;
    }
    setMonth(targetMonth);
    setYear(targetYear);
    setActiveTab(targetTab);
  };

  const proceedPendingNavigation = async (saveFirst: boolean) => {
    if (!pendingNavigation) return;
    if (saveFirst && roster && hasUnsavedChanges) {
      try {
        const changes = Object.entries(pendingChanges).map(([key, assignment_code]) => {
          const [staff_id, duty_date] = key.split('|');
          return { staff_id, duty_date, assignment_code };
        });
        const res = await api.saveRosterAssignments(roster.id, changes);
        setRoster(res.roster);
        setAssignments(res.assignments);
        notify('success', `Saved ${res.recordedAuditCount} roster changes.`);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Unable to save changes.');
        setPendingNavigation(null);
        return;
      }
    }

    setPendingChanges({});
    if (pendingNavigation.type === 'tab') {
      setActiveTab(pendingNavigation.tab);
    } else {
      setMonth(pendingNavigation.month);
      setYear(pendingNavigation.year);
    }
    setPendingNavigation(null);
  };

  const handleSignOut = async () => {
    if (health?.authProvider === 'supabase') {
      const sb = getSupabaseClient(health.supabaseUrl, health.supabaseAnonKey);
      if (sb) await sb.auth.signOut();
    }
    setMemoryAuthToken(null);
    setPendingChanges({});
    setUser(null);
  };

  if (bootLoading || !health) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white text-black">
        <div className="text-xs font-medium text-neutral-600">Loading Duty Roster Management...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        health={health}
        onAuthenticated={(u) => setUser(u)}
        onSetupComplete={() => {
          void refreshHealth();
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F7F7] text-black flex flex-col lg:flex-row">
      {/* Desktop Sidebar (Monochrome Dark Surface) */}
      <aside className="hidden lg:flex lg:w-[252px] lg:shrink-0 lg:flex-col bg-[#111111] text-white border-r border-neutral-800">
        <div className="flex items-center gap-3 border-b border-neutral-800 px-5 py-5">
          {settings.logo_url ? (
            <img
              src={settings.logo_url}
              alt={settings.organization_name}
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded bg-white object-contain p-0.5 shrink-0"
            />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-white text-black font-mono text-xs font-bold">
              DR
            </div>
          )}
          <div className="min-w-0">
            <div className="truncate text-sm font-bold tracking-tight text-white">
              {settings.application_title}
            </div>
            <div className="truncate text-[11px] text-neutral-400">
              {settings.organization_name}
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => requestTabChange(item.id)}
                className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-black font-semibold'
                    : 'text-neutral-300 hover:bg-neutral-800/80 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-3 border-t border-neutral-800 p-4">
          <PWAInstallButton variant="sidebar" />
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <div className="truncate font-medium text-white">{user.full_name}</div>
              <div className="truncate font-mono text-[10px] text-neutral-400">{user.email}</div>
            </div>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              title="Sign Out"
              aria-label="Sign Out"
              className="rounded p-1.5 text-neutral-400 hover:bg-neutral-800 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-neutral-200 bg-white px-4 py-3 lg:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open menu"
            className="rounded-md border border-neutral-200 p-2 text-black"
          >
            <Menu className="h-4 w-4" />
          </button>
          <span className="truncate text-sm font-bold text-black">{settings.application_title}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton variant="header" />
          <button
            type="button"
            onClick={() => void handleSignOut()}
            aria-label="Sign Out"
            className="rounded-md border border-neutral-200 p-2 text-neutral-700 hover:text-black"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-[#111111] text-white">
            <div className="flex items-center justify-between border-b border-neutral-800 px-4 py-4">
              <span className="text-sm font-bold">{settings.application_title}</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="rounded p-1 text-neutral-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => requestTabChange(item.id)}
                    className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-xs font-medium ${
                      active ? 'bg-white text-black font-semibold' : 'text-neutral-300 hover:bg-neutral-800'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-neutral-800 p-4 text-xs">
              <div className="font-medium text-white">{user.full_name}</div>
              <div className="font-mono text-[10px] text-neutral-400">{user.email}</div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Desktop Top Contextual Bar */}
        <div className="hidden lg:flex items-center justify-between border-b border-neutral-200 bg-white px-8 py-3.5">
          <div className="text-xs text-neutral-600">
            <span className="font-medium text-black">{settings.organization_name}</span>
            <span className="mx-2 text-neutral-300">/</span>
            <span>{NAV_ITEMS.find((n) => n.id === activeTab)?.label}</span>
          </div>
          <div className="flex items-center gap-4 text-xs text-neutral-600">
            {hasUnsavedChanges && (
              <span className="font-semibold text-amber-700 tabular-nums">
                {Object.keys(pendingChanges).length} unsaved roster edit(s)
              </span>
            )}
            <span>Duty Manager · {user.full_name}</span>
          </div>
        </div>

        {/* Toast Notification */}
        {toast && (
          <div className="px-4 pt-4 lg:px-8">
            <div
              role="status"
              className={`flex items-center justify-between gap-3 rounded-md border px-4 py-2.5 text-xs font-medium ${
                toast.type === 'success'
                  ? 'border-neutral-300 bg-white text-black'
                  : 'border-red-300 bg-red-50 text-red-900'
              }`}
            >
              <span className="flex items-center gap-2">
                {toast.type === 'success' && <CheckCircle2 className="h-4 w-4 text-emerald-700" />}
                {toast.message}
              </span>
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="Dismiss notification"
                className="text-neutral-500 hover:text-black"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardPage
              month={month}
              year={year}
              roster={roster}
              assignments={assignments}
              staffList={staffList}
              recentLogs={recentLogs}
              loading={dataLoading}
              onNavigate={requestTabChange}
              onChangePeriod={requestPeriodChange}
            />
          )}

          {activeTab === 'staff' && (
            <StaffPage
              staffList={staffList}
              loading={dataLoading}
              onRefreshStaff={refreshStaff}
              onNotify={notify}
            />
          )}

          {activeTab === 'roster' && (
            <RosterPage
              month={month}
              year={year}
              roster={roster}
              assignments={assignments}
              staffList={staffList}
              loading={dataLoading}
              pendingChanges={pendingChanges}
              onChangePeriod={requestPeriodChange}
              onUpdatePendingChange={handleUpdatePendingChange}
              onResetPendingChanges={() => setPendingChanges({})}
              onRosterSynced={(updatedRoster, updatedAssignments) => {
                setRoster(updatedRoster);
                setAssignments(updatedAssignments);
                void api
                  .listAuditLogs({ month, year })
                  .then((r) => setRecentLogs(r.logs))
                  .catch(() => {});
              }}
              onNotify={notify}
            />
          )}

          {activeTab === 'daily' && (
            <DailyAnalysisPage
              month={month}
              year={year}
              roster={roster}
              assignments={assignments}
              staffList={staffList}
              loading={dataLoading}
              onChangePeriod={requestPeriodChange}
            />
          )}

          {activeTab === 'monthly' && (
            <MonthlyAnalysisPage
              month={month}
              year={year}
              roster={roster}
              assignments={assignments}
              staffList={staffList}
              loading={dataLoading}
              onChangePeriod={requestPeriodChange}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsPage
              month={month}
              year={year}
              roster={roster}
              assignments={assignments}
              staffList={staffList}
              settings={settings}
              onChangePeriod={requestPeriodChange}
              onNotify={notify}
            />
          )}

          {activeTab === 'history' && (
            <HistoryPage
              staffList={staffList}
              settings={settings}
              onOpenHistoricalPeriod={handleOpenHistoricalPeriod}
              onNotify={notify}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsPage
              settings={settings}
              health={health}
              onSettingsUpdated={(s) => setSettings(s)}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Offline Connectivity Banner */}
      {!isOnline && (
        <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-md border border-neutral-800 bg-black px-3.5 py-2 text-xs font-medium text-white shadow-lg">
          <WifiOff className="h-3.5 w-3.5" />
          Offline — Reconnect to save roster changes
        </div>
      )}

      {/* Unsaved Roster Changes Confirmation */}
      <ConfirmDialog
        open={Boolean(pendingNavigation)}
        title="Unsaved Roster Changes"
        description={`You have ${Object.keys(pendingChanges).length} unsaved assignment edit(s) in the current duty roster. Save before leaving or discard them?`}
        confirmLabel="Save & Continue"
        secondaryLabel="Discard Changes"
        cancelLabel="Stay on Roster"
        onConfirm={() => void proceedPendingNavigation(true)}
        onSecondary={() => void proceedPendingNavigation(false)}
        onCancel={() => setPendingNavigation(null)}
      />
    </div>
  );
}
