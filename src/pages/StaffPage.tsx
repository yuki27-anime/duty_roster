import { Edit3, Eye, Plus, Search, UserCheck, UserMinus, X } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { api } from '../lib/api';
import type { StaffMember, StaffStatus } from '../lib/types';

interface StaffPageProps {
  staffList: StaffMember[];
  loading: boolean;
  onRefreshStaff: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const StaffPage: React.FC<StaffPageProps> = ({
  staffList,
  loading,
  onRefreshStaff,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | StaffStatus>('ALL');
  const [modalMode, setModalMode] = useState<'add' | 'edit' | null>(null);
  const [viewEmployee, setViewEmployee] = useState<StaffMember | null>(null);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [confirmToggle, setConfirmToggle] = useState<StaffMember | null>(null);

  // Form fields
  const [employeeId, setEmployeeId] = useState('');
  const [name, setName] = useState('');
  const [designation, setDesignation] = useState('');
  const [joiningDate, setJoiningDate] = useState('');
  const [status, setStatus] = useState<StaffStatus>('Active');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const counts = useMemo(() => {
    let active = 0;
    let inactive = 0;
    for (const s of staffList) {
      if (s.status === 'Active') active++;
      else inactive++;
    }
    return { total: staffList.length, active, inactive };
  }, [staffList]);

  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staffList.filter((s) => {
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.employee_id.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        (s.designation?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [staffList, search, statusFilter]);

  const openAddModal = () => {
    setEditingStaff(null);
    setEmployeeId('');
    setName('');
    setDesignation('');
    setJoiningDate('');
    setStatus('Active');
    setFormError(null);
    setModalMode('add');
  };

  const openEditModal = (staff: StaffMember) => {
    setEditingStaff(staff);
    setEmployeeId(staff.employee_id);
    setName(staff.name);
    setDesignation(staff.designation ?? '');
    setJoiningDate(staff.joining_date ?? '');
    setStatus(staff.status);
    setFormError(null);
    setModalMode('edit');
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      if (modalMode === 'add') {
        await api.createStaff({
          employee_id: employeeId.trim(),
          name: name.trim(),
          designation: designation.trim() || null,
          joining_date: joiningDate || null,
          status,
        });
        onNotify('success', `Added employee ${name.trim()} (${employeeId.trim()}).`);
      } else if (modalMode === 'edit' && editingStaff) {
        await api.updateStaff(editingStaff.id, {
          employee_id: employeeId.trim(),
          name: name.trim(),
          designation: designation.trim() || null,
          joining_date: joiningDate || null,
          status,
        });
        onNotify('success', `Updated employee ${name.trim()}.`);
      }
      await onRefreshStaff();
      setModalMode(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save employee.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmToggleStatus = async () => {
    if (!confirmToggle) return;
    const nextStatus: StaffStatus = confirmToggle.status === 'Active' ? 'Inactive' : 'Active';
    try {
      await api.updateStaff(confirmToggle.id, { status: nextStatus });
      await onRefreshStaff();
      onNotify(
        'success',
        `${confirmToggle.name} marked as ${nextStatus}. Historical roster records remain preserved.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to update staff status.');
    } finally {
      setConfirmToggle(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-black">Staff Management</h2>
          <p className="mt-1 text-xs text-neutral-600 tabular-nums">
            {counts.total} total employees · {counts.active} active · {counts.inactive} inactive
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center justify-center gap-2 rounded-md bg-black px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-neutral-800 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Add Staff
        </button>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border border-neutral-200 bg-white p-3 rounded-md">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by ID, name, or designation..."
            className="w-full rounded-md border border-neutral-200 bg-[#F7F7F7] py-1.5 pl-9 pr-3 text-sm text-black placeholder:text-neutral-400 focus:border-black focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 rounded-md border border-neutral-200 bg-[#F7F7F7] p-1">
          {(['ALL', 'Active', 'Inactive'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`rounded px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                statusFilter === tab
                  ? 'bg-black text-white'
                  : 'text-neutral-700 hover:bg-neutral-200/70 hover:text-black'
              }`}
            >
              {tab === 'ALL' ? `All (${counts.total})` : `${tab} (${tab === 'Active' ? counts.active : counts.inactive})`}
            </button>
          ))}
        </div>
      </div>

      {/* Staff Table */}
      <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-10 w-full animate-pulse rounded bg-neutral-100" />
            ))}
          </div>
        ) : filteredStaff.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-black">
              {staffList.length === 0 ? 'No employees added yet' : 'No matching employees found'}
            </p>
            <p className="mt-1 text-xs text-neutral-600">
              {staffList.length === 0
                ? 'Add your staff roster members to begin creating monthly duty schedules.'
                : 'Try adjusting your search query or active/inactive status filter.'}
            </p>
            {staffList.length === 0 && (
              <button
                type="button"
                onClick={openAddModal}
                className="mt-4 inline-flex items-center gap-2 rounded-md bg-black px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800"
              >
                <Plus className="h-4 w-4" />
                Add First Employee
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-neutral-200 bg-[#F7F7F7] text-xs font-semibold text-neutral-700">
                  <th className="px-4 py-3 whitespace-nowrap">Employee ID</th>
                  <th className="px-4 py-3 whitespace-nowrap">Name</th>
                  <th className="px-4 py-3 whitespace-nowrap">Designation</th>
                  <th className="px-4 py-3 whitespace-nowrap">Joining Date</th>
                  <th className="px-4 py-3 whitespace-nowrap">Status</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {filteredStaff.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F7F7F7]/70 transition-colors">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-black whitespace-nowrap tabular-nums">
                      {s.employee_id}
                    </td>
                    <td className="px-4 py-3 font-medium text-black whitespace-nowrap">{s.name}</td>
                    <td className="px-4 py-3 text-neutral-700 whitespace-nowrap">
                      {s.designation || <span className="text-neutral-400">—</span>}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-neutral-700 whitespace-nowrap tabular-nums">
                      {s.joining_date || <span className="text-neutral-400">—</span>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`text-xs font-medium ${
                          s.status === 'Active' ? 'text-black' : 'text-neutral-500'
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewEmployee(s)}
                          title="View employee details"
                          className="inline-flex items-center gap-1 rounded border border-neutral-200 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:border-black hover:text-black"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(s)}
                          title="Edit employee"
                          className="inline-flex items-center gap-1 rounded border border-neutral-200 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:border-black hover:text-black"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmToggle(s)}
                          title={s.status === 'Active' ? 'Deactivate employee' : 'Reactivate employee'}
                          className="inline-flex items-center gap-1 rounded border border-neutral-200 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:border-black hover:text-black"
                        >
                          {s.status === 'Active' ? (
                            <>
                              <UserMinus className="h-3.5 w-3.5" />
                              Deactivate
                            </>
                          ) : (
                            <>
                              <UserCheck className="h-3.5 w-3.5" />
                              Activate
                            </>
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {modalMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border border-neutral-200 bg-white p-6 text-black shadow-lg">
            <div className="flex items-center justify-between border-b border-neutral-200 pb-4">
              <h3 className="text-base font-semibold">
                {modalMode === 'add' ? 'Add New Employee' : 'Edit Employee Record'}
              </h3>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                aria-label="Close modal"
                className="rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-black"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {formError && (
              <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveForm} className="mt-4 space-y-4">
              <div>
                <label htmlFor="staff-emp-id" className="block text-xs font-medium text-neutral-800">
                  Employee ID *
                </label>
                <input
                  id="staff-emp-id"
                  type="text"
                  required
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  placeholder="e.g. EMP-001"
                  className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 font-mono text-sm text-black focus:border-black focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="staff-name" className="block text-xs font-medium text-neutral-800">
                  Employee Name *
                </label>
                <input
                  id="staff-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full name"
                  className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-black focus:border-black focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="staff-designation" className="block text-xs font-medium text-neutral-800">
                  Designation (Optional)
                </label>
                <input
                  id="staff-designation"
                  type="text"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  placeholder="e.g. Senior Staff Nurse"
                  className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-black focus:border-black focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="staff-joining" className="block text-xs font-medium text-neutral-800">
                    Date of Joining
                  </label>
                  <input
                    id="staff-joining"
                    type="date"
                    value={joiningDate}
                    onChange={(e) => setJoiningDate(e.target.value)}
                    className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 font-mono text-xs text-black focus:border-black focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="staff-status" className="block text-xs font-medium text-neutral-800">
                    Status
                  </label>
                  <select
                    id="staff-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as StaffStatus)}
                    className="mt-1 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-black focus:border-black focus:outline-none"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>

              {modalMode === 'edit' && (
                <p className="text-[11px] text-neutral-600">
                  Note: Updating an employee name here does not alter their name snapshot on historical duty roster records.
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="rounded-md border border-neutral-300 bg-white px-4 py-2 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-black px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : modalMode === 'add' ? 'Add Employee' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Details Modal */}
      {viewEmployee && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border border-neutral-200 bg-white p-6 text-black shadow-lg">
            <div className="flex items-center justify-between border-b border-neutral-200 pb-4">
              <h3 className="text-base font-semibold">Employee Profile</h3>
              <button
                type="button"
                onClick={() => setViewEmployee(null)}
                aria-label="Close profile"
                className="rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-black"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <dl className="mt-4 divide-y divide-neutral-200 text-sm">
              <div className="flex justify-between py-2.5">
                <dt className="text-neutral-600">Employee ID</dt>
                <dd className="font-mono font-semibold text-black">{viewEmployee.employee_id}</dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-neutral-600">Full Name</dt>
                <dd className="font-medium text-black">{viewEmployee.name}</dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-neutral-600">Designation</dt>
                <dd className="text-black">{viewEmployee.designation || '—'}</dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-neutral-600">Date of Joining</dt>
                <dd className="font-mono text-black">{viewEmployee.joining_date || '—'}</dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-neutral-600">Status</dt>
                <dd className="font-medium text-black">{viewEmployee.status}</dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-neutral-600">Created</dt>
                <dd className="font-mono text-xs text-neutral-700">
                  {new Date(viewEmployee.created_at).toLocaleDateString()}
                </dd>
              </div>
            </dl>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setViewEmployee(null)}
                className="rounded-md bg-black px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Deactivate / Reactivate Confirmation */}
      <ConfirmDialog
        open={Boolean(confirmToggle)}
        title={
          confirmToggle?.status === 'Active' ? 'Deactivate Employee?' : 'Reactivate Employee?'
        }
        description={
          confirmToggle?.status === 'Active'
            ? `Deactivating ${confirmToggle.name} (${confirmToggle.employee_id}) removes them from future active rosters while preserving all historical duty rosters, assignments, and PDF reports.`
            : `Reactivating ${confirmToggle?.name} (${confirmToggle?.employee_id}) makes them available again for current and upcoming monthly duty rosters.`
        }
        confirmLabel={confirmToggle?.status === 'Active' ? 'Deactivate' : 'Reactivate'}
        destructive={confirmToggle?.status === 'Active'}
        onConfirm={() => void handleConfirmToggleStatus()}
        onCancel={() => setConfirmToggle(null)}
      />
    </div>
  );
};
