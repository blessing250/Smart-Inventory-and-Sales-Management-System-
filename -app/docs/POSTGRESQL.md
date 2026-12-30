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

## PostgreSQL integration tests

Tests require an isolated disposable PostgreSQL database named `bizflow_test_` followed by exactly 12 hexadecimal characters. Restore only the schema objects from a reviewed BizFlow backup, without business table data, and ensure the schema version matches the checked-out application release. Release 27 requires schema version 27; apply `v26-to-v27-business-reference-numbers.sql` only to the disposable test database after restoring version 26. Set `BIZFLOW_TEST_POSTGRES_SCHEMA=bizflow_stage` and `BIZFLOW_TEST_POSTGRES_URL` to a dedicated test-role connection that can truncate and seed the test schema. The test fixture refuses other database names and truncates its BizFlow tables between tests. Vitest runs database test files serially to prevent fixture collisions.

Never point `BIZFLOW_TEST_POSTGRES_URL` at staging or production. The test suite creates and deletes synthetic records in the configured database. Schema version 27 is required for the current release.

## Existing PostgreSQL staging database

The PostgreSQL application uses `bizflow_staging.bizflow_stage`. Its approved v24-to-v25, v25-to-v26 and v26-to-v27 migrations are applied. A process that had cached the v26 schema mismatch was restarted; readiness then returned 200. Production is separate and must be migrated only with explicit approval.
