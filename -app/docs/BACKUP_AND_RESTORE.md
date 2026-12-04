# Backup and restore

## Back up a running application

```powershell
$live = 'D:\BizFlowData\bizflow.sqlite'
$snapshot = Join-Path 'D:\BizFlowBackups' ("bizflow-{0}.sqlite" -f (Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss'))
node scripts/database.mjs backup $live $snapshot
if ($LASTEXITCODE -ne 0) { throw 'BizFlow backup failed.' }
node scripts/database.mjs verify $snapshot
if ($LASTEXITCODE -ne 0) { throw 'BizFlow backup verification failed.' }
```

The command uses SQLite's online backup API, checks the schema version, integrity and foreign keys, and then publishes the checked file. The source may be open and in WAL mode. The result reports UTC time, schema version and size. Failure returns a nonzero exit code. Check each exit code before continuing to the next step.

Schedule daily backups with Task Scheduler or the host service manager. Copy verified snapshots to a private encrypted off-server destination through the host backup job and alert on either step failing. Start with a proposed retention of 14 daily and 8 weekly snapshots, subject to owner approval. Review storage and recovery needs before enabling deletion, and rehearse restoring off-server copies periodically. Keep a separately protected pre-upgrade snapshot.

## Restore or prepare an upgrade

1. Confirm the recovery point with the owner. Stop the service and any other writers before a real cutover. Preserve the current database and its SQLite sidecars in place. If readable, take and verify a new online backup of it first.
2. Recover the selected snapshot to a private location and run `node scripts/database.mjs verify ABSOLUTE_BACKUP_PATH`. Compare its schema version with the application release. The CLI accepts recognized BizFlow schemas. The running application requires its current version.
3. Run `node scripts/database.mjs restore ABSOLUTE_BACKUP_PATH ABSOLUTE_NEW_DATABASE_PATH`. Existing files are protected by exclusive destination publication. Validate the restore first in a disposable instance and check record counts, accounts, supplier and customer balances, stock valuation, expenses and receipts.
4. For an older schema, obtain explicit owner approval and run `node scripts/database.mjs upgrade ABSOLUTE_VERIFIED_BACKUP_PATH ABSOLUTE_NEW_DATABASE_PATH`. First verify the source and available space and permissions for a full copy and migration. Use a final verified snapshot taken after writes stop for the real cutover. The CLI applies pending migrations in a transaction on the copy and checks integrity again before publishing it. Production startup refuses older existing schemas even if the development opt-in is present.
5. Compare business records and balances before and after. Migration 22 adds operating-expense categories, report and retry data. Migration 23 adds optional file attachments. Migration 24 adds password reset token digests. Review the [database design](DATABASE_DESIGN.md) for expected changes.
6. Point the service at the verified new file, restart, check readiness and take a fresh backup. Record the timestamp, operator, source version, destination version, reconciliation and outcome in the operations log. To roll back, stop writes and point the compatible prior release at its preserved database. Reconcile any transactions made after cutover before reopening service.
