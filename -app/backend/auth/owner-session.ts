import { createHash } from 'node:crypto';
import type { User } from '../../shared/types/inventory';

export function accountSessionStamp(user: Pick<User, 'id' | 'email' | 'password_hash' | 'role' | 'status' | 'security_version'>) {
  return createHash('sha256')
    .update(user.id).update('\0')
    .update(user.email).update('\0')
    .update(user.password_hash).update('\0')
    .update(user.role).update('\0')
    .update(user.status).update('\0')
    .update(String(user.security_version))
    .digest('hex');
}

export function validAccountSession(user: User | undefined, role: unknown, stamp: unknown) {
  return user?.status === 'active' && (user.role === 'admin' || user.role === 'employee') &&
    role === user.role && typeof stamp === 'string' && accountSessionStamp(user) === stamp;
}

export function ownerSessionStamp(user: User) {
  return accountSessionStamp(user);
}

export function validOwnerSession(user: User | undefined, stamp: unknown) {
  return validAccountSession(user, 'admin', stamp);
}
