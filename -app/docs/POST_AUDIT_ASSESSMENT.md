# Post-audit assessment

## Scope and evidence

The previous audit reported 41/41 business-logic tests passing, lint and production build passing, and an isolated `/login` HTTP check returning 200. It used disposable SQLite data. Browser-based end-to-end testing was not completed, and the live PostgreSQL database was not changed.

This assessment also reviewed the current README, SRS, database design, implementation plan, versioned schema, data-store, finance and dashboard routes, and existing tests. The `.env` files were not read or changed. Source review is not a substitute for a live-data reconciliation or browser acceptance.

## Current architecture and safeguards

- The application is a Next.js App Router, React and TypeScript application. Owner-protected route handlers use a shared data store, Zod request validation, and PostgreSQL transactions.
- PostgreSQL is now the only supported runtime and test database. Startup rejects a schema version that does not match this release; reviewed SQL migrations are applied separately by an authorized administrator.
- The live PostgreSQL staging schema is at v26 after the authorized product-cost-correction migration. `bizflow_app` has only the required `SELECT` and `INSERT` grants on the correction ledger. A fresh process passes readiness; an already-running process that cached the prior schema mismatch must be restarted. Existing local SQLite files were left untouched and are no longer read by the application.
- Monetary and inventory writes are designed to retain transaction history and use integer/fixed-point calculations. Existing sale, payment, refund, transfer, FX, purchase, shipment, receipt, stock and reversal behavior is covered by the current business tests.

## Requirements coverage

| Area | Assessment |
| --- | --- |
| Dashboard | Implemented. The UI labels `gross_profit_today` as gross profit after cost of goods sold. The data store separately calculates `total_profit` as gross profit less operating expenses, but that operating result is not shown on the dashboard. Add a clearly labeled operating-result figure; do not relabel gross profit. |
| Products and inventory | Implemented, including SKUs, product families/variants, images, stock counts, adjustments, alerts, movement history, archive-based preservation of history, and a reason-required owner workflow for correcting unit cost without rewriting historical purchases/sales. Product archive is not hard deletion. The correction workflow is covered by PostgreSQL store tests; browser acceptance remains outstanding. |
| Sales and customer balances | Implemented, including checkout, discounts, collections, partial payments, receipts, unpaid balances, customer payments, returns and refunds. Existing tests cover partial collections, balance limits, returns, refund routing and reversal behavior. |
| Expenses and accounts | Implemented, including expense postings, account balances, cash/bank/mobile-money accounts, transfers, exchanges, settlements, reversals, receipts and exports. Existing tests cover expense classification, transfers, native-currency postings and reversals. |
| Reports | Implemented for dated summaries and operational reports with PDF/Excel exports. Reports distinguish gross profit from operating expenses in their current labels. |
| Customers and suppliers | Implemented with contact history, customer receivables and supplier payables. |
| Financial reconciliation | Implemented in this change as a separate Finance workflow. It snapshots native account balances and period transactions, accepts statement lines, matches equal signed amounts, requires unexplained system entries to be identified, stores completion actors/history, and permits only explicit reasoned account adjustments. Shipment discrepancy reconciliation and physical stock counts remain separate processes. |

## Findings and decisions

1. **Financial reconciliation was the highest-priority gap and is now implemented.** The owner-facing Finance screen compares account-period snapshots with physical/provider balances, supports transaction matching and missing-item explanations, retains completion history, and keeps any separately approved correction outside the income/expense ledger.
2. **Corrections must remain distinct from income and expenses.** A balance difference must not be posted automatically or classified as operating income/expense. A correction requires explicit owner action, an explanation, actor attribution, and a separate account-adjustment record.
3. **Dashboard terminology was clarified without a formula rewrite.** Gross profit remains revenue less cost of goods sold; a separate “Operating result” tile displays gross profit less operating expenses. Both labels describe their calculation.
4. **Existing purchase, receipt, shipment, landed-cost and stock flows have established migration and regression tests.** Preserve them unless new targeted evidence demonstrates a defect. Do not rewrite historical costs or remove existing features.
5. **Database upgrade safeguards.** The v24-to-v25 migration was applied to the authoritative `bizflow_staging.bizflow_stage` schema after explicit approval and a local PostgreSQL backup. It added reconciliation tables/indexes and advanced the schema version without changing existing business rows.
6. **Unit-cost correction safeguards.** A new owner-only correction flow records a required reason and before/after valuation in an append-oriented ledger, updates only current product cost and stock value transactionally, and preserves historical sale/purchase costs. The application implementation and unit tests are ready; PostgreSQL schema v26 remains pending. A fresh private backup was verified, but the configured `bizflow_app` role cannot create the migration table.
7. **Browser acceptance remains open.** The prior audit did not run browser E2E, so this assessment does not claim that every screen or mobile workflow was exercised.

## Implemented boundary

Implementation is limited to the owner-facing Finance area and existing data-store/API conventions:

- Migration 25 adds reconciliation snapshots, statement lines/matching state and separate explained account adjustments.
- Owner-protected operations and a screen under Finance support cash, bank and Mobile Money account balances in native currency.
- Reconciliation snapshots preserve system-ledger entries and their source references; they never rewrite the source transactions.
- Corrections require a completed reconciliation, explicit action, reason and (for foreign currencies) captured RWF rate. They affect native account balances without entering sales or operating expenses.
- The dashboard displays gross profit and operating result separately.
- Store tests require an isolated PostgreSQL test database; they cover reconciliation and unit-cost correction business behavior. Do not use the authoritative staging schema for tests.

Inventory-costing and broader mobile/UI improvements remain out of scope unless a concrete defect is demonstrated. The PostgreSQL v24-to-v25 schema change was the explicitly approved exception; other live database upgrades still require separate approval. Browser acceptance is still unverified.
