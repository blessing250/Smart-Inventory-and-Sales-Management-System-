import bcrypt from 'bcryptjs';
import { afterEach, expect, test, vi } from 'vitest';
import { authorizeCredentials, type OwnerProvisioningEnvironment } from './auth-options';
import type { DataStore } from '../database/data-store';

const ownerEmail = 'owner@example.test';
const initialPassword = 'initial-owner-password';
const validCredentials = { email: ownerEmail, password: initialPassword };

function makeStore() {
  let owner: ReturnType<DataStore['getUserByEmail']>;
  const store = {
    getUserByEmail: vi.fn(() => owner),
    provisionOwner: vi.fn((name: string, email: string, password: string) => {
      owner = {
        id: 'owner-id', email, name, role: 'admin', password_hash: bcrypt.hashSync(password, 4),
      } as NonNullable<ReturnType<DataStore['getUserByEmail']>>;
      return owner.id;
    }),
  };
  return { store, setOwner: (value: ReturnType<DataStore['getUserByEmail']>) => { owner = value; } };
}

function dependencies(store: ReturnType<typeof makeStore>['store'], environment: OwnerProvisioningEnvironment = {}) {
  return { store: store as unknown as Pick<DataStore, 'getUserByEmail' | 'provisionOwner'>, environment, logger: { info: vi.fn(), error: vi.fn() } };
}

function loggedEvents(logger: ReturnType<typeof dependencies>['logger']) {
  return [...logger.info.mock.calls, ...logger.error.mock.calls]
    .map(([line]) => JSON.parse(line as string) as Record<string, unknown>);
}

afterEach(() => vi.restoreAllMocks());

test('provisions the initial owner and returns the admin identity after verification', async () => {
  const { store } = makeStore();
  const deps = dependencies(store, { BIZFLOW_OWNER_EMAIL: ownerEmail, BIZFLOW_OWNER_PASSWORD: initialPassword });

  const user = await authorizeCredentials(validCredentials, deps);

  expect(user).toMatchObject({ id: 'owner-id', email: ownerEmail, role: 'admin' });
  expect(store.provisionOwner).toHaveBeenCalledOnce();
  expect(loggedEvents(deps.logger).map(event => event.event)).toEqual([
    'auth.owner_provisioning_started', 'auth.owner_provisioning_succeeded',
  ]);
  expect(JSON.stringify(loggedEvents(deps.logger))).not.toContain(initialPassword);
});

test('reports missing owner email configuration without disclosing submitted email', async () => {
  const { store } = makeStore();
  const deps = dependencies(store);

  expect(await authorizeCredentials(validCredentials, deps)).toBeNull();
  expect(loggedEvents(deps.logger).map(event => event.event)).toContain('auth.owner_email_config_missing');
  expect(JSON.stringify(loggedEvents(deps.logger))).not.toContain(ownerEmail);
});

test('reports when submitted email does not match the configured owner', async () => {
  const { store } = makeStore();
  const deps = dependencies(store, { BIZFLOW_OWNER_EMAIL: ownerEmail, BIZFLOW_OWNER_PASSWORD: initialPassword });

  expect(await authorizeCredentials({ email: 'other@example.test', password: initialPassword }, deps)).toBeNull();
  expect(loggedEvents(deps.logger).map(event => event.event)).toContain('auth.owner_email_mismatch');
  expect(store.provisionOwner).not.toHaveBeenCalled();
});

test('reports missing and invalid-length owner password configuration', async () => {
  const { store } = makeStore();
  const missing = dependencies(store, { BIZFLOW_OWNER_EMAIL: ownerEmail });
  expect(await authorizeCredentials(validCredentials, missing)).toBeNull();
  expect(loggedEvents(missing.logger).map(event => event.event)).toContain('auth.owner_password_config_missing');

  const invalid = dependencies(store, { BIZFLOW_OWNER_EMAIL: ownerEmail, BIZFLOW_OWNER_PASSWORD: 'short' });
  expect(await authorizeCredentials(validCredentials, invalid)).toBeNull();
  expect(loggedEvents(invalid.logger).map(event => event.event)).toContain('auth.owner_password_config_invalid_length');
  expect(store.provisionOwner).not.toHaveBeenCalled();
});

test('keeps an incorrect initial password on the generic authentication-failure path', async () => {
  const { store } = makeStore();
  const deps = dependencies(store, { BIZFLOW_OWNER_EMAIL: ownerEmail, BIZFLOW_OWNER_PASSWORD: initialPassword });

  expect(await authorizeCredentials({ email: ownerEmail, password: 'wrong-owner-password' }, deps)).toBeNull();
  expect(store.provisionOwner).not.toHaveBeenCalled();
  expect(loggedEvents(deps.logger)).toEqual([]);
});

test('logs allowlisted PostgreSQL metadata when owner provisioning fails', async () => {
  const { store } = makeStore();
  const sensitive = 'pg-secret-credential';
  store.provisionOwner.mockImplementation(() => {
    throw Object.assign(new Error('database write failed'), {
      code: '23505', position: '88',
      message: `duplicate key Key (email)=(${ownerEmail}); password=${sensitive}; postgresql://user:${sensitive}@db.example.test/bizflow`,
    });
  });
  const deps = dependencies(store, { BIZFLOW_OWNER_EMAIL: ownerEmail, BIZFLOW_OWNER_PASSWORD: initialPassword });

  expect(await authorizeCredentials(validCredentials, deps)).toBeNull();
  const events = loggedEvents(deps.logger);
  const failed = events.find(event => event.event === 'auth.owner_provisioning_failed');
  expect(failed).toMatchObject({ code: '23505', position: '88', category: 'constraint_error' });
  expect(JSON.stringify(events)).not.toContain(sensitive);
  expect(JSON.stringify(events)).not.toContain(ownerEmail);
  expect(JSON.stringify(events)).not.toContain('postgresql://');
});

test('keeps database lookup failures generic to the caller while logging safe details', async () => {
  const { store } = makeStore();
  store.getUserByEmail.mockImplementation(() => {
    throw Object.assign(new Error('PostgreSQL database request failed.'), {
      code: '42P01', databaseDiagnosticMessage: 'relation "bizflow_stage.users" does not exist',
    });
  });
  const deps = dependencies(store);

  expect(await authorizeCredentials(validCredentials, deps)).toBeNull();
  expect(loggedEvents(deps.logger)).toContainEqual(expect.objectContaining({
    event: 'auth.credentials_check_failed', code: '42P01', category: 'query_error',
  }));
});
