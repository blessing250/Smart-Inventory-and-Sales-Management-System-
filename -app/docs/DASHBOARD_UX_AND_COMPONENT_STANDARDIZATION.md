# Dashboard UX and Component Standardization

## Dashboard changes

- Added a dated business overview with separate sale value, Cash receipts, Mobile Money receipts, expenses, gross profit, operating result, customer balances, and available RWF account funds.
- Added inventory totals, low stock and out-of-stock counts, plus estimated inventory value.
- Added best-selling products for the last 30 days and recent stock activity.
- Simplified quick actions and clarified recent product, sale, and activity sections.
- Added empty states and status badges for operational lists.

## Shared components

- `MetricCard` supports consistent labels, values, explanations, tones, icons, and optional dashboard links.
- `SectionCard` standardizes section headings, descriptions, and optional actions.
- `StatusBadge` standardizes status tone and contrast.
- `EmptyState` gives empty lists a clear explanation.
- Dashboard and Payments use shared metric and status components.

## Data and calculation notes

- Dashboard sales value is sale value after returns and includes amounts that may remain unpaid. It is not presented as received cash.
- Cash and Mobile Money receipts come from successful payment records for the Kigali business date and exclude reversals.
- Outstanding balance remains separate from received payment totals.
- Best sellers are ranked by units in the last 30 days. Recent stock activity is informational and does not change inventory calculations.
- Inventory value uses the existing store calculation and business logic.

## Affected files

- `frontend/dashboard/page.tsx`
- `frontend/dashboard/payments/page.tsx`
- `frontend/components/metric-card.tsx`
- `frontend/components/status-badge.tsx`
- `frontend/components/empty-state.tsx`
- `backend/api/dashboard/route.ts`
- `backend/database/data-store.ts`
- `shared/types/inventory.ts`

## Verification

- TypeScript check: `pnpm exec tsc --noEmit` passed.
- Lint and production build are run as part of this update where dependencies and environment allow.
- Database-backed integration checks require a dedicated test database and were not run against the configured business database.

## Limitations

- Local storage persistence and database deployment remain separate deployment concerns.
- Dashboard date display uses the Kigali business timezone.
