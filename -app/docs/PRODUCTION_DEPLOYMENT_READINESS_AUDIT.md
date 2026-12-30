# BizFlow Jewelry Production Deployment Readiness Audit

**Audit date:** 2026-12-23  
**Overall classification: NOT READY for the agreed Vercel + Render Spring Boot + managed PostgreSQL architecture.**

This was an inspection and verification audit. No deployment was performed, no production database was contacted, and no migration or business code was changed for this audit.

## 1. Executive summary

The Git repository contains a working full-stack Next.js application. Its API routes, authentication, business logic, and PostgreSQL access run in the Next.js application. Browser requests use same-origin `/api/...` routes. The code has no Spring API base URL, cross-origin API client, or Vercel-to-Render integration.

There is a local compiled Spring Boot JAR, but no Spring source tree, Maven/Gradle build file, Dockerfile, or Render configuration is present in the repository. The JAR and its adjacent local `.env` are ignored/untracked, so a Git-based Render deploy cannot reproduce that binary. The target architecture is therefore not deployable from this repository as it stands.

The current Next.js app builds and lints. The production dependency audit found no known vulnerabilities. A broader test subset passed, but database-backed tests, including password recovery integration tests, could not run because the required isolated PostgreSQL test database is not configured. No live browser workflow was tested during this audit.

The app requires an externally provisioned PostgreSQL schema at version 27. The repository has forward migrations from versions 24 through 27, but no clean-install baseline schema. Existing deployment notes say production was still on an earlier schema and that staging reached version 27; these notes are not proof of the current production database state. Production version, access, backup, SSL, and restore readiness were not verified.

## 2. Existing architecture discovered

- Repository root: `financial-dashboard`; the Next.js project is in `-app/`.
- Frontend: Next.js 16.4.6, React 19, TypeScript, pnpm lockfile.
- Current backend: Next.js route handlers in `app/api/` delegate to `backend/api/`; business data is accessed through `pg` in `backend/database/`.
- Database: PostgreSQL only; schema version 27 is required by `backend/database/schema-version.ts` and checked on connect in `backend/database/postgres-worker.mjs`.
- Spring evidence: an ignored local JAR reports Spring Boot 4.2.0 and Spring Framework 7.1.0 dependencies. There are no tracked Spring sources or build/deployment files. Historical Surefire reports beside that JAR are not a reproducible build or current test run.
- No `vercel.json`, `render.yaml`, Dockerfile, Maven `pom.xml`, Gradle build, or Maven wrapper is present.
- No API URL environment variable exists in the current frontend client. It calls relative Next.js routes.
- Product images and expense receipt contents are stored in PostgreSQL tables, not on local disk. Under the current Next.js architecture, uploads therefore depend on durable database storage and backups; no Render persistent disk is needed for these records. The Spring artifact's storage behavior cannot be verified without source.

## 3. Findings and risks

