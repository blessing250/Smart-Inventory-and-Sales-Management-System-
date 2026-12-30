# Post-audit testing report

## Results

| Check | Result | Evidence and limits |
| --- | --- | --- |
| Business logic and API tests | Latest run passed: 53/53 across 5 test files. | `pnpm test` ran against a dedicated `bizflow_test_` PostgreSQL database. The suite did not use staging or production. |
| PostgreSQL migration validation | v26-to-v27 passed on an isolated test database and was applied to staging after approval. | A schema-only v26 restore with synthetic legacy rows verified stable backfill, preserved UUIDs, distinct provider references, Kigali-year formatting, and the next counter value. Before staging migration, a restricted full-schema backup was restored to a disposable database; schema version and selected row counts matched. Earlier v24-to-v25 and v25-to-v26 migrations are historical. |
| TypeScript | Passed. | `pnpm exec tsc --noEmit`. |
| Source lint | Passed for changed source, test, and CLI files. | Targeted `pnpm exec eslint` invocation completed successfully. |
| Unfiltered lint | Blocked by generated output. | `pnpm lint` traversed nested `-app/.next` generated files, producing generated-code errors and a missing Next.js internal lint rule. The targeted source lint passed. |
| Production build | Passed. | `pnpm build` compiled, type-checked and generated the production routes, including 48 static pages. |
| Browser end-to-end / mobile workflow | Not run. | No UI workflow is claimed as passed. Use the manual checklist below before accepting the feature in a browser. |

No production configuration or environment-file changes were made. Existing local SQLite database files were left untouched; the application and test code no longer use them.

## PostgreSQL follow-up

Before migration, a read-only query of `bizflow_staging.bizflow_stage` returned schema version 24, with the three v25 reconciliation tables absent. The application expects version 25. The PostgreSQL worker raises `BIZFLOW_SCHEMA` on this mismatch; the request handler previously returned it as a generic 500. The handler now returns an actionable 503 instead.

After explicit approval, the additive PostgreSQL migration in [v24-to-v25-account-reconciliation.sql](../scripts/migrations/postgres/v24-to-v25-account-reconciliation.sql) was applied transactionally. A local custom-format `pg_dump` archive was created and `pg_restore --list` verified it contained the core BizFlow schema, user, and account objects. Read-only post-migration checks returned version 25 and all three reconciliation tables; `/api/health/ready` returned 200. A subsequent authenticated dashboard request logged PostgreSQL error `42501` (insufficient privilege): `bizflow_app` had no privileges on the new reconciliation tables. After explicit approval, `SELECT`, `INSERT` and `UPDATE` were granted on only those three tables; verification confirmed the nine table privileges. `DELETE` was not granted. That reconciliation-era archive was not test-restored. The authenticated dashboard request still needs a post-grant reload to confirm the API response.

For the product cost correction follow-up, a restricted custom-format backup was restored as schema objects only into a disposable PostgreSQL test database; no table data or business records were restored. After seeding only the schema-version row at 25, the v25-to-v26 migration completed and verified version 26 and the application-role grants. The full PostgreSQL-backed test suite passed 50/50. The migration was then applied to staging as `postgres` after verifying the existing backup; read-only checks confirmed version 26, the new table and the intended grants. A fresh app process returned `/api/health/ready` 200. The previously running dev process still returns 503 because it cached the earlier failed schema connection and must be restarted. Browser sign-in and unit-cost correction remain unverified.

## Manual browser acceptance checklist

Run these checks with an owner account and a disposable/test database before production use:

- [ ] Open **Finance → Account reconciliation** and verify available cash, bank and Mobile Money accounts can be selected.
- [ ] Start a reconciliation for a past period; verify the saved system balance, actual balance, difference and dated system transactions.
- [ ] Add statement lines and match transactions with the same signed native amount. Verify mismatched amounts cannot be paired.
- [ ] Try completing with an unexplained system transaction; verify completion is blocked. Explain a missing system transaction and complete the reconciliation.
- [ ] Verify completed history retains the period, status and preparer/completer, and that statement-only unmatched rows remain visible.
- [ ] Complete a reconciliation with a difference and verify no account adjustment, income or expense is posted automatically.
- [ ] Post an explicitly approved adjustment with a reason; verify account balance and history change while sales revenue and operating expenses do not.
- [ ] Repeat the adjustment check for a foreign-currency account and confirm the captured conversion rate and native amount are retained.
- [ ] Correct a product unit cost with a reason; verify the inventory valuation and correction history change while historical purchases and sales remain unchanged.
- [ ] At desktop and narrow mobile widths, verify account selection, forms, transaction matching, history, validation messages and confirmations remain usable.
- [ ] Verify the dashboard labels gross profit separately from operating result and that the amounts reconcile with the underlying sales cost and operating expense records.

## Human-readable business-number follow-up

| Check | Result | Evidence and limits |
| --- | --- | --- |
| Migration backfill and UUID preservation | Passed on a disposable v26 schema-only restore. | Synthetic legacy Customer, Supplier, Sale, Purchase, Shipment, Payment and Expense records retained their original IDs. The inserted timestamp crossed the Kigali new-year boundary and received a 2026 number. |
| Concurrent allocation and nonreuse | Passed. | The PostgreSQL-backed suite ran 48 concurrent counter allocations and checked uniqueness; a store test deletes an issued test Shipment and verifies the next number is not reused. |
| Store, history, report and receipt projections | Passed. | Tests verify generated formats, provider-reference separation, UUID lookups, friendly-number history searches, operational report rows and receipt data. |
| Authenticated API smoke checks | Passed against the isolated test database. | POSTs created all seven number types. GET APIs and Sale/Purchase history searches returned the generated numbers; provider reference `MOMO-API-9001` remained distinct from its Payment No. |
| Receipt and report downloads | Passed with scoped evidence. | The receipt returned HTTP 200 as `application/pdf` with the Sale No. in its filename. The Purchase Excel workbook was decoded and contained its Purchase No.; the operational Purchase PDF endpoint returned HTTP 200 as `application/pdf`. Embedded PDF text was not separately extracted. |
| Deployment database | Staging migrated; production untouched. | `bizflow_staging.bizflow_stage` is version 27. The v26-to-v27 migration completed transactionally after explicit approval and backup verification; selected business-row counts remained unchanged, assigned numbers were unique, and required `bizflow_app` grants passed. A restarted development server returned `/api/health/ready` 200. Production remains unmigrated. |
| Browser workflow | Not run. | The API smoke check does not demonstrate visual/UI behavior. Perform the existing manual acceptance checklist before release. |
