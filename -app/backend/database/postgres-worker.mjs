import { workerData } from 'node:worker_threads';
import { Client, types } from 'pg';
import { safePostgresErrorDetails } from './safe-postgres-error.mjs';

const { port, connectionString, schema, version } = workerData;
const exactInteger = value => {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || BigInt(parsed) !== BigInt(value)) {
    throw new Error('Database integer is outside the supported range.');
  }
  return parsed;
};
types.setTypeParser(20, exactInteger);
types.setTypeParser(1700, exactInteger);
const clientOptions = {
  connectionString,
  connectionTimeoutMillis: 5000,
  statement_timeout: 10000,
  lock_timeout: 5000,
  idle_in_transaction_session_timeout: 15000,
};
let client;
let connectingClient;
let connection;
let connectionError;

function discardConnection() {
  const failed = client ?? connectingClient;
  client = undefined;
  connectingClient = undefined;
  connection = undefined;
  connectionError = undefined;
  if (failed) void failed.end().catch(() => {});
}

async function openConnection() {
  const nextClient = new Client(clientOptions);
  connectingClient = nextClient;
  nextClient.on('error', error => {
    if (client === nextClient || connectingClient === nextClient) connectionError = error;
  });
  try {
    await nextClient.connect();
    await nextClient.query(`SET search_path TO pg_catalog, "${schema}"; SET TIME ZONE 'UTC'`);
    const { rows } = await nextClient.query('SELECT version FROM bizflow_schema_version');
    if (rows.length !== 1 || rows[0].version !== version) {
      const error = new Error('PostgreSQL schema version does not match this release.');
      error.code = 'BIZFLOW_SCHEMA';
      throw error;
    }
    if (connectionError && connectingClient === nextClient) throw connectionError;
    client = nextClient;
    connectingClient = undefined;
    return nextClient;
  } catch (error) {
    if (client === nextClient) client = undefined;
    if (connectingClient === nextClient) connectingClient = undefined;
    void nextClient.end().catch(() => {});
    throw error;
  }
}

function getConnection() {
  if (connectionError) discardConnection();
  if (!connection) {
    let attempt;
    attempt = openConnection().catch(error => {
      if (connection === attempt) connection = undefined;
      throw error;
    });
    connection = attempt;
  }
  return connection;
}

port.on('message', async ({ sql, params, signal }) => {
  try {
    const activeClient = await getConnection();
    if (connectionError) throw connectionError;
    if (sql === 'BEGIN' || sql === 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY') {
      await activeClient.query(sql);
      if (sql === 'BEGIN') {
        try {
          await activeClient.query('SELECT pg_advisory_xact_lock(hashtext($1), 0)', [schema]);
        } catch (error) {
          await activeClient.query('ROLLBACK').catch(() => {});
          throw error;
        }
      }
      port.postMessage({ rows: [] });
    } else {
      const args = params.map(value => value instanceof Uint8Array ? Buffer.from(value) : value);
      const result = await activeClient.query(sql, args);
      const { rows } = Array.isArray(result) ? result.at(-1) : result;
      port.postMessage({ rows: rows.map(row => Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'rowid')
        .map(([key, value]) => [key, typeof value === 'boolean' ? Number(value) : value]))) });
    }
  } catch (error) {
    port.postMessage({ error: safePostgresErrorDetails(error) });
  } finally {
    const completed = new Int32Array(signal);
    Atomics.store(completed, 0, 1);
    Atomics.notify(completed, 0);
  }
});