| Severity | Area and evidence | Required action |
| --- | --- | --- |
| **Critical** | **Architecture mismatch.** `frontend/lib/business-client.ts` and feature pages use same-origin Next.js `/api` routes. `app/api/` maps to `backend/api/`, and `backend/database/business-db.ts` requires `DATABASE_URL`. There is no Spring base URL or CORS/API integration. | Choose and document one architecture. To keep the agreed split, restore Spring source/build configuration, connect the frontend to that API, and verify endpoint/auth parity. Alternatively, explicitly change the target to deploy the current full-stack Next app on Vercel with PostgreSQL and remove Render from the architecture decision. |
| **Critical** | **Spring service is not reproducible from Git.** `backend/spring/` contains only `target/` and an ignored `.env`; `pom.xml`, Gradle files, source, Dockerfile, and Render config are absent. The existing JAR under `target/` is ignored and untracked. | Add the reviewed source and reproducible build/container definition to the repository before creating a Git-backed Render service. Rebuild and run Spring tests from that source in CI. Do not deploy the local ignored artifact. |
| **Critical** | **Production PostgreSQL state is unverified.** The runtime requires schema 27. Existing docs say production had not yet been migrated; `docs/PRODUCTION_READINESS.md` also contains older, conflicting schema/test notes. Only forward migrations v24→25, v25→26, and v26→27 are present, and they target schema `bizflow_stage`; there is no clean-install baseline schema in source. | Identify the production database and current schema read-only. Provision a separate managed PostgreSQL target from a reviewed baseline/backup, verify a restore, and apply reviewed migrations to a disposable copy first. Confirm version 27, required indexes/grants, and row-count/business checks before an approved production migration. No migration was applied in this audit. |
| **High** | **Spring feature and data parity is unknown.** The JAR lists controllers for auth, catalog, finance, profile/health, inventory, procurement, reporting, and sales, but source and endpoint contracts are unavailable. The complete Next app also has orders, shipments, reconciliation, returns, expenses, reports, audit history, and password recovery. Controller names alone cannot prove parity. | Build a route-by-route and workflow-by-workflow parity matrix, including owner sessions, reset flow, upload persistence, split payments/refunds, receiving, reconciliation, reports, and audit history. Run the existing business regression suite against the actual target service and test database. |
| **High** | **Managed PostgreSQL connectivity/scale is unverified.** The Next implementation uses one direct `pg.Client` in a worker per application process and has no explicit pooler configuration. Vercel serverless instances may create separate connections. Database network allowlisting, SSL requirements, connection ceilings, and regional latency are not established. | Choose a provider region and private/pooler endpoint, confirm TLS verification and firewall/access policy, set a connection budget for serverless concurrency, and load-test readiness and representative API requests. Use a managed pooler if the provider's connection limits require it. |
| **High** | **Password recovery is not production-configured evidence.** Production recovery requires a canonical HTTPS `NEXTAUTH_URL`, `APP_FRONTEND_URL`, verified mailbox, SMTP transport, and SMTP settings. The sample environment is blank. Current end-to-end reset tests need the disposable PostgreSQL test variables and were blocked here. | Configure the verified owner mailbox and SMTP provider in the chosen architecture's secret manager, then test request, delivery, token expiry/single-use, reset, session revocation, and re-login in HTTPS staging. Never use file transport in production. |
| **Medium** | **Test coverage is incomplete for this audit.** No browser automation project was found. Current database-backed tests require `BIZFLOW_TEST_POSTGRES_URL` and `BIZFLOW_TEST_POSTGRES_SCHEMA=bizflow_stage`. The existing readiness document includes older evidence and explicitly has stale schema notes. | Refresh deployment evidence against the current source, current schema, and approved staging infrastructure. Run full database and browser workflow tests before launch. |
| **Medium** | **Full dependency graph audit.** `pnpm audit --prod` reported zero known vulnerabilities. `pnpm audit` reported 36 findings: 2 critical, 19 high, 14 moderate, and 1 low in the full graph (including development tooling). | Review/update the affected development dependency graph and rerun the full audit before trusting public CI/build environments. Production dependency closure was clean in this audit. |
| **Medium** | **Edge security controls are partly external.** `next.config.ts` sets `nosniff`, `DENY`, referrer policy, and private/no-store API caching, but does not set HSTS or CSP. Current same-origin write checks are not a substitute for configured reverse-proxy/platform rate limits. | Configure HTTPS, HSTS after domain validation, appropriate CSP, and platform-level rate limits/monitoring. If a cross-origin Spring API is introduced, allow only the production frontend origin and explicitly design cookie/token handling; do not use wildcard credentialed CORS. |
| **Low** | **Package-manager pinning.** A pnpm lockfile is present, but `package.json` has no `packageManager` field. | Pin the intended pnpm 10 release in repository/runtime settings and use frozen-lockfile installs in CI. |

## 4. Frontend readiness — Vercel

**Verified locally:** `pnpm build` passed on this checkout; `pnpm lint` passed. `package.json` specifies Node `24.x`; `pnpm-lock.yaml` is present. The project root for a repository connected at `financial-dashboard/` is `-app/`. Next.js can use its standard Vercel integration; no custom output directory is indicated by `next.config.ts`.

**Not verified:** Vercel project, domain, environment variables, deployment preview, production cookies, proxy behavior, image delivery on the public domain, or live browser refresh/responsive workflows. Browser automation was not run in this audit.

