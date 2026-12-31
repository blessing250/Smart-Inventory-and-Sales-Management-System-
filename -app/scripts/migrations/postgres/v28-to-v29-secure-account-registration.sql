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

  IF version_rows <> 1 OR installed_version <> 28 THEN
    RAISE EXCEPTION
      'Expected exactly one BizFlow schema version row at 28; found % row(s), version %',
      version_rows, installed_version;
  END IF;

  IF EXISTS (
    SELECT lower(email)
    FROM "bizflow_stage".users
    GROUP BY lower(email)
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Case-insensitive duplicate user emails must be reviewed before this migration.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bizflow_app') THEN
    RAISE EXCEPTION 'The bizflow_app database role is missing.';
  END IF;
END;
$migration$;

ALTER TABLE "bizflow_stage".users
  ADD COLUMN status text NOT NULL DEFAULT 'active',
  ADD COLUMN approved_by text,
  ADD COLUMN approved_at text,
  ADD COLUMN status_changed_by text,
  ADD COLUMN status_changed_at text,
  ADD COLUMN security_version integer NOT NULL DEFAULT 0;

ALTER TABLE "bizflow_stage".users
  ADD CONSTRAINT users_status_check
    CHECK (status IN ('active', 'pending', 'rejected', 'deactivated')),
  ADD CONSTRAINT users_admin_active_check
    CHECK (role <> 'admin' OR status = 'active'),
  ADD CONSTRAINT users_security_version_check
    CHECK (security_version >= 0),
  ADD CONSTRAINT users_approval_metadata_check
    CHECK ((approved_by IS NULL) = (approved_at IS NULL)),
  ADD CONSTRAINT users_status_change_metadata_check
    CHECK ((status_changed_by IS NULL) = (status_changed_at IS NULL)),
  ADD CONSTRAINT users_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES "bizflow_stage".users(id),
  ADD CONSTRAINT users_status_changed_by_fkey FOREIGN KEY (status_changed_by) REFERENCES "bizflow_stage".users(id);

CREATE UNIQUE INDEX users_email_case_insensitive_unique
  ON "bizflow_stage".users (lower(email));

CREATE INDEX users_role_status_created_idx
  ON "bizflow_stage".users (role, status, created_at DESC);

CREATE TABLE "bizflow_stage".registration_rate_limits (
  bucket_key text PRIMARY KEY,
  attempts integer NOT NULL CHECK (attempts > 0),
  window_started_ms bigint NOT NULL
);

CREATE INDEX registration_rate_limits_window_idx
  ON "bizflow_stage".registration_rate_limits (window_started_ms);

GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE "bizflow_stage".registration_rate_limits TO bizflow_app;

UPDATE "bizflow_stage".bizflow_schema_version
SET version = 29
WHERE version = 28;

DO $verification$
DECLARE
  version_rows BIGINT;
  installed_version BIGINT;
BEGIN
  SELECT COUNT(*), MAX(version)
    INTO version_rows, installed_version
    FROM "bizflow_stage".bizflow_schema_version;

  IF version_rows <> 1 OR installed_version <> 29 THEN
    RAISE EXCEPTION 'Post-migration schema version check failed.';
  END IF;

  IF NOT has_table_privilege('bizflow_app', 'bizflow_stage.registration_rate_limits', 'SELECT,INSERT,UPDATE,DELETE') THEN
    RAISE EXCEPTION 'Registration rate-limit permissions were not installed.';
  END IF;

  IF EXISTS (SELECT 1 FROM "bizflow_stage".users WHERE status <> 'active') THEN
    RAISE EXCEPTION 'Existing accounts were unexpectedly assigned a non-active status.';
  END IF;
END;
$verification$;

COMMIT;
