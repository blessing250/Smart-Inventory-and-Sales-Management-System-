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

  IF version_rows <> 1 OR installed_version <> 26 THEN
    RAISE EXCEPTION 'Expected exactly one BizFlow schema version row at 26; found % row(s), version %',
      version_rows, installed_version;
  END IF;

  IF to_regclass('bizflow_stage.payments') IS NULL OR to_regclass('bizflow_stage.sales') IS NULL
     OR to_regclass('bizflow_stage.purchases') IS NULL OR to_regclass('bizflow_stage.shipments') IS NULL
     OR to_regclass('bizflow_stage.money_transactions') IS NULL OR to_regclass('bizflow_stage.contacts') IS NULL THEN
    RAISE EXCEPTION 'A required BizFlow transaction table is missing.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bizflow_app') THEN
    RAISE EXCEPTION 'Required BizFlow application role bizflow_app is missing.';
  END IF;

  IF to_regclass('bizflow_stage.business_reference_sequences') IS NOT NULL
     OR EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'bizflow_stage'
         AND (table_name, column_name) IN (
           ('payments','payment_no'), ('payments','provider_reference'), ('sales','sale_no'),
           ('purchases','purchase_no'), ('shipments','shipment_no'),
           ('money_transactions','expense_no'), ('contacts','contact_no')
         )
     ) THEN
    RAISE EXCEPTION 'Business reference objects already exist; inspect the schema before retrying.';
  END IF;
END;
$migration$;

ALTER TABLE "bizflow_stage".payments
  ADD COLUMN payment_no TEXT,
  ADD COLUMN provider_reference TEXT;
ALTER TABLE "bizflow_stage".sales ADD COLUMN sale_no TEXT;
ALTER TABLE "bizflow_stage".purchases ADD COLUMN purchase_no TEXT;
ALTER TABLE "bizflow_stage".shipments ADD COLUMN shipment_no TEXT;
ALTER TABLE "bizflow_stage".money_transactions ADD COLUMN expense_no TEXT;
ALTER TABLE "bizflow_stage".contacts ADD COLUMN contact_no TEXT;

CREATE TABLE "bizflow_stage".business_reference_sequences (
  prefix TEXT NOT NULL CHECK(prefix IN ('PAY','SAL','PUR','SHP','EXP','CUS','SUP')),
  period_year INTEGER NOT NULL,
  last_issued BIGINT NOT NULL CHECK(last_issued >= 0),
  PRIMARY KEY(prefix, period_year),
  CHECK((prefix IN ('CUS','SUP') AND period_year = 0)
    OR (prefix NOT IN ('CUS','SUP') AND period_year BETWEEN 1 AND 9999))
);

CREATE FUNCTION "bizflow_stage".next_business_reference(p_prefix TEXT, p_year INTEGER)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, bizflow_stage
AS $function$
DECLARE
  next_value BIGINT;
BEGIN
  IF p_prefix IS NULL OR p_year IS NULL OR p_prefix NOT IN ('PAY','SAL','PUR','SHP','EXP','CUS','SUP')
     OR ((p_prefix IN ('CUS','SUP') AND p_year <> 0)
       OR (p_prefix NOT IN ('CUS','SUP') AND p_year NOT BETWEEN 1 AND 9999)) THEN
    RAISE EXCEPTION 'Invalid business reference sequence.';
  END IF;

  INSERT INTO bizflow_stage.business_reference_sequences AS current_sequence(prefix, period_year, last_issued)
  VALUES (p_prefix, p_year, 1)
  ON CONFLICT(prefix, period_year) DO UPDATE
    SET last_issued = current_sequence.last_issued + 1
  RETURNING last_issued INTO next_value;

  RETURN next_value;
