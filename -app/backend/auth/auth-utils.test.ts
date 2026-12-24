import { beforeEach, expect, test, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { session, user } = vi.hoisted(() => ({ session: vi.fn(), user: vi.fn() }));
vi.mock('next-auth', () => ({ getServerSession: session }));
vi.mock('./auth-options', () => ({ authOptions: {} }));
vi.mock('../database/data-store', () => ({
  BusinessError: class extends Error {},
  dataStore: { getUserById: user },
}));

import { ownerRoute } from './auth-utils';

beforeEach(() => { session.mockReset(); user.mockReset(); });

test('owner routes reject missing sessions and recheck the stored role', async () => {
  const request = new NextRequest('http://localhost/api/history');
  const handler = vi.fn((_request, actor: string) => ({ actor }));
  const route = ownerRoute(handler);
  session.mockResolvedValueOnce(null).mockResolvedValue({ user: { id: 'u', role: 'admin' } });
  expect((await route(request, undefined)).status).toBe(403);
  user.mockReturnValueOnce({ id: 'u', role: 'employee' }).mockReturnValueOnce({ id: 'u', role: 'admin' });
  expect((await route(request, undefined)).status).toBe(403);
  expect(handler).not.toHaveBeenCalled();
  expect(await (await route(request, undefined)).json()).toEqual({ actor: 'u' });
});

test('cross-origin business writes are rejected before looking up a session', async () => {
  const handler = vi.fn();
  const request = new NextRequest('http://localhost/api/finance', {
    method: 'POST', headers: { origin: 'https://different.example.test' },
  });
  expect((await ownerRoute(handler)(request, undefined)).status).toBe(403);
  expect(session).not.toHaveBeenCalled();
  expect(handler).not.toHaveBeenCalled();
});

test('PostgreSQL schema mismatches return an actionable service-unavailable response', async () => {
  session.mockResolvedValue({ user: { id: 'u' } });
  user.mockImplementation(() => { throw Object.assign(new Error('PostgreSQL database request failed.'), { code: 'BIZFLOW_SCHEMA' }); });
  const response = await ownerRoute(() => {
    throw new Error('The handler must not run when the database schema is incompatible.');
  })(new NextRequest('http://localhost/api/dashboard'), undefined);

  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({
    error: expect.stringContaining('PostgreSQL schema version does not match'),
  });
});

test('unexpected request failures log a safe error code without the error message', async () => {
  session.mockResolvedValue({ user: { id: 'u' } });
  user.mockReturnValue({ id: 'u', role: 'admin' });
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const response = await ownerRoute(() => {
    throw Object.assign(new Error('sensitive database detail'), { code: '42P01' });
  })(new NextRequest('http://localhost/api/dashboard'), undefined);

  expect(response.status).toBe(500);
  expect(log).toHaveBeenCalledWith(expect.stringContaining('"error_code":"42P01"'));
  expect(log.mock.calls[0][0]).not.toContain('sensitive database detail');
  log.mockRestore();
});
