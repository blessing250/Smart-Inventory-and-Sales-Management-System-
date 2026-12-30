# Historical assessment: earlier SQLite delivery

This report records an earlier project state and is retained for audit history. It does not describe the current database implementation. BizFlow now supports PostgreSQL only; SQLite-specific statements below refer to that historical delivery.

## SQLite delivery on `blessing`

This branch started from the original dashboard prototype. It now uses the existing SQLite implementation from the repository's migration history. The App Router delegates to feature pages and owner-protected handlers. The versioned SQLite store owns the transactions, and shared validation and integer money utilities serve the UI and API. The Spring implementation remains available on its own branch.

The delivery removes the prototype in-memory store, disconnected Prisma schema, starter assets and staff routes. Production SQLite files and their WAL sidecars were left in place. Applying upgrades to a business database requires a verified backup and explicit approval. [Backup and restore](BACKUP_AND_RESTORE.md)

The dashboard navigation now identifies Sales / POS, selects the most specific page for nested routes, and offers a keyboard skip link. The first remaining shipment enhancement is an audited amendment flow for reservations after a manifest is planned. The application currently prohibits editing historical receiving events through that workflow.

`pnpm lint`, `pnpm build` and `pnpm test` passed on this checkout. Vitest executed 41 tests across four files, including three receipts against one manifest, charge allocation, damage and shortages, account and stock integrity, and SQLite upgrade safety. A production-build HTTP smoke test used a fresh disposable SQLite file and checked the anonymous guard, owner sign-in, dashboard, catalog, shipment routes and readiness. Full desktop and mobile browser acceptance and an upgrade rehearsal using a representative approved backup remain open.

## Restructuring review

The App Router now runs against the versioned SQLite store. Owner authorization, stock transactions, expense postings, returns and initial reports were already in production code when this review began. The chief shipment limitation was one receipt per shipment and purchase line, coupled with closing the shipment on receipt. Contact history matched names. Product grouping and operational exports were absent.

The review covered dashboard pages and styling, route handlers and authorization, data access, SQL migrations, validation, calculations, tests, configuration, dependencies and the linked project documents. The project later removed the disconnected Prisma prototype, its starter calculations and the unreferenced Next.js starter graphics.

## Historical prototype assessment

The application uses Next.js App Router, React, TypeScript, Tailwind, NextAuth credentials, Zod and Vitest. Route handlers call a process-local data store. The Prisma model is for SQLite and is disconnected from those handlers. The repository contains no database migrations or checked-in database.

| Decision | Findings |
| --- | --- |
| Retain | Existing navigation, product and transaction forms, RWF formatting, password hashing, report export libraries, and existing REST entry points. |
| Improve | Require owner access on all business routes, make writes durable and atomic, validate transaction totals and related records, and derive reports from dated sales and actual cost. |
| Remove | Demo credentials and grocery fixtures from normal business use, employee administration from the owner workflow, and duplicate fixture data once its remaining UI dependencies are replaced. |
| Add | Suppliers, customers, purchase and receipt separation, shipment allocations, landed cost, POS payments and returns, online orders, accounts, expenses, audit history, and owner settings. |
| Database | Keep the existing SQLite deployment model initially. Add versioned schema changes and retain existing identifiers and transactional history. Separate stock events, payment allocations, and account activity. |

Purchase creation currently receives stock immediately. A sale with duplicate product lines can oversell because the checks run before any stock is deducted. Payments can reference missing sales and exceed receivables. Direct stock edits and product deletion can break the movement history. Dashboard and reports use all-time totals, and their profit measure subtracts purchases from revenue.

The source tree cannot establish whether a private SQLite database or live server contains business records. A live server's in-memory records need to be extracted before restarting it. Legacy stock balances, incomplete sale lines, payment statuses and original costs require reconciliation before importing them as historical fact. Preserve existing databases and data files during the transition.

The configured legacy SQLite filename was absent under both the application directory and the Prisma schema directory when checked. The new runtime opens a separate file and rejects an unversioned database that already contains tables. No legacy database was modified or imported.
