-- Clean-install-only BizFlow schema baseline, version 27.
-- Source: schema-only export of local staging schema version 27 on PostgreSQL 18.7.
-- This file contains no business rows. Never apply to an existing BizFlow schema.
\set ON_ERROR_STOP on
SET ROLE bizflow_owner;
BEGIN;
DO $baseline_guard$
BEGIN
  IF current_user <> 'bizflow_owner' THEN
    RAISE EXCEPTION 'Apply this baseline with SET ROLE bizflow_owner.';
  END IF;
  IF to_regnamespace('bizflow_stage') IS NOT NULL THEN
    RAISE EXCEPTION 'Refusing clean-install baseline: schema bizflow_stage already exists.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'bizflow_app') THEN
    RAISE EXCEPTION 'Provision the bizflow_app role before applying the clean-install baseline.';
  END IF;
END;
$baseline_guard$;
--
-- PostgreSQL database dump
--

\restrict NlbzfyxsmKI3m2birpGzA5GkXNLzoEWM9VECypAobLnCh7fCQIFrx91NjB5OpZ7

-- Dumped from database version 18.7
-- Dumped by pg_dump version 18.7

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: bizflow_stage; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA bizflow_stage;


--
-- Name: bizflow_nocase; Type: COLLATION; Schema: bizflow_stage; Owner: -
--

CREATE COLLATION bizflow_stage.bizflow_nocase (provider = icu, deterministic = false, locale = 'und-u-ks-level2');


--
-- Name: instr(text, text); Type: FUNCTION; Schema: bizflow_stage; Owner: -
--

CREATE FUNCTION bizflow_stage.instr(text, text) RETURNS integer
    LANGUAGE sql IMMUTABLE STRICT
    AS $_$SELECT strpos($1, $2)$_$;


--
-- Name: next_business_reference(text, integer); Type: FUNCTION; Schema: bizflow_stage; Owner: -
--

CREATE FUNCTION bizflow_stage.next_business_reference(p_prefix text, p_year integer) RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'bizflow_stage'
    AS $$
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
$$;


--
-- Name: printf(text, bigint, bigint); Type: FUNCTION; Schema: bizflow_stage; Owner: -
--

CREATE FUNCTION bizflow_stage.printf(text, bigint, bigint) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT
    AS $_$SELECT $2::text || '.' || lpad($3::text, CASE WHEN $1 = '%d.%02d' THEN 2 ELSE 6 END, '0')$_$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: account_reconciliation_adjustments; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.account_reconciliation_adjustments (
    id text NOT NULL,
    reconciliation_id text NOT NULL,
    account_id text NOT NULL,
    direction text NOT NULL,
    amount_minor bigint NOT NULL,
    amount_rwf bigint NOT NULL,
    rate_micros bigint NOT NULL,
    reference text NOT NULL,
    reason text NOT NULL,
    actor_id text NOT NULL,
    recorded_at text NOT NULL,
    CONSTRAINT account_reconciliation_adjustments_amount_minor_check CHECK ((amount_minor > 0)),
    CONSTRAINT account_reconciliation_adjustments_amount_rwf_check CHECK ((amount_rwf >= 0)),
    CONSTRAINT account_reconciliation_adjustments_direction_check CHECK ((direction = ANY (ARRAY['inflow'::text, 'outflow'::text]))),
    CONSTRAINT account_reconciliation_adjustments_rate_micros_check CHECK ((rate_micros > 0))
);


--
-- Name: account_reconciliation_entries; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.account_reconciliation_entries (
    id text NOT NULL,
    reconciliation_id text NOT NULL,
    entry_type text NOT NULL,
    source_type text,
    source_id text,
    recorded_at text NOT NULL,
    reference text NOT NULL,
    description text NOT NULL,
    signed_amount bigint NOT NULL,
    status text NOT NULL,
    matched_entry_id text,
    notes text DEFAULT ''::text NOT NULL,
    actor_id text NOT NULL,
    created_at text NOT NULL,
    CONSTRAINT account_reconciliation_entries_check CHECK ((((entry_type = 'system'::text) AND (source_type IS NOT NULL) AND (source_id IS NOT NULL) AND (matched_entry_id IS NULL)) OR ((entry_type = 'statement'::text) AND (source_type IS NULL) AND (source_id IS NULL)))),
    CONSTRAINT account_reconciliation_entries_check1 CHECK (((entry_type = 'system'::text) OR (status <> 'missing'::text))),
    CONSTRAINT account_reconciliation_entries_check2 CHECK (((matched_entry_id IS NULL) OR ((entry_type = 'statement'::text) AND (status = 'matched'::text)))),
    CONSTRAINT account_reconciliation_entries_entry_type_check CHECK ((entry_type = ANY (ARRAY['system'::text, 'statement'::text]))),
    CONSTRAINT account_reconciliation_entries_status_check CHECK ((status = ANY (ARRAY['unmatched'::text, 'matched'::text, 'missing'::text])))
);


--
-- Name: account_reconciliations; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.account_reconciliations (
    id text NOT NULL,
    account_id text NOT NULL,
    period_start text NOT NULL,
    period_end text NOT NULL,
    opening_balance bigint NOT NULL,
    system_balance bigint NOT NULL,
    actual_balance bigint NOT NULL,
    difference bigint NOT NULL,
    status text NOT NULL,
    actor_id text NOT NULL,
    completed_by text,
    created_at text NOT NULL,
    completed_at text,
    CONSTRAINT account_reconciliations_actual_balance_check CHECK ((actual_balance >= 0)),
    CONSTRAINT account_reconciliations_check CHECK ((period_start <= period_end)),
    CONSTRAINT account_reconciliations_check1 CHECK ((difference = (actual_balance - system_balance))),
    CONSTRAINT account_reconciliations_check2 CHECK ((((status = 'open'::text) AND (completed_at IS NULL) AND (completed_by IS NULL)) OR ((status = ANY (ARRAY['completed'::text, 'adjusted'::text])) AND (completed_at IS NOT NULL) AND (completed_by IS NOT NULL)))),
    CONSTRAINT account_reconciliations_status_check CHECK ((status = ANY (ARRAY['open'::text, 'completed'::text, 'adjusted'::text])))
);


--
-- Name: accounts; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.accounts (
    id text NOT NULL,
    name text NOT NULL COLLATE bizflow_stage.bizflow_nocase,
    kind text NOT NULL,
    currency text DEFAULT 'RWF'::text NOT NULL,
    active bigint DEFAULT 1 NOT NULL,
    CONSTRAINT accounts_active_check CHECK ((active = ANY (ARRAY[(0)::bigint, (1)::bigint]))),
    CONSTRAINT accounts_currency_check CHECK ((currency = ANY (ARRAY['RWF'::text, 'USD'::text, 'CNY'::text]))),
    CONSTRAINT accounts_kind_check CHECK ((kind = ANY (ARRAY['Cash'::text, 'Mobile Money'::text, 'Bank Transfer'::text])))
);


--
-- Name: shipment_resolutions; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.shipment_resolutions (
    id text NOT NULL,
    event_id text NOT NULL,
    purchase_item_id text NOT NULL,
    kind text NOT NULL,
    action text NOT NULL,
    reference text NOT NULL,
    notes text NOT NULL,
    amount bigint NOT NULL,
    quantity bigint NOT NULL,
    account_id text,
    claim_id text,
    movement_id text,
    reverses_id text,
    actor_id text NOT NULL,
    recorded_at text NOT NULL,
    payable_minor bigint,
    purchase_closed_quantity bigint DEFAULT 0 NOT NULL,
    rowid bigint NOT NULL,
    CONSTRAINT shipment_resolutions_action_check CHECK ((action = ANY (ARRAY['credit'::text, 'cash'::text, 'recover'::text, 'loss'::text, 'return'::text, 'reverse'::text]))),
    CONSTRAINT shipment_resolutions_amount_check CHECK ((amount >= 0)),
    CONSTRAINT shipment_resolutions_kind_check CHECK ((kind = ANY (ARRAY['damage'::text, 'shortage'::text]))),
    CONSTRAINT shipment_resolutions_payable_minor_check CHECK ((payable_minor > 0)),
    CONSTRAINT shipment_resolutions_purchase_closed_quantity_check CHECK ((purchase_closed_quantity >= 0)),
    CONSTRAINT shipment_resolutions_quantity_check CHECK ((quantity >= 0))
);


--
-- Name: active_shipment_resolutions; Type: VIEW; Schema: bizflow_stage; Owner: -
--

CREATE VIEW bizflow_stage.active_shipment_resolutions AS
 SELECT id,
    event_id,
    purchase_item_id,
    kind,
    action,
    reference,
    notes,
    amount,
    quantity,
    account_id,
    claim_id,
    movement_id,
    reverses_id,
    actor_id,
    recorded_at,
    payable_minor,
    purchase_closed_quantity,
    rowid
   FROM bizflow_stage.shipment_resolutions r
  WHERE ((action <> 'reverse'::text) AND (NOT (EXISTS ( SELECT 1
           FROM bizflow_stage.shipment_resolutions x
          WHERE (x.reverses_id = r.id)))));


--
-- Name: audit_log; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.audit_log (
    id text NOT NULL,
    actor_id text NOT NULL,
    action text NOT NULL,
    entity_id text NOT NULL,
    recorded_at text NOT NULL
);


