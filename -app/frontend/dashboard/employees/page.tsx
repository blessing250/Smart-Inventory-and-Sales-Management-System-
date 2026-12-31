'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, CircleX, RefreshCw, ShieldCheck, UserRound, UserX } from 'lucide-react';
import { PageHeader } from '@/frontend/components/page-header';

type Employee = {
  id: string; name: string; email: string; role: 'employee';
  status: 'active' | 'pending' | 'rejected' | 'deactivated';
  approved_by: string | null; approved_at: string | null;
  status_changed_by: string | null; status_changed_at: string | null; created_at: string;
};

const statusLabel: Record<Employee['status'], string> = {
  active: 'Active', pending: 'Pending approval', rejected: 'Rejected', deactivated: 'Deactivated',
};

export default function EmployeesPage() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/admin/employees', { cache: 'no-store' });
      if (!response.ok) throw new Error('Employee accounts could not be loaded.');
      const result = await response.json() as { employees: Employee[] };
      setEmployees(result.employees);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Employee accounts could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const response = await fetch('/api/admin/employees', { cache: 'no-store' });
        if (!response.ok) throw new Error('Employee accounts could not be loaded.');
        const result = await response.json() as { employees: Employee[] };
        if (active) {
          setEmployees(result.employees);
          setError('');
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Employee accounts could not be loaded.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  const changeStatus = async (employee: Employee, action: 'approve' | 'reject' | 'deactivate' | 'reactivate') => {
    if ((action === 'reject' || action === 'deactivate') &&
        !window.confirm(`${action === 'reject' ? 'Reject registration for' : 'Deactivate'} ${employee.name}?`)) return;
    const key = `${employee.id}:${action}`;
    setSaving(key);
    setError('');
    setNotice('');
    try {
      const response = await fetch(`/api/admin/employees/${encodeURIComponent(employee.id)}/${action}`, { method: 'POST' });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? 'Employee status could not be changed.');
      setNotice(`Employee account ${action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : action === 'deactivate' ? 'deactivated' : 'reactivated'}.`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Employee status could not be changed.');
    } finally {
      setSaving('');
    }
  };

  const sections: { status: Employee['status']; title: string; description: string }[] = [
    { status: 'pending', title: 'Pending approval', description: 'Review new employee registrations.' },
    { status: 'active', title: 'Active employees', description: 'Approved employees with operational access.' },
    { status: 'deactivated', title: 'Deactivated employees', description: 'These accounts cannot sign in until reactivated.' },
    { status: 'rejected', title: 'Rejected registrations', description: 'Rejected employee requests remain recorded for audit.' },
  ];

  return <main className="page-content">
    <PageHeader title="Employee management" description="Review employee registrations and control their operational access." />
    {notice && <p role="status" className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950">{notice}</p>}
    {error && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">{error}</p>}
    {loading ? <p role="status" className="rounded-xl border border-stone-200 bg-white p-5 text-sm text-stone-600">Loading employee accounts…</p>
      : <div className="space-y-6">
        {sections.map(section => {
          const rows = employees.filter(employee => employee.status === section.status);
          return <section key={section.status} className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-5">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div><h2 className="text-lg font-semibold text-stone-950 dark:text-white">{section.title}</h2>
                <p className="mt-1 text-sm text-stone-600 dark:text-gray-300">{section.description}</p></div>
              <button type="button" onClick={() => void load()} aria-label="Refresh employee accounts" className="flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-stone-300 hover:bg-stone-50 dark:border-gray-600 dark:hover:bg-gray-700"><RefreshCw size={17} /></button>
            </div>
            {rows.length === 0 ? <p className="rounded-lg bg-stone-50 p-4 text-sm text-stone-600 dark:bg-gray-900 dark:text-gray-300">No accounts in this section.</p>
              : <ul className="divide-y divide-stone-200 dark:divide-gray-700">
                {rows.map(employee => <li key={employee.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"><UserRound size={19} /></span>
                    <div className="min-w-0"><p className="truncate font-semibold text-stone-950 dark:text-white">{employee.name}</p>
                      <p className="break-all text-sm text-stone-600 dark:text-gray-300">{employee.email}</p>
                      <p className="mt-1 text-xs text-stone-500">{statusLabel[employee.status]} · Registered {new Date(employee.created_at).toLocaleDateString()}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {employee.status === 'pending' && <>
                      <button type="button" disabled={saving !== ''} onClick={() => void changeStatus(employee, 'approve')} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-emerald-800 px-3 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"><Check size={16} /> Approve</button>
                      <button type="button" disabled={saving !== ''} onClick={() => void changeStatus(employee, 'reject')} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-red-300 px-3 text-sm font-semibold text-red-800 hover:bg-red-50 disabled:opacity-50"><CircleX size={16} /> Reject</button>
                    </>}
                    {employee.status === 'active' && <button type="button" disabled={saving !== ''} onClick={() => void changeStatus(employee, 'deactivate')} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-amber-300 px-3 text-sm font-semibold text-amber-900 hover:bg-amber-50 disabled:opacity-50"><UserX size={16} /> Deactivate</button>}
                    {employee.status === 'deactivated' && <button type="button" disabled={saving !== ''} onClick={() => void changeStatus(employee, 'reactivate')} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-emerald-800 px-3 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"><ShieldCheck size={16} /> Reactivate</button>}
                  </div>
                </li>)}
              </ul>}
          </section>;
        })}
      </div>}
  </main>;
}
