import { after } from 'next/server';
import { redirect } from 'next/navigation';
import { isIP } from 'node:net';
import { dataStore } from '@/backend/database/data-store';
import { boundedBody } from '@/backend/http/request-body';
import { recoveryInput } from '@/shared/validation/recovery-input';
import { configuredSharedRecoveryRateLimiter } from '@/backend/auth/shared-recovery-rate-limit';
import { recoveryFailureCategory, recoveryFrontendOrigin, recoveryOrigin, recoveryTransport } from '@/backend/auth/recovery-email';
import { completePasswordReset, recoveryConfirmation, recoveryRateLimit, requestPasswordReset, verifyPasswordReset } from '@/backend/auth/password-recovery';

const localRateLimit = recoveryRateLimit();
const sharedRateLimit = configuredSharedRecoveryRateLimiter();

export function GET() {
  redirect('/forgot-password');
}

export async function POST(request: Request) {
  const unavailable = () => Response.json({ error: 'Email recovery is currently unavailable. Contact your BizFlow administrator.' }, { status: 503 });
  let requestOrigin: string;
  let frontendOrigin: string;
  try {
    requestOrigin = recoveryOrigin();
    frontendOrigin = recoveryFrontendOrigin();
  } catch {
    return unavailable();
  }
  if (request.headers.get('origin') !== requestOrigin || request.headers.get('sec-fetch-site') === 'cross-site') {
    return Response.json({ error: 'This request must come from BizFlow.' }, { status: 403 });
  }
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    return Response.json({ error: 'Invalid recovery request.' }, { status: 400 });
  }
  const input = recoveryInput.safeParse(await boundedBody(request, 4096).then(body => body.json()).catch(() => null));
  if (!input.success) return Response.json({ error: input.error.issues[0]?.message ?? 'Invalid recovery request.' }, { status: 400 });
  const forwardedIp = request.headers.get('x-forwarded-for')?.trim();
  const clientIp = forwardedIp && isIP(forwardedIp) ? forwardedIp : undefined;
  if (process.env.NODE_ENV === 'production' && !clientIp) {
    return unavailable();
  }
  let retry: number;
  try {
    if (process.env.NODE_ENV === 'production') {
      if (!sharedRateLimit) throw new Error('Shared recovery limiter is not configured.');
      retry = await sharedRateLimit(input.data.action, clientIp!,
        input.data.action === 'request' ? input.data.email : undefined);
    } else {
      retry = localRateLimit(input.data.action);
    }
  } catch {
    return unavailable();
  }
  if (retry) return Response.json({ error: 'Too many attempts. Wait a minute and try again.' }, {
    status: 429, headers: { 'Retry-After': String(retry) },
  });
  const transport = recoveryTransport();
  if (!transport) return unavailable();
  const payload = input.data;
  if (payload.action === 'request') {
    console.info(JSON.stringify({ event: 'recovery.request_received', time: new Date().toISOString() }));
    after(async () => {
      let phase = 'token_issue';
      let deliveryFailure: string | undefined;
      try {
        await requestPasswordReset(dataStore, payload.email, transport.email, frontendOrigin, async (to, link) => {
          phase = 'email_delivery';
          console.info(JSON.stringify({ event: 'recovery.email_delivery_attempted', time: new Date().toISOString() }));
          try {
            await transport.send(to, link);
          } catch (error) {
            deliveryFailure = recoveryFailureCategory(error);
            console.error(JSON.stringify({ event: 'recovery.email_delivery_failed', category: deliveryFailure, time: new Date().toISOString() }));
            throw error;
          }
          console.info(JSON.stringify({ event: 'recovery.email_delivery_succeeded', time: new Date().toISOString() }));
        });
      } catch (error) {
        console.error(JSON.stringify({ event: 'recovery.request_failed', phase, category: deliveryFailure ?? recoveryFailureCategory(error), time: new Date().toISOString() }));
      }
    });
    return Response.json({ message: recoveryConfirmation }, { status: 202 });
  }

  try {
    const valid = payload.action === 'verify'
      ? verifyPasswordReset(dataStore, payload.token, transport.email)
      : await completePasswordReset(dataStore, payload.token, transport.email, payload.password);
    return valid ? Response.json({ ok: true }) :
      Response.json({ error: 'This reset link is invalid or has expired.' }, { status: 400 });
  } catch {
    console.error(JSON.stringify({ event: 'recovery.database_failed', time: new Date().toISOString() }));
    return unavailable();
  }
}
