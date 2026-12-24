\set ON_ERROR_STOP on

BEGIN;
SELECT pg_advisory_xact_lock(hashtext('bizflow_stage'), 0);
LOCK TABLE "bizflow_stage".bizflow_schema_version IN EXCLUSIVE MODE;

DO $migration$
DECLARE
  version_rows BIGINT;
  installed_version BIGINT;
BEGIN
  SELECT COUNT(*), MAX(version)
    INTO version_rows, installed_version
    FROM "bizflow_stage".bizflow_schema_version;

  IF version_rows <> 1 OR installed_version <> 24 THEN
    RAISE EXCEPTION 'Expected exactly one BizFlow schema version row at 24; found % row(s), version %',
      version_rows, installed_version;
  END IF;

  IF to_regclass('bizflow_stage.users') IS NULL OR to_regclass('bizflow_stage.accounts') IS NULL THEN
    RAISE EXCEPTION 'Required BizFlow users or accounts table is missing.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bizflow_app') THEN
    RAISE EXCEPTION 'Required BizFlow application role bizflow_app is missing.';
  END IF;

  IF to_regclass('bizflow_stage.account_reconciliations') IS NOT NULL
     OR to_regclass('bizflow_stage.account_reconciliation_entries') IS NOT NULL
     OR to_regclass('bizflow_stage.account_reconciliation_adjustments') IS NOT NULL THEN
    RAISE EXCEPTION 'A reconciliation table already exists; inspect the schema before retrying.';
  END IF;
END;
$migration$;

CREATE TABLE "bizflow_stage".account_reconciliations (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES "bizflow_stage".accounts(id),
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  opening_balance BIGINT NOT NULL,
  system_balance BIGINT NOT NULL,
  actual_balance BIGINT NOT NULL CHECK(actual_balance >= 0),
  difference BIGINT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('open','completed','adjusted')),
  actor_id TEXT NOT NULL REFERENCES "bizflow_stage".users(id),
  completed_by TEXT REFERENCES "bizflow_stage".users(id),
  created_at TEXT NOT NULL,
  completed_at TEXT,
  CHECK(period_start <= period_end),
  CHECK(difference = actual_balance - system_balance),
  CHECK((status = 'open' AND completed_at IS NULL AND completed_by IS NULL)
    OR (status IN ('completed','adjusted') AND completed_at IS NOT NULL AND completed_by IS NOT NULL))
);
CREATE INDEX reconciliations_by_account_period
  ON "bizflow_stage".account_reconciliations(account_id,period_end,created_at);

CREATE TABLE "bizflow_stage".account_reconciliation_entries (
  id TEXT PRIMARY KEY,
  reconciliation_id TEXT NOT NULL REFERENCES "bizflow_stage".account_reconciliations(id),
  entry_type TEXT NOT NULL CHECK(entry_type IN ('system','statement')),
  source_type TEXT,
  source_id TEXT,
  recorded_at TEXT NOT NULL,
  reference TEXT NOT NULL,
  description TEXT NOT NULL,
  signed_amount BIGINT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('unmatched','matched','missing')),
  matched_entry_id TEXT REFERENCES "bizflow_stage".account_reconciliation_entries(id),
  notes TEXT NOT NULL DEFAULT '',
  actor_id TEXT NOT NULL REFERENCES "bizflow_stage".users(id),
  created_at TEXT NOT NULL,
  UNIQUE(reconciliation_id,entry_type,source_type,source_id),
  CHECK((entry_type = 'system' AND source_type IS NOT NULL AND source_id IS NOT NULL AND matched_entry_id IS NULL)
    OR (entry_type = 'statement' AND source_type IS NULL AND source_id IS NULL)),
  CHECK(entry_type = 'system' OR status <> 'missing'),
  CHECK(matched_entry_id IS NULL OR (entry_type = 'statement' AND status = 'matched'))
);
CREATE INDEX reconciliation_entries_by_period
  ON "bizflow_stage".account_reconciliation_entries(reconciliation_id,entry_type,status,recorded_at);

CREATE TABLE "bizflow_stage".account_reconciliation_adjustments (
  id TEXT PRIMARY KEY,
  reconciliation_id TEXT NOT NULL UNIQUE REFERENCES "bizflow_stage".account_reconciliations(id),
  account_id TEXT NOT NULL REFERENCES "bizflow_stage".accounts(id),
  direction TEXT NOT NULL CHECK(direction IN ('inflow','outflow')),
  amount_minor BIGINT NOT NULL CHECK(amount_minor > 0),
  amount_rwf BIGINT NOT NULL CHECK(amount_rwf >= 0),
  rate_micros BIGINT NOT NULL CHECK(rate_micros > 0),
  reference TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES "bizflow_stage".users(id),
  recorded_at TEXT NOT NULL
);
CREATE INDEX reconciliation_adjustments_by_account
  ON "bizflow_stage".account_reconciliation_adjustments(account_id,recorded_at);

GRANT SELECT, INSERT, UPDATE ON TABLE "bizflow_stage".account_reconciliations,
  "bizflow_stage".account_reconciliation_entries,
  "bizflow_stage".account_reconciliation_adjustments TO bizflow_app;

UPDATE "bizflow_stage".bizflow_schema_version SET version = 25 WHERE version = 24;

DO $verification$
DECLARE
  version_rows BIGINT;
  installed_version BIGINT;
BEGIN
  SELECT COUNT(*), MAX(version)
    INTO version_rows, installed_version
    FROM "bizflow_stage".bizflow_schema_version;
  IF version_rows <> 1 OR installed_version <> 25 THEN
    RAISE EXCEPTION 'Post-migration schema version check failed.';
  END IF;
END;
$verification$;

COMMIT;
