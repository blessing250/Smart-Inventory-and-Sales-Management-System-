'use client';

import { PageHeader } from '@/frontend/components/page-header';

import { useEffect, useState, type FormEvent } from 'react';
import { businessDate } from '@/shared/business-date';
import { fixedInput, formatNative } from '@/shared/finance/native-display';
import type { Currency } from '@/shared/finance/settlement-money';
import type { ReconciliationCommand } from '@/shared/validation/reconciliation-input';
import { postBusiness, readBusiness } from '@/frontend/lib/business-client';

type Account = { id: string; name: string; kind: string; currency: Currency; balance: number; active: number };
type Entry = {
  id: string; entry_type: 'system' | 'statement'; recorded_at: string; reference: string;
  description: string; signed_amount: number; status: 'unmatched' | 'matched' | 'missing';
  matched_entry_id: string | null; notes: string;
};
type Reconciliation = {
  id: string; account_id: string; account_name: string; currency: Currency;
  period_start: string; period_end: string; opening_balance: number; system_balance: number;
  actual_balance: number; difference: number; status: 'open' | 'completed' | 'adjusted';
  actor_name: string; completed_by_name: string | null; created_at: string; completed_at: string | null;
  adjustment_id: string | null; adjustment_direction: 'inflow' | 'outflow' | null;
  adjustment_amount_minor: number | null; adjustment_amount_rwf: number | null;
  adjustment_rate_micros: number | null; adjustment_reason: string | null;
  adjustment_actor_id: string | null; adjustment_recorded_at: string | null; entries: Entry[];
};
type ReconciliationSummary = Omit<Reconciliation, 'entries'>;

const input = 'w-full rounded border p-2 dark:bg-gray-800';
const today = businessDate(new Date());
const datePlaces = (currency: Currency) => currency === 'RWF' ? 0 : 2;
const statusLabel = (status: Reconciliation['status']) => ({
  open: 'In progress', completed: 'Completed', adjusted: 'Adjusted',
}[status]);

