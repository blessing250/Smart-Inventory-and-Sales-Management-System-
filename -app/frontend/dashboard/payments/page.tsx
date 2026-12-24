'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Banknote, Smartphone } from 'lucide-react';
import { formatRwf } from '@/shared/finance/currency';
import type { Payment } from '@/shared/types/inventory';
import type { PaymentMethod } from '@/shared/validation/business-input';
import { postBusiness, readBusiness } from '@/frontend/lib/business-client';
import { useAccounts } from '@/frontend/lib/use-accounts';
import { PageHeader } from '@/frontend/components/page-header';
import { Pagination } from '@/frontend/components/pagination';
import { MetricCard } from '@/frontend/components/metric-card';
import { StatusBadge } from '@/frontend/components/status-badge';

type PaymentRow = Payment & { sale_no: string };
type OpenSale = { id: string; sale_no: string; customer_name: string | null; balance: number };
type PaymentPage = { rows: PaymentRow[]; total: number; page: number; size: number; pages: number; totals: { method: string; amount: number }[];
  total_received: number; outstanding: number; refunds: { method: string; amount: number }[] };

const field = 'mt-1 block min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 dark:border-gray-600 dark:bg-gray-900';

export default function PaymentsPage() {
  const { accounts, error: accountError } = useAccounts();
  const [method, setMethod] = useState<PaymentMethod>('Cash');
  const [account, setAccount] = useState('');
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [query, setQuery] = useState('');
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethod>('all');
  const [error, setError] = useState('');
  const [sales, setSales] = useState<OpenSale[]>([]);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [total, setTotal] = useState(0);
  const [totals, setTotals] = useState<Record<string, number>>({});
  const [totalReceived, setTotalReceived] = useState(0);
  const [outstanding, setOutstanding] = useState(0);
  const [refunds, setRefunds] = useState<Record<string, number>>({});
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    readBusiness<OpenSale[]>('/api/sales?view=open')
      .then(rows => { if (active) setSales(rows); })
      .catch(error => { if (active) setError(error instanceof Error ? error.message : 'Unable to load outstanding sales.'); });
    return () => { active = false; };
  }, [refresh]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ page: String(page), size: String(size), q: query.trim() });
        if (methodFilter !== 'all') params.set('method', methodFilter);
        const response = await fetch(`/api/payments?${params}`, { signal: controller.signal });
        const result = await response.json() as PaymentPage & { error?: string };
        if (!response.ok) throw new Error(result.error || 'Unable to load payments.');
        if (!controller.signal.aborted) {
          setPayments(result.rows);
          setTotal(result.total);
          setPage(result.page);
          setTotals(Object.fromEntries(result.totals.map(row => [row.method, row.amount])));
          setTotalReceived(result.total_received);
          setOutstanding(result.outstanding);
          setRefunds(Object.fromEntries(result.refunds.map(row => [row.method, row.amount])));
          setError('');
        }
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Unable to load payments.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 200);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [page, size, query, methodFilter, refresh]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    setSaving(true);
    setError('');
    try {
      await postBusiness('/api/payments', { ...Object.fromEntries(values), account: account || undefined,
        provider_reference: String(values.get('provider_reference') ?? '').trim() || undefined, amount: Number(values.get('amount')) });
      form.reset();
      setAccount('');
      setPage(1);
      setRefresh(value => value + 1);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to record payment.');
    } finally {
      setSaving(false);
    }
  }

  return <main className="page-content space-y-6">
    <PageHeader title="Payments" description="Record customer payments and search payment, provider, and sale references." />
    {(error || accountError) && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">{error || accountError}</p>}

    <section aria-label="Payment summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <MetricCard label="Cash received" value={formatRwf(totals.Cash ?? 0)} description={`Refunded: ${formatRwf(refunds.Cash ?? 0)} · Paid amounts excluding reversals`} icon={Banknote} tone="emerald" />
      <MetricCard label="Mobile Money received" value={formatRwf(totals['Mobile Money'] ?? 0)} description={`Refunded: ${formatRwf(refunds['Mobile Money'] ?? 0)} · Paid amounts excluding reversals`} icon={Smartphone} tone="emerald" />
      <MetricCard label="Total payments received" value={formatRwf(totalReceived)} description="Paid amounts, excluding reversals" icon={Banknote} tone="blue" />
      <MetricCard label="Outstanding customer balances" value={formatRwf(outstanding)} description="Amount still owed by customers" icon={Banknote} tone="amber" />
    </section>

    <form onSubmit={submit} className="grid gap-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:grid-cols-2 xl:grid-cols-3">
      <div className="sm:col-span-2 xl:col-span-3">
        <h2 className="text-base font-semibold">Record a customer payment</h2>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">Choose an outstanding sale and its receiving account. A provider reference is optional.</p>
      </div>
      <label className="text-sm font-medium">Outstanding sale
        <select name="sale_id" required className={field}>
          <option value="">Choose a sale</option>
          {sales.map(sale => <option key={sale.id} value={sale.id}>{sale.sale_no} · {sale.customer_name || 'Walk-in'} · {formatRwf(sale.balance)}</option>)}
        </select>
      </label>
      <label className="text-sm font-medium">Method
        <select name="method" value={method} onChange={event => { setMethod(event.target.value as PaymentMethod); setAccount(''); }} className={field}>
          {(['Cash', 'Mobile Money'] as const).map(value => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      <label className="text-sm font-medium">Receiving account
        <select value={account} onChange={event => setAccount(event.target.value)} className={field}>
          <option value="">Default account for this method</option>
          {accounts.filter(row => row.active && row.currency === 'RWF' && row.kind === method).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select>
      </label>
      <label className="text-sm font-medium">Amount (RWF)<input required name="amount" type="number" min={1} className={field} /></label>
      <label className="text-sm font-medium">Provider transaction reference (optional)<input name="provider_reference" maxLength={100} className={field} /></label>
      <div className="flex items-end">
        <button disabled={saving || !sales.length} className="min-h-11 w-full rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 dark:bg-emerald-300 dark:text-gray-950 dark:hover:bg-emerald-200">
          {saving ? 'Recording payment…' : 'Record payment'}
        </button>
      </div>
    </form>

    <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-semibold">Payment history</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">Search payment, provider, or sale numbers.</p>
        </div>
        <label className="block w-full max-w-xl text-sm font-medium">Search
          <input type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(1); }}
            className={field} placeholder="PAY-2026-00001" />
        </label>
        <label className="block w-full sm:max-w-48 text-sm font-medium">Payment method
          <select value={methodFilter} onChange={event => { setMethodFilter(event.target.value as 'all' | PaymentMethod); setPage(1); }} className={field}>
            <option value="all">All methods</option><option value="Cash">Cash</option><option value="Mobile Money">Mobile Money</option>
          </select>
        </label>
        {query && <button type="button" onClick={() => { setQuery(''); setPage(1); }} className="min-h-11 rounded-lg border border-gray-300 px-3 text-sm dark:border-gray-600">Clear</button>}
      </div>
      <div data-table-scroll role="region" aria-label="Payments table; scroll horizontally for more columns" tabIndex={0} className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-gray-50 text-gray-700 dark:bg-gray-700 dark:text-gray-100"><tr>
            {['Payment No.', 'Sale No.', 'Provider reference', 'Date', 'Method', 'Amount', 'Status'].map(heading => <th key={heading} scope="col" className="px-4 py-3 font-semibold">{heading}</th>)}
          </tr></thead>
          <tbody>{loading ? <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-500">Loading payments…</td></tr>
            : !payments.length ? <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-500">No payments match this search.</td></tr>
              : payments.map(payment => <tr key={payment.id} className="border-t border-gray-200 dark:border-gray-700">
                <td className="px-4 py-3 font-medium">{payment.payment_no}</td>
                <td className="px-4 py-3">{payment.sale_no}</td>
                <td className="px-4 py-3">{payment.provider_reference ?? '—'}</td>
                <td className="whitespace-nowrap px-4 py-3">{new Date(payment.payment_date).toLocaleDateString()}</td>
                <td className="px-4 py-3">{payment.method === 'Cash' || payment.method === 'Mobile Money'
                  ? payment.method : `Historical method: ${payment.method}`}</td>
                <td className="whitespace-nowrap px-4 py-3 font-semibold">{formatRwf(payment.amount)}</td>
                <td className="px-4 py-3"><StatusBadge tone={payment.reversed ? 'neutral' : payment.status === 'Paid' ? 'success' : payment.status === 'Failed' ? 'danger' : 'warning'}>{payment.reversed ? 'Reversed' : payment.status}</StatusBadge></td>
              </tr>)}
          </tbody>
        </table>
      </div>
      <div className="px-4 pb-4"><Pagination page={page} size={size} total={total} label="payments"
        onPageChange={setPage} onSizeChange={value => { setSize(value); setPage(1); }} /></div>
    </section>
  </main>;
}
