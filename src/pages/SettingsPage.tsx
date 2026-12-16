import { Database, Save, Trash2, Upload } from 'lucide-react';
import React, { useState } from 'react';
import { AssignmentBadge } from '../components/AssignmentLegend';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { api, type HealthResponse } from '../lib/api';
import { ASSIGNMENT_CODES, ASSIGNMENT_META } from '../lib/constants';
import type { ApplicationSettings } from '../lib/types';

interface SettingsPageProps {
  settings: ApplicationSettings;
  health: HealthResponse;
  onSettingsUpdated: (settings: ApplicationSettings) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  health,
  onSettingsUpdated,
  onNotify,
}) => {
  const [organizationName, setOrganizationName] = useState(settings.organization_name);
  const [applicationTitle, setApplicationTitle] = useState(settings.application_title);
  const [preparedByDefault, setPreparedByDefault] = useState(settings.prepared_by_default);
  const [reportSubtitle, setReportSubtitle] = useState(settings.report_subtitle);
  const [logoUrl, setLogoUrl] = useState<string | null>(settings.logo_url);
  const [saving, setSaving] = useState(false);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      onNotify('error', 'Please upload a PNG, JPEG, or WEBP image.');
      return;
    }
    if (file.size > 750_000) {
      onNotify('error', 'Logo image must be smaller than 750 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.updateSettings({
        organization_name: organizationName,
        application_title: applicationTitle,
        prepared_by_default: preparedByDefault,
        report_subtitle: reportSubtitle,
        logo_url: logoUrl,
      });
      onSettingsUpdated(res.settings);
      onNotify('success', 'Application and report settings saved.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-black">Settings</h2>
          <p className="mt-1 text-xs text-neutral-600">
            Configure organization details, report metadata, optional branding, and assignment legend
          </p>
        </div>
        <PWAInstallButton variant="header" />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Application & Report Configuration Form */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-2 space-y-5 rounded-md border border-neutral-200 bg-white p-6"
        >
          <div className="border-b border-neutral-200 pb-3">
            <h3 className="text-sm font-semibold text-black">Application & Report Configuration</h3>
            <p className="text-xs text-neutral-600">
              These fields appear on the interface header and generated PDF reports.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="set-app-title" className="block text-xs font-medium text-neutral-800">
                Application Title *
              </label>
              <input
                id="set-app-title"
                type="text"
                required
                value={applicationTitle}
                onChange={(e) => setApplicationTitle(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-black focus:border-black focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="set-org-name" className="block text-xs font-medium text-neutral-800">
                Organization / Facility Name *
              </label>
              <input
                id="set-org-name"
                type="text"
                required
                value={organizationName}
                onChange={(e) => setOrganizationName(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-black focus:border-black focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="set-prepared-by" className="block text-xs font-medium text-neutral-800">
                Default Prepared By *
              </label>
              <input
                id="set-prepared-by"
                type="text"
                required
                value={preparedByDefault}
                onChange={(e) => setPreparedByDefault(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-black focus:border-black focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="set-subtitle" className="block text-xs font-medium text-neutral-800">
                Report Subtitle
              </label>
              <input
                id="set-subtitle"
                type="text"
                value={reportSubtitle}
                onChange={(e) => setReportSubtitle(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-black focus:border-black focus:outline-none"
              />
            </div>
          </div>

          {/* Optional Logo Upload */}
          <div className="border-t border-neutral-100 pt-4">
            <label className="block text-xs font-medium text-neutral-800">
              Organization Logo (Optional)
            </label>
            <div className="mt-2 flex flex-wrap items-center gap-4">
              {logoUrl ? (
                <div className="flex items-center gap-3">
                  <img
                    src={logoUrl}
                    alt="Organization logo preview"
                    referrerPolicy="no-referrer"
                    className="h-12 w-12 rounded border border-neutral-200 object-contain bg-white p-1"
                  />
                  <button
                    type="button"
                    onClick={() => setLogoUrl(null)}
                    className="inline-flex items-center gap-1 rounded border border-neutral-300 px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:border-black hover:text-black"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove Logo
                  </button>
                </div>
              ) : (
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-neutral-300 bg-[#F7F7F7] px-3.5 py-2 text-xs font-medium text-black hover:border-black">
                  <Upload className="h-3.5 w-3.5" />
                  Upload PNG / JPEG / WEBP
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </div>

          <div className="flex justify-end border-t border-neutral-100 pt-4">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-md bg-black px-5 py-2 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </form>

        {/* Backend & Extensibility Info */}
        <div className="space-y-4">
          <div className="rounded-md border border-neutral-200 bg-white p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-black">
              <Database className="h-4 w-4" />
              Database & Auth Connection
            </div>
            <dl className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between">
                <dt className="text-neutral-600">Active Provider</dt>
                <dd className="font-mono font-semibold text-black">
                  {health.supabaseConfigured ? 'Supabase PostgreSQL' : 'Local SQLite'}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-neutral-600">Authentication</dt>
                <dd className="font-mono font-semibold text-black">
                  {health.authProvider === 'supabase' ? 'Supabase Auth' : 'Server Session'}
                </dd>
              </div>
            </dl>
            {!health.supabaseConfigured && (
              <p className="mt-3 rounded border border-neutral-200 bg-[#F7F7F7] p-2.5 text-[11px] leading-relaxed text-neutral-700">
                To switch to cloud Supabase PostgreSQL & Auth, configure{' '}
                <span className="font-mono">NEXT_PUBLIC_SUPABASE_URL</span>,{' '}
                <span className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</span>, and{' '}
                <span className="font-mono">SUPABASE_SERVICE_ROLE_KEY</span> in your environment and run the SQL migration.
              </p>
            )}
          </div>

          <div className="rounded-md border border-neutral-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-black">Version 1 Scope</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">
              This workspace operates with a single Duty Manager / Administrator role. The data model is structured for future department-wise expansion without complicating daily manual roster entry.
            </p>
          </div>
        </div>
      </div>

      {/* Permanent Assignment Legend Table */}
      <div className="rounded-md border border-neutral-200 bg-white p-6">
        <h3 className="text-sm font-semibold text-black">Assignment Color & Code Reference</h3>
        <p className="mt-0.5 text-xs text-neutral-600">
          Consistent across the Duty Roster spreadsheet, Analysis views, Audit Logs, and generated PDFs.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-200 bg-[#F7F7F7] font-semibold text-neutral-800">
                <th className="px-4 py-2.5">Code</th>
                <th className="px-4 py-2.5">Meaning</th>
                <th className="px-4 py-2.5">Category</th>
                <th className="px-4 py-2.5">Color Palette</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {ASSIGNMENT_CODES.map((code) => {
                const meta = ASSIGNMENT_META[code];
                return (
                  <tr key={code}>
                    <td className="px-4 py-2.5">
                      <AssignmentBadge code={code} size="sm" />
                    </td>
                    <td className="px-4 py-2.5 font-medium text-black">{meta.label}</td>
                    <td className="px-4 py-2.5 capitalize text-neutral-600">{meta.category}</td>
                    <td className="px-4 py-2.5 text-neutral-700">{meta.colorName}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
