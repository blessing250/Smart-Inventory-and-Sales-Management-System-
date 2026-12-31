import { dataStore } from '@/backend/database/data-store';
import { businessRoute, parse } from '@/backend/auth/auth-utils';
import { product } from '@/shared/validation/business-input';
export const GET = businessRoute(() => dataStore.getProducts());
export const POST = businessRoute(async (request, actor) => dataStore.createProduct(await parse(request, product), actor));
