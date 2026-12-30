# PostgreSQL

PostgreSQL is BizFlow's only supported application database. The application requires a pre-provisioned BizFlow schema at the exact release version and does not create, import or upgrade a schema at startup.

## Configure the app

Set these server-only values in `.env` or the service manager, then restart BizFlow:

```dotenv
DATABASE_URL=postgresql://bizflow_app:<encoded-password>@127.0.0.1:5432/bizflow_staging
BIZFLOW_POSTGRES_SCHEMA=bizflow_stage
```

Use a dedicated application login with only the permissions required by the BizFlow schema. Keep schema ownership with an administrative role. Do not expose the connection string to the browser or commit it to source control. The `BIZFLOW_DATABASE` selector is no longer used.

The worker checks `bizflow_schema_version` when it first connects. A missing, old or newer version prevents business requests rather than silently creating or modifying tables. Apply reviewed SQL migrations as the schema owner, take and verify a backup first, then restart the app.

## Inspect the database

Register the PostgreSQL server in pgAdmin using its host, port and authorized credentials. Open the configured database and expand **Schemas → bizflow_stage → Tables**. Treat all database records and backups as private business data.

## Back up and restore

Use the [PostgreSQL backup and restore runbook](BACKUP_AND_RESTORE.md). Create custom-format backups with PostgreSQL tools, keep a protected off-server copy and periodically test restoration into a separate database. Never restore over the active business database to test an archive.

## Forward migrations

The v24-to-v25 migration adds the account-reconciliation tables and was applied to the authoritative `bizflow_staging.bizflow_stage` schema after an approved backup. The v25-to-v26 migration adds the audited product-cost-correction ledger and grants `bizflow_app` only `SELECT` and `INSERT` on it. Both scripts are transaction-protected and do not rewrite existing purchase, sale or stock history.

After a restricted backup and archive verification, the v25-to-v26 migration was applied transactionally to staging as `postgres`. Read-only verification confirms schema version 26, the product-cost-correction table, and `bizflow_app` `SELECT`/`INSERT` grants (without `DELETE`). A fresh app process returned ready. A process that had already cached the failed v25 connection still returned 503 and must be restarted.

The v26-to-v27 migration adds business reference numbers and was applied transactionally to staging after explicit approval. The restricted pre-migration archive was restored successfully to a disposable database; post-migration checks confirmed version 27, unchanged selected business-row counts, unique backfilled numbers, and the necessary `bizflow_app` permissions. The development server was restarted and `/api/health/ready` returned 200. Production remains at its prior schema until separately approved and migrated.

The v27-to-v28 migration, `v27-to-v28-view-owner-permissions.sql`, grants `bizflow_owner` only `SELECT` on `shipment_resolutions` and `stock_movements`, which are required by views owned by that role. It checks the expected schema version and required objects, updates the schema version transactionally, and verifies the resulting permissions. It was executed against a disposable PostgreSQL test database; version 28 and the two required grants were verified. The full application test suite passed (103 tests across 17 files). This does not establish that staging or production has been migrated. Apply the migration only after an independently verified backup and authorization by the appropriate migration administrator.

## PostgreSQL integration tests

Tests require an isolated disposable PostgreSQL database named `bizflow_test_` followed by exactly 12 hexadecimal characters. Restore only the schema objects from a reviewed BizFlow backup, without business table data, and ensure the schema version matches the checked-out application release. Release 28 requires schema version 28. When preparing a disposable database from version 26, apply `v26-to-v27-business-reference-numbers.sql` followed by `v27-to-v28-view-owner-permissions.sql`. When starting from the v27 baseline, apply `v27-to-v28-view-owner-permissions.sql`. Set `BIZFLOW_TEST_POSTGRES_SCHEMA=bizflow_stage` and `BIZFLOW_TEST_POSTGRES_URL` to a dedicated test-role connection that can truncate and seed the test schema. The test fixture refuses other database names and truncates its BizFlow tables between tests. Vitest runs database test files serially to prevent fixture collisions.

Never point `BIZFLOW_TEST_POSTGRES_URL` at staging or production. The test suite creates and deletes synthetic records in the configured database. Schema version 28 is required by the current application code.

## Existing PostgreSQL staging database

The PostgreSQL application uses `bizflow_staging.bizflow_stage`. Its approved v24-to-v25, v25-to-v26 and v26-to-v27 migrations are documented as applied. The v27-to-v28 migration has been tested against a disposable database, but staging version 28 has not yet been verified. Confirm the actual staging schema version and apply the reviewed v27-to-v28 migration only after a verified backup and appropriate authorization. Production is separate and must be migrated only with explicit approval.