--
-- Name: bizflow_schema_version; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.bizflow_schema_version (
    version bigint NOT NULL
);


--
-- Name: business_reference_sequences; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.business_reference_sequences (
    prefix text NOT NULL,
    period_year integer NOT NULL,
    last_issued bigint NOT NULL,
    CONSTRAINT business_reference_sequences_check CHECK ((((prefix = ANY (ARRAY['CUS'::text, 'SUP'::text])) AND (period_year = 0)) OR ((prefix <> ALL (ARRAY['CUS'::text, 'SUP'::text])) AND ((period_year >= 1) AND (period_year <= 9999))))),
    CONSTRAINT business_reference_sequences_last_issued_check CHECK ((last_issued >= 0)),
    CONSTRAINT business_reference_sequences_prefix_check CHECK ((prefix = ANY (ARRAY['PAY'::text, 'SAL'::text, 'PUR'::text, 'SHP'::text, 'EXP'::text, 'CUS'::text, 'SUP'::text])))
);


--
-- Name: business_settings; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.business_settings (
    id bigint NOT NULL,
    name text NOT NULL,
    address text NOT NULL,
    phone text NOT NULL,
    receipt_footer text NOT NULL,
    categories text DEFAULT '[]'::text NOT NULL,
    channels text DEFAULT '["Physical shop","Online"]'::text NOT NULL,
    payment_labels text DEFAULT '{}'::text NOT NULL,
    cny_rate_micros bigint,
    usd_rate_micros bigint,
    expense_categories text DEFAULT '["Shop Rent","Electricity","Water","Internet and Airtime","Transport","Packaging","Advertising","Cleaning","Repairs and Maintenance","Office Supplies","Bank or Mobile Money Charges","Professional Services","Other Operating Expenses"]'::text NOT NULL,
    CONSTRAINT business_settings_cny_rate_micros_check CHECK (((cny_rate_micros >= 1) AND (cny_rate_micros <= '10000000000'::bigint))),
    CONSTRAINT business_settings_id_check CHECK ((id = 1)),
    CONSTRAINT business_settings_usd_rate_micros_check CHECK (((usd_rate_micros >= 1) AND (usd_rate_micros <= '10000000000'::bigint)))
);


--
-- Name: contacts; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.contacts (
    id text NOT NULL,
    kind text NOT NULL,
    name text NOT NULL COLLATE bizflow_stage.bizflow_nocase,
    phone text NOT NULL,
    email text NOT NULL,
    location text NOT NULL,
    contact_no text,
    CONSTRAINT contacts_contact_no_matches_kind CHECK ((((kind = ANY (ARRAY['Customer'::text, 'Supplier'::text])) AND (contact_no IS NOT NULL)) OR ((kind = 'Agent'::text) AND (contact_no IS NULL)))),
    CONSTRAINT contacts_kind_check CHECK ((kind = ANY (ARRAY['Customer'::text, 'Supplier'::text, 'Agent'::text])))
);


--
-- Name: expense_receipts; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.expense_receipts (
    id text NOT NULL,
    expense_id text NOT NULL,
    filename text NOT NULL,
    content_type text NOT NULL,
    contents bytea NOT NULL,
    digest text NOT NULL,
    actor_id text NOT NULL,
    created_at text NOT NULL,
    CONSTRAINT expense_receipts_content_type_check CHECK ((content_type = ANY (ARRAY['application/pdf'::text, 'image/jpeg'::text, 'image/png'::text, 'image/webp'::text]))),
    CONSTRAINT expense_receipts_contents_check CHECK (((length(contents) >= 1) AND (length(contents) <= 2097152)))
);


--
-- Name: money_reversals; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.money_reversals (
    id text NOT NULL,
    transaction_id text NOT NULL,
    reason text NOT NULL,
    actor_id text NOT NULL,
    recorded_at text NOT NULL
);


--
-- Name: money_transactions; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.money_transactions (
    id text NOT NULL,
    kind text NOT NULL,
    from_account text,
    to_account text,
    amount bigint NOT NULL,
    reference text NOT NULL,
    category text,
    payment_id text,
    purchase_id text,
    actor_id text NOT NULL,
    recorded_at text NOT NULL,
    shipment_id text,
    source_minor bigint,
    destination_minor bigint,
    settlement_currency text,
    settlement_rate bigint,
    exchange_fee_minor bigint DEFAULT 0 NOT NULL,
    exchange_fee_rwf bigint DEFAULT 0 NOT NULL,
    payable_amount bigint,
    payable_minor bigint,
    fx_difference bigint DEFAULT 0 NOT NULL,
    settled_at text,
    expense_details text,
    expense_request text,
    expense_no text,
    CONSTRAINT money_transactions_amount_check CHECK ((amount > 0)),
    CONSTRAINT money_transactions_check CHECK (((from_account IS NOT NULL) OR (to_account IS NOT NULL))),
    CONSTRAINT money_transactions_check1 CHECK (((from_account IS NULL) OR (to_account IS NULL) OR (from_account <> to_account))),
    CONSTRAINT money_transactions_destination_minor_check CHECK ((destination_minor > 0)),
    CONSTRAINT money_transactions_exchange_fee_minor_check CHECK ((exchange_fee_minor >= 0)),
    CONSTRAINT money_transactions_exchange_fee_rwf_check CHECK ((exchange_fee_rwf >= 0)),
    CONSTRAINT money_transactions_kind_check CHECK ((kind = ANY (ARRAY['customer_payment'::text, 'supplier_payment'::text, 'expense'::text, 'transfer'::text, 'opening'::text]))),
    CONSTRAINT money_transactions_payable_amount_check CHECK ((payable_amount >= 0)),
    CONSTRAINT money_transactions_payable_minor_check CHECK ((payable_minor > 0)),
    CONSTRAINT money_transactions_settlement_currency_check CHECK ((settlement_currency = ANY (ARRAY['RWF'::text, 'USD'::text, 'CNY'::text]))),
    CONSTRAINT money_transactions_settlement_rate_check CHECK ((settlement_rate > 0)),
    CONSTRAINT money_transactions_source_minor_check CHECK ((source_minor > 0))
);


--
-- Name: online_order_items; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.online_order_items (
    order_id text NOT NULL,
    product_id text NOT NULL,
    quantity bigint NOT NULL,
    price bigint NOT NULL,
    CONSTRAINT online_order_items_price_check CHECK ((price >= 0)),
    CONSTRAINT online_order_items_quantity_check CHECK ((quantity > 0))
);


--
-- Name: online_orders; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.online_orders (
    id text NOT NULL,
    customer_name text NOT NULL,
    contact text NOT NULL,
    source text NOT NULL,
    delivery_status text DEFAULT 'Pending'::text NOT NULL,
    status text DEFAULT 'Pending'::text NOT NULL,
    sale_id text,
    actor_id text NOT NULL,
    created_at text NOT NULL,
    customer_id text,
    CONSTRAINT online_orders_delivery_status_check CHECK ((delivery_status = ANY (ARRAY['Pending'::text, 'Ready'::text, 'Delivered'::text, 'Collected'::text]))),
    CONSTRAINT online_orders_status_check CHECK ((status = ANY (ARRAY['Pending'::text, 'Confirmed'::text, 'Cancelled'::text])))
);


--
-- Name: operating_expense_entries; Type: VIEW; Schema: bizflow_stage; Owner: -
--

CREATE VIEW bizflow_stage.operating_expense_entries AS
 SELECT m.id,
    m.reference,
        CASE
            WHEN (m.kind = 'transfer'::text) THEN 'Bank or Mobile Money Charges'::text
            ELSE COALESCE(NULLIF(m.category, ''::text), 'Uncategorized'::text)
        END AS category,
    COALESCE(m.settled_at, m.recorded_at) AS effective_at,
    m.actor_id,
    m.from_account AS account_id,
        CASE
            WHEN (m.kind = 'transfer'::text) THEN m.exchange_fee_rwf
            ELSE m.amount
        END AS amount,
        CASE
            WHEN (m.kind = 'transfer'::text) THEN m.exchange_fee_minor
            ELSE COALESCE(m.source_minor, m.amount)
        END AS native_amount,
    COALESCE(m.settlement_currency, 'RWF'::text) AS currency,
    m.expense_details,
        CASE
            WHEN (EXISTS ( SELECT 1
               FROM bizflow_stage.money_reversals r
              WHERE (r.transaction_id = m.id))) THEN 'Reversed'::text
            ELSE 'Posted'::text
        END AS status,
    NULL::text AS original_id,
    NULL::text AS reversal_reason,
    m.kind AS source_kind
   FROM bizflow_stage.money_transactions m
  WHERE (((m.kind = 'expense'::text) AND (m.shipment_id IS NULL)) OR (m.exchange_fee_rwf > 0))
