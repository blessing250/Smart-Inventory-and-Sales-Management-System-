# Implementation plan and phase status

This file retains historical phase records from earlier releases. The current runtime and integration tests use PostgreSQL only; existing SQLite files are not accessed or removed.

## Post-audit improvement plan

The phase status below records previously delivered work. The following plan is the current post-audit sequence; it preserves existing modules and business records. Any live schema change requires explicit approval and a verified backup.

| Step | Scope | Exit evidence | Status |
| --- | --- | --- | --- |
| A. Assessment | Record current implementation, gaps, runtime/database safeguards, and browser-validation limitations in `POST_AUDIT_ASSESSMENT.md`. | Source-anchored assessment and this sequenced plan. | Complete |
| B. Account reconciliation | Add an additive schema migration, owner-only API, period balance/transaction snapshots, statement-line matching, variance/status/history, and an explicitly approved, reasoned adjustment posting that is not income or expense. | Focused store/API and v24-to-25 migration tests passed on disposable SQLite; all 49 tests and isolated production build passed. The explicitly approved PostgreSQL v24-to-v25 migration was backed up and applied without changing existing business rows. | Complete |
| C. Financial clarity | Verify existing payment, refund, transfer, FX, supplier settlement and landed-cost calculations against source and tests. Show gross profit and operating result as separate dashboard measures. Change calculations only for demonstrated defects. | Existing calculations retained; separate gross-profit and operating-result tiles added. Full 49-test suite passed. | Complete |
| D. Inventory accuracy | Verify partial receiving, shipment allocations, damage/shortage handling, returns and stock archives against existing implementation and tests. Fix only an evidenced defect. | Existing source and tests reviewed; no historical-cost or inventory rewrite made. Full regression suite passed. | Reviewed; no code change indicated |
| E. Reconciliation UX | Place reconciliation within Finance; keep status, variance and matching legible on mobile; provide validation, empty/error states and explicit correction confirmation. Avoid duplicate navigation/modules. | Reconciliation page, validation and confirmation states passed source lint and production build. Browser workflow was not exercised; manual checks are in `TESTING_REPORT.md`. | Implemented; browser acceptance outstanding |
| F. Regression and documentation | Preserve the existing suite, add reconciliation/money tests, and update the SRS, database design, implementation plan, and testing report. | 49 tests passed; source lint passed with generated output excluded; isolated production build and disposable migration check passed. Unfiltered lint and browser limitations are recorded in `TESTING_REPORT.md`. | Complete |

The complete current assessment and its evidence boundaries are in [POST_AUDIT_ASSESSMENT.md](POST_AUDIT_ASSESSMENT.md). Testing evidence and outstanding manual browser checks are in [TESTING_REPORT.md](TESTING_REPORT.md). The Stage B PostgreSQL v24-to-v25 migration was applied to the authoritative `bizflow_staging.bizflow_stage` schema only after explicit approval and a verified backup. Other imports or cutovers remain separate approved operations.

## Follow-up: correcting a mistaken product unit cost

The product editor provides an owner-only, reason-required correction action. The correction records its actor and prior/new cost and inventory value, protects against stale stock edits, and preserves historical purchase and sale costs. The PostgreSQL-backed suite passes 50/50, TypeScript and targeted ESLint pass, and the production build passes. After a restricted backup and archive verification, the v25-to-v26 migration was applied to staging as `postgres`; a fresh process returned readiness 200. The already-running development process must be restarted after its cached v25 connection failure. Browser sign-in and unit-cost correction remain unverified.

| Phase | Delivered | Outstanding |
| --- | --- | --- |
| 1. Audit | Reviewed Next.js pages, handlers, store, session configuration, tests and SQLite prototype. Recorded data risks. | Reconcile any separately retained business records before a legacy import. |
| 2. Foundation | Versioned SQLite, owner authorization, audit events, explicit upgrade opt-in, grouped navigation, business and receipt settings, category/channel suggestions, payment labels and exchange-rate defaults. | End-to-end standardization of the legacy forms, feedback and pagination. Custom payment instruments remain open. |
| 3. Inventory | SKU, photos, product families and variant attributes, audited counts, availability with awaited quantities, damage/missing incident counts and safe archiving. | Current unavailable-stock holding and disposition workflow. |
| 4. Purchases and imports | Manifest reservations, repeat receipts, charge locking, deterministic landed-cost allocations, and reconciliation of usable, damaged, missing and outstanding units. Legacy shipment receiving remains available. | Shipment plan amendments and separate financial settlement of damage and shortages. |
| 5. Sales and customers | POS, returns, online orders, stable contact IDs on sales, purchases and online orders, rename support and an unlinked-history review queue. | Review actual unlinked historical records with the owner. |
| 6. Finance | Additional cash, bank and mobile-money accounts, balance tracking, transfers, supplier and shipment payments, and reversals. | Other account types, selecting custom accounts during POS posting, and foreign-currency cash settlements. |
| 7. Reporting | Daily, weekly and period summaries, pending shipments and gross profit on the dashboard, and operational reports with matching filtered PDF/Excel exports. | Server-side pagination for high volumes and historical as-of account and stock balances. |

