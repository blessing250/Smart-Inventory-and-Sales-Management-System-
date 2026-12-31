# BizFlow Jewelry Production Infrastructure Plan

## Decision and scope

The owner has confirmed this is a first deployment and the production database will be empty. The v27 clean-install path can be used for that new database; it must never be used to initialize or “repair” an existing database. This plan does not provision a provider or claim a deployment is complete.

Target: Next.js full-stack application and Node.js API routes on Vercel, PostgreSQL 18 on a managed provider, and persistent object storage for product photos and expense receipts. **Object storage is not implemented in this repository:** `product_images` and `expense_receipts` store binary bytes in PostgreSQL and their API routes read/write those rows. AWS S3 in Cape Town is the recommended candidate for regional proximity to Rwanda and Vercel's `cpt1` compute region; it is not configured or provisioned. Provider/object-storage integration and migration of these flows remain a launch blocker if that architecture is mandatory. Do not switch storage paths until a durable adapter, metadata schema version, URL/access policy, backup treatment, and staging tests are implemented.

## Repository findings

- The Git repository root is the parent `financial-dashboard` directory; the Next.js package, `package.json`, `pnpm-lock.yaml`, and `vercel.json` are in `-app`. Set Vercel **Root Directory** to `-app`.
- `package.json` specifies Node `24.x` and pnpm `10.33.4`; `vercel.json` requests `pnpm install --frozen-lockfile` and `pnpm build`. `pnpm-lock.yaml` is the authoritative lockfile.
- App Router route handlers are under `app/api`; they use Node built-ins (`worker_threads`, `pg`, filesystem in local recovery tests) and should run on the Node.js runtime, never Edge. Most route files rely on Next.js’s default Node runtime; explicitly mark database/image/recovery route groups `runtime = 'nodejs'` if Vercel deployment inspection shows any non-Node inference. The local production build traced `backend/database/postgres-worker.mjs` into database-backed route output, but a real Vercel deployment test remains required.
- Database config is `DATABASE_URL` plus `BIZFLOW_POSTGRES_SCHEMA=bizflow_stage`. Required auth config is canonical HTTPS `NEXTAUTH_URL` and `NEXTAUTH_SECRET` (at least 32 characters). The first owner registers through `/register/owner`; employee self-registration uses `/register/employee` and remains pending until approved. No initial owner password environment variables are used.
- Recovery email needs `BIZFLOW_VERIFIED_RECOVERY_EMAIL`, `BIZFLOW_RECOVERY_TRANSPORT=smtp`, `BIZFLOW_SMTP_HOST`, `BIZFLOW_SMTP_PORT` (465 or 587), `BIZFLOW_SMTP_USER`, `BIZFLOW_SMTP_PASSWORD`, and `BIZFLOW_SMTP_FROM`. `APP_FRONTEND_URL` must be the public HTTPS origin used in reset links. The local `.env.example` has localhost values explicitly for development; replace them in Vercel, never copy the local `.env`.
- Production recovery now uses an Upstash Redis REST atomic counter limiter when `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are configured. It fails closed with a generic 503 when configuration/service is unavailable. The local in-memory limiter is retained for non-production only. Staging must verify the shared service from multiple function instances.
- `BIZFLOW_DB_PATH`, `BIZFLOW_DATABASE`, `BIZFLOW_ALLOW_SCHEMA_UPGRADE`, `BIZFLOW_STAGING_*`, and `BIZFLOW_TEST_*` are not runtime production settings for this current PostgreSQL code path. Do not set staging/test URLs in Production.
- No hard-coded localhost origin was found in the production application flow. Localhost values are in `.env.example` and development/test docs. Recovery production validation rejects localhost origins.
- The PostgreSQL worker keeps one `pg.Client` in a worker per warm function instance, sets session `search_path` and timezone, and uses explicit transactions. Transaction-mode pooling is incompatible with those session settings. The worker has 5s connect, 10s statement, 5s lock, 15s idle-transaction timeouts. It now retries a later request after a failed connection and was tested by terminating its disposable backend session. It still has no pool-wide connection budget or explicit idle close; production provider limits and Vercel concurrency need staged load checks.
- The v27 baseline is guarded, creates objects under `bizflow_owner`, separates `bizflow_app`, restricts runtime DML, and expects a new empty schema. Review and run it once only on a newly created database.
- NextAuth uses JWT sessions with an eight-hour lifetime and a password-derived stamp checked against PostgreSQL. HTTPS and a strong secret are required in production.

## Provider comparison

Current worker constraints: PostgreSQL 18 compatibility, trusted TLS, and direct or **session-mode** connectivity. No provider choice is made here.

| Candidate | Fit and trade-offs |
|---|---|
| Supabase session pooler | Session mode preserves worker session state. Confirm the exact region/plan PostgreSQL 18 version, pooler limits, TLS verification, IPv4/Vercel path, backup retention/PITR and associated cost. Its transaction pooler is not compatible as-is. [Connection methods](https://supabase.com/docs/guides/database/connecting-to-postgres) · [backups](https://supabase.com/docs/guides/platform/backups) |
| AWS RDS direct PostgreSQL | RDS documents PostgreSQL 18 and TLS/PITR. Direct connectivity preserves sessions but consumes one DB connection per warm function instance; validate Vercel egress/network controls, connection count, region, backup retention, storage/IOPS and total cost. Evaluate a proxy only after testing session behavior. [RDS PostgreSQL](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/CHAP_PostgreSQL.html) · [TLS](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/PostgreSQL.Concepts.General.SSL.html) |
| Neon direct endpoint | Neon supports PostgreSQL 18. The documented pooled endpoint uses transaction mode and loses session settings, so use direct endpoint with a carefully budgeted connection count unless the worker is redesigned. Verify TLS hostname/cert, region, connection caps, history/PITR retention, storage/compute/egress price and scale-to-zero latency. [versions](https://neon.com/docs/postgresql/postgres-version-support) · [pooling](https://neon.com/docs/connect/connection-pooling) · [plans](https://neon.com/docs/introduction/plans) |

Choose only after price estimates at the expected workload, regional latency, connection budget, restore objectives, and a deployed Vercel compatibility test have been reviewed. Configure Vercel Functions in the selected database region. [Vercel regions](https://vercel.com/docs/functions/configuring-functions/region)

## Provisioning gates

1. Create a **new empty** PostgreSQL 18 database with separate owner, migration, runtime, and backup identities. Never point the baseline at a schema that already exists.
2. Apply `scripts/migrations/postgres/baseline-v27-clean-install.sql` once as the migration identity; it switches to `bizflow_owner` and refuses an existing `bizflow_stage`.
3. Verify version 27, object inventory, ownership, grants and runtime marker protection. Use `docs/POSTGRESQL_FRESH_INSTALL_RUNBOOK.md`.
4. Keep Preview and Production on separate Vercel variable sets, separate databases, role credentials, auth secrets, mail configuration, and object-store buckets. Set staging-only flags/credentials in Preview only.
5. Pass the staging acceptance plan, provider backup restore test, TLS test and connection-failure test before Production configuration.
6. Configure automated backups/PITR and take a separate encrypted logical backup. Restore to another database and verify business integrity before launch.

## Readiness

The fresh database baseline is independently validated on disposable PostgreSQL 18. The project is **not ready for a complete staging acceptance or production deployment** until persistent object storage is implemented if required, Upstash is provisioned and configured for Preview/Production separately, a database provider is selected and tested from Vercel, TLS/connection burst checks pass, and a real backup restore drill succeeds. The old existing-database upgrade uncertainty does not block a truly empty first-install database, but it remains relevant if the “empty” assumption changes.