UNION ALL
 SELECT r.id,
    ('reversal:'::text || m.reference) AS reference,
        CASE
            WHEN (m.kind = 'transfer'::text) THEN 'Bank or Mobile Money Charges'::text
            ELSE COALESCE(NULLIF(m.category, ''::text), 'Uncategorized'::text)
        END AS category,
    r.recorded_at AS effective_at,
    r.actor_id,
    m.from_account AS account_id,
        CASE
            WHEN (m.kind = 'transfer'::text) THEN (- m.exchange_fee_rwf)
            ELSE (- m.amount)
        END AS amount,
        CASE
            WHEN (m.kind = 'transfer'::text) THEN (- m.exchange_fee_minor)
            ELSE (- COALESCE(m.source_minor, m.amount))
        END AS native_amount,
    COALESCE(m.settlement_currency, 'RWF'::text) AS currency,
    m.expense_details,
    'Reversal'::text AS status,
    m.id AS original_id,
    r.reason AS reversal_reason,
    m.kind AS source_kind
   FROM (bizflow_stage.money_reversals r
     JOIN bizflow_stage.money_transactions m ON ((m.id = r.transaction_id)))
  WHERE (((m.kind = 'expense'::text) AND (m.shipment_id IS NULL)) OR (m.exchange_fee_rwf > 0));


--
-- Name: password_resets; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.password_resets (
    owner_id text NOT NULL,
    token_hash text NOT NULL,
    expires_at bigint NOT NULL
);


--
-- Name: payments; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.payments (
    id text NOT NULL,
    sale_id text NOT NULL,
    reference_number text NOT NULL,
    amount bigint NOT NULL,
    method text NOT NULL,
    status text NOT NULL,
    payment_date text NOT NULL,
    actor_id text NOT NULL,
    payment_no text NOT NULL,
    provider_reference text,
    CONSTRAINT payments_amount_check CHECK ((amount > 0)),
    CONSTRAINT payments_status_check CHECK ((status = ANY (ARRAY['Paid'::text, 'Pending'::text, 'Failed'::text])))
);


--
-- Name: product_cost_corrections; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.product_cost_corrections (
    id text NOT NULL,
    product_id text NOT NULL,
    quantity_at_correction bigint NOT NULL,
    old_unit_cost bigint NOT NULL,
    new_unit_cost bigint NOT NULL,
    old_stock_value bigint NOT NULL,
    new_stock_value bigint NOT NULL,
    value_delta bigint NOT NULL,
    reason text NOT NULL,
    actor_id text NOT NULL,
    recorded_at text NOT NULL,
    CONSTRAINT product_cost_corrections_check CHECK (((old_unit_cost <> new_unit_cost) OR (old_stock_value <> new_stock_value))),
    CONSTRAINT product_cost_corrections_check1 CHECK ((new_stock_value = (quantity_at_correction * new_unit_cost))),
    CONSTRAINT product_cost_corrections_check2 CHECK ((value_delta = (new_stock_value - old_stock_value))),
    CONSTRAINT product_cost_corrections_new_stock_value_check CHECK ((new_stock_value >= 0)),
    CONSTRAINT product_cost_corrections_new_unit_cost_check CHECK (((new_unit_cost >= 0) AND (new_unit_cost <= 1000000000))),
    CONSTRAINT product_cost_corrections_old_stock_value_check CHECK ((old_stock_value >= 0)),
    CONSTRAINT product_cost_corrections_old_unit_cost_check CHECK (((old_unit_cost >= 0) AND (old_unit_cost <= 1000000000))),
    CONSTRAINT product_cost_corrections_quantity_at_correction_check CHECK (((quantity_at_correction >= 0) AND (quantity_at_correction <= 1000000))),
    CONSTRAINT product_cost_corrections_reason_check CHECK (((char_length(btrim(reason)) >= 5) AND (char_length(btrim(reason)) <= 500)))
);


--
-- Name: product_families; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.product_families (
    id text NOT NULL,
    name text NOT NULL COLLATE bizflow_stage.bizflow_nocase
);


--
-- Name: product_images; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.product_images (
    product_id text NOT NULL,
    content_type text NOT NULL,
    contents bytea NOT NULL,
    CONSTRAINT product_images_content_type_check CHECK ((content_type = ANY (ARRAY['image/jpeg'::text, 'image/png'::text, 'image/webp'::text]))),
    CONSTRAINT product_images_contents_check CHECK (((length(contents) >= 1) AND (length(contents) <= 2097152)))
);


--
-- Name: products; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.products (
    id text NOT NULL,
    sku text NOT NULL COLLATE bizflow_stage.bizflow_nocase,
    name text NOT NULL,
    category text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    purchase_price bigint NOT NULL,
    selling_price bigint NOT NULL,
    quantity bigint NOT NULL,
    minimum_quantity bigint NOT NULL,
    supplier text NOT NULL,
    created_at text NOT NULL,
    archived_at text,
    stock_value bigint DEFAULT 0 NOT NULL,
    family_id text,
    variant_size text DEFAULT ''::text NOT NULL,
    variant_color text DEFAULT ''::text NOT NULL,
    variant_material text DEFAULT ''::text NOT NULL,
    variant_design text DEFAULT ''::text NOT NULL,
    CONSTRAINT products_minimum_quantity_check CHECK ((minimum_quantity >= 0)),
    CONSTRAINT products_purchase_price_check CHECK ((purchase_price >= 0)),
    CONSTRAINT products_quantity_check CHECK ((quantity >= 0)),
    CONSTRAINT products_selling_price_check CHECK ((selling_price >= 0)),
    CONSTRAINT products_stock_value_check CHECK ((stock_value >= 0))
);


--
-- Name: purchase_items; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.purchase_items (
    id text NOT NULL,
    purchase_id text NOT NULL,
    product_id text NOT NULL,
    quantity bigint NOT NULL,
    unit_cost bigint NOT NULL,
    subtotal bigint NOT NULL,
    original_unit_minor bigint,
    CONSTRAINT purchase_items_original_unit_minor_check CHECK ((original_unit_minor >= 0)),
    CONSTRAINT purchase_items_quantity_check CHECK ((quantity > 0)),
    CONSTRAINT purchase_items_subtotal_check CHECK ((subtotal >= 0)),
    CONSTRAINT purchase_items_unit_cost_check CHECK ((unit_cost >= 0))
);


--
-- Name: shipment_manifest_progress; Type: VIEW; Schema: bizflow_stage; Owner: -
--

CREATE VIEW bizflow_stage.shipment_manifest_progress AS
SELECT
    NULL::text AS shipment_id,
    NULL::text AS purchase_item_id,
    NULL::bigint AS expected,
    NULL::numeric AS usable,
    NULL::numeric AS damaged,
    NULL::numeric AS missing,
    NULL::numeric AS outstanding;


--
-- Name: shipment_receiving_lines; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.shipment_receiving_lines (
    event_id text NOT NULL,
    shipment_id text NOT NULL,
    purchase_item_id text NOT NULL,
    usable bigint NOT NULL,
    damaged bigint NOT NULL,
    missing bigint NOT NULL,
    explanation text NOT NULL,
    supplier_cost bigint NOT NULL,
    damaged_supplier_cost bigint NOT NULL,
    allocated_expense bigint NOT NULL,
    capitalized_expense bigint NOT NULL,
    movement_id text,
    CONSTRAINT shipment_receiving_lines_allocated_expense_check CHECK ((allocated_expense >= 0)),
    CONSTRAINT shipment_receiving_lines_check CHECK (((capitalized_expense >= 0) AND (capitalized_expense <= allocated_expense))),
    CONSTRAINT shipment_receiving_lines_check1 CHECK ((((usable + damaged) + missing) > 0)),
    CONSTRAINT shipment_receiving_lines_check2 CHECK (((usable > 0) = (movement_id IS NOT NULL))),
    CONSTRAINT shipment_receiving_lines_check3 CHECK ((((damaged + missing) = 0) OR (length(TRIM(BOTH FROM explanation)) > 0))),
    CONSTRAINT shipment_receiving_lines_damaged_check CHECK ((damaged >= 0)),
    CONSTRAINT shipment_receiving_lines_damaged_supplier_cost_check CHECK ((damaged_supplier_cost >= 0)),
    CONSTRAINT shipment_receiving_lines_missing_check CHECK ((missing >= 0)),
    CONSTRAINT shipment_receiving_lines_supplier_cost_check CHECK ((supplier_cost >= 0)),
    CONSTRAINT shipment_receiving_lines_usable_check CHECK ((usable >= 0))
);


--
-- Name: stock_movements; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.stock_movements (
    id text NOT NULL,
    product_id text NOT NULL,
    product_name text NOT NULL,
    type text NOT NULL,
    quantity bigint NOT NULL,
    movement_date text NOT NULL,
    remaining_stock bigint NOT NULL,
    reason text NOT NULL,
    actor_id text NOT NULL,
    purchase_item_id text,
    sale_item_id text,
    receipt_reference text,
    disposition text,
    rowid bigint NOT NULL,
    CONSTRAINT stock_movements_disposition_check CHECK ((disposition = ANY (ARRAY['Damaged'::text, 'Missing'::text]))),
    CONSTRAINT stock_movements_quantity_check CHECK ((quantity > 0)),
    CONSTRAINT stock_movements_remaining_stock_check CHECK ((remaining_stock >= 0)),
    CONSTRAINT stock_movements_type_check CHECK ((type = ANY (ARRAY['Stock In'::text, 'Stock Out'::text])))
);


--
-- Name: purchase_receiving_status; Type: VIEW; Schema: bizflow_stage; Owner: -
--

