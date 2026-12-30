# PostgreSQL backup and restore

BizFlow uses PostgreSQL exclusively. Use PostgreSQL's native tools for backups, restores and schema migrations. Treat archives as sensitive business data: store them outside the application directory, restrict access, encrypt off-server copies and never commit them.

## Back up a running application

Run from PowerShell with PostgreSQL client tools installed. The backup role must be authorized to read the selected schema; PostgreSQL may prompt for its password.

```powershell
$pgDump = 'C:\Program Files\PostgreSQL\18\bin\pg_dump.exe'
$pgRestore = 'C:\Program Files\PostgreSQL\18\bin\pg_restore.exe'
$backupDir = 'D:\BizFlowBackups'
$database = 'bizflow_staging'
$schema = 'bizflow_stage'
$snapshot = Join-Path $backupDir ("bizflow-{0}.dump" -f (Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss'))

& $pgDump --format=custom --schema=$schema --file=$snapshot --host=127.0.0.1 --username=postgres --dbname=$database
if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL backup failed.' }

& $pgRestore --list $snapshot | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL backup archive verification failed.' }
```

Restrict the backup directory ACL to the database operator, service account and system administrators. Schedule daily backups and copy verified archives to an encrypted off-server destination. Alert on backup failures and stale archives. Keep a protected pre-upgrade backup. Periodically restore an archive into a separate disposable database and verify the schema version, owner access, representative balances and history.

## Restore to a new database

1. Confirm the recovery point with the owner and create a new empty PostgreSQL database. Never test a restore over the active business database.
2. Ensure required roles exist. Restore the selected schema and its records into the new database with `pg_restore`. Use authorized administrative credentials and review any ownership/privilege options for the target environment.
3. Verify `bizflow_schema_version`, table/index presence, row counts, account balances, supplier/customer balances, stock valuation, expenses and receipts. Check the `bizflow_app` permissions required by the release.
4. Configure `DATABASE_URL` and `BIZFLOW_POSTGRES_SCHEMA` for the restored database. Start BizFlow only when the schema version exactly matches the application, then verify `/api/health/ready` and sign-in.
5. Record the archive, source and destination, operator, schema versions, verification results and cutover time. Keep the prior database intact until business reconciliation is complete.

## Apply a schema upgrade

Stop BizFlow writes and create a verified pre-upgrade backup. Review the matching transaction-protected SQL file under `scripts/migrations/postgres/` and run it as the schema owner or another authorized migration administrator. Never run DDL migrations through the application's `bizflow_app` login, change the version row manually or remove business records to address a schema mismatch.

After migration, verify the expected version row, new tables/indexes, and application-role permissions. For the v27-to-v28 migration (`v27-to-v28-view-owner-permissions.sql`), also verify that `bizflow_owner` has `SELECT` on `bizflow_stage.shipment_resolutions` and `bizflow_stage.stock_movements`. These are targeted view-owner permissions; do not replace them with broad table privileges or change object ownership. Confirm that the migration was run by a role authorized to grant these permissions. Restart the application and check readiness before allowing writes. If a rollback is required, restore the pre-upgrade archive into a separate database and point the service to it only after reconciling transactions made since the backup.

## Owner recovery

Use the email reset flow when available. For offline recovery, follow [Account recovery](ACCOUNT_RECOVERY.md); the recovery CLI updates the existing PostgreSQL owner transactionally and records an audit event.

Local legacy database files, if present, are not used by the PostgreSQL-only runtime and are not deleted by these procedures. Preserve them until the owner confirms that any needed records are available in PostgreSQL.
