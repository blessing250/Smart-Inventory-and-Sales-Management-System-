import { afterEach, expect, test, vi } from 'vitest';
import { productionAuthOrigin, ProductionAuthConfigurationError } from './server-config';

afterEach(() => vi.unstubAllEnvs());

function productionConfig(url: string | undefined, secret: string | undefined) {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('NEXTAUTH_URL', url ?? '');
  vi.stubEnv('NEXTAUTH_SECRET', secret ?? '');
}

function expectCategory(category: ProductionAuthConfigurationError['category']) {
  try {
    productionAuthOrigin();
    throw new Error('Expected production auth configuration validation to fail.');
  } catch (error) {
    expect(error).toBeInstanceOf(ProductionAuthConfigurationError);
    expect((error as ProductionAuthConfigurationError).category).toBe(category);
  }
}

test('identifies a missing NEXTAUTH_URL without including its value in the error', () => {
  productionConfig(undefined, 's'.repeat(32));
  expectCategory('nextauth_url_missing');
});

test('identifies an invalid or non-canonical NEXTAUTH_URL', () => {
  for (const url of [
    'not a URL',
    'http://bizflow.example.test',
    'https://user:password@bizflow.example.test',
    'https://bizflow.example.test/dashboard',
    'https://bizflow.example.test?redirect=/dashboard',
    'https://bizflow.example.test#dashboard',
  ]) {
    productionConfig(url, 's'.repeat(32));
    expectCategory('nextauth_url_invalid');
  }
});

test('identifies a missing NEXTAUTH_SECRET', () => {
  productionConfig('https://bizflow.example.test', undefined);
  expectCategory('nextauth_secret_missing');
});

test('identifies a NEXTAUTH_SECRET shorter than 32 trimmed characters', () => {
  productionConfig('https://bizflow.example.test', `${'s'.repeat(31)} `);
  expectCategory('nextauth_secret_too_short');
});

test('accepts a canonical HTTPS origin and a sufficiently long secret', () => {
  productionConfig('HTTPS://BIZFLOW.EXAMPLE.TEST:443/', ' s'.repeat(32));
  expect(productionAuthOrigin()).toBe('https://bizflow.example.test');
});

test('does not validate production environment variables in non-production mode', () => {
  vi.stubEnv('NODE_ENV', 'development');
  expect(productionAuthOrigin()).toBeUndefined();
});
