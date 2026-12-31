import { afterEach, expect, test, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { registrationAvailability, registrationBucketKey, submitRegistration } from './registration';

const form = { name: 'Amina Niyonzima', email: 'Amina@example.test', password: 'strong-registration-pass-12' };

function request(path: string, body?: unknown) {
  return new NextRequest(`http://localhost:3000${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? {} : {
      origin: 'http://localhost:3000', 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.44',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function fakeStore() {
  return {
    hasAdministrator: vi.fn(() => false),
    registerFirstOwner: vi.fn(() => ({ id: 'admin-id', name: form.name, email: form.email.toLowerCase(), role: 'admin' as const, status: 'active' as const })),
    registerEmployee: vi.fn(() => ({ id: 'employee-id', name: form.name, email: form.email.toLowerCase(), role: 'employee' as const, status: 'pending' as const })),
    consumeRegistrationRateLimit: vi.fn(() => 0),
  };
}

const previousSecret = process.env.NEXTAUTH_SECRET;
afterEach(() => {
  vi.restoreAllMocks();
  if (previousSecret === undefined) delete process.env.NEXTAUTH_SECRET;
  else process.env.NEXTAUTH_SECRET = previousSecret;
});

test('owner availability is read-only and does not cache account state', async () => {
  const store = fakeStore();
  const response = await registrationAvailability(store);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(await response.json()).toEqual({ ownerRegistrationAvailable: true });
  store.hasAdministrator.mockReturnValue(true);
  expect(await (await registrationAvailability(store)).json()).toEqual({ ownerRegistrationAvailable: false });
});

test('first-owner registration normalizes email and never accepts caller role or status', async () => {
  process.env.NEXTAUTH_SECRET = 'a'.repeat(40);
  const store = fakeStore();
  const response = await submitRegistration(request('/api/auth/registration/owner', form), 'owner', store);
  expect(response.status).toBe(201);
  expect(store.registerFirstOwner).toHaveBeenCalledWith(form.name, form.email.toLowerCase(), form.password);

  const escalated = await submitRegistration(request('/api/auth/registration/employee', { ...form, role: 'admin', status: 'active' }), 'employee', store);
  expect(escalated.status).toBe(400);
  expect(store.registerEmployee).not.toHaveBeenCalled();
});

test('employee self-registration creates a pending account with a generic approval response', async () => {
  process.env.NEXTAUTH_SECRET = 'b'.repeat(40);
  const store = fakeStore();
  const response = await submitRegistration(request('/api/auth/registration/employee', form), 'employee', store);
  expect(response.status).toBe(201);
  expect(await response.json()).toMatchObject({ status: 'pending', message: expect.stringContaining('must approve') });
  expect(store.registerEmployee).toHaveBeenCalledWith(form.name, form.email.toLowerCase(), form.password);
});

test('owner registration closes after an administrator exists', async () => {
  process.env.NEXTAUTH_SECRET = 'c'.repeat(40);
  const store = fakeStore();
  store.hasAdministrator.mockReturnValue(true);
  const response = await submitRegistration(request('/api/auth/registration/owner', form), 'owner', store);
  expect(response.status).toBe(409);
  expect(store.registerFirstOwner).not.toHaveBeenCalled();
});

test('registration fails closed when rate limiting is unavailable and rate limits repeated attempts', async () => {
  const store = fakeStore();
  delete process.env.NEXTAUTH_SECRET;
  expect((await submitRegistration(request('/api/auth/registration/employee', form), 'employee', store)).status).toBe(503);
  process.env.NEXTAUTH_SECRET = 'd'.repeat(40);
  store.consumeRegistrationRateLimit.mockReturnValue(120);
  const response = await submitRegistration(request('/api/auth/registration/employee', form), 'employee', store);
  expect(response.status).toBe(429);
  expect(response.headers.get('retry-after')).toBe('120');
  expect(store.registerEmployee).not.toHaveBeenCalled();
});

test('rate-limit bucket keys are scoped, keyed, and do not expose the raw identifier', () => {
  const first = registrationBucketKey('e'.repeat(40), 'employee', 'email', form.email);
  expect(first).toMatch(/^[a-f0-9]{64}$/);
  expect(first).not.toContain(form.email);
  expect(first).not.toBe(registrationBucketKey('e'.repeat(40), 'owner', 'email', form.email));
});
