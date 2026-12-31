import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { BUSINESS_SCHEMA_VERSION } from './schema-version';

const migration = readFileSync(resolve(process.cwd(), 'scripts/migrations/postgres/v28-to-v29-secure-account-registration.sql'), 'utf8');

test('v28 to v29 migration preserves existing account state and installs registration safeguards', () => {
  expect(BUSINESS_SCHEMA_VERSION).toBe(29);
  expect(migration).toContain('installed_version <> 28');
  expect(migration).toContain("status text NOT NULL DEFAULT 'active'");
  expect(migration).toContain("status IN ('active', 'pending', 'rejected', 'deactivated')");
  expect(migration).toContain('users_email_case_insensitive_unique');
  expect(migration).toContain('registration_rate_limits');
  expect(migration).toContain('SET version = 29');
  expect(migration).toContain('has_table_privilege');
  expect(migration).not.toMatch(/\bDROP\s|\bTRUNCATE\s|\bDELETE\s+FROM\s+"bizflow_stage"\.users/i);
});
