import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';

const businessRoutes = [
  'dashboard/route.ts', 'contacts/route.ts', 'stock/route.ts', 'shipments/route.ts',
  'shipments/reconciliation/route.ts', 'reports/route.ts', 'reports/export/route.ts',
  'payments/route.ts', 'products/route.ts', 'products/import/route.ts', 'products/[id]/route.ts',
  'products/[id]/image/route.ts', 'products/[id]/cost-corrections/route.ts', 'orders/route.ts',
  'finance/route.ts', 'finance/reconciliation/route.ts', 'finance/expenses/route.ts',
  'finance/expenses/[id]/receipts/route.ts', 'purchases/route.ts', 'purchases/receive/route.ts',
  'sales/route.ts', 'sales/returns/route.ts', 'sales/receipt/route.ts',
];
const adminRoutes = [
  'settings/route.ts', 'history/route.ts', 'admin/employees/route.ts', 'admin/employees/[id]/[action]/route.ts',
];

function source(path: string) {
  return readFileSync(resolve(process.cwd(), 'backend/api', path), 'utf8');
}

test.each(businessRoutes)('%s uses active business-account authorization', path => {
  expect(source(path)).toMatch(/\bbusinessRoute(?:<[^>]+>)?\(/);
  expect(source(path)).not.toMatch(/\bownerRoute(?:<[^>]+>)?\(/);
});

test.each(adminRoutes)('%s retains administrator-only authorization', path => {
  expect(source(path)).toMatch(/\bownerRoute(?:<[^>]+>)?\(/);
  expect(source(path)).not.toMatch(/\bbusinessRoute(?:<[^>]+>)?\(/);
});
