import { expect, test } from 'vitest';
import { DataStore } from './data-store';
import type { BusinessDatabase } from './business-db';
import type { User } from '../../shared/types/inventory';

class OwnerRegistrationDatabase {
  users: User[] = [];
  audits: { actor: string; action: string; entity: string }[] = [];
  statements: string[] = [];

  exec(sql: string) {
    this.statements.push(sql);
  }

  prepare(sql: string) {
    return {
      get: () => sql.includes("SELECT id FROM users WHERE role = 'admin'")
        ? this.users.find(user => user.role === 'admin')
        : undefined,
      run: (...params: (string | number)[]) => {
        if (sql.startsWith('INSERT INTO users')) {
          const [id, name, email, passwordHash, role, createdAt] = params as string[];
          const status = sql.includes("'pending'") ? 'pending' : 'active';
          this.users.push({ id, name, email, password_hash: passwordHash, role: role as User['role'],
            status, approved_by: null, approved_at: null, status_changed_by: null,
            status_changed_at: null, security_version: 0, created_at: createdAt });
        } else if (sql.startsWith('INSERT INTO audit_log')) {
          const [, actor, action, entity] = params as string[];
          this.audits.push({ actor, action, entity });
        }
      },
    };
  }
}

test('concurrent first-owner requests serialize under the advisory transaction lock', async () => {
  const database = new OwnerRegistrationDatabase();
  const store = new DataStore(() => database as unknown as BusinessDatabase);
  const attempts = await Promise.allSettled([
    Promise.resolve().then(() => store.registerFirstOwner('First Owner', 'first@example.test', 'owner-registration-password-12')),
    Promise.resolve().then(() => store.registerFirstOwner('Second Owner', 'second@example.test', 'owner-registration-password-12')),
  ]);

  expect(attempts.filter(attempt => attempt.status === 'fulfilled')).toHaveLength(1);
  expect(attempts.filter(attempt => attempt.status === 'rejected')).toHaveLength(1);
  expect(database.users).toHaveLength(1);
  expect(database.users[0]).toMatchObject({ role: 'admin', status: 'active' });
  expect(database.audits).toHaveLength(1);
  expect(database.audits[0].action).toBe('owner.registered');
  expect(database.statements).toContain('BEGIN');
  expect(database.statements).toContain("SELECT pg_advisory_xact_lock(hashtext('bizflow_owner_registration'), 0)");
  expect(database.statements).toContain('COMMIT');
});
