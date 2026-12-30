# PostgreSQL Production Readiness

**Audit date:** 2026-12-24  
**Classification: NOT READY for production cutover.** The current application/test schema can be verified at version 27, but the actual production database was intentionally not contacted and its version remains unknown. The repository also lacks a clean-install schema baseline and migrations before version 24.

No production connection was used. No production data or schema was changed. No production migration, backup, restore, or deployment was performed.

## 1. Current database architecture

- The application uses PostgreSQL through `pg` (`backend/database/postgres-db.ts`, `backend/database/postgres-worker.mjs`). There is no Prisma or Drizzle layer and no automatic DDL migration runner.
- `backend/database/schema-version.ts` sets `BUSINESS_SCHEMA_VERSION = 27`. On a process's first database connection, the worker sets the schema search path and UTC timezone, reads `bizflow_schema_version`, and rejects anything except exactly one version-27 row. The gate is an application-readiness check; it does not migrate the database.
- Schema tracking is one `bizflow_schema_version` row, not a per-migration history/checksum table. Each available SQL migration checks its expected prior version, then updates that row inside its transaction.
- Runtime configuration is `DATABASE_URL` and `BIZFLOW_POSTGRES_SCHEMA`. SQL values are parameterized. The schema identifier is restricted to lowercase letters, digits and underscores and cannot begin with `pg_`.
- Mutating operations use explicit transactions and a schema-wide PostgreSQL advisory transaction lock. Read-only report transactions use repeatable-read/read-only mode.
- The worker creates one `pg.Client` per cached `PostgresDatabase` instance, not a `pg.Pool`. The client sets session-level `search_path` and timezone once when it connects. Connection, statement, lock, and idle-transaction timeouts are configured.
- Product images and expense receipt bytes are stored in PostgreSQL; the current app does not require a local filesystem volume for those objects.

### Safe local observation

The local workstation's separate staging database was identified as loopback-only before access. A read-only query reported PostgreSQL `180007` (18.7) and schema version 27. This is evidence about **local staging only**, not production. A schema-only export was taken from that local staging schema; it contained no business rows. The application's restricted role could not dump a protected table, so the export used the local schema owner. No production URL or credential was used.

## 2. Version 27 requirement

Schema 27 is required before business requests can succeed. Starting the application against an older or newer schema returns an unavailable/schema mismatch response. There is no feature-by-feature fallback for earlier versions.

The audit did not inspect the actual production database. Existing notes about staging/production age are not evidence of today's production version. An authorized, read-only production inventory is still required during the approved deployment process.

## 3. Migration inventory and review

Only three tracked PostgreSQL migration files are present. They cover versions 24 through 27; there are no tracked migrations or baseline schema files for versions 1 through 23.

| Migration | Changes | Safety, data, and rerun notes |
| --- | --- | --- |
| `v24-to-v25-account-reconciliation.sql` | Creates `account_reconciliations`, `account_reconciliation_entries`, and `account_reconciliation_adjustments`, including foreign keys to accounts/users/reconciliations, check/unique constraints, lookup indexes, and application-role grants. | No existing business rows are transformed or deleted. Requires schema version exactly 24 and prerequisite users/accounts tables. Runs transactionally and verifies version 25. Not rerunnable after success; the version/object guards reject a second run. No down migration exists. |
| `v25-to-v26-product-cost-correction.sql` | Creates the product cost correction audit ledger, checks cost/value arithmetic and reason limits, adds a product/time index, grants app `SELECT`/`INSERT`, and advances the marker. | No existing business rows are transformed or deleted. Requires version 25, products/users, and the application role. Transactional, version/permission verified, and deliberately rejects reruns. No down migration exists. |
| `v26-to-v27-business-reference-numbers.sql` | Adds payment, sale, purchase, shipment, expense, and contact reference fields; creates the business reference sequence table and `SECURITY DEFINER` allocator; backfills numbers by Kigali year/contact kind; adds required checks, `NOT NULL` rules, unique indexes, grants, and version marker. It derives provider references from the old payment reference field without dropping or overwriting that old field. | No `DROP`, `DELETE`, `TRUNCATE`, or column removal found. Existing rows are updated in new fields. Transactional and validates required backfills, uniqueness constraints and function/column grants. It is not rerunnable after success. Bad/unparseable historical timestamps, unexpected contact kinds, duplicate existing target objects, or uniqueness failures abort the transaction. No down migration exists. |

### Migration risks

- All three scripts hard-code schema `bizflow_stage` and role `bizflow_app`. A production database must use these names or a separately reviewed migration variant must be prepared. Do not set the version row manually to bypass missing migrations.
- The v27 migration adds columns, backfills entire transaction/contact tables, changes several columns to `NOT NULL`, and builds unique indexes inside one transaction. Those DDL/data operations take table locks and can block writes for the migration duration. Estimate table size, check data validity and rehearse on a recent production-like copy before scheduling a maintenance window.
- The migration versions are strictly sequenced and expected to start at 24. Because versions 1–23 and a baseline schema are absent from this repository, the repository alone cannot create a clean database or upgrade an arbitrary earlier schema to 27.
- Successful SQL commits cannot be reversed with a supplied down script. Recovery is a verified pre-migration restore to a separate database, followed by a controlled cutover and reconciliation. Do not rerun a migration after an uncertain disconnect until the version and resulting objects are checked read-only.
- SQL scripts use `BEGIN`, version/object preconditions, and `ON_ERROR_STOP`; failures before commit roll back. They require a privileged migration/schema-owner role, not the runtime application role.

