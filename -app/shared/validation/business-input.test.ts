import { expect, test } from 'vitest';
import { method } from './business-input';

test.each(['Cash', 'Mobile Money'])('accepts supported customer payment method %s', value => {
  expect(method.safeParse(value).success).toBe(true);
});

test.each(['Bank Transfer', 'Credit', 'Card', 'PayPal', 'Cryptocurrency'])('rejects unsupported customer payment method %s', value => {
  expect(method.safeParse(value).success).toBe(false);
});
