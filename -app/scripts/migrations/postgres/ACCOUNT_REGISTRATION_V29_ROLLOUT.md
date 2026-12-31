# BizFlow account registration: version 29 rollout

This migration changes the schema from 28 to 29. It is a reviewed operator action; application startup does not run it. Never use the v27 clean-install baseline against an existing database.

## Migration contents and rollback

- Existing user rows and roles remain unchanged. Existing users receive `status = 'active'` and `security_version = 0`; no employee is promoted.
- The migration adds account status and approval metadata, case-insensitive email uniqueness, and an indexed registration rate-limit table.
- It grants `bizflow_app` only `SELECT`, `INSERT`, `UPDATE`, and `DELETE` on the new rate-limit table. It does not change roles or database ownership.
- All DDL and the schema marker change run in one transaction. A failure before commit rolls the migration back. The version guard refuses anything other than exactly one version 28 row.
- Do not run an automatic down migration after registrations or approvals. An application rollback to a version 28 binary will refuse schema version 29. Fix forward; restore a pre-migration backup only with an approved recovery plan after writes are stopped and post-backup registrations are reconciled.

## Prepare a protected psql service

Install PostgreSQL 18 client tools and use a private libpq service file and password file. Restrict both files to the operator account. Configure the service entry with the target host, database, TLS root certificate, and `sslmode=verify-full`; configure the password file with the migration login. Do not put credentials in shell commands, project files, or shell history.

From the `-app` directory in PowerShell, set the service-file paths and select the staging service first:

```powershell
$env:PGSERVICEFILE = 'C:\secure\postgres\pg_service.conf'
$env:PGPASSFILE = 'C:\secure\postgres\pgpass.conf'
$env:PGSERVICE = 'bizflow-staging'
$psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
& $psql --no-psqlrc --no-password --set=ON_ERROR_STOP=1 --dbname='service=bizflow-staging' --command='SET ROLE bizflow_owner' --file='scripts/migrations/postgres/v28-to-v29-secure-account-registration.sql'
if ($LASTEXITCODE -ne 0) { throw 'Staging migration failed; preserve the psql exit status and stop.' }
```

Run the same reviewed command against the production service name only after staging acceptance, verified backup/PITR, and the production change window are approved. Replace both service references with the approved production service. Do not run this command from a GitHub event or application startup.

## Staging acceptance

1. Confirm the service points to the intended staging database and schema, PostgreSQL 18, and TLS uses `verify-full` with a trusted CA.
2. Confirm schema version 28 and review case-insensitive duplicate-email query results before running the migration.
3. Apply the migration once with the restricted migration login and `SET ROLE bizflow_owner`.
4. Verify version 29, existing admin and employee role/status preservation, unique email index, and the exact `bizflow_app` grants below.
5. Deploy the feature branch to an isolated Preview deployment connected only to staging. Register the first owner if staging has no administrator. Register an employee, verify pending sign-in fails, approve it, verify operational workflows work, and verify settings/history/employee administration are denied to the employee. Deactivate and reactivate the employee and verify old sessions stop working.
6. Verify the Preview deployment has no production database or production secrets. Run the full test suite only against the isolated disposable test database.

## Production sequence

1. Confirm the release branch passed staging acceptance and CI. Keep `DATABASE_URL` on the restricted `bizflow_app` runtime login with `sslmode=verify-full`; keep migration access out of Vercel runtime settings.
2. Take and verify a provider backup/PITR checkpoint. Confirm production is at schema 28, inspect duplicate-email results, and record current role/status counts.
3. During the approved change window, apply the migration once with the protected psql service and migration login. Stop if any precondition, SQL statement, or post-migration verification fails.
4. Deploy the reviewed application build after the schema is at 29. Keep the release rollback-compatible with schema 29; do not promote a version 28 binary.
5. Check `/api/health/ready`. If no admin exists, register the first owner at `/register/owner`; the page is hidden after an admin exists. Have employees use `/register/employee`, then approve accounts in **Dashboard → Employees**.
6. Verify owner and employee login, admin-only routes, operational employee routes, session invalidation after a status change, and audit events. Do not create synthetic financial records in production.

## Read-only verification SQL

Run after migration and application acceptance. These statements do not change data.

```sql
SELECT version FROM bizflow_stage.bizflow_schema_version;

SELECT id, name, email, role, status, created_at
FROM bizflow_stage.users
WHERE role = 'admin'
ORDER BY created_at, id;

SELECT id, name, role, status, approved_by, approved_at,
       status_changed_by, status_changed_at, security_version
FROM bizflow_stage.users
ORDER BY role, status, created_at;

SELECT role, status, count(*) AS account_count
FROM bizflow_stage.users
GROUP BY role, status
ORDER BY role, status;

SELECT indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'bizflow_stage'
  AND indexname IN ('users_email_case_insensitive_unique', 'users_role_status_created_idx');

SELECT privilege_type
FROM information_schema.role_table_grants
WHERE grantee = 'bizflow_app'
  AND table_schema = 'bizflow_stage'
  AND table_name = 'registration_rate_limits'
ORDER BY privilege_type;

SELECT action, count(*) AS event_count
FROM bizflow_stage.audit_log
WHERE action IN ('owner.registered', 'employee.registered', 'employee.approved',
                 'employee.rejected', 'employee.deactivated', 'employee.reactivated')
GROUP BY action
ORDER BY action;
```