## 4. Isolated PostgreSQL test environment

A disposable PostgreSQL 18 Docker container was prepared locally. It binds only to `127.0.0.1:55433`, uses local-only trust authentication, and has database name `bizflow_test_a7464a314d89`, which matches the fixture's strict test-database guard. It was initialized from the local staging schema **without business table data**, then its schema marker was seeded to 27. The test database was verified to contain zero products before tests.

For the executed test run, `BIZFLOW_TEST_POSTGRES_URL` and `BIZFLOW_TEST_POSTGRES_SCHEMA=bizflow_stage` were set only in the test process and removed afterward. No production credential was used. The container remains local and contains synthetic rows left by the final test fixture.

**Test fixture behavior:** `resetPostgresTestDatabase()` truncates all BizFlow tables except `bizflow_schema_version` before each data-store test, then seeds synthetic accounts/settings. The suite was run only against the guarded disposable `bizflow_test_...` database. No staging or production table was truncated. This is the existing test convention and is a necessary qualification to the broad “do not reset any database” safety wording; if that wording was intended to prohibit resets even in a newly created test-only DB, do not run this suite again without an alternative non-truncating fixture.

## 5. Database test results

- `pnpm test`: **9 files, 72 tests passed** against the isolated local PostgreSQL 18 schema-27 database.
- The first isolated run found one test expectation mismatch for image bytes: a worker-thread structured clone returns `Uint8Array`, while the test expected a `Buffer` instance. The store's declared image type and API route already consume `Uint8Array`. The test assertion was corrected to compare the same bytes as `Uint8Array`; no application/business logic changed. The full suite then passed.
- The database suite covers persistence, sales, payments, refunds, inventory, purchases, expenses, shipments, orders, contacts, reconciliation, audit-related behavior, image/receipt storage, and password recovery on the schema-27 fixture.
- The tests did **not** execute migrations 24→25→26→27. The source database and disposable copy were already schema 27; creating a safe version-24 baseline is blocked by missing initial schema history.
- Vitest emitted a future Vite native-config-loader warning for `vitest.config.ts`; tests still completed successfully.

## 6. PostgreSQL/provider compatibility

- Local staging and the disposable suite used PostgreSQL 18.7 / PostgreSQL 18. The project does not declare a supported minimum/maximum PostgreSQL server version. Select a managed provider/version compatible with PostgreSQL 18 or verify the chosen version with the full isolated suite before production.
- No managed provider, region, SSL policy, endpoint allowlist, or server connection limit was available to verify. `pg` takes connection parameters from `DATABASE_URL`; cloud TLS requirements therefore need to be encoded in the provider URL/CA configuration and verified in staging.
- Integer monetary values are handled as PostgreSQL `BIGINT`/exact integers in the driver; purchase rates and original-currency amounts follow the existing app's scaled-integer rules. Timestamps are stored/processed with explicit UTC/Kigali conversions. Preserve those representations; do not introduce database float conversions.
- Runtime and schema-owner/migration roles should be separate. Migration SQL expects `bizflow_app` and grants only the specific table/function operations it needs. Backups require a separately authorized role that can read the entire schema; a runtime role may not have sufficient rights for schema export.

## 7. Connection-pooling recommendation

Each warm Vercel process has a cached `PostgresDatabase` with a single `pg.Client`; the number of connections can still grow with serverless instance count. The current code has no application pool-size control and Vercel concurrency can create enough independent clients to exceed a small managed PostgreSQL connection cap.

Before launch, calculate a provider connection budget from maximum Vercel instances, other clients, and administrative headroom. Prefer the provider's serverless-compatible **session-preserving** pooler/endpoint when the direct connection budget is insufficient. The worker executes session-level `SET search_path` and `SET TIME ZONE` at connect time; a transaction-mode pooler can switch server sessions between transactions and lose those settings. Use transaction pooling only after verifying a safe startup-parameter or transaction-local configuration and passing all PostgreSQL tests. Do not add `pg.Pool` blindly: one pool per serverless instance can increase, rather than cap, total connections.

## 8. Backup and recovery strategy

Use the existing [backup and restore runbook](BACKUP_AND_RESTORE.md) with a separate authorized backup role:

1. Before an approved migration, pause writes and create a custom-format full-schema/data `pg_dump` archive to restricted storage. Never write it into Git or the application deployment directory.
2. Verify the archive with `pg_restore --list`; record its size/checksum and copy an encrypted version off-server.
3. Rehearse restoring it into a **new disposable database**, not over the active database. Verify schema version, schema objects, owner access, representative row counts, balances, inventory, attachments, and history.
4. If a migration fails before commit, stop and inspect the error/version; the transaction should roll back. If commit status is uncertain, inspect version and objects read-only before any retry.
5. If recovery is required after commit, freeze writes, restore the pre-migration archive into a new database, reconcile business transactions created after the backup, and only then approve a service cutover. Do not replay sales/payments blindly; use transaction/reference history and idempotency keys to prevent duplicate financial entries.

