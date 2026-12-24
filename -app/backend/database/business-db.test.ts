import { afterEach, expect, test, vi } from 'vitest';
import { databaseUrlVerifiesTls } from './business-db';

afterEach(() => vi.unstubAllEnvs());

test('requires a verified TLS mode for production PostgreSQL connection strings', () => {
  vi.stubEnv('NODE_ENV', 'production');
  expect(databaseUrlVerifiesTls('postgresql://app:pass@db.example.test/app?sslmode=verify-full')).toBe(true);
  expect(databaseUrlVerifiesTls('postgresql://app:pass@db.example.test/app?sslmode=require')).toBe(false);
  expect(databaseUrlVerifiesTls('postgresql://app:pass@db.example.test/app')).toBe(false);
  expect(databaseUrlVerifiesTls('not-a-database-url')).toBe(false);
});