CREATE VIEW bizflow_stage.purchase_receiving_status AS
 SELECT id,
    purchase_id,
    product_id,
    quantity,
    unit_cost,
    subtotal,
    original_unit_minor,
    COALESCE(( SELECT sum(stock_movements.quantity) AS sum
           FROM bizflow_stage.stock_movements
          WHERE (stock_movements.purchase_item_id = i.id)), (0)::numeric) AS received_quantity,
    COALESCE(( SELECT sum(shipment_receiving_lines.damaged) AS sum
           FROM bizflow_stage.shipment_receiving_lines
          WHERE (shipment_receiving_lines.purchase_item_id = i.id)), (0)::numeric) AS damaged_quantity,
    COALESCE(( SELECT sum(shipment_manifest_progress.outstanding) AS sum
           FROM bizflow_stage.shipment_manifest_progress
          WHERE (shipment_manifest_progress.purchase_item_id = i.id)), (0)::numeric) AS reserved_quantity,
    COALESCE(( SELECT sum(active_shipment_resolutions.purchase_closed_quantity) AS sum
           FROM bizflow_stage.active_shipment_resolutions
          WHERE (active_shipment_resolutions.purchase_item_id = i.id)), (0)::numeric) AS closed_quantity
   FROM bizflow_stage.purchase_items i;


--
-- Name: purchases; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.purchases (
    id text NOT NULL,
    supplier_name text NOT NULL,
    total_amount bigint NOT NULL,
    purchase_date text NOT NULL,
    created_at text NOT NULL,
    actor_id text NOT NULL,
    currency text DEFAULT 'RWF'::text NOT NULL,
    rate_micros bigint DEFAULT 1000000 NOT NULL,
    invoice_reference text DEFAULT ''::text NOT NULL,
    supplier_id text,
    request_key text,
    request_payload text,
    purchase_no text NOT NULL,
    CONSTRAINT purchases_currency_check CHECK ((currency = ANY (ARRAY['RWF'::text, 'CNY'::text, 'USD'::text]))),
    CONSTRAINT purchases_rate_micros_check CHECK ((rate_micros > 0)),
    CONSTRAINT purchases_total_amount_check CHECK ((total_amount >= 0))
);


--
-- Name: sale_items; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.sale_items (
    id text NOT NULL,
    sale_id text NOT NULL,
    product_id text NOT NULL,
    quantity bigint NOT NULL,
    selling_price bigint NOT NULL,
    subtotal bigint NOT NULL,
    cost bigint NOT NULL,
    CONSTRAINT sale_items_cost_check CHECK ((cost >= 0)),
    CONSTRAINT sale_items_quantity_check CHECK ((quantity > 0)),
    CONSTRAINT sale_items_selling_price_check CHECK ((selling_price >= 0)),
    CONSTRAINT sale_items_subtotal_check CHECK ((subtotal >= 0))
);


--
-- Name: sale_returns; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.sale_returns (
    id text NOT NULL,
    sale_item_id text NOT NULL,
    quantity bigint NOT NULL,
    reason text NOT NULL,
    recorded_at text NOT NULL,
    revenue_credit bigint NOT NULL,
    cost_credit bigint NOT NULL,
    refund bigint NOT NULL,
    refund_account text,
    movement_id text,
    actor_id text NOT NULL,
    reference text NOT NULL,
    CONSTRAINT sale_returns_check CHECK (((refund > 0) = (refund_account IS NOT NULL))),
    CONSTRAINT sale_returns_cost_credit_check CHECK ((cost_credit >= 0)),
    CONSTRAINT sale_returns_quantity_check CHECK ((quantity > 0)),
    CONSTRAINT sale_returns_refund_check CHECK ((refund >= 0)),
    CONSTRAINT sale_returns_revenue_credit_check CHECK ((revenue_credit >= 0))
);


--
-- Name: sales; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.sales (
    id text NOT NULL,
    customer_name text,
    total_amount bigint NOT NULL,
    payment_method text NOT NULL,
    sale_date text NOT NULL,
    created_at text NOT NULL,
    actor_id text NOT NULL,
    channel text DEFAULT 'Physical shop'::text NOT NULL,
    request_key text,
    customer_id text,
    request_payload text,
    sale_no text NOT NULL,
    CONSTRAINT sales_total_amount_check CHECK ((total_amount >= 0))
);


--
-- Name: shipment_claims; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.shipment_claims (
    id text NOT NULL,
    event_id text NOT NULL,
    purchase_item_id text NOT NULL,
    kind text NOT NULL,
    reference text NOT NULL,
    claimant text NOT NULL,
    notes text NOT NULL,
    currency text NOT NULL,
    claimed bigint NOT NULL,
    rate_micros bigint NOT NULL,
    claimed_rwf bigint NOT NULL,
    accepted_rwf bigint,
    actor_id text NOT NULL,
    created_at text NOT NULL,
    decision_actor text,
    decided_at text,
    CONSTRAINT shipment_claims_check CHECK (((accepted_rwf >= 0) AND (accepted_rwf <= claimed_rwf))),
    CONSTRAINT shipment_claims_claimed_check CHECK ((claimed > 0)),
    CONSTRAINT shipment_claims_claimed_rwf_check CHECK ((claimed_rwf > 0)),
    CONSTRAINT shipment_claims_currency_check CHECK ((currency = ANY (ARRAY['RWF'::text, 'USD'::text, 'CNY'::text]))),
    CONSTRAINT shipment_claims_kind_check CHECK ((kind = ANY (ARRAY['damage'::text, 'shortage'::text]))),
    CONSTRAINT shipment_claims_rate_micros_check CHECK ((rate_micros > 0))
);


--
-- Name: shipment_expenses; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.shipment_expenses (
    shipment_id text NOT NULL,
    kind text NOT NULL,
    amount bigint NOT NULL,
    CONSTRAINT shipment_expenses_amount_check CHECK ((amount >= 0))
);


--
-- Name: shipment_manifest_lines; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.shipment_manifest_lines (
    shipment_id text NOT NULL,
    purchase_item_id text NOT NULL,
    expected bigint NOT NULL,
    CONSTRAINT shipment_manifest_lines_expected_check CHECK ((expected > 0))
);


--
-- Name: shipment_manifests; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.shipment_manifests (
    shipment_id text NOT NULL,
    origin text NOT NULL,
    destination text NOT NULL,
    expected_date text NOT NULL,
    notes text NOT NULL,
    expected_expenses bigint NOT NULL,
    allocation text,
    CONSTRAINT shipment_manifests_allocation_check CHECK ((allocation = ANY (ARRAY['quantity'::text, 'value'::text]))),
    CONSTRAINT shipment_manifests_expected_expenses_check CHECK ((expected_expenses >= 0))
);


--
-- Name: shipment_receipt_items; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.shipment_receipt_items (
    shipment_id text NOT NULL,
    purchase_item_id text NOT NULL,
    movement_id text NOT NULL,
    supplier_cost bigint NOT NULL,
    allocated_expense bigint NOT NULL,
    CONSTRAINT shipment_receipt_items_allocated_expense_check CHECK ((allocated_expense >= 0)),
    CONSTRAINT shipment_receipt_items_supplier_cost_check CHECK ((supplier_cost >= 0))
);


--
-- Name: shipment_receiving_events; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.shipment_receiving_events (
    id text NOT NULL,
    shipment_id text NOT NULL,
    reference text NOT NULL,
    payload text NOT NULL,
    recorded_at text NOT NULL,
    actor_id text NOT NULL,
    rowid bigint NOT NULL
);


--
-- Name: shipment_receiving_events_rowid_seq; Type: SEQUENCE; Schema: bizflow_stage; Owner: -
--

ALTER TABLE bizflow_stage.shipment_receiving_events ALTER COLUMN rowid ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME bizflow_stage.shipment_receiving_events_rowid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: shipment_resolutions_rowid_seq; Type: SEQUENCE; Schema: bizflow_stage; Owner: -
--

ALTER TABLE bizflow_stage.shipment_resolutions ALTER COLUMN rowid ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME bizflow_stage.shipment_resolutions_rowid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: shipments; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.shipments (
    id text NOT NULL,
    reference text NOT NULL,
    agent text NOT NULL,
    status text NOT NULL,
    created_at text NOT NULL,
    actor_id text NOT NULL,
    shipment_no text NOT NULL,
    CONSTRAINT shipments_status_check CHECK ((status = ANY (ARRAY['Planned'::text, 'In transit'::text, 'Received'::text])))
);


--
-- Name: stock_counts; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.stock_counts (
    id text NOT NULL,
    product_id text NOT NULL,
    expected bigint NOT NULL,
    counted bigint NOT NULL,
    reason text NOT NULL,
    actor_id text NOT NULL,
    movement_id text,
    recorded_at text NOT NULL,
    rowid bigint NOT NULL,
    CONSTRAINT stock_counts_counted_check CHECK ((counted >= 0)),
    CONSTRAINT stock_counts_expected_check CHECK ((expected >= 0))
);


--
-- Name: stock_counts_rowid_seq; Type: SEQUENCE; Schema: bizflow_stage; Owner: -
--

ALTER TABLE bizflow_stage.stock_counts ALTER COLUMN rowid ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME bizflow_stage.stock_counts_rowid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: stock_movements_rowid_seq; Type: SEQUENCE; Schema: bizflow_stage; Owner: -
--

