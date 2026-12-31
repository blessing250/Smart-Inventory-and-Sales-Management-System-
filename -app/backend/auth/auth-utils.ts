import { getServerSession } from 'next-auth';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { authOptions } from './auth-options';
import { BusinessError, dataStore } from '../database/data-store';
import { databaseUpgradeMessage } from '../database/business-db';
import { productionAuthOrigin } from './server-config';
import { boundedBody } from '../http/request-body';

async function activeAccount() {
  const session = await getServerSession(authOptions);
  const id = (session?.user as { id?: string } | undefined)?.id;
  const user = id ? dataStore.getUserById(id) : undefined;
  return user?.status === 'active' && (user.role === 'admin' || user.role === 'employee') ? user : undefined;
}

function roleRoute<Context>(roles: ReadonlySet<string>, handler: (request: NextRequest, actor: string, context: Context) => unknown) {
  return async (request: NextRequest, context: Context) => {
    try {
      const expectedOrigin = productionAuthOrigin() ?? request.nextUrl.origin;
      const origin = request.headers.get('origin');
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) &&
          ((origin && origin !== expectedOrigin) || request.headers.get('sec-fetch-site') === 'cross-site')) {
        return NextResponse.json({ error: 'This request must come from BizFlow.' }, { status: 403 });
      }
      const user = await activeAccount();
      if (!user || !roles.has(user.role)) return NextResponse.json({ error: 'Active BizFlow account access is required.' }, { status: 403 });
      const result = await handler(request, user.id, context);
      return result instanceof Response ? result : NextResponse.json(result);
    } catch (error) {
      const upgradeMessage = databaseUpgradeMessage(error);
      if (upgradeMessage) return NextResponse.json({ error: upgradeMessage }, { status: 503 });
      if (error instanceof BusinessError) return NextResponse.json({ error: error.message }, { status: 400 });
      if (error instanceof z.ZodError) {
        return NextResponse.json({ error: error.issues[0]?.message || 'Invalid data.' }, { status: 400 });
      }
      const errorCode = error !== null && typeof error === 'object' && 'code' in error &&
        (typeof error.code === 'string' || typeof error.code === 'number') ? error.code : undefined;
      console.error(JSON.stringify({
        event: 'business.request_failed', method: request.method, path: request.nextUrl.pathname,
        error_name: error instanceof Error ? error.name : 'UnknownError',
        ...(errorCode === undefined ? {} : { error_code: errorCode }),
        time: new Date().toISOString(),
      }));
      return NextResponse.json({ error: 'BizFlow could not complete the request. Check the transaction history before retrying.' }, { status: 500 });
    }
  };
}

export function businessRoute<Context>(handler: (request: NextRequest, actor: string, context: Context) => unknown) {
  return roleRoute(new Set(['admin', 'employee']), handler);
}

export function ownerRoute<Context>(handler: (request: NextRequest, actor: string, context: Context) => unknown) {
  return roleRoute(new Set(['admin']), handler);
}

export async function parse<T>(request: NextRequest, schema: z.ZodType<T>) {
  const limited = await boundedBody(request, 3 * 1024 * 1024);
  const body: unknown = await limited.json().catch(() => null);
  return schema.parse(body);
}