export default function ReconciliationPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountId, setAccountId] = useState('');
  const [reconciliations, setReconciliations] = useState<ReconciliationSummary[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [selectedRecord, setSelectedRecord] = useState<Reconciliation>();
  const [periodStart, setPeriodStart] = useState(`${today.slice(0, 7)}-01`);
  const [periodEnd, setPeriodEnd] = useState(today);
  const [actualBalance, setActualBalance] = useState('');
  const [statementDate, setStatementDate] = useState(today);
  const [statementDirection, setStatementDirection] = useState<'inflow' | 'outflow'>('outflow');
  const [matchingStatementId, setMatchingStatementId] = useState('');
  const [adjustmentReason, setAdjustmentReason] = useState('');
  const [adjustmentRate, setAdjustmentRate] = useState('');
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const account = accounts.find(row => row.id === accountId);
  const selected = selectedRecord?.id === selectedId && selectedRecord.account_id === accountId ? selectedRecord : undefined;
  const entries = selected?.entries ?? [];
  const systemEntries = entries.filter(row => row.entry_type === 'system');
  const statementEntries = entries.filter(row => row.entry_type === 'statement');
  const places = datePlaces(account?.currency ?? 'RWF');

  useEffect(() => {
    readBusiness<{ accounts: Account[] }>('/api/finance?view=balances')
      .then(result => {
        setAccounts(result.accounts);
        setAccountId(current => current || result.accounts[0]?.id || '');
      })
      .catch(error => setMessage(error instanceof Error ? error.message : 'Unable to load accounts.'));
  }, []);

  useEffect(() => {
    if (!accountId) return;
    let active = true;
    readBusiness<ReconciliationSummary[]>(`/api/finance/reconciliation?account=${encodeURIComponent(accountId)}`)
      .then(rows => {
        if (!active) return;
        setReconciliations(rows);
        if (!rows.some(row => row.id === selectedId)) {
          setSelectedId(rows[0]?.id || '');
          setStatementDate(rows[0]?.period_end || today);
        }
      })
      .catch(error => {
        if (active) setMessage(error instanceof Error ? error.message : 'Unable to load reconciliation history.');
      });
    return () => { active = false; };
  }, [accountId, refreshVersion, selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    readBusiness<Reconciliation>(`/api/finance/reconciliation?id=${encodeURIComponent(selectedId)}`)
      .then(row => { if (active) setSelectedRecord(row); })
      .catch(error => {
        if (active) setMessage(error instanceof Error ? error.message : 'Unable to load reconciliation details.');
      });
    return () => { active = false; };
  }, [selectedId, refreshVersion]);

  async function submit(payload: ReconciliationCommand, success: string) {
    setSaving(true);
    setMessage('');
    try {
      await postBusiness('/api/finance/reconciliation', payload);
      setMatchingStatementId('');
      setAdjustmentReason('');
      setAdjustmentRate('');
      setRefreshVersion(version => version + 1);
      setMessage(success);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to save reconciliation.');
    } finally {
      setSaving(false);
    }
  }

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!account) return;
    try {
      const balance = fixedInput(actualBalance, places);
      if (balance === undefined) throw new Error('Enter the actual balance.');
      if (!window.confirm('Save a reconciliation snapshot? This will not change account transactions or balances.')) return;
      setActualBalance('');
      setSelectedId('');
      setStatementDate(periodEnd);
      await submit({ action: 'start', account_id: account.id, period_start: periodStart, period_end: periodEnd,
        actual_balance: balance }, 'Reconciliation snapshot created.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Enter a valid actual balance.');
    }
  }

  async function addStatement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !account) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    try {
      const amount = fixedInput(values.get('amount'), places);
      if (amount === undefined) throw new Error('Enter a statement amount.');
      await submit({
        action: 'statement',
        reconciliation_id: selected.id, date: statementDate,
        reference: String(values.get('reference') ?? ''), description: String(values.get('description') ?? ''),
        direction: statementDirection, amount_minor: amount,
      }, 'Statement transaction added.');
      form.reset();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Enter a valid statement transaction.');
    }
  }

  async function markMissing(entry: Entry) {
    const reason = window.prompt('Explain why this recorded transaction is missing from the statement.');
    if (!reason?.trim() || !selected) return;
    await submit({ action: 'missing', reconciliation_id: selected.id, system_entry_id: entry.id, reason }, 'Transaction marked missing.');
  }

  async function complete() {
    if (!selected) return;
    const unmatched = statementEntries.filter(row => row.status === 'unmatched').length;
    const detail = unmatched ? ` ${unmatched} statement transaction(s) will remain unmatched.` : '';
    if (!window.confirm(`Complete this reconciliation with its recorded difference?${detail} No account adjustment will be posted.`)) return;
    await submit({ action: 'complete', reconciliation_id: selected.id }, 'Reconciliation completed.');
  }

  async function postAdjustment() {
    if (!selected || !account || !adjustmentReason.trim()) {
      setMessage('Enter the explanation for the approved adjustment.');
      return;
    }
    try {
      const rate = account.currency === 'RWF' ? undefined : fixedInput(adjustmentRate, 6);
      if (account.currency !== 'RWF' && rate === undefined) throw new Error('Enter the approved RWF conversion rate.');
      const direction = selected.difference > 0 ? 'inflow' : 'outflow';
      const amount = Math.abs(selected.difference);
      if (!window.confirm(`Post an explicit ${direction} adjustment of ${formatNative(amount, account.currency)}? The reconciliation difference is preserved in history.`)) return;
      await submit({ action: 'adjust', reconciliation_id: selected.id, reason: adjustmentReason.trim(), rate_micros: rate },
        'Audited account adjustment posted.');
      setAccounts(await readBusiness<{ accounts: Account[] }>('/api/finance?view=balances').then(result => result.accounts));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to post the adjustment.');
    }
  }

  const box = 'rounded-lg bg-white p-4 shadow dark:bg-gray-800';
  return (
    <main className="page-content space-y-5">
      <PageHeader title="Account reconciliation" description="Compare cash counts or statements with the ledger. Differences never become income or expenses automatically." />
      {message && <p role="status" className="rounded border border-blue-200 bg-blue-50 p-3 text-blue-900 dark:bg-blue-950 dark:text-blue-100">{message}</p>}
      <section className={box}>
        <label className="block max-w-xl font-medium">Financial account
          <select className={input} value={accountId} onChange={event => setAccountId(event.target.value)}>
            {accounts.map(row => <option key={row.id} value={row.id}>{row.name} · {row.kind} · {row.currency}</option>)}
          </select>
        </label>
        {!accounts.length && <p className="mt-3 text-sm">Create a financial account before starting a reconciliation.</p>}
      </section>
      {account && <form onSubmit={event => void start(event)} className={`${box} grid gap-3 sm:grid-cols-2`}>
        <h2 className="text-lg font-semibold sm:col-span-2">Start a reconciliation</h2>
        <label>Period starts<input required type="date" value={periodStart} onChange={event => setPeriodStart(event.target.value)} className={input} /></label>
        <label>Period ends<input required type="date" value={periodEnd} onChange={event => setPeriodEnd(event.target.value)} className={input} /></label>
        <label>Actual balance ({account.currency})<input required inputMode="decimal" value={actualBalance}
          onChange={event => setActualBalance(event.target.value)} className={input} /></label>
        <div className="flex items-end">
          <button disabled={saving} className="w-full rounded bg-blue-700 p-2 text-white disabled:opacity-50">Save snapshot</button>
        </div>
      </form>}
      <section data-table-scroll role="region" aria-label="Reconciliation history table; scroll horizontally for more columns" tabIndex={0} className={`${box} overflow-x-auto`}>
        <h2 className="mb-3 text-lg font-semibold">Reconciliation history</h2>
        {!reconciliations.length ? <p className="text-sm text-gray-600">No reconciliation history for this account yet.</p> :
          <table className="w-full min-w-175 text-left text-sm">
            <thead><tr><th className="p-2">Period</th><th className="p-2">System balance</th><th className="p-2">Actual</th><th className="p-2">Difference</th><th className="p-2">Status</th><th className="p-2">Prepared by</th><th className="p-2">View</th></tr></thead>
            <tbody>{reconciliations.map(row => <tr key={row.id} className="border-t dark:border-gray-700">
              <td className="p-2">{row.period_start} – {row.period_end}</td>
              <td className="p-2">{formatNative(row.system_balance, row.currency)}</td>
              <td className="p-2">{formatNative(row.actual_balance, row.currency)}</td>
              <td className="p-2">{formatNative(row.difference, row.currency)}</td>
              <td className="p-2">{statusLabel(row.status)}</td><td className="p-2">{row.actor_name}</td>
              <td className="p-2"><button type="button" className="text-blue-700 underline dark:text-blue-300" onClick={() => {
                setSelectedId(row.id);
                setStatementDate(row.period_end);
              }}>Open</button></td>
            </tr>)}</tbody>
          </table>}
      </section>
      {selected && account && <section className={`${box} space-y-4`}>
        <div>
          <h2 className="text-xl font-semibold">{selected.account_name}: {selected.period_start} – {selected.period_end}</h2>
          <p className="text-sm text-gray-600 dark:text-gray-300">
            {statusLabel(selected.status)} · Prepared by {selected.actor_name}
            {selected.completed_by_name && ` · Completed by ${selected.completed_by_name}`}
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[['Opening balance', selected.opening_balance], ['System balance', selected.system_balance],
            ['Actual balance', selected.actual_balance], ['Difference (actual − system)', selected.difference]].map(([label, amount]) =>
            <div key={String(label)} className="rounded border p-3 dark:border-gray-700">
              <p className="text-sm text-gray-600 dark:text-gray-300">{label}</p>
              <p className="mt-1 font-semibold">{formatNative(Number(amount), selected.currency)}</p>
            </div>)}
        </div>
        {selected.status === 'open' && <form onSubmit={event => void addStatement(event)} className="grid gap-3 rounded border p-3 dark:border-gray-700 sm:grid-cols-2 xl:grid-cols-6">
          <h3 className="font-semibold sm:col-span-2 xl:col-span-6">Add a provider statement or cash-count transaction</h3>
          <label>Date<input required type="date" min={selected.period_start} max={selected.period_end} value={statementDate}
            onChange={event => setStatementDate(event.target.value)} className={input} /></label>
          <label>Reference<input required name="reference" maxLength={100} className={input} /></label>
          <label>Description<input required name="description" maxLength={300} className={input} /></label>
          <label>Direction<select className={input} value={statementDirection}
            onChange={event => setStatementDirection(event.target.value as 'inflow' | 'outflow')}>
            <option value="inflow">Money in</option><option value="outflow">Money out</option>
          </select></label>
          <label>Amount ({account.currency})<input required name="amount" inputMode="decimal" className={input} /></label>
          <div className="flex items-end"><button disabled={saving} className="w-full rounded bg-blue-700 p-2 text-white disabled:opacity-50">Add transaction</button></div>
        </form>}
        <div data-table-scroll role="region" aria-label="System transaction table; scroll horizontally for more columns" tabIndex={0} className="overflow-x-auto">
          <h3 className="mb-2 font-semibold">System transactions in the period</h3>
          {!systemEntries.length ? <p className="text-sm text-gray-600">No ledger transactions were recorded in this period.</p> :
            <table className="w-full min-w-190 text-left text-sm">
              <thead><tr><th className="p-2">Date</th><th className="p-2">Reference</th><th className="p-2">Description</th><th className="p-2">Amount</th><th className="p-2">Status / action</th></tr></thead>
              <tbody>{systemEntries.map(entry => {
                const candidates = statementEntries.filter(row => row.status === 'unmatched' && row.signed_amount === entry.signed_amount);
                return <tr key={entry.id} className="border-t dark:border-gray-700">
                  <td className="p-2">{businessDate(entry.recorded_at)}</td><td className="p-2">{entry.reference}</td>
                  <td className="p-2">{entry.description}{entry.notes && <p className="text-xs text-gray-500">{entry.notes}</p>}</td>
                  <td className="p-2">{formatNative(entry.signed_amount, selected.currency)}</td>
                  <td className="p-2">
                    {entry.status === 'unmatched' ? <div className="flex flex-wrap gap-2">
                      <select aria-label={`Statement match for ${entry.reference}`} className={input} value={matchingStatementId}
                        onChange={event => setMatchingStatementId(event.target.value)}>
                        <option value="">Choose matching line</option>{candidates.map(row =>
                          <option key={row.id} value={row.id}>{businessDate(row.recorded_at)} · {row.reference}</option>)}
                      </select>
                      <button type="button" disabled={saving || !candidates.some(row => row.id === matchingStatementId)}
                        className="underline disabled:opacity-50" onClick={() => void submit({
                          action: 'match', reconciliation_id: selected.id, system_entry_id: entry.id, statement_entry_id: matchingStatementId,
                        }, 'Transactions matched.')}>Match</button>
                      <button type="button" disabled={saving} className="underline" onClick={() => void markMissing(entry)}>Mark missing</button>
                    </div> : entry.status === 'missing' ? <span>Missing from statement</span> : <span>Matched</span>}
                  </td>
                </tr>;
              })}</tbody>
            </table>}
        </div>
        <div data-table-scroll role="region" aria-label="Statement transactions table; scroll horizontally for more columns" tabIndex={0} className="overflow-x-auto">
          <h3 className="mb-2 font-semibold">Statement transactions</h3>
          {!statementEntries.length ? <p className="text-sm text-gray-600">No statement lines added.</p> :
            <table className="w-full min-w-150 text-left text-sm">
              <thead><tr><th className="p-2">Date</th><th className="p-2">Reference</th><th className="p-2">Description</th><th className="p-2">Amount</th><th className="p-2">Status</th></tr></thead>
              <tbody>{statementEntries.map(entry => <tr key={entry.id} className="border-t dark:border-gray-700">
                <td className="p-2">{businessDate(entry.recorded_at)}</td><td className="p-2">{entry.reference}</td>
                <td className="p-2">{entry.description}</td><td className="p-2">{formatNative(entry.signed_amount, selected.currency)}</td>
                <td className="p-2">{entry.status === 'matched' ? `Matched to ${systemEntries.find(row => row.id === entry.matched_entry_id)?.reference ?? 'system transaction'}` : 'Unmatched'}</td>
              </tr>)}</tbody>
            </table>}
        </div>
        {selected.status === 'open' && <button type="button" disabled={saving || systemEntries.some(row => row.status === 'unmatched')}
          className="rounded bg-blue-700 px-4 py-2 text-white disabled:opacity-50" onClick={() => void complete()}>
          Complete reconciliation
        </button>}
        {selected.adjustment_id ? <div className="rounded border border-amber-300 bg-amber-50 p-3 text-sm dark:bg-amber-950">
          Adjustment: {selected.adjustment_direction} {formatNative(selected.adjustment_amount_minor ?? 0, selected.currency)}
          {' · '}{selected.adjustment_reason}{' · '}{selected.adjustment_recorded_at && businessDate(selected.adjustment_recorded_at)}
        </div> : selected.status === 'completed' && selected.difference !== 0 ? <div className="grid gap-3 rounded border border-amber-300 p-3 sm:grid-cols-2">
          <h3 className="font-semibold sm:col-span-2">Optional approved adjustment</h3>
          <p className="text-sm sm:col-span-2">This posts a separate account correction only. It does not change sales, expenses, or the saved reconciliation difference.</p>
          {account.currency !== 'RWF' && <label>Approved RWF rate per {account.currency}<input inputMode="decimal" value={adjustmentRate}
            onChange={event => setAdjustmentRate(event.target.value)} className={input} /></label>}
          <label>Reason for adjustment<input value={adjustmentReason} onChange={event => setAdjustmentReason(event.target.value)}
            maxLength={500} className={input} /></label>
          <div className="flex items-end"><button type="button" disabled={saving || !adjustmentReason.trim()}
            className="w-full rounded bg-amber-700 p-2 text-white disabled:opacity-50" onClick={() => void postAdjustment()}>
            Post approved adjustment
          </button></div>
        </div> : null}
      </section>}
    </main>
  );
}