ALTER TABLE bizflow_stage.stock_movements ALTER COLUMN rowid ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME bizflow_stage.stock_movements_rowid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: users; Type: TABLE; Schema: bizflow_stage; Owner: -
--

CREATE TABLE bizflow_stage.users (
    id text NOT NULL,
    name text NOT NULL,
    email text NOT NULL COLLATE bizflow_stage.bizflow_nocase,
    password_hash text NOT NULL,
    role text NOT NULL,
    created_at text NOT NULL,
    CONSTRAINT users_role_check CHECK ((role = ANY (ARRAY['admin'::text, 'employee'::text])))
);


--
-- Name: account_reconciliation_adjustments account_reconciliation_adjustments_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.account_reconciliation_adjustments
    ADD CONSTRAINT account_reconciliation_adjustments_pkey PRIMARY KEY (id);


--
-- Name: account_reconciliation_adjustments account_reconciliation_adjustments_reconciliation_id_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.account_reconciliation_adjustments
    ADD CONSTRAINT account_reconciliation_adjustments_reconciliation_id_key UNIQUE (reconciliation_id);


--
-- Name: account_reconciliation_adjustments account_reconciliation_adjustments_reference_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.account_reconciliation_adjustments
    ADD CONSTRAINT account_reconciliation_adjustments_reference_key UNIQUE (reference);


--
-- Name: account_reconciliation_entries account_reconciliation_entrie_reconciliation_id_entry_type__key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.account_reconciliation_entries
    ADD CONSTRAINT account_reconciliation_entrie_reconciliation_id_entry_type__key UNIQUE (reconciliation_id, entry_type, source_type, source_id);


--
-- Name: account_reconciliation_entries account_reconciliation_entries_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.account_reconciliation_entries
    ADD CONSTRAINT account_reconciliation_entries_pkey PRIMARY KEY (id);


--
-- Name: account_reconciliations account_reconciliations_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.account_reconciliations
    ADD CONSTRAINT account_reconciliations_pkey PRIMARY KEY (id);


--
-- Name: accounts accounts_name_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.accounts
    ADD CONSTRAINT accounts_name_key UNIQUE (name);


--
-- Name: accounts accounts_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.accounts
    ADD CONSTRAINT accounts_pkey PRIMARY KEY (id);


--
-- Name: audit_log audit_log_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.audit_log
    ADD CONSTRAINT audit_log_pkey PRIMARY KEY (id);


--
-- Name: bizflow_schema_version bizflow_schema_version_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.bizflow_schema_version
    ADD CONSTRAINT bizflow_schema_version_pkey PRIMARY KEY (version);


--
-- Name: business_reference_sequences business_reference_sequences_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.business_reference_sequences
    ADD CONSTRAINT business_reference_sequences_pkey PRIMARY KEY (prefix, period_year);


--
-- Name: business_settings business_settings_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.business_settings
    ADD CONSTRAINT business_settings_pkey PRIMARY KEY (id);


--
-- Name: contacts contacts_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.contacts
    ADD CONSTRAINT contacts_pkey PRIMARY KEY (id);


--
-- Name: expense_receipts expense_receipts_expense_id_digest_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.expense_receipts
    ADD CONSTRAINT expense_receipts_expense_id_digest_key UNIQUE (expense_id, digest);


--
-- Name: expense_receipts expense_receipts_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.expense_receipts
    ADD CONSTRAINT expense_receipts_pkey PRIMARY KEY (id);


--
-- Name: money_reversals money_reversals_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.money_reversals
    ADD CONSTRAINT money_reversals_pkey PRIMARY KEY (id);


--
-- Name: money_reversals money_reversals_transaction_id_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.money_reversals
    ADD CONSTRAINT money_reversals_transaction_id_key UNIQUE (transaction_id);


--
-- Name: money_transactions money_transactions_payment_id_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.money_transactions
    ADD CONSTRAINT money_transactions_payment_id_key UNIQUE (payment_id);


--
-- Name: money_transactions money_transactions_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.money_transactions
    ADD CONSTRAINT money_transactions_pkey PRIMARY KEY (id);


--
-- Name: money_transactions money_transactions_reference_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.money_transactions
    ADD CONSTRAINT money_transactions_reference_key UNIQUE (reference);


--
-- Name: online_order_items online_order_items_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.online_order_items
    ADD CONSTRAINT online_order_items_pkey PRIMARY KEY (order_id, product_id);


--
-- Name: online_orders online_orders_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.online_orders
    ADD CONSTRAINT online_orders_pkey PRIMARY KEY (id);


--
-- Name: online_orders online_orders_sale_id_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.online_orders
    ADD CONSTRAINT online_orders_sale_id_key UNIQUE (sale_id);


--
-- Name: password_resets password_resets_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.password_resets
    ADD CONSTRAINT password_resets_pkey PRIMARY KEY (owner_id);


--
-- Name: password_resets password_resets_token_hash_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.password_resets
    ADD CONSTRAINT password_resets_token_hash_key UNIQUE (token_hash);


--
-- Name: payments payments_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (id);


--
-- Name: payments payments_reference_number_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.payments
    ADD CONSTRAINT payments_reference_number_key UNIQUE (reference_number);


--
-- Name: product_cost_corrections product_cost_corrections_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.product_cost_corrections
    ADD CONSTRAINT product_cost_corrections_pkey PRIMARY KEY (id);


--
-- Name: product_families product_families_name_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.product_families
    ADD CONSTRAINT product_families_name_key UNIQUE (name);


--
-- Name: product_families product_families_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.product_families
    ADD CONSTRAINT product_families_pkey PRIMARY KEY (id);


--
-- Name: product_images product_images_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.product_images
    ADD CONSTRAINT product_images_pkey PRIMARY KEY (product_id);


--
-- Name: products products_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.products
    ADD CONSTRAINT products_pkey PRIMARY KEY (id);


--
-- Name: products products_sku_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.products
    ADD CONSTRAINT products_sku_key UNIQUE (sku);


--
-- Name: purchase_items purchase_items_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.purchase_items
    ADD CONSTRAINT purchase_items_pkey PRIMARY KEY (id);


--
-- Name: purchases purchases_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.purchases
    ADD CONSTRAINT purchases_pkey PRIMARY KEY (id);


--
-- Name: sale_items sale_items_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.sale_items
    ADD CONSTRAINT sale_items_pkey PRIMARY KEY (id);


--
-- Name: sale_returns sale_returns_movement_id_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.sale_returns
    ADD CONSTRAINT sale_returns_movement_id_key UNIQUE (movement_id);


--
-- Name: sale_returns sale_returns_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.sale_returns
    ADD CONSTRAINT sale_returns_pkey PRIMARY KEY (id);


--
-- Name: sale_returns sale_returns_reference_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.sale_returns
    ADD CONSTRAINT sale_returns_reference_key UNIQUE (reference);


--
-- Name: sales sales_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.sales
    ADD CONSTRAINT sales_pkey PRIMARY KEY (id);


--
-- Name: shipment_claims shipment_claims_event_id_purchase_item_id_kind_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_claims
    ADD CONSTRAINT shipment_claims_event_id_purchase_item_id_kind_key UNIQUE (event_id, purchase_item_id, kind);


--
-- Name: shipment_claims shipment_claims_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_claims
    ADD CONSTRAINT shipment_claims_pkey PRIMARY KEY (id);


--
-- Name: shipment_claims shipment_claims_reference_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_claims
    ADD CONSTRAINT shipment_claims_reference_key UNIQUE (reference);


--
-- Name: shipment_expenses shipment_expenses_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_expenses
    ADD CONSTRAINT shipment_expenses_pkey PRIMARY KEY (shipment_id, kind);


--
-- Name: shipment_manifest_lines shipment_manifest_lines_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_manifest_lines
    ADD CONSTRAINT shipment_manifest_lines_pkey PRIMARY KEY (shipment_id, purchase_item_id);


--
-- Name: shipment_manifests shipment_manifests_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_manifests
    ADD CONSTRAINT shipment_manifests_pkey PRIMARY KEY (shipment_id);


--
-- Name: shipment_receipt_items shipment_receipt_items_movement_id_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_receipt_items
    ADD CONSTRAINT shipment_receipt_items_movement_id_key UNIQUE (movement_id);


--
-- Name: shipment_receipt_items shipment_receipt_items_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_receipt_items
    ADD CONSTRAINT shipment_receipt_items_pkey PRIMARY KEY (shipment_id, purchase_item_id);


--
-- Name: shipment_receiving_events shipment_receiving_events_id_shipment_id_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_receiving_events
    ADD CONSTRAINT shipment_receiving_events_id_shipment_id_key UNIQUE (id, shipment_id);


--
-- Name: shipment_receiving_events shipment_receiving_events_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_receiving_events
    ADD CONSTRAINT shipment_receiving_events_pkey PRIMARY KEY (id);


--
-- Name: shipment_receiving_events shipment_receiving_events_reference_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_receiving_events
    ADD CONSTRAINT shipment_receiving_events_reference_key UNIQUE (reference);


--
-- Name: shipment_receiving_lines shipment_receiving_lines_movement_id_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_receiving_lines
    ADD CONSTRAINT shipment_receiving_lines_movement_id_key UNIQUE (movement_id);


--
-- Name: shipment_receiving_lines shipment_receiving_lines_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_receiving_lines
    ADD CONSTRAINT shipment_receiving_lines_pkey PRIMARY KEY (event_id, purchase_item_id);


