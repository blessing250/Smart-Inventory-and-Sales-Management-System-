import { afterEach, expect, test, vi } from 'vitest';
import { normalizeSmtpPassword, recoveryEmailTemplate, recoveryFailureCategory, recoveryFrontendOrigin } from './recovery-email';

afterEach(() => vi.unstubAllEnvs());

test('removes whitespace used to group SMTP app passwords', () => {
  expect(normalizeSmtpPassword('abcd efgh ijkl mnop')).toBe('abcdefghijklmnop');
  expect(normalizeSmtpPassword('abcdefghijklmnop')).toBe('abcdefghijklmnop');
  expect(normalizeSmtpPassword(undefined)).toBeUndefined();
});

test('recovery email has responsive HTML and a matching plain-text link', () => {
  const email = recoveryEmailTemplate('https://bizflow.example/reset-password#safe-token');
  expect(email.html).toContain('Reset My Password');
  expect(email.html).toContain('This link expires in 30 minutes.');
  expect(email.text).toContain('https://bizflow.example/reset-password#safe-token');
  expect(email.html).not.toContain('localhost');
});

test('uses the configured development frontend and rejects local production URLs', () => {
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('APP_FRONTEND_URL', 'http://localhost:3002');
  expect(recoveryFrontendOrigin()).toBe('http://localhost:3002');
  vi.stubEnv('NODE_ENV', 'production');
  expect(() => recoveryFrontendOrigin()).toThrow();
  vi.stubEnv('APP_FRONTEND_URL', 'https://bizflow.example');
  expect(recoveryFrontendOrigin()).toBe('https://bizflow.example');
});

test('reports safe SMTP failure categories only', () => {
  expect(recoveryFailureCategory({ code: 'EAUTH', message: 'secret details' })).toBe('EAUTH');
  expect(recoveryFailureCategory({ responseCode: 550 })).toBe('SMTP_550');
  expect(recoveryFailureCategory(new Error('private error'))).toBe('INTERNAL');
});
