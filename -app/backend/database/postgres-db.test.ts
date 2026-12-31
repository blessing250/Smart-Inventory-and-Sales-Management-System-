import { expect, test } from 'vitest';
import { postgresErrorFromWorkerPayload } from './postgres-db';

test('reconstructs only allowlisted worker metadata on a generic Error', () => {
  const error = postgresErrorFromWorkerPayload({
    code: '23505', position: '47', category: 'constraint_error',
  });

  expect(error).toBeInstanceOf(Error);
  expect(error.message).toBe('PostgreSQL database request failed.');
  expect(error).toMatchObject({ code: '23505', position: '47', diagnosticCategory: 'constraint_error' });
});

test('preserves the internal schema mismatch marker for existing upgrade handling', () => {
  const error = postgresErrorFromWorkerPayload({ code: 'BIZFLOW_SCHEMA', category: 'schema_mismatch' });

  expect(error).toMatchObject({ code: 'BIZFLOW_SCHEMA', diagnosticCategory: 'schema_mismatch' });
  expect(error.message).toBe('PostgreSQL database request failed.');
});