--
-- Name: shipment_resolutions shipment_resolutions_movement_id_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_resolutions
    ADD CONSTRAINT shipment_resolutions_movement_id_key UNIQUE (movement_id);


--
-- Name: shipment_resolutions shipment_resolutions_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_resolutions
    ADD CONSTRAINT shipment_resolutions_pkey PRIMARY KEY (id);


--
-- Name: shipment_resolutions shipment_resolutions_reference_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_resolutions
    ADD CONSTRAINT shipment_resolutions_reference_key UNIQUE (reference);


--
-- Name: shipment_resolutions shipment_resolutions_reverses_id_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_resolutions
    ADD CONSTRAINT shipment_resolutions_reverses_id_key UNIQUE (reverses_id);


--
-- Name: shipments shipments_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipments
    ADD CONSTRAINT shipments_pkey PRIMARY KEY (id);


--
-- Name: shipments shipments_reference_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipments
    ADD CONSTRAINT shipments_reference_key UNIQUE (reference);


--
-- Name: stock_counts stock_counts_movement_id_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.stock_counts
    ADD CONSTRAINT stock_counts_movement_id_key UNIQUE (movement_id);


--
-- Name: stock_counts stock_counts_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.stock_counts
    ADD CONSTRAINT stock_counts_pkey PRIMARY KEY (id);


--
-- Name: stock_movements stock_movements_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.stock_movements
    ADD CONSTRAINT stock_movements_pkey PRIMARY KEY (id);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: contacts_by_name; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX contacts_by_name ON bizflow_stage.contacts USING btree (kind, name);


--
-- Name: contacts_contact_no_unique; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE UNIQUE INDEX contacts_contact_no_unique ON bizflow_stage.contacts USING btree (contact_no) WHERE (contact_no IS NOT NULL);


--
-- Name: counts_by_product; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX counts_by_product ON bizflow_stage.stock_counts USING btree (product_id, recorded_at);


--
-- Name: manifest_by_purchase; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX manifest_by_purchase ON bizflow_stage.shipment_manifest_lines USING btree (purchase_item_id);


--
-- Name: money_by_date; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX money_by_date ON bizflow_stage.money_transactions USING btree (recorded_at);


--
-- Name: money_by_purchase; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX money_by_purchase ON bizflow_stage.money_transactions USING btree (purchase_id);


--
-- Name: money_by_shipment; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX money_by_shipment ON bizflow_stage.money_transactions USING btree (shipment_id);


--
-- Name: money_from_account; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX money_from_account ON bizflow_stage.money_transactions USING btree (from_account);


--
-- Name: money_to_account; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX money_to_account ON bizflow_stage.money_transactions USING btree (to_account);


--
-- Name: money_transactions_expense_no_unique; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE UNIQUE INDEX money_transactions_expense_no_unique ON bizflow_stage.money_transactions USING btree (expense_no) WHERE (expense_no IS NOT NULL);


--
-- Name: online_orders_by_contact; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX online_orders_by_contact ON bizflow_stage.online_orders USING btree (customer_id);


--
-- Name: payments_by_reference; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX payments_by_reference ON bizflow_stage.payments USING btree (reference_number COLLATE bizflow_stage.bizflow_nocase);


--
-- Name: payments_payment_no_unique; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE UNIQUE INDEX payments_payment_no_unique ON bizflow_stage.payments USING btree (payment_no);


--
-- Name: payments_sale; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX payments_sale ON bizflow_stage.payments USING btree (sale_id);


--
-- Name: product_cost_corrections_by_product; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX product_cost_corrections_by_product ON bizflow_stage.product_cost_corrections USING btree (product_id, recorded_at, id);


--
-- Name: products_by_family; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX products_by_family ON bizflow_stage.products USING btree (family_id);


--
-- Name: purchase_items_by_product; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX purchase_items_by_product ON bizflow_stage.purchase_items USING btree (product_id);


--
-- Name: purchase_items_purchase; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX purchase_items_purchase ON bizflow_stage.purchase_items USING btree (purchase_id);


--
-- Name: purchases_by_contact; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX purchases_by_contact ON bizflow_stage.purchases USING btree (supplier_id);


--
-- Name: purchases_date; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX purchases_date ON bizflow_stage.purchases USING btree (purchase_date);


--
-- Name: purchases_purchase_no_unique; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE UNIQUE INDEX purchases_purchase_no_unique ON bizflow_stage.purchases USING btree (purchase_no);


--
-- Name: purchases_retry_key; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE UNIQUE INDEX purchases_retry_key ON bizflow_stage.purchases USING btree (request_key);


--
-- Name: receiving_by_manifest_line; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX receiving_by_manifest_line ON bizflow_stage.shipment_receiving_lines USING btree (shipment_id, purchase_item_id);


--
-- Name: receiving_by_purchase; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX receiving_by_purchase ON bizflow_stage.shipment_receiving_lines USING btree (purchase_item_id);


--
-- Name: reconciliation_adjustments_by_account; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX reconciliation_adjustments_by_account ON bizflow_stage.account_reconciliation_adjustments USING btree (account_id, recorded_at);


--
-- Name: reconciliation_entries_by_period; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX reconciliation_entries_by_period ON bizflow_stage.account_reconciliation_entries USING btree (reconciliation_id, entry_type, status, recorded_at);


--
-- Name: reconciliations_by_account_period; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX reconciliations_by_account_period ON bizflow_stage.account_reconciliations USING btree (account_id, period_end, created_at);


--
-- Name: resolution_by_line; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX resolution_by_line ON bizflow_stage.shipment_resolutions USING btree (event_id, purchase_item_id, kind);


--
-- Name: resolution_by_purchase; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX resolution_by_purchase ON bizflow_stage.shipment_resolutions USING btree (purchase_item_id, action);


--
-- Name: returns_by_date; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX returns_by_date ON bizflow_stage.sale_returns USING btree (recorded_at);


--
-- Name: returns_by_item; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX returns_by_item ON bizflow_stage.sale_returns USING btree (sale_item_id);


--
-- Name: sale_items_sale; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX sale_items_sale ON bizflow_stage.sale_items USING btree (sale_id);


--
-- Name: sales_by_contact; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX sales_by_contact ON bizflow_stage.sales USING btree (customer_id);


--
-- Name: sales_date; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX sales_date ON bizflow_stage.sales USING btree (sale_date);


--
-- Name: sales_request_key; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE UNIQUE INDEX sales_request_key ON bizflow_stage.sales USING btree (request_key) WHERE (request_key IS NOT NULL);


--
-- Name: sales_sale_no_unique; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE UNIQUE INDEX sales_sale_no_unique ON bizflow_stage.sales USING btree (sale_no);


--
-- Name: shipments_shipment_no_unique; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE UNIQUE INDEX shipments_shipment_no_unique ON bizflow_stage.shipments USING btree (shipment_no);


--
-- Name: stock_movements_product; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX stock_movements_product ON bizflow_stage.stock_movements USING btree (product_id, movement_date);


--
-- Name: stock_movements_receipt; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE INDEX stock_movements_receipt ON bizflow_stage.stock_movements USING btree (purchase_item_id);


--
-- Name: stock_receipt_reference; Type: INDEX; Schema: bizflow_stage; Owner: -
--

CREATE UNIQUE INDEX stock_receipt_reference ON bizflow_stage.stock_movements USING btree (receipt_reference) WHERE (receipt_reference IS NOT NULL);


--
-- Name: shipment_manifest_progress _RETURN; Type: RULE; Schema: bizflow_stage; Owner: -
--

CREATE OR REPLACE VIEW bizflow_stage.shipment_manifest_progress AS
 SELECT m.shipment_id,
    m.purchase_item_id,
    m.expected,
    COALESCE(sum(r.usable), (0)::numeric) AS usable,
    COALESCE(sum(r.damaged), (0)::numeric) AS damaged,
    COALESCE(sum(r.missing), (0)::numeric) AS missing,
    ((m.expected)::numeric - COALESCE(sum(((r.usable + r.damaged) + r.missing)), (0)::numeric)) AS outstanding
   FROM (bizflow_stage.shipment_manifest_lines m
     LEFT JOIN bizflow_stage.shipment_receiving_lines r ON (((r.shipment_id = m.shipment_id) AND (r.purchase_item_id = m.purchase_item_id))))
  GROUP BY m.shipment_id, m.purchase_item_id;


--
-- Name: account_reconciliation_adjustments account_reconciliation_adjustments_account_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.account_reconciliation_adjustments
    ADD CONSTRAINT account_reconciliation_adjustments_account_id_fkey FOREIGN KEY (account_id) REFERENCES bizflow_stage.accounts(id);


--
-- Name: account_reconciliation_adjustments account_reconciliation_adjustments_actor_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.account_reconciliation_adjustments
    ADD CONSTRAINT account_reconciliation_adjustments_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES bizflow_stage.users(id);


--
-- Name: account_reconciliation_adjustments account_reconciliation_adjustments_reconciliation_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.account_reconciliation_adjustments
    ADD CONSTRAINT account_reconciliation_adjustments_reconciliation_id_fkey FOREIGN KEY (reconciliation_id) REFERENCES bizflow_stage.account_reconciliations(id);


