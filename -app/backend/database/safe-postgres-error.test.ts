import { expect, test } from 'vitest';
import { safePostgresErrorDetails } from './safe-postgres-error.mjs';

function diagnosticFor(error: Record<string, unknown>) {
  return JSON.stringify(safePostgresErrorDetails(error));
}

test('drops failing-row values including a simulated bcrypt password hash', () => {
  const passwordHash = '$2b$12$simulated-password-hash-value';
  const diagnostic = diagnosticFor({
    code: '23514',
    detail: `Failing row contains (owner@example.test, ${passwordHash}).`,
    message: `check constraint failed; Failing row contains (${passwordHash})`,
  });

  expect(diagnostic).toBe('{"code":"23514","category":"constraint_error"}');
  expect(diagnostic).not.toContain(passwordHash);
  expect(diagnostic).not.toContain('owner@example.test');
});

test('drops PostgreSQL error details containing a database password', () => {
  const databasePassword = 'db-password-never-log-this';
  const diagnostic = diagnosticFor({
    code: '28P01',
    message: 'password authentication failed',
    detail: `Connection password was ${databasePassword}`,
    hint: databasePassword,
  });

  expect(diagnostic).toBe('{"code":"28P01","category":"authentication_error"}');
  expect(diagnostic).not.toContain(databasePassword);
});

test('drops error text containing a connection string', () => {
  const connectionString = 'postgresql://user:credential@db.example.test/bizflow';
  const diagnostic = diagnosticFor({ code: '08006', message: `Connection failed for ${connectionString}` });

  expect(diagnostic).toBe('{"code":"08006","category":"connection_error"}');
  expect(diagnostic).not.toContain(connectionString);
});

test('drops SQL parameter values and all PostgreSQL detail fields', () => {
  const parameterValue = 'submitted-owner-secret-value';
  const diagnostic = diagnosticFor({
    code: '22P02',
    position: '104',
    message: `invalid input syntax for type text: ${parameterValue}`,
    detail: parameterValue,
    hint: parameterValue,
    where: parameterValue,
    schema: parameterValue,
    table: parameterValue,
    column: parameterValue,
    constraint: parameterValue,
  });

  expect(diagnostic).toBe('{"code":"22P02","position":"104","category":"data_error"}');
  expect(diagnostic).not.toContain(parameterValue);
});

test('drops unlabelled secret values in arbitrary PostgreSQL error text', () => {
  const secret = 'unlabelled-secret-that-must-not-leak';
  const diagnostic = diagnosticFor({
    code: 'P0001',
    message: `arbitrary server text says ${secret}`,
  });

  expect(diagnostic).toBe('{"code":"P0001","category":"postgres_error"}');
  expect(diagnostic).not.toContain(secret);
});

test('returns only bounded allowlisted metadata for malformed errors', () => {
  expect(safePostgresErrorDetails(undefined)).toEqual({ category: 'database_error' });
  expect(safePostgresErrorDetails({ code: 'code-with-secret', position: '99999999999999' }))
    .toEqual({ category: 'database_error' });
  expect(safePostgresErrorDetails({ code: '42601', position: '23' }))
    .toEqual({ code: '42601', position: '23', category: 'query_error' });
});

test('preserves the controlled internal schema mismatch marker', () => {
  expect(safePostgresErrorDetails({ code: 'BIZFLOW_SCHEMA' }))
    .toEqual({ code: 'BIZFLOW_SCHEMA', category: 'schema_mismatch' });
});