No production backup was taken or restored during this phase.

## 9. Production environment variables (names only)

- Required application settings: `DATABASE_URL`, `BIZFLOW_POSTGRES_SCHEMA`.
- Test-only local settings: `BIZFLOW_TEST_POSTGRES_URL`, `BIZFLOW_TEST_POSTGRES_SCHEMA`.

Do not place test variables in Vercel production. Use provider-encrypted secrets for the application URL and keep backup/migration credentials separate from runtime credentials. No values are included here.

## 10. Ordered production migration plan

### Safe before the deployment window

1. Select the managed PostgreSQL provider, region and PostgreSQL version; define SSL/CA, private networking, backup/PITR and connection budget.
2. Obtain a reviewed, authorized schema baseline for the actual current version. The tracked repository does not contain versions 1–23 or a clean-install baseline. If the production schema is below 24, stop until the missing migration path is supplied and reviewed.
3. Provision a separate database and roles. Use a schema owner/migration role for DDL and a restricted `bizflow_app` runtime role. Confirm the migration's hard-coded schema/role names match the target.
4. Restore/provision the baseline into a disposable database. Verify the schema marker and all expected tables/indexes/grants before considering migrations.
5. Restore a recent production-like backup into another disposable database. Preflight timestamp casts, contact kinds, existing reference-object collisions, null/duplicate conditions, counts, and migration runtime/locks.
6. Rehearse each applicable SQL file in order from its exact expected version; verify schema version and objects after each. Do not stamp a version to skip missing steps.
7. Run the complete test suite and application staging smoke workflows using only the disposable/staging URL.

### Manual approval required; production window only

8. Confirm the observed production version using an authorized read-only inspection during the approved change process; do not infer it from code or old notes.
9. Take and verify the pre-migration production backup; confirm off-server copy, recovery point, owner approval, and write-freeze window.
10. If and only if the actual schema is 24, apply v24→25, v25→26, v26→27 in order as migration owner. If it is 25 or 26, start at the matching file. Any other version is a stop condition pending a reviewed path.
11. Verify version 27, number backfills, unique indexes, function/app-role grants, and representative historical records. Restart app instances so their initial schema checks run against the new version.
12. Confirm `/api/health/ready`, authenticate, and perform approved smoke checks. Compare business balances, inventory, references, reports, and audit history with pre-migration baselines before resuming writes.

### Runtime automation

13. Vercel application startup may perform the existing schema-version/readiness check. It must **not** run DDL automatically. All migrations require a separately reviewed operator action and explicit approval.

## 11. Findings and outstanding blockers

| Severity | File/module | Evidence | Recommended fix |
| --- | --- | --- | --- |
| **Critical** | `scripts/migrations/postgres/`, schema baseline | Only v24→25, v25→26, v26→27 are tracked; no baseline or v1–23 history exists. | Obtain/add a reviewed baseline and complete migration path before provisioning or upgrading a database below v24. |
| **Critical** | Production database state | No production connection was made by design, so current schema version, data validity, provider config, grants and backup state are unknown. | During an approved deployment window, perform read-only production inventory, then require the preflight/backup gates above before any migration. |
| **High** | `v26-to-v27-business-reference-numbers.sql` | Hard-coded `bizflow_stage`/`bizflow_app`, whole-table backfills, `NOT NULL` changes, and non-concurrent unique-index creation. | Verify exact names, preflight data, rehearse on a recent copy, estimate locks, and schedule a write-freeze migration window. |
| **High** | `backend/database/postgres-db.ts`, `postgres-worker.mjs` | One direct client per serverless process; session settings are set once at connect. No pooler/connection cap is configured. | Select and test a provider session-preserving pooler or prove direct-connection limits under Vercel concurrency. |
| **High** | Backup/role configuration | Application role lacks rights to dump at least one protected table; migration grants also require an owner role. | Create dedicated least-privilege runtime, migration-owner and backup roles; rehearse backup with the backup role. |
| **Medium** | `schema-version.ts`, migration files | Single version marker; no checksums/history table and no down migrations. | Keep migrations manual, serialized, backed up and separately recorded in the release/change log. Restore forward/backward via a new database, not ad hoc reversal SQL. |
| **Medium** | Provider configuration | Local PostgreSQL 18.7 passed tests, but provider/version/TLS/pooler/connection cap are not selected or verified. | Complete provider-specific TLS, region, connection and restore checks in staging. |

## 12. Final classification

**NOT READY for production cutover.** The current schema-27 application passes all 72 database-backed tests against an isolated PostgreSQL 18 test database, and the migration files from 24 through 27 are transaction-protected. However, the production version is unknown, no baseline/migrations below version 24 are tracked, managed-provider network/pooling/backup settings are unverified, and migration behavior was not executed against a version-24 disposable baseline.

The isolated test result verifies current schema-27 behavior only. It does not establish production schema state or approve a production migration.