Keep loss and supplier-credit treatment separate from inventory reconciliation until the owner approves the posting policy. Foreign cash settlements also need explicit decisions on account currency, conversion date, bank fees, and any exchange gain or loss. The current ledger posts RWF amounts. Record original settlement currency, amount, captured conversion rate and posted RWF separately when extending it.

## Phase verification

| Phase | Areas reviewed and checks performed | Database impact |
| --- | --- | --- |
| Audit | Existing schema, route guards, dashboard forms and fixture paths. Checked the configured SQLite filename without opening or changing any private data. | None. |
| Foundation | Login, owner guard, existing role navigation, and database reopen. | Versioned schema with durable user and audit records. |
| Inventory | Product configuration, stock write paths, zero opening balance, SKU, adjustment and oversell rollback. | Product and stock ledger tables, counts, disposition and images. |
| Purchasing | Purchase and receipt forms, currency conversion and landed-cost rounding. Tested 100 units at RWF 2,900 landed per unit and rejection of excess receiving. | Purchase lines and currency snapshots, shipments, expense allocations and receipt references. |
| Sales | Checkout, online order and payment flows. Tested transaction rollback, one-time confirmation, balance enforcement and return refund calculation. | Sales, payments, online orders, retry keys and returns. |
| Finance | Account and transfer flows. Tested net balances, duplicate payment rejection, and posting reversal. | Accounts, money transactions and reversal events. |
| Reporting | Dashboard, report filters and export entry points. Validated that transfers leave sales and operating expenses unchanged. | Date indexes and read queries built on operational records. |

## Restructuring release checks

`pnpm lint`, `pnpm build`, and `pnpm test` passed. The suite retains all 14 baseline tests and adds seven regression tests. The initial migration fixture failed because it omitted the required reorder threshold. The corrected fixture verifies that version 12 requires explicit upgrade permission, and that the upgraded database preserves the legacy movement link and contact ID.

A production API smoke test used a disposable SQLite database. It covered owner login, denied anonymous access, legacy receiving, repeated manifest receipts and retry references, reconciliation, sale retry, dashboard totals, and both export formats. The filtered Excel rows matched the API report. Headless Chrome exercised the shipment page and mobile navigation at 390 px and the operational reports page at 1440 px.

## Phase 2 financial and operational delivery

| Workstream | Implemented | Remaining |
| --- | --- | --- |
| A. Discrepancies | Claim approval and rejection, applied purchase credits, verified RWF compensation, held damage, recovery and supplier returns, optional shortage closure, explicit losses and financial reversals. | Future-purchase credit balances, foreign-currency claim cash receipts, and a guided stock correction for recovery-dependent reversals. |
| B. Currency | RWF, CNY and USD native accounts, historical payable release, date and rate snapshots, realized settlement FX, and reversible two-leg exchanges with fees. | Historical as-of native balances and a documented period-end valuation policy. |
| C. POS | Eligible custom accounts, mixed collections, checked retry payloads, account-aware receipts, follow-up collections and refund routing. | Sales and customer refunds continue to settle in RWF. |
| D. Search and paging | SQL-paged operational and audit history, filters, stable sorting, count, page controls and cancellable searches. Sales and Finance use it inline. Operational report endpoints can return a page while exports include every matching row. | Existing purchase, shipment, stock, product and contact editing screens retain their original data loads. Some aggregate reports still materialize matching data before slicing the response. |
| E. Migration and security | Owner-protected endpoints, versioned forward upgrades with explicit opt-in, auditable decisions and atomic payments, settlement and stock operations. | Review the upgrade against a backup of the owner's database before enabling it. |

Prioritize a supplier-credit subledger for future purchases. It needs a separate accepted credit balance, native denomination, explicit application and reversal records, and reconciliation with existing payable credits so a claim cannot be collected twice.

