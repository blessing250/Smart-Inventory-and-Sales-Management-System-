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

  IF version_rows <> 1 OR installed_version <> 27 THEN
    RAISE EXCEPTION
      'Expected exactly one BizFlow schema version row at 27; found % row(s), version %',
      version_rows, installed_version;
  END IF;

  IF to_regclass('bizflow_stage.shipment_resolutions') IS NULL
     OR to_regclass('bizflow_stage.stock_movements') IS NULL THEN
    RAISE EXCEPTION 'A required table for view-owner permissions is missing.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bizflow_owner')
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bizflow_app') THEN
    RAISE EXCEPTION 'Required BizFlow database roles are missing.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'bizflow_stage'
      AND c.relname = 'shipment_resolutions'
      AND c.relkind IN ('r', 'p')
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'bizflow_stage'
      AND c.relname = 'stock_movements'
      AND c.relkind IN ('r', 'p')
  ) THEN
    RAISE EXCEPTION 'A required permission target is not a table.';
  END IF;
END;
$migration$;

GRANT SELECT ON TABLE "bizflow_stage".shipment_resolutions TO bizflow_owner;
GRANT SELECT ON TABLE "bizflow_stage".stock_movements TO bizflow_owner;

UPDATE "bizflow_stage".bizflow_schema_version
SET version = 28
WHERE version = 27;

DO $verification$
DECLARE
  version_rows BIGINT;
  installed_version BIGINT;
BEGIN
  SELECT COUNT(*), MAX(version)
    INTO version_rows, installed_version
    FROM "bizflow_stage".bizflow_schema_version;

  IF version_rows <> 1 OR installed_version <> 28 THEN
    RAISE EXCEPTION 'Post-migration schema version check failed.';
  END IF;

  IF NOT has_table_privilege(
    'bizflow_owner',
    'bizflow_stage.shipment_resolutions',
    'SELECT'
  ) OR NOT has_table_privilege(
    'bizflow_owner',
    'bizflow_stage.stock_movements',
    'SELECT'
  ) THEN
    RAISE EXCEPTION 'Required view-owner SELECT permissions were not installed.';
  END IF;
END;
$verification$;

COMMIT;