The current app is not a frontend-only client: all current `/api` business endpoints are part of Next.js and access PostgreSQL. Deploying this code to Vercel means Vercel also runs the API/backend. It does not forward requests to the Spring JAR.

### Vercel configuration for the current Next.js code

- Repository root: existing Git repository root.
- Root Directory: `-app`.
- Framework preset: Next.js (auto-detect).
- Install: `pnpm install --frozen-lockfile`.
- Build: `pnpm build` (equivalent project script: `next build`).
- Output directory: leave the Next.js default; do not set `out/`.
- Node.js: select 24.x in Vercel project settings to match `engines.node`.
- Production domain: use the canonical HTTPS BizFlow frontend origin.

Vercel currently documents Node 24.x as a supported version and allows selecting it in project settings or via `engines.node`: [Vercel Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions).

### Environment variable names

Names only; values must be set in the appropriate provider secret manager, never committed:

- Current Next.js/Vercel deployment: `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `DATABASE_URL`, `BIZFLOW_POSTGRES_SCHEMA`.
- Password recovery: `APP_FRONTEND_URL`, `BIZFLOW_VERIFIED_RECOVERY_EMAIL`, `BIZFLOW_RECOVERY_TRANSPORT`, `BIZFLOW_SMTP_HOST`, `BIZFLOW_SMTP_PORT`, `BIZFLOW_SMTP_USER`, `BIZFLOW_SMTP_PASSWORD`, `BIZFLOW_SMTP_FROM`.
- Initial owner provisioning only, when needed: `BIZFLOW_OWNER_NAME`, `BIZFLOW_OWNER_EMAIL`, `BIZFLOW_OWNER_PASSWORD`. Remove the temporary initial password after provisioning.
- Test-only and never production: `BIZFLOW_TEST_POSTGRES_URL`, `BIZFLOW_TEST_POSTGRES_SCHEMA`.
- Do not deploy stale/local values such as `BIZFLOW_DB_PATH`, `BIZFLOW_DATABASE`, `BIZFLOW_ALLOW_SCHEMA_UPGRADE`, `BIZFLOW_RECOVERY_OUTBOX`, or `BIZFLOW_STAGING_*` unless reviewed code explicitly requires them. They are not part of the current production sample configuration.

For the target split architecture, these are not yet a verified Vercel environment list: the current frontend still expects local Next API routes. The split needs an explicit frontend API/auth contract first.

## 5. Backend readiness — Render

**Current Next.js API:** routes exist for the listed business modules and are protected with owner-session checks. Writes enforce same-origin checks. Uploads validate types and size. These APIs are currently coupled to the Next.js runtime and database.

**Spring Boot:** the local binary contains Spring Boot 4.2.0/Spring Framework 7.1.0 libraries and compiled classes, but no source or build definition exists in Git. Maven and Java are installed locally, but there is no project file to build. No Java build or current Spring test run was possible. Historical JUnit reports are not current evidence.

### Render configuration status

- Service type: cannot be finalized until the source is reproducible. A Docker Web Service is the likely route for the Spring artifact, but there is no Dockerfile or source to validate it.
- Root directory, build command, and start command: **blocked/unverified**; a JAR exists only in an ignored local `target/` directory.
- Port: no tracked Spring source/config verifies `server.port` binding to Render's `PORT`. Render requires a public web service to bind to `0.0.0.0`; its documented default `PORT` is 10000. See [Render multi-service architectures](https://render.com/docs/multi-service-architecture).
- Health check: the current Next.js API provides `/api/health/live` and `/api/health/ready`. The JAR has a health controller, but its path and semantics cannot be verified from source. Render must use a verified Spring health URL once source is restored.
- Persistent disk: current Next.js image and receipt data are stored in PostgreSQL, so those uploads do not need a local disk. Do not use Render's local filesystem for durable user uploads. If the Spring app stores files locally, move them to durable object storage or a verified persistent disk before launch; this cannot be determined from the JAR alone.
- CORS and authentication: no cross-origin Spring integration is present in the frontend. Render-side CORS, cookie/token configuration, rate limits, environment names, and reset links cannot be confirmed from source.

Names found in the ignored local Spring `.env` (not a verified application contract): `BIZFLOW_FOUNDATION_DATABASE`, `BIZFLOW_FOUNDATION_JDBC_URL`, `BIZFLOW_FOUNDATION_DB_USER`, `BIZFLOW_FOUNDATION_DB_PASSWORD`, `BIZFLOW_FOUNDATION_BIND`, `BIZFLOW_FOUNDATION_PORT`, `BIZFLOW_AUTH_SIGNING_KEY`, `BIZFLOW_AUTH_APP_URL`, `BIZFLOW_AUTH_RESET_PATH`, `BIZFLOW_AUTH_SMTP_ENABLED`. No values are included in this report. Confirm each name against restored Spring configuration before setting it in Render.

## 6. Database readiness — managed PostgreSQL

- PostgreSQL driver and direct parameterized SQL are used by the Next backend. The worker enforces connection/statement/lock timeouts and checks `bizflow_schema_version` before serving business queries.
- Current release schema version is **27**. The schema is never created or upgraded automatically at startup.
- Migrations v24→25, v25→26, and v26→27 are explicit, transaction-protected SQL. They hard-code schema name `bizflow_stage`; confirm the production target uses the expected schema or prepare a separately reviewed migration strategy.
- There is no baseline schema creation script in the tracked source. Provisioning a clean managed PostgreSQL database requires a reviewed schema-only restore/baseline in addition to forward migrations.
- Runtime and migration roles should be separate and least-privileged. Existing docs describe restricted `bizflow_app` grants, but the target managed database's grants were not inspected.
- No managed PostgreSQL provider was selected or queried. SSL mode/CA, private networking, connection pooling, region, connection limit, backups, PITR, retention, and restore procedure remain unverified.
- Money uses integer/minor-unit fields and application validation; business dates use the Kigali timezone. Confirm these semantics and indexes/constraints on the actual target schema and test reports around timezone boundaries.
- Do not run the PostgreSQL integration suite without an isolated database matching the fixture's strict `bizflow_test_<12 hex>` naming requirement. The fixture truncates test tables.

## 7. Security audit

- **Secrets:** `.env`, `.env.local`, and `backend/spring/.env` are ignored and not tracked in Git. Their values were not read or included in this report. Rotate any secret that has ever been committed, pasted into chat, or shared outside the secret manager.
- **Authentication:** current Next.js authentication uses credential validation and bcrypt password hashes, JWT sessions with an 8-hour maximum age, and rechecks the stored owner role/session stamp. Production config validates canonical HTTPS `NEXTAUTH_URL` and a secret of at least 32 characters.
- **Authorization/CSRF:** owner routes re-read the owner and reject cross-origin writes / cross-site requests. A separate cross-origin Spring service would need a newly reviewed auth and CSRF design.
- **Recovery:** tokens are hashed, email transport has safe error categories, and file transport is limited to development. Successful production recovery still depends on verified SMTP and owner mailbox configuration.
- **Rate limiting:** credential and recovery limits use process memory in current code. Per-process limits can reset or multiply across serverless instances; confirm platform-level limits before exposing login/recovery publicly.
- **SQL/input/uploads:** values use parameterized query calls; schema identifiers are validated. Product photos and receipts are size/type validated before being persisted in PostgreSQL. No upload-to-public-filesystem path was found in the current app.
- **HTTP headers:** `nosniff`, frame denial, referrer policy, and private/no-store API handling are present. HSTS/CSP remain platform/configuration tasks.
- **Dependency audit:** `pnpm audit --prod` returned no known vulnerabilities. `pnpm audit` returned 36 findings (2 critical, 19 high, 14 moderate, 1 low) in the full dependency graph. The audited production-only graph was clean; development tooling still needs review in CI.
- **Spring security:** cannot be fully audited from compiled classes. Its auth, authorization, CORS, logging, dependency versions, upload rules, exception responses, and profile configuration need source-based review.

## 8. Business functionality findings

Current Next.js source includes routes/pages for dashboard, products, stock, sales/returns, payments, expenses, contacts, purchases/receiving, shipments/reconciliation, orders, finance/account reconciliation, reports/exports, history, settings, and password recovery. The current source therefore has broad feature coverage in the Next application.

This audit did not submit live business transactions or run browser journeys. A switch to Spring could break those workflows unless API and permission parity is demonstrated. Specifically unverified end to end: product camera capture/upload in production; split/partial payments and refunds; receipt attachments after restart; online orders; shipment receiving and claims; transfers/reconciliation; exports; notification dialogs; login/logout; forgot-password email delivery; and reset-session revocation.

## 9. Test and inspection results

| Check | Result |
| --- | --- |
| `pnpm build` | Passed; Next.js production compilation, TypeScript phase, and route generation completed. |
| `pnpm lint` | Passed. |
| Frontend/route test subset | 6 test files, 25 tests passed: validation, owner-route behavior, recovery email helpers, finance reconciliation route, and image route. |
| Password recovery integration tests | Not run successfully: all 5 setup attempts require `BIZFLOW_TEST_POSTGRES_URL` and `BIZFLOW_TEST_POSTGRES_SCHEMA=bizflow_stage`; no test DB was configured. This is an environment blocker, not evidence that the tests passed. |
| `pnpm audit --prod` | No known vulnerabilities reported. |
| `pnpm audit` | 36 findings: 2 critical, 19 high, 14 moderate, 1 low in the full dependency graph. |
| Spring Maven build/tests | Not performed; no tracked Spring source, `pom.xml`, Gradle file, wrapper, or Dockerfile. |
| PostgreSQL integration/migration | Not performed; no test database configured. No live database was contacted or changed. |
| Browser/device workflow | Not performed; no browser automation project was found for this audit. |
| Deployment/health/SMTP | Not performed; no deployment or external service was contacted. |

## 10. Exact deployment configuration after blockers are resolved

### Vercel

For the current full-stack Next app: Root Directory `-app`; Next.js preset; `pnpm install --frozen-lockfile`; `pnpm build`; default output; Node 24.x; canonical HTTPS domain. Set current Next server variables listed above in Vercel's encrypted environment settings, including PostgreSQL access only if Vercel remains the API host.

For a true Vercel-frontend/Render-backend split: **not available yet**. First supply a frontend API/auth contract and verify all calls target the intended Render URL or same-origin proxy. Then set the backend base URL only as a server-side or public value appropriate to the API design; allow exactly the production web origin in CORS and verify HTTPS credentials/session handling.

### Render

**Blocked.** Restore Spring source and a reproducible Docker/build setup first. Only then set service root, build command, start command, Java runtime, `PORT` binding, health URL, CORS origins, environment names, and storage policy based on source and staging tests. Do not upload the ignored local JAR or `.env` as a substitute for source.

### Managed PostgreSQL

Create a separate production database and restricted runtime role, configure provider-required TLS and network access, restore/provision a reviewed baseline in a disposable target, apply reviewed forward migrations through version 27 to that disposable target, verify grants/indexes/constraints and representative data integrity, rehearse restore, and only then schedule an approved production migration. Keep application and migration credentials separate and configure backups/PITR/restore alerts.

## 11. Final readiness classification

**NOT READY.** The agreed Vercel + Render Spring Boot architecture cannot be reproduced or integrated from this repository, the production schema/provider state is unverified and may be below version 27, Spring endpoint parity is unknown, and production SMTP/database/network controls have not been exercised. The successful Next.js build does not remove those blockers.

### Deployment checklist, in order

1. Decide whether to deploy the existing full-stack Next.js app or keep the agreed Spring split.
2. For the Spring split, restore tracked Spring source, build configuration, API contract, Docker/Render configuration, and feature parity tests.
3. Verify the current release and dependency graph in CI; address the full-graph audit findings.
4. Provision managed PostgreSQL and verify an isolated baseline restore, version-27 migrations, role grants, TLS, connection budgets, backup/PITR, and restore drill.
5. Configure provider secrets and canonical HTTPS origins; verify owner provisioning and production SMTP recovery.
6. Deploy to private/limited staging, check health, run DB and browser workflows across the listed business modules, inspect logs and session/cookie behavior, and verify upload persistence.
7. Approve and perform the separately backed-up production schema cutover; confirm readiness and key business reports.
8. Enable production traffic, monitoring, backup alerts, and recovery runbooks only after the prior gates pass.
