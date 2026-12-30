# PostgreSQL Fresh Install Runbook (Version 27)

Use only for the confirmed first deployment into a **new empty production database**. Never apply this baseline to an existing schema, restored database, or database with business records. There is no automatic schema initializer in the application.

## 1. Provision roles and database

Using Neon’s secure administrative access, prepare the new PostgreSQL 18 database and these roles. Preserve the existing Neon administrative role `bizflow_migrator`; it remains the database owner/admin role and is not the application or restricted migration login. The database itself may remain owned by `bizflow_migrator`.

- `bizflow_owner`: `NOLOGIN`; owns `bizflow_stage` and its objects. Grant it `CREATE` on database `bizflow_jewelry` so it can create the schema. The baseline assumes this role with `SET ROLE bizflow_owner` before creating objects; it does not require this role to own the database.
- `bizflow_migrator_v27`: `LOGIN NOINHERIT`; restricted production migration login. Grant membership in `bizflow_owner` with `ADMIN FALSE, INHERIT FALSE, SET TRUE`. This permits explicit `SET ROLE bizflow_owner` without inheriting owner privileges by default or delegating owner membership.
- `bizflow_app`: `LOGIN NOINHERIT`; runtime only. Do not make it an owner or a member of either migration/admin role.
- Optional `bizflow_backup`: separate read-only backup identity with provider-compatible `pg_dump` privileges.

Keep the existing `bizflow_migrator` administrative credential separate from `bizflow_migrator_v27`. Store credentials in an approved password manager or provider secret manager, and never put migration credentials in Vercel, shell history, project files, or this runbook. Revoke database `CONNECT` and `TEMPORARY` from `PUBLIC`, then grant `CONNECT` only to the approved identities that need database connections: the Neon administrative role, `bizflow_migrator_v27`, and `bizflow_app`. The `NOLOGIN` owner does not connect directly. Revoke `CREATE` on `public` from `PUBLIC`. Configure TLS, network access and provider access controls.

## 2. Apply baseline exactly once

Verify the database is newly created and the `bizflow_stage` schema is absent. From a trusted workstation with PostgreSQL 18 client tools, connect using the restricted migration login. Supply its password at the prompt; do not place a credential-bearing URL in the command, a project file, or Vercel:

```powershell
$env:PGCONNECT_TIMEOUT = '10'
psql "host=<Neon direct endpoint> dbname=bizflow_jewelry user=bizflow_migrator_v27 sslmode=verify-full" -W -X -v ON_ERROR_STOP=1 -f 'scripts/migrations/postgres/baseline-v27-clean-install.sql'
```

The script uses `SET ROLE bizflow_owner`, checks that `bizflow_app` exists, fails if `bizflow_stage` already exists, creates the schema, applies the complete v27 DDL, inserts one version marker and applies runtime grants in a transaction. Do not rerun after success. If it fails, check whether PostgreSQL rolled back; stop and inspect before retrying. Do not manually set the version row.

## 3. Verify ownership and privileges

Run catalog checks using an authorized verification role; do not print credential-bearing connection strings:

```sql
SELECT version FROM bizflow_stage.bizflow_schema_version;
SELECT count(*) AS tables FROM pg_catalog.pg_tables WHERE schemaname = 'bizflow_stage';
SELECT count(*) AS indexes FROM pg_catalog.pg_indexes WHERE schemaname = 'bizflow_stage';
SELECT count(*) AS constraints
FROM pg_catalog.pg_constraint c
JOIN pg_catalog.pg_class r ON r.oid = c.conrelid
JOIN pg_catalog.pg_namespace n ON n.oid = r.relnamespace
WHERE n.nspname = 'bizflow_stage';
SELECT count(*) AS functions
FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'bizflow_stage';
SELECT n.nspowner::regrole AS schema_owner
FROM pg_catalog.pg_namespace n WHERE n.nspname = 'bizflow_stage';
```

Expected from the verified PostgreSQL 18 baseline: exactly one version row at 27, 37 tables, 104 indexes, 524 constraints and 3 functions. Confirm the schema, tables, identity sequences, and helper function belong to `bizflow_owner`; `bizflow_app` has schema USAGE but no CREATE; the app can SELECT the version marker but cannot INSERT/UPDATE/DELETE it; PUBLIC has no schema/table/sequence grants and no execute privilege on BizFlow functions. The four identity sequences grant USAGE to the app. Review explicit table DML from the baseline before release.

## 4. Test application connectivity

Set only the runtime variables in Vercel Production encrypted settings:

```text
DATABASE_URL=<provider TLS direct or session-mode URL for bizflow_app>
BIZFLOW_POSTGRES_SCHEMA=bizflow_stage
```

Use explicit certificate/hostname verification (`sslmode=verify-full`) supported by the provider and deployment. Never use a transaction-mode pool endpoint with this worker: it sets session search_path and timezone. From a staging deployment, verify encrypted TLS in database statistics, `/api/health/ready`, login, a rolled-back reference-number test and one synthetic transactional write/read. Confirm the runtime role cannot mutate the schema marker or create objects.

## 5. Backups and launch

Before accepting production data, configure managed automated backups and a retention/PITR window matching approved RPO/RTO. Take a custom-format logical backup, verify it with `pg_restore --list`, and restore it to a separate database. Check schema marker, grants, representative balances and file/image digests. Keep an encrypted off-provider copy and document restore steps. See `docs/POSTGRESQL_PRODUCTION_SECURITY_AND_PROVISIONING.md` for recovery procedure.

## Existing database stop rule

If the database is not empty, `bizflow_stage` exists, a marker is present, or prior history is uncertain: **stop**. Do not apply this file. Take a read-only inventory and follow the manual DBA review path. A fresh baseline does not repair or adopt an existing database.

