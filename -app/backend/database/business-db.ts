import { PostgresDatabase } from './postgres-db';

export type BusinessDatabase = PostgresDatabase;

export function databaseUpgradeMessage(error: unknown) {
  if (error instanceof Error && 'code' in error && error.code === 'BIZFLOW_SCHEMA') {
    return 'The PostgreSQL schema version does not match this application. Follow docs/POSTGRESQL.md to prepare a current schema.';
  }
}

const server = globalThis as typeof globalThis & { bizflowPostgres?: PostgresDatabase };

function getPostgresDatabase() {
  const url = process.env.DATABASE_URL;
  if (!url || !/^postgres(?:ql)?:\/\//i.test(url)) {
    throw new Error('PostgreSQL requires a valid DATABASE_URL.');
  }
  if (process.env.NODE_ENV === 'production' && !databaseUrlVerifiesTls(url)) {
    throw new Error('Production PostgreSQL requires DATABASE_URL with sslmode=verify-full.');
  }
  const schema = process.env.BIZFLOW_POSTGRES_SCHEMA;
  if (!schema) throw new Error('PostgreSQL requires BIZFLOW_POSTGRES_SCHEMA.');
  return server.bizflowPostgres ??= new PostgresDatabase(url, schema);
}

export function databaseUrlVerifiesTls(url: string) {
  try {
    return new URL(url).searchParams.get('sslmode') === 'verify-full';
  } catch {
    return false;
  }
}

export function connectBusinessDatabase() {
  return getPostgresDatabase();
}

export function databaseIsReady() {
  return Boolean(connectBusinessDatabase().prepare("SELECT 1 FROM users WHERE role = 'admin' LIMIT 1").get());
}

export function transaction<T>(db: BusinessDatabase, run: () => T, mode: 'IMMEDIATE' | 'DEFERRED' = 'IMMEDIATE'): T {
  db.exec(mode === 'DEFERRED' ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
  try {
    const result = run();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* Preserve the original transaction error. */ }
    throw error;
  }
}