### Phase 2 verification

`pnpm lint`, `pnpm build`, and `pnpm test` passed. The automated suite had 30 passing tests and zero failures, including the 21 baseline tests. It checked owner access, upgrade opt-in and preservation, claim compensation, loss and recovery, native credit, CNY and USD settlements, currency exchanges and reversals, mixed payments, refund routing and Kigali filtering before pagination.

A production smoke test used a disposable SQLite database. It checked owner login, rejection of anonymous and invalid requests, legacy and manifest receipts, financial resolution, mixed checkout retries, FX and native account balances, history paging, and PDF/Excel downloads. The filtered Excel rows matched the API report. Headless Chrome checked shipments, POS and claims at 390 px and reports and finance at 1440 px.

## Phase 3 delivery

| Area | Changes |
| --- | --- |
| Sales and contacts | Product-first checkout with live stock and prices, exact SKU selection, saved contact search and inline create, plus existing account-aware and mixed collections. |
| Catalog and purchasing | Essential product fields first, reusable suggestions, atomic preview-and-confirm XLSX/CSV import, browser-saved purchase drafts, exact fixed-point totals, explicit FX rate review and retry-safe purchase posting. |
| Receiving | Existing manifests and receipts with charge details and an automatically generated retry reference when the owner leaves the field blank. |
| Expenses and dashboard | A dedicated expense form, saved account and recent category suggestions, native amount preview, account balances, reversible paged expense history, category and date summaries, matching PDF/Excel exports, dashboard quick actions and unresolved exceptions. |

Receipt references and file attachments are optional. Attach a receipt while posting or from existing expense details. Drafts remain local to the current browser. Migrations 22 and 23 require the existing explicit upgrade opt-in.

`pnpm test` passed all 35 tests, including the 30 baseline tests. The new checks cover expense retry and reversal, native account deductions, exclusion of other outflows, category snapshots, filtered report totals, atomic import and purchase retry. The database reopen check verifies a posted expense and its account balance. `pnpm lint` and `pnpm build` also passed.

The production smoke test used disposable data and checked owner authorization, expense posting and reversal, matching expense PDF and Excel totals, purchase retry, product import and split receipts. Chrome checks covered expenses, POS and shipments at 390 px, and reports, CSV/XLSX previews and purchase draft save/resume at 1440 px.

## Phase 4 delivery

Use the [deployment guide](DEPLOYMENT_GUIDE.md) to provision a single service on a persistent volume. Use the [backup and restore runbook](BACKUP_AND_RESTORE.md) to verify snapshots, rehearse recovery and prepare explicitly approved upgrades. The [release gates](PRODUCTION_READINESS.md) track verified results and remaining deployment acceptance work.

## Follow-up: human-readable business transaction numbers

| Phase | Delivered | Exit evidence / remaining |
| --- | --- | --- |
| A. Schema and migration | Added separate Payment, Sale, Purchase, Shipment, Expense, Customer and Supplier number fields, stable backfills, unique indexes, and an atomic PostgreSQL counter function. UUIDs remain the internal relationship keys; payment provider references remain separate. | The additive v26-to-v27 migration ran successfully against a disposable schema-only restore with synthetic legacy rows. Original IDs remained unchanged, Kigali year-boundary dates were numbered using the Kigali year, and the next counter value followed the backfilled maximum. |
| B. Application surfaces | Added friendly numbers to API/store projections, searchable histories, dashboard activity, contact details, payment/sales/purchase/shipment/expense screens, receipts, and operational report rows used by PDF/Excel exports. | Authenticated API smoke checks returned all seven number types, distinguished provider references, found Sale/Purchase numbers through history search, returned a receipt PDF named with the Sale No., and produced Excel/PDF report downloads. |
| C. Verification | Added PostgreSQL store coverage for format, search, UUID preservation, receipts/reports, and nonreuse, plus concurrent allocation coverage. | 53/53 PostgreSQL-backed tests, TypeScript, targeted ESLint, production build, and disposable migration validation passed. Detailed evidence is in `TESTING_REPORT.md`. |

The application requires schema version 27. After explicit owner approval, the v26-to-v27 migration was applied to staging following a private backup that was restored successfully into a disposable database. Post-migration checks confirmed version 27, unchanged selected business-row counts, unique backfilled numbers, and the required application-role grants. A fresh development-server process returned readiness 200. Production remains unmigrated and requires separate approval and a verified backup. The application does not migrate automatically. Browser workflows were not exercised.
