import { NextRequest } from 'next/server';
import { beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ removeProductImage: vi.fn() }));

vi.mock('@/backend/auth/auth-utils', () => ({
  ownerRoute: <Context>(handler: (request: NextRequest, actor: string, context: Context) => unknown) =>
    (request: NextRequest, context: Context) => handler(request, 'api-test-owner', context),
}));
vi.mock('@/backend/database/data-store', () => ({ dataStore: mocks }));

import { DELETE } from './route';

beforeEach(() => vi.resetAllMocks());

test('DELETE removes the selected product photo as the authenticated owner', async () => {
  mocks.removeProductImage.mockReturnValue(true);
  const result = await DELETE(new NextRequest('http://localhost/api/products/product-1/image', { method: 'DELETE' }), {
    params: Promise.resolve({ id: 'product-1' }),
  });

  expect(result).toEqual({ removed: true });
  expect(mocks.removeProductImage).toHaveBeenCalledWith('product-1', 'api-test-owner');
});