--
-- Name: account_reconciliation_entries account_reconciliation_entries_actor_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.account_reconciliation_entries
    ADD CONSTRAINT account_reconciliation_entries_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES bizflow_stage.users(id);


--
-- Name: account_reconciliation_entries account_reconciliation_entries_matched_entry_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.account_reconciliation_entries
    ADD CONSTRAINT account_reconciliation_entries_matched_entry_id_fkey FOREIGN KEY (matched_entry_id) REFERENCES bizflow_stage.account_reconciliation_entries(id);


--
-- Name: account_reconciliation_entries account_reconciliation_entries_reconciliation_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.account_reconciliation_entries
    ADD CONSTRAINT account_reconciliation_entries_reconciliation_id_fkey FOREIGN KEY (reconciliation_id) REFERENCES bizflow_stage.account_reconciliations(id);


--
-- Name: account_reconciliations account_reconciliations_account_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.account_reconciliations
    ADD CONSTRAINT account_reconciliations_account_id_fkey FOREIGN KEY (account_id) REFERENCES bizflow_stage.accounts(id);


--
-- Name: account_reconciliations account_reconciliations_actor_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.account_reconciliations
    ADD CONSTRAINT account_reconciliations_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES bizflow_stage.users(id);


--
-- Name: account_reconciliations account_reconciliations_completed_by_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.account_reconciliations
    ADD CONSTRAINT account_reconciliations_completed_by_fkey FOREIGN KEY (completed_by) REFERENCES bizflow_stage.users(id);


--
-- Name: audit_log audit_log_actor_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.audit_log
    ADD CONSTRAINT audit_log_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES bizflow_stage.users(id);


--
-- Name: expense_receipts expense_receipts_actor_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.expense_receipts
    ADD CONSTRAINT expense_receipts_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES bizflow_stage.users(id);


--
-- Name: expense_receipts expense_receipts_expense_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.expense_receipts
    ADD CONSTRAINT expense_receipts_expense_id_fkey FOREIGN KEY (expense_id) REFERENCES bizflow_stage.money_transactions(id);


--
-- Name: money_reversals money_reversals_actor_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.money_reversals
    ADD CONSTRAINT money_reversals_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES bizflow_stage.users(id);


--
-- Name: money_reversals money_reversals_transaction_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.money_reversals
    ADD CONSTRAINT money_reversals_transaction_id_fkey FOREIGN KEY (transaction_id) REFERENCES bizflow_stage.money_transactions(id);


--
-- Name: money_transactions money_transactions_actor_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.money_transactions
    ADD CONSTRAINT money_transactions_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES bizflow_stage.users(id);


--
-- Name: money_transactions money_transactions_from_account_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.money_transactions
    ADD CONSTRAINT money_transactions_from_account_fkey FOREIGN KEY (from_account) REFERENCES bizflow_stage.accounts(id);


--
-- Name: money_transactions money_transactions_payment_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.money_transactions
    ADD CONSTRAINT money_transactions_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES bizflow_stage.payments(id);


--
-- Name: money_transactions money_transactions_purchase_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.money_transactions
    ADD CONSTRAINT money_transactions_purchase_id_fkey FOREIGN KEY (purchase_id) REFERENCES bizflow_stage.purchases(id);


--
-- Name: money_transactions money_transactions_shipment_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.money_transactions
    ADD CONSTRAINT money_transactions_shipment_id_fkey FOREIGN KEY (shipment_id) REFERENCES bizflow_stage.shipments(id);


--
-- Name: money_transactions money_transactions_to_account_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.money_transactions
    ADD CONSTRAINT money_transactions_to_account_fkey FOREIGN KEY (to_account) REFERENCES bizflow_stage.accounts(id);


--
-- Name: online_order_items online_order_items_order_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.online_order_items
    ADD CONSTRAINT online_order_items_order_id_fkey FOREIGN KEY (order_id) REFERENCES bizflow_stage.online_orders(id);


--
-- Name: online_order_items online_order_items_product_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.online_order_items
    ADD CONSTRAINT online_order_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES bizflow_stage.products(id);


--
-- Name: online_orders online_orders_actor_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.online_orders
    ADD CONSTRAINT online_orders_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES bizflow_stage.users(id);


--
-- Name: online_orders online_orders_customer_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.online_orders
    ADD CONSTRAINT online_orders_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES bizflow_stage.contacts(id);


--
-- Name: online_orders online_orders_sale_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.online_orders
    ADD CONSTRAINT online_orders_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES bizflow_stage.sales(id);


--
-- Name: password_resets password_resets_owner_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.password_resets
    ADD CONSTRAINT password_resets_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES bizflow_stage.users(id) ON DELETE CASCADE;


--
-- Name: payments payments_actor_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.payments
    ADD CONSTRAINT payments_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES bizflow_stage.users(id);


--
-- Name: payments payments_sale_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.payments
    ADD CONSTRAINT payments_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES bizflow_stage.sales(id);


--
-- Name: product_cost_corrections product_cost_corrections_actor_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.product_cost_corrections
    ADD CONSTRAINT product_cost_corrections_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES bizflow_stage.users(id);


--
-- Name: product_cost_corrections product_cost_corrections_product_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.product_cost_corrections
    ADD CONSTRAINT product_cost_corrections_product_id_fkey FOREIGN KEY (product_id) REFERENCES bizflow_stage.products(id);


--
-- Name: product_images product_images_product_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.product_images
    ADD CONSTRAINT product_images_product_id_fkey FOREIGN KEY (product_id) REFERENCES bizflow_stage.products(id);


--
-- Name: products products_family_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.products
    ADD CONSTRAINT products_family_id_fkey FOREIGN KEY (family_id) REFERENCES bizflow_stage.product_families(id);


--
-- Name: purchase_items purchase_items_product_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.purchase_items
    ADD CONSTRAINT purchase_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES bizflow_stage.products(id);


--
-- Name: purchase_items purchase_items_purchase_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.purchase_items
    ADD CONSTRAINT purchase_items_purchase_id_fkey FOREIGN KEY (purchase_id) REFERENCES bizflow_stage.purchases(id);


--
-- Name: purchases purchases_actor_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.purchases
    ADD CONSTRAINT purchases_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES bizflow_stage.users(id);


--
-- Name: purchases purchases_supplier_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.purchases
    ADD CONSTRAINT purchases_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES bizflow_stage.contacts(id);


--
-- Name: sale_items sale_items_product_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.sale_items
    ADD CONSTRAINT sale_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES bizflow_stage.products(id);


--
-- Name: sale_items sale_items_sale_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.sale_items
    ADD CONSTRAINT sale_items_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES bizflow_stage.sales(id);


--
-- Name: sale_returns sale_returns_actor_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.sale_returns
    ADD CONSTRAINT sale_returns_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES bizflow_stage.users(id);


--
-- Name: sale_returns sale_returns_movement_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.sale_returns
    ADD CONSTRAINT sale_returns_movement_id_fkey FOREIGN KEY (movement_id) REFERENCES bizflow_stage.stock_movements(id);


--
-- Name: sale_returns sale_returns_refund_account_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.sale_returns
    ADD CONSTRAINT sale_returns_refund_account_fkey FOREIGN KEY (refund_account) REFERENCES bizflow_stage.accounts(id);


--
-- Name: sale_returns sale_returns_sale_item_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.sale_returns
    ADD CONSTRAINT sale_returns_sale_item_id_fkey FOREIGN KEY (sale_item_id) REFERENCES bizflow_stage.sale_items(id);


--
-- Name: sales sales_actor_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.sales
    ADD CONSTRAINT sales_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES bizflow_stage.users(id);


--
-- Name: sales sales_customer_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.sales
    ADD CONSTRAINT sales_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES bizflow_stage.contacts(id);


--
-- Name: shipment_claims shipment_claims_actor_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_claims
    ADD CONSTRAINT shipment_claims_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES bizflow_stage.users(id);


--
-- Name: shipment_claims shipment_claims_decision_actor_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_claims
    ADD CONSTRAINT shipment_claims_decision_actor_fkey FOREIGN KEY (decision_actor) REFERENCES bizflow_stage.users(id);


--
-- Name: shipment_claims shipment_claims_event_id_purchase_item_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_claims
    ADD CONSTRAINT shipment_claims_event_id_purchase_item_id_fkey FOREIGN KEY (event_id, purchase_item_id) REFERENCES bizflow_stage.shipment_receiving_lines(event_id, purchase_item_id);


--
-- Name: shipment_expenses shipment_expenses_shipment_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_expenses
    ADD CONSTRAINT shipment_expenses_shipment_id_fkey FOREIGN KEY (shipment_id) REFERENCES bizflow_stage.shipments(id);


--
-- Name: shipment_manifest_lines shipment_manifest_lines_purchase_item_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_manifest_lines
    ADD CONSTRAINT shipment_manifest_lines_purchase_item_id_fkey FOREIGN KEY (purchase_item_id) REFERENCES bizflow_stage.purchase_items(id);


--
-- Name: shipment_manifest_lines shipment_manifest_lines_shipment_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_manifest_lines
    ADD CONSTRAINT shipment_manifest_lines_shipment_id_fkey FOREIGN KEY (shipment_id) REFERENCES bizflow_stage.shipment_manifests(shipment_id);


