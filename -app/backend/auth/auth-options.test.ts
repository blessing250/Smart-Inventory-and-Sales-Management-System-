import bcrypt from 'bcryptjs';
import { afterEach, expect, test, vi } from 'vitest';
import { authorizeCredentials } from './auth-options';
import { DataStore } from '../database/data-store';
import type { BusinessDatabase } from '../database/business-db';
import { postgresErrorFromWorkerPayload } from '../database/postgres-db';
import { safePostgresErrorDetails } from '../database/safe-postgres-error.mjs';
import type { User } from '../../shared/types/inventory';

const ownerEmail = 'owner@example.test';
const password = 'testing-password-12';

function activeUser(role: User['role'] = 'admin', status: User['status'] = 'active'): User {
  return {
    id: `${role}-id`, name: role === 'admin' ? 'Owner' : 'Employee', email: ownerEmail,
    password_hash: bcrypt.hashSync(password, 4), role, status, approved_by: null, approved_at: null,
    status_changed_by: null, status_changed_at: null, security_version: 0, created_at: '2026-12-31T00:00:00.000Z',
  };
}

function dependencies(user?: User) {
  const logger = { info: vi.fn(), error: vi.fn() };
  return {
    dependencies: {
      store: { getUserByEmail: vi.fn(() => user) },
      logger,
    },
    logger,
  };
}

function events(logger: ReturnType<typeof dependencies>['logger']) {
  return [...logger.info.mock.calls, ...logger.error.mock.calls]
    .map(([line]) => JSON.parse(line as string) as Record<string, unknown>);
}

afterEach(() => vi.restoreAllMocks());

test('authenticates an active administrator with bcrypt verification', async () => {
  const setup = dependencies(activeUser());
  const user = await authorizeCredentials({ email: ownerEmail, password }, setup.dependencies);

  expect(user).toMatchObject({ id: 'admin-id', email: ownerEmail, role: 'admin' });
  expect(events(setup.logger)).toEqual([]);
});

test('authenticates an approved active employee with bcrypt verification', async () => {
  const setup = dependencies(activeUser('employee'));
  const user = await authorizeCredentials({ email: ownerEmail, password }, setup.dependencies);

  expect(user).toMatchObject({ id: 'employee-id', email: ownerEmail, role: 'employee' });
});

test.each(['pending', 'rejected', 'deactivated'] as const)('%s accounts cannot sign in', async status => {
  const setup = dependencies(activeUser('employee', status));
  expect(await authorizeCredentials({ email: ownerEmail, password }, setup.dependencies)).toBeNull();
});

test('keeps a missing account on the generic credential-failure path without owner password configuration', async () => {
  const setup = dependencies();
  expect(await authorizeCredentials({ email: ownerEmail, password }, setup.dependencies)).toBeNull();
  expect(events(setup.logger)).toEqual([]);
});

test('keeps database failures generic to the caller while logging allowlisted PostgreSQL metadata', async () => {
  const setup = dependencies();
  setup.dependencies.store.getUserByEmail.mockImplementation(() => {
    throw Object.assign(new Error('PostgreSQL database request failed.'), {
      code: '42P01', position: '71', detail: 'sensitive database details',
    });
  });

  expect(await authorizeCredentials({ email: ownerEmail, password }, setup.dependencies)).toBeNull();
  expect(events(setup.logger)).toContainEqual(expect.objectContaining({
    event: 'auth.credentials_check_failed', code: '42P01', position: '71', category: 'query_error',
  }));
  expect(JSON.stringify(events(setup.logger))).not.toContain('sensitive database details');
  expect(JSON.stringify(events(setup.logger))).not.toContain(ownerEmail);
  expect(JSON.stringify(events(setup.logger))).not.toContain(password);
});

test('preserves worker SQLSTATE and position through PostgresDatabase and DataStore into auth logs', async () => {
  const workerError = Object.assign(new Error('server detail must not be forwarded'), {
    code: '23505', position: '91', detail: 'Failing row contains ($2b$12$simulated-password-hash)',
  });
  const workerPayload = safePostgresErrorDetails(workerError);
  const reconstructedError = postgresErrorFromWorkerPayload(workerPayload);
  const database = { prepare: () => ({ get: () => { throw reconstructedError; } }) } as unknown as BusinessDatabase;
  const store = new DataStore(() => database);
  const setup = dependencies();
  const storeDependencies = { store, logger: setup.logger };

  expect(await authorizeCredentials({ email: ownerEmail, password }, storeDependencies)).toBeNull();
  expect(events(setup.logger)).toContainEqual(expect.objectContaining({
    event: 'auth.credentials_check_failed', code: '23505', position: '91', category: 'constraint_error',
  }));
  const output = JSON.stringify(events(setup.logger));
  expect(output).not.toContain('server detail must not be forwarded');
  expect(output).not.toContain('$2b$12$simulated-password-hash');
  expect(output).not.toContain(ownerEmail);
  expect(output).not.toContain(password);
});
