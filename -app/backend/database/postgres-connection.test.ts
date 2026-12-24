import { Client } from 'pg';
import { expect, test } from 'vitest';
import { PostgresDatabase } from './postgres-db';

test('the PostgreSQL worker reconnects on a later request after its session is terminated', async () => {
  const connectionString = process.env.BIZFLOW_TEST_POSTGRES_URL;
  if (!connectionString || process.env.BIZFLOW_TEST_POSTGRES_SCHEMA !== 'bizflow_stage') {
    throw new Error('PostgreSQL tests require an isolated disposable database.');
  }

  const db = new PostgresDatabase(connectionString, 'bizflow_stage');
  const control = new Client({ connectionString });
  await control.connect();
  try {
    const session = db.prepare('SELECT pg_backend_pid() AS pid').get() as { pid: number };
    const terminated = await control.query('SELECT pg_terminate_backend($1) AS terminated', [session.pid]);
    expect(terminated.rows[0]?.terminated).toBe(true);

    let recovered = false;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        if (db.prepare('SELECT 1 AS value').get()?.value === 1) {
          recovered = true;
          break;
        }
      } catch {
        await new Promise(resolve => setTimeout(resolve, 25));
      }
    }
    expect(recovered).toBe(true);
  } finally {
    db.close();
    await control.end();
  }
});
