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

  IF version_rows <> 1 OR installed_version <> 25 THEN
    RAISE EXCEPTION 'Expected exactly one BizFlow schema version row at 25; found % row(s), version %',
      version_rows, installed_version;
  END IF;

  IF to_regclass('bizflow_stage.products') IS NULL OR to_regclass('bizflow_stage.users') IS NULL THEN
    RAISE EXCEPTION 'Required BizFlow products or users table is missing.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bizflow_app') THEN
    RAISE EXCEPTION 'Required BizFlow application role bizflow_app is missing.';
  END IF;

  IF to_regclass('bizflow_stage.product_cost_corrections') IS NOT NULL THEN
    RAISE EXCEPTION 'The product cost correction table already exists; inspect the schema before retrying.';
  END IF;
END;
$migration$;

CREATE TABLE "bizflow_stage".product_cost_corrections (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES "bizflow_stage".products(id),
  quantity_at_correction BIGINT NOT NULL CHECK(quantity_at_correction BETWEEN 0 AND 1000000),
  old_unit_cost BIGINT NOT NULL CHECK(old_unit_cost BETWEEN 0 AND 1000000000),
  new_unit_cost BIGINT NOT NULL CHECK(new_unit_cost BETWEEN 0 AND 1000000000),
  old_stock_value BIGINT NOT NULL CHECK(old_stock_value >= 0),
  new_stock_value BIGINT NOT NULL CHECK(new_stock_value >= 0),
  value_delta BIGINT NOT NULL,
  reason TEXT NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 500),
  actor_id TEXT NOT NULL REFERENCES "bizflow_stage".users(id),
  recorded_at TEXT NOT NULL,
  CHECK(old_unit_cost <> new_unit_cost OR old_stock_value <> new_stock_value),
  CHECK(new_stock_value = quantity_at_correction * new_unit_cost),
  CHECK(value_delta = new_stock_value - old_stock_value)
);
CREATE INDEX product_cost_corrections_by_product
  ON "bizflow_stage".product_cost_corrections(product_id,recorded_at,id);

GRANT SELECT, INSERT ON TABLE "bizflow_stage".product_cost_corrections TO bizflow_app;

UPDATE "bizflow_stage".bizflow_schema_version SET version = 26 WHERE version = 25;

DO $verification$
DECLARE
  version_rows BIGINT;
  installed_version BIGINT;
BEGIN
  SELECT COUNT(*), MAX(version)
    INTO version_rows, installed_version
    FROM "bizflow_stage".bizflow_schema_version;
  IF version_rows <> 1 OR installed_version <> 26 THEN
    RAISE EXCEPTION 'Post-migration schema version check failed.';
  END IF;
  IF NOT has_table_privilege('bizflow_app', 'bizflow_stage.product_cost_corrections', 'SELECT')
     OR NOT has_table_privilege('bizflow_app', 'bizflow_stage.product_cost_corrections', 'INSERT') THEN
    RAISE EXCEPTION 'Application role permissions on the cost correction table were not installed.';
  END IF;
END;
$verification$;

COMMIT;
