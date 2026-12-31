import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { boundedBody } from '../http/request-body';
import { BusinessError, dataStore } from '../database/data-store';
import { safePostgresErrorDetails } from '../database/safe-postgres-error.mjs';
import { productionAuthOrigin } from './server-config';
import { employeeRegistrationInput, ownerRegistrationInput } from '../../shared/validation/registration-input';

type RegistrationKind = 'owner' | 'employee';
type RegistrationStore = {
  hasAdministrator(): boolean;
  registerFirstOwner(name: string, email: string, password: string): { id: string; role: 'admin'; status: 'active' };
  registerEmployee(name: string, email: string, password: string): { id: string; role: 'employee'; status: 'pending' };
  consumeRegistrationRateLimit(bucketKey: string, limit: number, windowMs: number): number;
};

export function registrationBucketKey(secret: string, kind: RegistrationKind, scope: 'ip' | 'email', value: string) {
  return createHmac('sha256', secret).update(kind).update('\0').update(scope).update('\0').update(value).digest('hex');
}

function clientIp(request: NextRequest) {
  const candidate = (request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0] ?? '').trim();
  if (isIP(candidate)) return candidate;
  return process.env.NODE_ENV === 'production' ? undefined : 'local-development';
}

function safeOrigin(request: NextRequest) {
  try {
    const expected = productionAuthOrigin() ?? request.nextUrl.origin;
    return request.headers.get('origin') === expected && request.headers.get('sec-fetch-site') !== 'cross-site';
  } catch {
    return false;
  }
}

function unavailable() {
  return Response.json({ error: 'Registration is temporarily unavailable. Try again shortly.' }, { status: 503 });
}

async function rateLimit(store: RegistrationStore, kind: RegistrationKind, ip: string, email: string) {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret || secret.length < 32) return { unavailable: true as const };
  const ipLimit = kind === 'owner' ? 5 : 10;
  const ipWindow = 60 * 60_000;
  const emailLimit = 3;
  const emailWindow = 60 * 60_000;
  const retryIp = store.consumeRegistrationRateLimit(registrationBucketKey(secret, kind, 'ip', ip), ipLimit, ipWindow);
  if (retryIp) return { retry: retryIp };
  const retryEmail = store.consumeRegistrationRateLimit(
    registrationBucketKey(secret, kind, 'email', email), emailLimit, emailWindow);
  return retryEmail ? { retry: retryEmail } : { retry: 0 };
}

export async function registrationAvailability(store: RegistrationStore = dataStore) {
  try {
    return Response.json({ ownerRegistrationAvailable: !store.hasAdministrator() }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error(JSON.stringify({ event: 'registration.availability_failed', ...safePostgresErrorDetails(error) }));
    return unavailable();
  }
}

export async function submitRegistration(request: NextRequest, kind: RegistrationKind,
  store: RegistrationStore = dataStore) {
  if (!safeOrigin(request)) return Response.json({ error: 'This request must come from BizFlow.' }, { status: 403 });
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    return Response.json({ error: 'Invalid registration request.' }, { status: 400 });
  }
  const body = await boundedBody(request, 4096).then(value => value.json()).catch(() => null);
  const parsed = kind === 'owner' ? ownerRegistrationInput.safeParse(body) : employeeRegistrationInput.safeParse(body);
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? 'Invalid registration details.' }, { status: 400 });

  const ip = clientIp(request);
  if (!ip) return unavailable();
  try {
    const limited = await rateLimit(store, kind, ip, parsed.data.email);
    if ('unavailable' in limited) return unavailable();
    if ('retry' in limited && limited.retry > 0) return Response.json(
      { error: 'Too many registration attempts. Wait before trying again.' },
      { status: 429, headers: { 'Retry-After': String(limited.retry) } });

    if (kind === 'owner' && store.hasAdministrator()) {
      return Response.json({ error: 'Owner registration is no longer available.' }, { status: 409 });
    }
    const account = kind === 'owner'
      ? store.registerFirstOwner(parsed.data.name, parsed.data.email, parsed.data.password)
      : store.registerEmployee(parsed.data.name, parsed.data.email, parsed.data.password);
    console.info(JSON.stringify({ event: kind === 'owner' ? 'registration.owner_created' : 'registration.employee_created' }));
    return Response.json(kind === 'owner'
      ? { ok: true, account: { id: account.id, role: account.role, status: account.status } }
      : { ok: true, status: account.status, message: 'Registration received. An administrator must approve your account before you can sign in.' },
    { status: 201 });
  } catch (error) {
    if (error instanceof BusinessError) return Response.json({ error: error.message }, { status: 409 });
    const details = safePostgresErrorDetails(error);
    console.error(JSON.stringify({ event: `registration.${kind}_failed`, ...details }));
    if (details.code === '23505') return Response.json({ error: 'An account with that email already exists.' }, { status: 409 });
    if (error instanceof z.ZodError) return Response.json({ error: 'Invalid registration details.' }, { status: 400 });
    return unavailable();
  }
}
