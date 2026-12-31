import { dataStore } from '@/backend/database/data-store';
import { businessRoute, parse } from '@/backend/auth/auth-utils';
import { z } from 'zod';
import { method, money } from '@/shared/validation/business-input';
const payment = z.object({ sale_id: z.string().min(1), reference_number: z.string().trim().min(1).max(100).optional(),
  provider_reference: z.string().trim().min(1).max(100).optional(),
  amount: money.min(1), method, status: z.literal('Paid').default('Paid'), account: z.string().min(1).optional() })
  .refine(input => !input.reference_number || !input.provider_reference || input.reference_number === input.provider_reference,
    'Enter one provider transaction reference.');
export const GET = businessRoute(request => {
  const params = request.nextUrl.searchParams;
  if (!params.has('page')) return dataStore.getPayments();
  const query = z.object({ page: z.coerce.number().int().min(1).max(1000000), size: z.coerce.number().int().min(1).max(100).default(20),
    q: z.string().trim().max(150).default(''), method: method.optional() }).parse(Object.fromEntries(params));
  return dataStore.getPaymentPage(query);
});
export const POST = businessRoute(async (request, actor) => dataStore.createPayment(await parse(request, payment), actor));
