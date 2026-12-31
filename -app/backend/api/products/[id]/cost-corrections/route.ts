import { dataStore } from '@/backend/database/data-store';
import { businessRoute, parse } from '@/backend/auth/auth-utils';
import { NextResponse } from 'next/server';
import { productCostCorrection } from '@/shared/validation/business-input';

type ProductContext = { params: Promise<{ id: string }> };
const missing = () => NextResponse.json({ error: 'Product not found.' }, { status: 404 });

export const GET = businessRoute<ProductContext>(async (_request, _actor, { params }) => {
  const { id } = await params;
  if (!dataStore.getProductById(id)) return missing();
  return dataStore.getProductCostCorrections(id);
});

export const POST = businessRoute<ProductContext>(async (request, actor, { params }) => {
  const { id } = await params;
  if (!dataStore.getProductById(id)) return missing();
  return dataStore.correctProductUnitCost(id, await parse(request, productCostCorrection), actor);
});
