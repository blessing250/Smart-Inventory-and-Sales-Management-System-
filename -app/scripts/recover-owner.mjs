import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Client } from 'pg';
import bcrypt from 'bcryptjs';
import { BUSINESS_SCHEMA_VERSION } from '../backend/database/schema-version.ts';
import { newPassword } from '../shared/validation/recovery-input.ts';

try {
  const [confirmation] = process.argv.slice(2);
  if (confirmation !== '--service-stopped-and-backup-verified') {
    throw new Error('Confirm the stopped service and verified PostgreSQL backup.');
  }
  if (process.stdin.isTTY) throw new Error('Pipe a password from a masked prompt.');
  const password = newPassword.safeParse(readFileSync(0, 'utf8').replace(/\r?\n$/, ''));
  if (!password.success) throw new Error('Use at least 12 characters and at most 72 UTF-8 bytes.');

  const connectionString = process.env.DATABASE_URL;
  const schema = process.env.BIZFLOW_POSTGRES_SCHEMA;
  if (!connectionString || !/^postgres(?:ql)?:\/\//i.test(connectionString)) {
    throw new Error('Set DATABASE_URL to the BizFlow PostgreSQL database.');
  }
  if (!schema || !/^[a-z][a-z0-9_]{0,47}$/.test(schema) || schema.startsWith('pg_')) {
    throw new Error('Set a valid BIZFLOW_POSTGRES_SCHEMA.');
  }

  const db = new Client({ connectionString, connectionTimeoutMillis: 5000, statement_timeout: 10000 });
  try {
    await db.connect();
    await db.query(`SET search_path TO pg_catalog, "${schema}"; SET TIME ZONE 'UTC'`);
    await db.query('BEGIN');
    try {
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1), 0)', [schema]);
      const { rows: versions } = await db.query('SELECT version FROM bizflow_schema_version');
      if (versions.length !== 1 || Number(versions[0].version) !== BUSINESS_SCHEMA_VERSION) {
        throw new Error('Apply the approved PostgreSQL schema migration before recovering the owner.');
      }

      const { rows: owners } = await db.query("SELECT id FROM users WHERE role='admin' FOR UPDATE");
      if (owners.length !== 1) throw new Error('Expected exactly one existing owner.');
      const ownerId = owners[0].id;
      const hash = bcrypt.hashSync(password.data, 12);
      await db.query('UPDATE users SET password_hash=$1 WHERE id=$2', [hash, ownerId]);
      await db.query('DELETE FROM password_resets WHERE owner_id=$1', [ownerId]);
      await db.query('INSERT INTO audit_log VALUES ($1,$2,$3,$4,$5)',
        [randomUUID(), ownerId, 'owner.password_recovered_offline', ownerId, new Date().toISOString()]);
      await db.query('COMMIT');
    } catch (error) {
      await db.query('ROLLBACK').catch(() => {});
      throw error;
    }
  } finally {
    await db.end();
  }
  console.log('Owner password changed and prior sessions invalidated.');
} catch (error) {
  console.error(error !== null && typeof error === 'object' && 'code' in error
    ? 'Database recovery failed. Verify PostgreSQL permissions, schema version and service status.'
    : error instanceof Error ? error.message : 'Database recovery failed.');
  process.exitCode = 1;
}