END;
$function$;
REVOKE ALL ON FUNCTION "bizflow_stage".next_business_reference(TEXT, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "bizflow_stage".next_business_reference(TEXT, INTEGER) TO bizflow_app;

WITH numbered AS (
  SELECT id, EXTRACT(YEAR FROM (sale_date::timestamptz AT TIME ZONE 'Africa/Kigali'))::INTEGER AS period_year,
    ROW_NUMBER() OVER (PARTITION BY EXTRACT(YEAR FROM (sale_date::timestamptz AT TIME ZONE 'Africa/Kigali'))
      ORDER BY sale_date, id) AS sequence
  FROM "bizflow_stage".sales
)
UPDATE "bizflow_stage".sales AS s
SET sale_no = 'SAL-' || LPAD(n.period_year::TEXT, 4, '0') || '-' || LPAD(n.sequence::TEXT, 5, '0')
FROM numbered AS n WHERE s.id = n.id;

WITH numbered AS (
  SELECT id, EXTRACT(YEAR FROM (purchase_date::timestamptz AT TIME ZONE 'Africa/Kigali'))::INTEGER AS period_year,
    ROW_NUMBER() OVER (PARTITION BY EXTRACT(YEAR FROM (purchase_date::timestamptz AT TIME ZONE 'Africa/Kigali'))
      ORDER BY purchase_date, id) AS sequence
  FROM "bizflow_stage".purchases
)
UPDATE "bizflow_stage".purchases AS p
SET purchase_no = 'PUR-' || LPAD(n.period_year::TEXT, 4, '0') || '-' || LPAD(n.sequence::TEXT, 5, '0')
FROM numbered AS n WHERE p.id = n.id;

WITH numbered AS (
  SELECT id, EXTRACT(YEAR FROM (payment_date::timestamptz AT TIME ZONE 'Africa/Kigali'))::INTEGER AS period_year,
    ROW_NUMBER() OVER (PARTITION BY EXTRACT(YEAR FROM (payment_date::timestamptz AT TIME ZONE 'Africa/Kigali'))
      ORDER BY payment_date, id) AS sequence
  FROM "bizflow_stage".payments
)
UPDATE "bizflow_stage".payments AS p
SET payment_no = 'PAY-' || LPAD(n.period_year::TEXT, 4, '0') || '-' || LPAD(n.sequence::TEXT, 5, '0')
FROM numbered AS n WHERE p.id = n.id;

UPDATE "bizflow_stage".payments
SET provider_reference = CASE
  WHEN reference_number ~* '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$' THEN NULL
  ELSE NULLIF(BTRIM(reference_number), '')
END;

WITH numbered AS (
  SELECT id, EXTRACT(YEAR FROM (created_at::timestamptz AT TIME ZONE 'Africa/Kigali'))::INTEGER AS period_year,
    ROW_NUMBER() OVER (PARTITION BY EXTRACT(YEAR FROM (created_at::timestamptz AT TIME ZONE 'Africa/Kigali'))
      ORDER BY created_at, id) AS sequence
  FROM "bizflow_stage".shipments
)
UPDATE "bizflow_stage".shipments AS s
SET shipment_no = 'SHP-' || LPAD(n.period_year::TEXT, 4, '0') || '-' || LPAD(n.sequence::TEXT, 5, '0')
FROM numbered AS n WHERE s.id = n.id;

WITH numbered AS (
  SELECT id, EXTRACT(YEAR FROM (COALESCE(settled_at, recorded_at)::timestamptz AT TIME ZONE 'Africa/Kigali'))::INTEGER AS period_year,
    ROW_NUMBER() OVER (
      PARTITION BY EXTRACT(YEAR FROM (COALESCE(settled_at, recorded_at)::timestamptz AT TIME ZONE 'Africa/Kigali'))
      ORDER BY COALESCE(settled_at, recorded_at), id
    ) AS sequence
  FROM "bizflow_stage".money_transactions
  WHERE (kind = 'expense' AND shipment_id IS NULL) OR exchange_fee_rwf > 0
)
UPDATE "bizflow_stage".money_transactions AS m
SET expense_no = 'EXP-' || LPAD(n.period_year::TEXT, 4, '0') || '-' || LPAD(n.sequence::TEXT, 5, '0')
FROM numbered AS n WHERE m.id = n.id;

WITH numbered AS (
  SELECT id, kind,
    ROW_NUMBER() OVER (PARTITION BY kind ORDER BY id) AS sequence
  FROM "bizflow_stage".contacts
  WHERE kind IN ('Customer','Supplier')
)
UPDATE "bizflow_stage".contacts AS c
SET contact_no = CASE n.kind
  WHEN 'Customer' THEN 'CUS-' || LPAD(n.sequence::TEXT, 5, '0')
  ELSE 'SUP-' || LPAD(n.sequence::TEXT, 5, '0')
END
FROM numbered AS n WHERE c.id = n.id;

ALTER TABLE "bizflow_stage".payments ALTER COLUMN payment_no SET NOT NULL;
ALTER TABLE "bizflow_stage".sales ALTER COLUMN sale_no SET NOT NULL;
ALTER TABLE "bizflow_stage".purchases ALTER COLUMN purchase_no SET NOT NULL;
ALTER TABLE "bizflow_stage".shipments ALTER COLUMN shipment_no SET NOT NULL;
ALTER TABLE "bizflow_stage".contacts
  ADD CONSTRAINT contacts_contact_no_matches_kind
  CHECK ((kind IN ('Customer','Supplier') AND contact_no IS NOT NULL)
    OR (kind = 'Agent' AND contact_no IS NULL));

CREATE UNIQUE INDEX payments_payment_no_unique ON "bizflow_stage".payments(payment_no);
CREATE UNIQUE INDEX sales_sale_no_unique ON "bizflow_stage".sales(sale_no);
CREATE UNIQUE INDEX purchases_purchase_no_unique ON "bizflow_stage".purchases(purchase_no);
CREATE UNIQUE INDEX shipments_shipment_no_unique ON "bizflow_stage".shipments(shipment_no);
CREATE UNIQUE INDEX money_transactions_expense_no_unique ON "bizflow_stage".money_transactions(expense_no)
  WHERE expense_no IS NOT NULL;
CREATE UNIQUE INDEX contacts_contact_no_unique ON "bizflow_stage".contacts(contact_no)
  WHERE contact_no IS NOT NULL;

INSERT INTO "bizflow_stage".business_reference_sequences(prefix, period_year, last_issued)
SELECT 'SAL', period_year, COUNT(*) FROM (
  SELECT EXTRACT(YEAR FROM (sale_date::timestamptz AT TIME ZONE 'Africa/Kigali'))::INTEGER AS period_year
  FROM "bizflow_stage".sales
) AS rows GROUP BY period_year
UNION ALL
SELECT 'PUR', period_year, COUNT(*) FROM (
  SELECT EXTRACT(YEAR FROM (purchase_date::timestamptz AT TIME ZONE 'Africa/Kigali'))::INTEGER AS period_year
  FROM "bizflow_stage".purchases
) AS rows GROUP BY period_year
UNION ALL
SELECT 'PAY', period_year, COUNT(*) FROM (
  SELECT EXTRACT(YEAR FROM (payment_date::timestamptz AT TIME ZONE 'Africa/Kigali'))::INTEGER AS period_year
  FROM "bizflow_stage".payments
) AS rows GROUP BY period_year
UNION ALL
SELECT 'SHP', period_year, COUNT(*) FROM (
  SELECT EXTRACT(YEAR FROM (created_at::timestamptz AT TIME ZONE 'Africa/Kigali'))::INTEGER AS period_year
  FROM "bizflow_stage".shipments
) AS rows GROUP BY period_year
UNION ALL
SELECT 'EXP', period_year, COUNT(*) FROM (
  SELECT EXTRACT(YEAR FROM (COALESCE(settled_at, recorded_at)::timestamptz AT TIME ZONE 'Africa/Kigali'))::INTEGER AS period_year
  FROM "bizflow_stage".money_transactions
  WHERE (kind = 'expense' AND shipment_id IS NULL) OR exchange_fee_rwf > 0
) AS rows GROUP BY period_year
UNION ALL
SELECT CASE kind WHEN 'Customer' THEN 'CUS' ELSE 'SUP' END, 0, COUNT(*)
FROM "bizflow_stage".contacts WHERE kind IN ('Customer','Supplier') GROUP BY kind;

UPDATE "bizflow_stage".bizflow_schema_version SET version = 27 WHERE version = 26;

DO $verification$
DECLARE
  version_rows BIGINT;
  installed_version BIGINT;
BEGIN
  SELECT COUNT(*), MAX(version)
    INTO version_rows, installed_version
    FROM "bizflow_stage".bizflow_schema_version;
  IF version_rows <> 1 OR installed_version <> 27 THEN
    RAISE EXCEPTION 'Post-migration schema version check failed.';
  END IF;
  IF EXISTS (SELECT 1 FROM "bizflow_stage".payments WHERE payment_no IS NULL)
     OR EXISTS (SELECT 1 FROM "bizflow_stage".sales WHERE sale_no IS NULL)
     OR EXISTS (SELECT 1 FROM "bizflow_stage".purchases WHERE purchase_no IS NULL)
     OR EXISTS (SELECT 1 FROM "bizflow_stage".shipments WHERE shipment_no IS NULL)
     OR EXISTS (SELECT 1 FROM "bizflow_stage".contacts WHERE kind IN ('Customer','Supplier') AND contact_no IS NULL) THEN
    RAISE EXCEPTION 'A transaction or contact number was not backfilled.';
  END IF;
  IF NOT has_function_privilege('bizflow_app', 'bizflow_stage.next_business_reference(text,integer)', 'EXECUTE')
     OR NOT has_column_privilege('bizflow_app', 'bizflow_stage.payments', 'payment_no', 'SELECT')
     OR NOT has_column_privilege('bizflow_app', 'bizflow_stage.payments', 'payment_no', 'INSERT') THEN
    RAISE EXCEPTION 'Application role permissions for business numbers were not installed.';
  END IF;
END;
$verification$;

COMMIT;