--
-- Name: shipment_manifests shipment_manifests_shipment_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_manifests
    ADD CONSTRAINT shipment_manifests_shipment_id_fkey FOREIGN KEY (shipment_id) REFERENCES bizflow_stage.shipments(id);


--
-- Name: shipment_receipt_items shipment_receipt_items_movement_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_receipt_items
    ADD CONSTRAINT shipment_receipt_items_movement_id_fkey FOREIGN KEY (movement_id) REFERENCES bizflow_stage.stock_movements(id);


--
-- Name: shipment_receipt_items shipment_receipt_items_purchase_item_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_receipt_items
    ADD CONSTRAINT shipment_receipt_items_purchase_item_id_fkey FOREIGN KEY (purchase_item_id) REFERENCES bizflow_stage.purchase_items(id);


--
-- Name: shipment_receipt_items shipment_receipt_items_shipment_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_receipt_items
    ADD CONSTRAINT shipment_receipt_items_shipment_id_fkey FOREIGN KEY (shipment_id) REFERENCES bizflow_stage.shipments(id);


--
-- Name: shipment_receiving_events shipment_receiving_events_actor_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_receiving_events
    ADD CONSTRAINT shipment_receiving_events_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES bizflow_stage.users(id);


--
-- Name: shipment_receiving_events shipment_receiving_events_shipment_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_receiving_events
    ADD CONSTRAINT shipment_receiving_events_shipment_id_fkey FOREIGN KEY (shipment_id) REFERENCES bizflow_stage.shipment_manifests(shipment_id);


--
-- Name: shipment_receiving_lines shipment_receiving_lines_event_id_shipment_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_receiving_lines
    ADD CONSTRAINT shipment_receiving_lines_event_id_shipment_id_fkey FOREIGN KEY (event_id, shipment_id) REFERENCES bizflow_stage.shipment_receiving_events(id, shipment_id);


--
-- Name: shipment_receiving_lines shipment_receiving_lines_movement_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_receiving_lines
    ADD CONSTRAINT shipment_receiving_lines_movement_id_fkey FOREIGN KEY (movement_id) REFERENCES bizflow_stage.stock_movements(id);


--
-- Name: shipment_receiving_lines shipment_receiving_lines_shipment_id_purchase_item_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_receiving_lines
    ADD CONSTRAINT shipment_receiving_lines_shipment_id_purchase_item_id_fkey FOREIGN KEY (shipment_id, purchase_item_id) REFERENCES bizflow_stage.shipment_manifest_lines(shipment_id, purchase_item_id);


--
-- Name: shipment_resolutions shipment_resolutions_account_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_resolutions
    ADD CONSTRAINT shipment_resolutions_account_id_fkey FOREIGN KEY (account_id) REFERENCES bizflow_stage.accounts(id);


--
-- Name: shipment_resolutions shipment_resolutions_actor_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_resolutions
    ADD CONSTRAINT shipment_resolutions_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES bizflow_stage.users(id);


--
-- Name: shipment_resolutions shipment_resolutions_claim_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_resolutions
    ADD CONSTRAINT shipment_resolutions_claim_id_fkey FOREIGN KEY (claim_id) REFERENCES bizflow_stage.shipment_claims(id);


--
-- Name: shipment_resolutions shipment_resolutions_event_id_purchase_item_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_resolutions
    ADD CONSTRAINT shipment_resolutions_event_id_purchase_item_id_fkey FOREIGN KEY (event_id, purchase_item_id) REFERENCES bizflow_stage.shipment_receiving_lines(event_id, purchase_item_id);


--
-- Name: shipment_resolutions shipment_resolutions_movement_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_resolutions
    ADD CONSTRAINT shipment_resolutions_movement_id_fkey FOREIGN KEY (movement_id) REFERENCES bizflow_stage.stock_movements(id);


--
-- Name: shipment_resolutions shipment_resolutions_reverses_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipment_resolutions
    ADD CONSTRAINT shipment_resolutions_reverses_id_fkey FOREIGN KEY (reverses_id) REFERENCES bizflow_stage.shipment_resolutions(id);


--
-- Name: shipments shipments_actor_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.shipments
    ADD CONSTRAINT shipments_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES bizflow_stage.users(id);


--
-- Name: stock_counts stock_counts_actor_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.stock_counts
    ADD CONSTRAINT stock_counts_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES bizflow_stage.users(id);


--
-- Name: stock_counts stock_counts_movement_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.stock_counts
    ADD CONSTRAINT stock_counts_movement_id_fkey FOREIGN KEY (movement_id) REFERENCES bizflow_stage.stock_movements(id);


--
-- Name: stock_counts stock_counts_product_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.stock_counts
    ADD CONSTRAINT stock_counts_product_id_fkey FOREIGN KEY (product_id) REFERENCES bizflow_stage.products(id);


--
-- Name: stock_movements stock_movements_actor_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.stock_movements
    ADD CONSTRAINT stock_movements_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES bizflow_stage.users(id);


--
-- Name: stock_movements stock_movements_product_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.stock_movements
    ADD CONSTRAINT stock_movements_product_id_fkey FOREIGN KEY (product_id) REFERENCES bizflow_stage.products(id);


--
-- Name: stock_movements stock_movements_purchase_item_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.stock_movements
    ADD CONSTRAINT stock_movements_purchase_item_id_fkey FOREIGN KEY (purchase_item_id) REFERENCES bizflow_stage.purchase_items(id);


--
-- Name: stock_movements stock_movements_sale_item_id_fkey; Type: FK CONSTRAINT; Schema: bizflow_stage; Owner: -
--

ALTER TABLE ONLY bizflow_stage.stock_movements
    ADD CONSTRAINT stock_movements_sale_item_id_fkey FOREIGN KEY (sale_item_id) REFERENCES bizflow_stage.sale_items(id);


--
-- PostgreSQL database dump complete
--


INSERT INTO bizflow_stage.bizflow_schema_version(version) VALUES (27);
REVOKE ALL ON SCHEMA bizflow_stage FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA bizflow_stage FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA bizflow_stage FROM PUBLIC;
GRANT USAGE ON SCHEMA bizflow_stage TO bizflow_app;
GRANT SELECT ON ALL TABLES IN SCHEMA bizflow_stage TO bizflow_app;
GRANT INSERT ON TABLE bizflow_stage.account_reconciliation_adjustments,
  bizflow_stage.account_reconciliation_entries, bizflow_stage.account_reconciliations,
  bizflow_stage.accounts, bizflow_stage.audit_log, bizflow_stage.contacts,
  bizflow_stage.expense_receipts, bizflow_stage.money_reversals, bizflow_stage.money_transactions,
  bizflow_stage.online_order_items, bizflow_stage.online_orders, bizflow_stage.password_resets,
  bizflow_stage.payments, bizflow_stage.product_cost_corrections, bizflow_stage.product_families,
  bizflow_stage.product_images, bizflow_stage.products, bizflow_stage.purchase_items,
  bizflow_stage.purchases, bizflow_stage.sale_items, bizflow_stage.sale_returns,
  bizflow_stage.sales, bizflow_stage.shipment_claims, bizflow_stage.shipment_expenses,
  bizflow_stage.shipment_manifest_lines, bizflow_stage.shipment_manifests,
  bizflow_stage.shipment_receipt_items, bizflow_stage.shipment_receiving_events,
  bizflow_stage.shipment_receiving_lines, bizflow_stage.shipment_resolutions,
  bizflow_stage.shipments, bizflow_stage.stock_counts, bizflow_stage.stock_movements,
  bizflow_stage.users TO bizflow_app;
GRANT UPDATE ON TABLE bizflow_stage.account_reconciliation_entries,
  bizflow_stage.account_reconciliations, bizflow_stage.accounts, bizflow_stage.business_settings,
  bizflow_stage.online_orders, bizflow_stage.products, bizflow_stage.purchases,
  bizflow_stage.sales, bizflow_stage.shipment_claims, bizflow_stage.shipment_manifests,
  bizflow_stage.shipments, bizflow_stage.stock_movements, bizflow_stage.users TO bizflow_app;
GRANT DELETE ON TABLE bizflow_stage.password_resets, bizflow_stage.product_images TO bizflow_app;
GRANT USAGE ON SEQUENCE bizflow_stage.shipment_receiving_events_rowid_seq,
  bizflow_stage.shipment_resolutions_rowid_seq,
  bizflow_stage.stock_counts_rowid_seq,
  bizflow_stage.stock_movements_rowid_seq TO bizflow_app;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA bizflow_stage FROM PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA bizflow_stage TO bizflow_app;
ALTER DEFAULT PRIVILEGES FOR ROLE bizflow_owner IN SCHEMA bizflow_stage
  GRANT SELECT ON TABLES TO bizflow_app;
ALTER DEFAULT PRIVILEGES FOR ROLE bizflow_owner IN SCHEMA bizflow_stage
  GRANT USAGE ON SEQUENCES TO bizflow_app;
ALTER DEFAULT PRIVILEGES FOR ROLE bizflow_owner IN SCHEMA bizflow_stage
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
COMMIT;
RESET ROLE;
\unrestrict NlbzfyxsmKI3m2birpGzA5GkXNLzoEWM9VECypAobLnCh7fCQIFrx91NjB5OpZ7

