import { businessRoute, parse } from '@/backend/auth/auth-utils';
import { dataStore } from '@/backend/database/data-store';
import { reconciliationCommand } from '@/shared/validation/reconciliation-input';

export const GET = businessRoute(request => {
  const reconciliationId = request.nextUrl.searchParams.get('id');
  if (reconciliationId) return dataStore.getReconciliation(reconciliationId);
  return dataStore.getReconciliations(request.nextUrl.searchParams.get('account') ?? undefined);
});

export const POST = businessRoute(async (request, actor) => {
  const input = await parse(request, reconciliationCommand);
  return input.action === 'start'
    ? dataStore.startReconciliation(input, actor)
    : dataStore.updateReconciliation(input, actor);
});
