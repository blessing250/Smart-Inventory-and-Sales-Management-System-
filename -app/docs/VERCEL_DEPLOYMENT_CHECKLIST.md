# Vercel Deployment Checklist

## Project setup

- [ ] Link the Git repository whose root is `financial-dashboard`.
- [ ] Set Vercel **Root Directory** to `-app`; do not set the repository parent as the Next.js root.
- [ ] Framework preset: Next.js.
- [ ] Node.js: 24.x. `package.json` engines field is the authoritative override.
- [ ] Package manager: pnpm 10.33.4, pinned by `packageManager`.
- [ ] Install: `pnpm install --frozen-lockfile` (also in `vercel.json`).
- [ ] Build: `pnpm build` (also in `vercel.json`).
- [ ] No output directory override. Do not force Edge runtime. Build and inspect function traces for `backend/database/postgres-worker.mjs`.
- [ ] Set Function region near the chosen database. Check actual deployed function runtime/region with Vercel deployment inspection.

## Environment separation

Create independent settings for **Development**, **Preview**, and **Production**. Preview must never inherit production database, object-store, SMTP, owner-password, or auth-secret credentials. Prefer a dedicated disposable/staging DB and bucket for Preview. Disable production writes in Preview by withholding production credentials and using network/policy separation.

Required production variables (Vercel encrypted environment settings only):

| Variable | Requirement |
|---|---|
| `DATABASE_URL` | Provider-approved direct/session-mode PostgreSQL URL with `sslmode=verify-full`; production startup rejects missing/weaker TLS mode. Not transaction pool mode for current worker. Separate least-privilege `bizflow_app` user. |
| `BIZFLOW_POSTGRES_SCHEMA` | `bizflow_stage` |
| `NEXTAUTH_URL` | Canonical public HTTPS origin, no path/query/fragment |
| `NEXTAUTH_SECRET` | Random secret of at least 32 characters; independent from staging |
| `BIZFLOW_OWNER_NAME` | Initial owner name; only needed for first owner provisioning |
| `BIZFLOW_OWNER_EMAIL` | Initial owner identity and verified recovery mailbox |
| `BIZFLOW_OWNER_PASSWORD` | Strong one-time initial password. Remove after owner signs in and DB confirms owner exists. |
| `APP_FRONTEND_URL` | Canonical HTTPS origin for recovery URLs |
| `BIZFLOW_VERIFIED_RECOVERY_EMAIL` | Verified address used by recovery controls |
| `BIZFLOW_RECOVERY_TRANSPORT` | `smtp` |
| `BIZFLOW_SMTP_HOST`, `BIZFLOW_SMTP_PORT` | Provider host and 465 or 587 |
| `BIZFLOW_SMTP_USER`, `BIZFLOW_SMTP_PASSWORD` | Provider credentials stored only in Vercel secret settings |
| `BIZFLOW_SMTP_FROM` | Authorized sender address |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Required in Preview and Production for shared recovery rate limits. Use separate Redis credentials/databases; token stays encrypted and server-only. |

Do not set `BIZFLOW_TEST_POSTGRES_URL`, `BIZFLOW_TEST_POSTGRES_SCHEMA`, `BIZFLOW_STAGING_*`, local file recovery, or local database variables in Production. Do not put `.env` or database URLs in Git, build output, screenshots, or logs.

## Before deployment

- [ ] Production DB is confirmed empty; use the fresh-install runbook and apply baseline exactly once.
- [ ] Schema marker is exactly one row at version 27; owner/grants and app marker protections verified.
- [ ] Production backup/PITR policy configured, initial backup taken, and restore tested into a separate DB.
- [ ] Object-storage implementation and bucket credentials exist if production storage is required. Current code stores images and receipts in PostgreSQL.
- [ ] SMTP verification succeeds from staging and reset mail links use canonical HTTPS.
- [ ] Configure separate Upstash Redis REST credentials for Preview and Production. Recovery returns generic 503 if the shared limiter is missing or unavailable; verify the service and budget before opening the public recovery route.
- [ ] Review Vercel function maximum duration and body size behavior for imports, reports, and uploads.
- [ ] Staging acceptance tests pass; no untested flow is marked passed.

## After deploying staging

- [ ] Verify deployment’s Node.js version and function region.
- [ ] Verify route manifests include `backend/database/postgres-worker.mjs`; invoke readiness to confirm worker starts on Vercel.
- [ ] Confirm the staged `DATABASE_URL` uses `sslmode=verify-full`; test rejected invalid certificates/hostnames from Vercel.
- [ ] Run login/logout, recovery, CRUD, file, financial, report and export tests in staging.
- [ ] Simulate DB restart/session termination; verify request recovers and monitor transient errors.
- [ ] Generate concurrent requests and inspect Vercel warm-instance count, provider session count, timeouts and latency.
- [ ] Verify Preview has no production credentials and production has no test/staging credentials.

## Production release gate

- [ ] Owner approval and maintenance window.
- [ ] Deployment is promoted only after the tested staging commit and database baseline identity are confirmed.
- [ ] `/api/health/live` and `/api/health/ready` pass; login succeeds; one synthetic create/read/reversal test reconciles; no real financial entry is used for smoke testing.
- [ ] Remove `BIZFLOW_OWNER_PASSWORD` after initial owner setup; rotate temporary credentials.
- [ ] Confirm alerts for failed recovery, API 5xx, connection counts, database storage, backup failure/staleness, and restore objective.
- [ ] Record release, DB version, backup identifiers, provider/region, approver and acceptance results.

## Git and documents

The repository-root `.gitignore` ignores `docs/` broadly. These checklists are local ignored documents and will **not** be included in `git status`, commit, or push. The package’s own `.gitignore` does not contain that broad rule. This follows the existing repository-root rule; no ignore rule was changed.

