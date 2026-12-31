import { NextRequest } from 'next/server';
import { beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getProductImage: vi.fn(),
  removeProductImage: vi.fn(),
  saveProductImage: vi.fn(),
}));

vi.mock('@/backend/auth/auth-utils', () => ({
  businessRoute: <Context>(handler: (request: NextRequest, actor: string, context: Context) => unknown) =>
    (request: NextRequest, context: Context) => handler(request, 'api-test-owner', context),
  ownerRoute: <Context>(handler: (request: NextRequest, actor: string, context: Context) => unknown) =>
    (request: NextRequest, context: Context) => handler(request, 'api-test-owner', context),
}));
vi.mock('@/backend/database/data-store', () => ({
  BusinessError: class BusinessError extends Error {},
  dataStore: mocks,
}));

import { DELETE, GET, PUT } from './route';

beforeEach(() => vi.resetAllMocks());

test('DELETE removes the selected product photo as the authenticated owner', async () => {
  mocks.removeProductImage.mockReturnValue(true);
  const result = await DELETE(new NextRequest('http://localhost/api/products/product-1/image', { method: 'DELETE' }), {
    params: Promise.resolve({ id: 'product-1' }),
  });

  expect(result).toEqual({ removed: true });
  expect(mocks.removeProductImage).toHaveBeenCalledWith('product-1', 'api-test-owner');
});

test('PUT validates and stores a product photo; GET returns it privately to the owner', async () => {
  const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  mocks.saveProductImage.mockReturnValue({ id: 'product-1' });
  const form = new FormData();
  form.set('image', new File([bytes], 'jewelry.png', { type: 'image/png' }));
  const upload = await PUT(new NextRequest('http://localhost/api/products/product-1/image', { method: 'PUT', body: form }), {
    params: Promise.resolve({ id: 'product-1' }),
  });
  expect(upload).toEqual({ id: 'product-1' });
  expect(mocks.saveProductImage).toHaveBeenCalledWith('product-1', 'image/png', expect.any(Buffer), 'api-test-owner');

  mocks.getProductImage.mockReturnValue({ content_type: 'image/png', contents: bytes });
  const response = await GET(new NextRequest('http://localhost/api/products/product-1/image'), {
    params: Promise.resolve({ id: 'product-1' }),
  });
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(response.headers.get('content-type')).toBe('image/png');
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
});
