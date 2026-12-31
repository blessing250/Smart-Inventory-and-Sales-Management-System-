import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { ownerRoute } from '@/backend/auth/auth-utils';
import { BusinessError, dataStore } from '@/backend/database/data-store';

type Context = { params: Promise<{ id: string; action: string }> };
const idSchema = z.uuid();
const actionSchema = z.enum(['approve', 'reject', 'deactivate', 'reactivate']);

export const POST = ownerRoute<Context>(async (_request: NextRequest, actor, context) => {
  const params = await context.params;
  const id = idSchema.safeParse(params.id);
  const action = actionSchema.safeParse(params.action);
  if (!id.success || !action.success) throw new BusinessError('This employee action is not available.');
  switch (action.data) {
    case 'approve': return dataStore.approveEmployee(id.data, actor);
    case 'reject': return dataStore.rejectEmployee(id.data, actor);
    case 'deactivate': return dataStore.deactivateEmployee(id.data, actor);
    case 'reactivate': return dataStore.reactivateEmployee(id.data, actor);
  }
});
