import { NextRequest } from 'next/server';
import { beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getReconciliation: vi.fn(),
  getReconciliations: vi.fn(),
  startReconciliation: vi.fn(),
  updateReconciliation: vi.fn(),
}));

vi.mock('@/backend/auth/auth-utils', () => ({
  businessRoute: <Context>(handler: (request: NextRequest, actor: string, context: Context) => unknown) =>
    (request: NextRequest, context: Context) => handler(request, 'api-test-owner', context),
  ownerRoute: <Context>(handler: (request: NextRequest, actor: string, context: Context) => unknown) =>
    (request: NextRequest, context: Context) => handler(request, 'api-test-owner', context),
  parse: async (request: NextRequest, schema: { parse(value: unknown): unknown }) => schema.parse(await request.json()),
}));
vi.mock('@/backend/database/data-store', () => ({ dataStore: mocks }));

import { GET, POST } from './route';

beforeEach(() => vi.resetAllMocks());

test('GET returns a reconciliation or account history', async () => {
  const details = { id: 'reconciliation-1', entries: [{ id: 'entry-1' }] };
  mocks.getReconciliation.mockReturnValue(details);
  expect(await GET(new NextRequest('http://localhost/api/finance/reconciliation?id=reconciliation-1'), undefined))
    .toBe(details);
  expect(mocks.getReconciliation).toHaveBeenCalledWith('reconciliation-1');

  const history = [{ id: 'reconciliation-1', status: 'completed' }];
  mocks.getReconciliations.mockReturnValue(history);
  expect(await GET(new NextRequest('http://localhost/api/finance/reconciliation?account=bank-1'), undefined))
    .toBe(history);
  expect(mocks.getReconciliations).toHaveBeenCalledWith('bank-1');
});

test('POST dispatches validated starts and updates with the authenticated actor', async () => {
  const start = { action: 'start', account_id: 'cash-1', period_start: '2026-01-01',
    period_end: '2026-01-31', actual_balance: 12500 };
  mocks.startReconciliation.mockReturnValue({ id: 'created' });
  expect(await POST(new NextRequest('http://localhost/api/finance/reconciliation', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(start),
  }), undefined)).toEqual({ id: 'created' });
  expect(mocks.startReconciliation).toHaveBeenCalledWith(start, 'api-test-owner');

  const complete = { action: 'complete', reconciliation_id: 'reconciliation-1' };
  mocks.updateReconciliation.mockReturnValue({ id: complete.reconciliation_id, status: 'completed' });
  expect(await POST(new NextRequest('http://localhost/api/finance/reconciliation', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(complete),
  }), undefined)).toMatchObject({ status: 'completed' });
  expect(mocks.updateReconciliation).toHaveBeenCalledWith(complete, 'api-test-owner');
});

test('POST rejects an invalid reconciliation period before data-store dispatch', async () => {
  const invalid = { action: 'start', account_id: 'cash-1', period_start: '2026-02-01',
    period_end: '2026-01-31', actual_balance: 12500 };
  await expect(POST(new NextRequest('http://localhost/api/finance/reconciliation', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(invalid),
  }), undefined)).rejects.toThrow();
  expect(mocks.startReconciliation).not.toHaveBeenCalled();
});
