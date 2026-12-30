# Staging Acceptance Test Plan

## Isolation and evidence

Use a dedicated staging Vercel environment and a separately provisioned empty PostgreSQL 18 database initialized once with the v27 baseline. Use separate `bizflow_app` credentials, auth secret, owner login, SMTP credentials, and object-storage bucket from Production. Confirm Vercel Preview cannot reach the production DB/bucket and that no environment-variable fallback can select production. Seed only synthetic names, addresses, transactions and files. Keep a test case log with deployment ID, DB version, test account alias, expected result, actual result, and evidence link; redact PII and tokens.

Do not use `BIZFLOW_TEST_POSTGRES_URL` for browser staging. Its test fixture truncates all BizFlow tables except the schema marker. Browser staging must be a separate database from automated integration tests.

## Test sequence

### Authentication and recovery

1. Provision first owner via configured initial owner flow; sign in; verify expected dashboard.
2. Sign out and verify protected pages/API require authentication.
3. Request reset for known owner and unknown email; responses must be generic. Verify SMTP delivery from staging domain, link origin, one-use token, 30-minute expiry and successful password update.
4. Verify old session invalidation after password reset and new login works. Configure the Preview Upstash limiter, then send concurrent requests through multiple function instances: request limits are 10 per IP/minute and 3 per normalized email/hour; verification is 30 per IP/minute; reset is 8 per IP/minute. Confirm windows expire, unknown emails receive the same generic first response, and Redis errors/missing config fail closed with generic 503.

### Catalog, files and inventory

5. Create/edit/archive a product with synthetic details; upload, replace, cancel and remove product photo; refresh and verify stored image survives a function restart.
6. Record opening inventory and a stock adjustment; verify audit/history and report totals.
7. Import a valid and invalid synthetic product file; preview, duplicate detection, validation errors, confirm, and resulting product/stock values.

### Suppliers, purchases and shipments

8. Create supplier/contact; create purchase with multiple items and currencies; verify totals and supplier balance.
9. Create shipment/manifest, receive partial and full quantities, record damage/shortage, and reconcile; verify stock and shipment balances.
10. Attach/download expense receipt and product photo, then test after cold function invocation and refresh. Current bytes remain in PostgreSQL. Object storage acceptance is pending implementation and migration; do not mark this test as object-storage passed.

### Sales, payments and finance

11. Create a cash sale and a Mobile Money sale; verify receipt and history.
12. Create a split Cash/Mobile Money sale and partial payment with outstanding customer balance; verify no double counting.
13. Record a return/refund and verify refund method, balances and reporting.
14. Post an operating expense with and without later receipt; reverse a synthetic transaction and verify audit/history.
15. Verify customer balances, cash and mobile-money totals, expenses, reconciliation, dashboard, date filters, CSV/XLSX/PDF exports, and that reports match source records.

### Deployment and resilience

16. Verify route handlers run in Node.js, worker file is included, the staging `DATABASE_URL` uses `sslmode=verify-full` (production startup enforces it), TLS is encrypted and hostname-verified, and the worker can connect with `bizflow_app` only.
17. Terminate a staging DB session; verify the worker reports/retries and subsequent request recovers. Restart/scale Vercel functions and confirm persistence.
18. Send controlled concurrent requests while watching active sessions, saturation, latency, lock timeouts and Vercel errors. Stay within provider limits.
19. Restore a recent backup/PITR point into a separate staging DB. Verify schema version, business counts/balances, attachment digests, login and readiness. Never restore over the active staging source to test.
20. Confirm preview and production environment separation by attempting staging writes with staging credentials and ensuring production DB credentials are unavailable to Preview.

## Acceptance criteria

- All tests pass or have a named, approved exception with owner and due date.
- No request writes to another environment’s database or bucket.
- All stored files persist across refresh/function restart and restore.
- TLS and database role restrictions are verified from the deployed environment.
- Recovery email and global rate limiting work.
- Backup restore and business reconciliation meet approved RPO/RTO.
- Provider session count remains within the reserved capacity during controlled bursts.

