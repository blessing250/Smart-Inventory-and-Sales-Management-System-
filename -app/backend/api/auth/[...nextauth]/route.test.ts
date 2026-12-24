import { NextRequest } from 'next/server';
import { afterEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ handler: vi.fn() }));

vi.mock('next-auth', () => ({ default: () => mocks.handler }));

import { GET } from './route';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test('logs only the safe configuration category and preserves the generic public 503', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('NEXTAUTH_URL', 'https://bizflow.example.test');
  vi.stubEnv('NEXTAUTH_SECRET', 'short-secret-value');
  const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

  const response = await GET(new NextRequest('https://bizflow.example.test/api/auth/error'), {
    params: Promise.resolve({ nextauth: ['error'] }),
  });

  expect(response.status).toBe(503);
  await expect(response.json()).resolves.toEqual({ error: 'Sign-in is temporarily unavailable.' });
  expect(errorLog).toHaveBeenCalledOnce();
  const event = JSON.parse(String(errorLog.mock.calls[0][0])) as Record<string, unknown>;
  expect(event).toMatchObject({ event: 'auth.configuration_invalid', category: 'nextauth_secret_too_short' });
  expect(JSON.stringify(event)).not.toContain('short-secret-value');
  expect(mocks.handler).not.toHaveBeenCalled();
});
