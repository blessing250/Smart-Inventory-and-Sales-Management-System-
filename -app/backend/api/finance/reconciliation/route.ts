import { ownerRoute, parse } from '@/backend/auth/auth-utils';
import { dataStore } from '@/backend/database/data-store';
import { reconciliationCommand } from '@/shared/validation/reconciliation-input';

export const GET = ownerRoute(request => {
  const reconciliationId = request.nextUrl.searchParams.get('id');
  if (reconciliationId) return dataStore.getReconciliation(reconciliationId);
  return dataStore.getReconciliations(request.nextUrl.searchParams.get('account') ?? undefined);
});

export const POST = ownerRoute(async (request, actor) => {
  const input = await parse(request, reconciliationCommand);
  return input.action === 'start'
    ? dataStore.startReconciliation(input, actor)
    : dataStore.updateReconciliation(input, actor);
});
