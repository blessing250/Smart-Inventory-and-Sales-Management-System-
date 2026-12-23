import pg from 'pg';
import { expect, test } from 'vitest';

test('business reference allocation remains unique across concurrent PostgreSQL connections', async () => {
  const connectionString = process.env.BIZFLOW_TEST_POSTGRES_URL;
  const schema = process.env.BIZFLOW_TEST_POSTGRES_SCHEMA;
  if (!connectionString || schema !== 'bizflow_stage') {
    throw new Error('Concurrent reference tests require the isolated PostgreSQL test database.');
  }
  const database = decodeURIComponent(new URL(connectionString).pathname.slice(1));
  if (!/^bizflow_test_[a-f0-9]{12}$/.test(database)) {
    throw new Error('Concurrent reference tests refuse non-disposable database names.');
  }

  const pool = new pg.Pool({ connectionString, max: 12 });
  try {
    const allocations = await Promise.all(Array.from({ length: 48 }, () =>
      pool.query('SELECT bizflow_stage.next_business_reference($1,$2)::text AS sequence', ['SAL', 9999])));
    const sequences = allocations.map(result => result.rows[0].sequence);
    expect(new Set(sequences).size).toBe(48);
  } finally {
    await pool.end();
  }
});
