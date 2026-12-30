# BizFlow Jewelry Free Hosting Deployment Audit

**Audit date:** 2026-12-24  
**Scope:** Existing `-app` Next.js project, proposed Cloudflare Workers + `@opennextjs/cloudflare` + Hyperdrive + Neon Free + Upstash Free.  
**Verdict:** **NOT RECOMMENDED in its current form.** The framework version is in OpenNext's supported range and the `pg` package is supported by Hyperdrive, but BizFlow's current synchronous database adapter cannot run on Workers. A large database access rewrite plus authentication, rate-limit, SMTP, and Worker-limit validation would be needed. No code, migration, cloud resource, or database was changed or provisioned for this audit.

## Executive assessment

The proposed stack can be a $0 prototype target in principle, with strict quotas and no availability commitment. It cannot host the application as currently implemented:

1. `backend/database/postgres-db.ts` imports `node:worker_threads`, starts a worker, and blocks the request thread using `Atomics.wait` while it reads a `MessagePort`. Cloudflare lists `node:worker_threads` as a non-functional stub. Cloudflare Workers cannot use this database adapter.
2. Hyperdrive supports `pg`, but its documented model is to construct a new `Client` inside each request handler and let Hyperdrive pool origin connections. The current app keeps one `PostgresDatabase` on `globalThis`, starts one persistent `pg.Client` in a worker, and exposes synchronous methods. That lifecycle and interface conflict with the Hyperdrive model. [Hyperdrive driver support](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/), [Hyperdrive lifecycle](https://developers.cloudflare.com/hyperdrive/concepts/connection-lifecycle/), [Workers Node compatibility](https://developers.cloudflare.com/workers/runtime-apis/nodejs/)
3. The app uses synchronous `bcryptjs` cost-12 comparisons for login and password changes. Workers Free allows 10 ms CPU per HTTP request; Cloudflare notes that heavier authentication/SSR often uses 10–20 ms. Password hashing can exceed the limit by itself. A Worker CPU-limit exception returns error 1102. The app has not been benchmarked on Workers. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
4. The production recovery limiter reads and accepts only one IP address from `x-forwarded-for`. Cloudflare documents that `x-forwarded-for` can be absent inside a Worker before proxy processing or can contain a comma-separated proxy chain. The current exact-IP check would reject a chain and return 503; it must be adapted to a trusted Cloudflare request IP source and tested against real Worker requests. [Cloudflare request headers](https://developers.cloudflare.com/fundamentals/reference/http-headers/)
5. There is no OpenNext adapter, Wrangler dependency, or Wrangler configuration in the project. The configured scripts and `vercel.json` currently describe a Vercel build, not a Worker deployment.

The PostgreSQL v27 baseline is structurally compatible with PostgreSQL 18 and is designed for a new empty database. Neon currently defaults to PostgreSQL 18, but the exact role setup, ICU collation, privileges, Hyperdrive connection behavior, and baseline execution have not been tested against Neon. Do not claim a Neon deployment is verified until the clean-install script and application have been tested on a disposable Neon project.

## Project inventory

`package.json` currently specifies Next.js 16.5.3, React 19.2.4, TypeScript 5, Node 24.x and pnpm 10.33.4. It has no `@opennextjs/cloudflare`, Wrangler, Cloudflare adapter configuration, or deployment script. The package scripts are `next dev`, `next build`, `next start`, ESLint and Vitest. `vercel.json` selects Next.js and uses frozen pnpm install plus `pnpm build`.

Important runtime dependencies include `pg` 8.23.1, `next-auth` 4.24.15, `bcryptjs`, `nodemailer`, `xlsx`, `jspdf`, Zod, React and Recharts. Hyperdrive documentation supports node-postgres `pg` from version 8.16.3; the installed version is high enough. This alone does not make the app compatible because the project-specific wrapper is synchronous and worker-thread based. [Hyperdrive PostgreSQL guide](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/)

## Compatibility findings

| Area | Finding | Result |
|---|---|---|
| Next.js | OpenNext for Cloudflare lists Next.js 16 minor/patch releases as supported, subject to the adapter version's peer dependency. This project's 16.5.3 is in the documented major-version range. | Framework-level match; adapter not installed or built here. [OpenNext Cloudflare](https://opennext.js.org/cloudflare) |
| Build/config | No Wrangler config or OpenNext scripts/dependency exist. Existing config targets Vercel. Current OpenNext docs specify Node runtime, a compatibility date and Worker configuration. | Required deployment setup missing. |
| App Router/API routes | OpenNext documents App Router, route handlers, dynamic routes and SSR support. `next/server` APIs used here still need a deployed adapter test, especially `after()` for recovery email. | Plausible; unverified. |
| Node APIs | `node:crypto`, Buffer, path, streams and several Node APIs have Workers support; TLS has partial support. `node:worker_threads` is explicitly a non-functional stub. | Worker-thread DB path is a hard blocker. [Node compatibility](https://developers.cloudflare.com/workers/runtime-apis/nodejs/) |
| PostgreSQL driver | `pg` 8.23.1 is newer than Hyperdrive's documented minimum, and `pg` is its recommended driver. | Driver supports platform; current wrapper does not. |
| `pg.Client` lifecycle | One Client persists inside a worker thread and one app-side object is cached globally. Hyperdrive says create a new Client for every request and do not keep a client/global pool between requests. | Must redesign. |
| Query API | DataStore calls `.get()`, `.all()`, `.run()` synchronously. `postgres-db.ts` uses `SharedArrayBuffer`, `Atomics.wait`, and `receiveMessageOnPort` to synchronously return worker results. Workers are request/event driven and don't provide this Node worker-thread execution model. | Large async conversion across the database abstraction and its callers. |
| Session state | `postgres-worker.mjs` runs `SET search_path` and `SET TIME ZONE` after connecting. Hyperdrive commonly pools origin connections transactionally and recommends request-scoped clients. Session settings must be redesigned or proven to survive the actual Hyperdrive transaction behavior; relying on a long-lived origin session is unsafe. | Additional database compatibility test/design required. |
| Transactions | DataStore relies on explicit multi-statement transactions; transaction code also takes `pg_advisory_xact_lock`. Hyperdrive transaction behavior and query grouping need integration tests after an async rewrite. | Not validated. |
| Password hashing | `bcryptjs.compareSync()` runs in login and password-update paths, and owner provisioning calls `hashSync()` at cost 12. This is CPU work subject to the 10 ms Free limit. | Likely Free-tier blocker; benchmark and redesign/plan decision required. |
| Password recovery crypto | Uses `node:crypto` random bytes and SHA-256; shared limiter uses HMAC-SHA-256. Cloudflare documents Node crypto support. | API-level compatible, but recovery route still has the IP-header and `after()` caveats. |
| SMTP | Nodemailer uses TCP/TLS. Workers supports outbound TCP sockets and parts of Node TLS, but the current default is SMTP STARTTLS on 587. Cloudflare's own Email Sending SMTP endpoint requires implicit TLS on port 465 and does not support STARTTLS/587. Existing third-party SMTP behavior must be tested from Workers; an SMTP provider may separately charge. | Not confirmed. Keep credentials secret; test 465 and provider policy before relying on recovery. [TCP sockets](https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/), [TLS API](https://developers.cloudflare.com/workers/runtime-apis/nodejs/tls/), [Cloudflare SMTP](https://developers.cloudflare.com/email-service/api/send-emails/smtp/) |
| File recovery mode | `BIZFLOW_RECOVERY_TRANSPORT=file` writes to the local filesystem and is explicitly non-production-only. It must not be enabled in Workers. | Use a supported email transport; never use file mode for deployed recovery. |
| Uploads/receipts | Current image and receipt routes buffer/validate files and store bytes in PostgreSQL `bytea`, with a 2 MiB limit. Workers support Web `Request`/`Response`, Buffer and streams; the database wrapper is the blocking issue. Buffer copies and SSR share a 128 MiB isolate budget. | App-level limit is small, but verify memory and route behavior after DB changes. |
| Object/persistent storage | No filesystem persistence is needed for product images/receipts because bytes live in PostgreSQL. This keeps historical data in the existing schema; database storage/egress quotas become important. | Compatible in concept; 1 GB Neon Free cap may be reached by data plus 2 MiB files. |
| Other libraries | No use of `child_process`, SQLite or local production file persistence was found in application route paths. `scripts/recover-owner.mjs` uses Node filesystem/pg for operator use and should remain a workstation/Node script, not a Worker route. `xlsx`, `jspdf`, `zlib`, Zod and UI packages need OpenNext bundle/runtime validation. | No additional confirmed hard blocker beyond the database/thread path and CPU budget; not deployment-tested. |

### Files checked

- `package.json`, `pnpm-lock.yaml`, `next.config.ts`, `vercel.json`, `.env.example`
- `backend/database/postgres-db.ts`, `backend/database/postgres-worker.mjs`, `backend/database/business-db.ts`, `backend/database/data-store.ts`
- `backend/auth/auth-options.ts`, `backend/auth/password-recovery.ts`, `backend/auth/recovery-email.ts`, `backend/auth/shared-recovery-rate-limit.ts`
- `backend/api/recovery/route.ts`, product image and expense receipt API routes, request-body handling and validators
- `scripts/migrations/postgres/baseline-v27-clean-install.sql` and the local fresh-install runbook

## PostgreSQL and Hyperdrive assessment

`pg.Client` itself is compatible with Hyperdrive when used as documented. BizFlow's current behavior is different:

- `PostgresDatabase` starts `new Worker(join(process.cwd(), 'backend/database/postgres-worker.mjs'))`.
- A `MessageChannel` carries requests and results. The request thread blocks up to 15 seconds on `Atomics.wait` and reads `receiveMessageOnPort` synchronously.
- The worker caches a `pg.Client`, reconnects it after failure, sets a session `search_path` and timezone, and returns results to synchronous DataStore calls.
- `business-db.ts` caches the `PostgresDatabase` globally.

Cloudflare Hyperdrive explicitly requires Node.js compatibility for `pg`, but says to create a new Client inside each request and let Hyperdrive pool backend connections. Cloudflare's `worker_threads` availability is an import-only stub, not a usable thread implementation. Therefore, replacing the database URL with a Hyperdrive URL will not work. `DATABASE_URL` also is not currently obtained from a Hyperdrive binding; the Worker integration must pass the binding's connection string into a revised database adapter.

The required change is not just replacing `new Client()`: DataStore and its route callers currently expect synchronous query results. The database layer and callers need an asynchronous contract, with transaction scope preserved. The schema search path/timezone behavior and `pg_advisory_xact_lock` need Hyperdrive integration tests. Do not attempt to solve this by swapping to Neon Serverless or changing providers without a separate design review; that would change the requested architecture and still not preserve the synchronous API.

## Neon and v27 clean-install baseline

Neon documents PostgreSQL 18 as its current default version. The baseline was exported from local PostgreSQL 18.7, contains no business rows, wraps schema creation/version insertion/grants in a transaction, and explicitly refuses an existing `bizflow_stage` schema. That is appropriate for the confirmed first install only.

Before it can be called verified on Neon:

1. Create a new Neon project/database. Do not run the baseline on an existing BizFlow database or restored data.
2. Provision the required roles. The baseline does not create roles: `bizflow_owner` must exist and the migration login must be able to `SET ROLE bizflow_owner`; `bizflow_app` must exist. The app role must not own the schema. Neon has managed elevated roles rather than a normal PostgreSQL superuser, so validate these exact membership/ownership grants with Neon role guidance and a disposable project. [Neon role compatibility](https://neon.com/docs/reference/compatibility)
3. Use PostgreSQL 18 `psql` from a trusted terminal and the migration-only credentials. The baseline includes psql meta-commands (`\set`, `\restrict`, `\unrestrict`), so it should be run with `psql -X -v ON_ERROR_STOP=1 ... -f ...`, not pasted into a SQL editor that accepts SQL only.
4. Verify the schema marker equals 27, expected object counts, schema/table/function ownership, app grants, marker read-only behavior, and app CRUD using the exact runbook. The `bizflow_nocase` ICU collation and role-specific default privileges require a real Neon test.
5. Only after this, connect an adapted Worker through Hyperdrive. Use separate migration and runtime credentials; the Worker must never receive migration credentials.

The baseline's “empty schema” check protects `bizflow_stage`, not every possible table in `public` or other schemas. Provision an actually new empty database as the runbook requires. No database was connected to during this audit, and Neon execution was not performed.

## Free-tier limits and $0 cost risks

| Service | Current published free limits / concern |
|---|---|
| Cloudflare Workers Free | 100,000 requests/day, 10 ms CPU per HTTP request, 128 MiB isolate memory, 50 subrequests/request, and 6 simultaneous outgoing connections/request. The CPU allowance is too tight to accept this app's synchronous bcrypt and database work without measurements. Exceeding quota or CPU can stop/fail requests rather than produce a predictable production service. [Limits](https://developers.cloudflare.com/workers/platform/limits/) |
| Neon Free | 100 CU-hours/project/month, 1 GB PostgreSQL storage/project, 5 GB monthly public network transfer/project, and scale-to-zero after inactivity. Usage limits can suspend compute or reject writes/requests. `bytea` image/receipt rows count toward database storage/transfer. [Neon plans](https://neon.com/docs/introduction/plans) |
| Upstash Redis Free | Current Redis page lists 250 MB data, 10 GB/month bandwidth and 500,000 commands/month. The existing recovery Lua counter operation must be load-tested and monitored against quota. [Upstash pricing](https://upstash.com/pricing/redis) |
| SMTP | No SMTP provider or plan is included by these hosting free allowances. A provider/domain may cost money. Cloudflare Email Sending Free currently restricts SMTP destinations to verified addresses in the account, so confirm this is suitable for the recovery mailbox. [Cloudflare Email SMTP](https://developers.cloudflare.com/email-service/api/send-emails/smtp/) |
| Domain/availability/backups | A `workers.dev` hostname can avoid a custom-domain purchase, but a business domain, email domain, dependable backups, support/SLA, and higher database quotas can introduce cost. Free quotas can pause or reject service. This is not an availability or backup guarantee. |

Cloudflare also currently documents that SMTP port 25 is blocked. Its own SMTP submission endpoint uses port 465 with TLS and does not accept STARTTLS on 587. The existing generic SMTP setting permits 465 or 587 and requires TLS, so provider-specific testing or a provider HTTPS email API is needed. No SMTP credentials were inspected or printed.

## Deployment environment variables and bindings

No values or secret contents are included in this report. The current environment inputs were enumerated from `.env.example` and `process.env` usage.

| Name | Worker deployment use |
|---|---|
| `NEXTAUTH_URL` | Public canonical HTTPS origin used by NextAuth and recovery-origin checks. |
| `APP_FRONTEND_URL` | Public HTTPS origin used in password-reset links. |
| `NEXTAUTH_SECRET` | Server secret, at least 32 characters; use a secret binding/secret store. |
| `BIZFLOW_OWNER_NAME` | Initial owner provisioning only; remove the password bootstrap settings after a successful first login. |
| `BIZFLOW_OWNER_EMAIL` | Initial owner identity/provisioning. |
| `BIZFLOW_OWNER_PASSWORD` | One-time initial password, secret; do not retain after provisioning. |
| `BIZFLOW_POSTGRES_SCHEMA` | `bizflow_stage`. |
| `DATABASE_URL` | Current Node app expects this variable. For Hyperdrive, do not copy a raw Neon URL into a public/config file; adapt code to receive the `HYPERDRIVE` binding and its `connectionString`. The current app is not binding-aware. |
| `HYPERDRIVE` binding | Wrangler binding name/ID configured in deployment config; points at the Hyperdrive resource. It is not an ordinary secret value to print. |
| `BIZFLOW_VERIFIED_RECOVERY_EMAIL` | Verified owner/recovery mailbox. |
| `BIZFLOW_RECOVERY_TRANSPORT` | `smtp` in deployed environments; never `file`. |
| `BIZFLOW_SMTP_HOST`, `BIZFLOW_SMTP_PORT` | Provider endpoint and supported TLS port (465 or 587 in current app). |
| `BIZFLOW_SMTP_USER`, `BIZFLOW_SMTP_PASSWORD` | SMTP credentials in encrypted Worker secrets. |
| `BIZFLOW_SMTP_FROM` | Authorized sender address. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Shared production limiter endpoint and secret token. Configure as secrets/bindings and adapt the request IP source. |
| `BIZFLOW_RECOVERY_OUTBOX` | Local file-transport test setting only; do not set on Workers. |
| `BIZFLOW_TEST_POSTGRES_URL`, `BIZFLOW_TEST_POSTGRES_SCHEMA` | Automated-test-only; do not deploy. |
| `compatibility_date`, `compatibility_flags` | Wrangler deployment config, not app environment variables. OpenNext requires Node compatibility according to its current setup guide. |

Keep Vercel-specific `vercel.json` separate from the Worker deploy command. Do not commit secrets to `.env`, Wrangler config, or source control.

## Exact work required before reconsidering $0 Workers Free

This is a gated plan, not authorization to implement it:

1. Create a separate branch and preserve the current deployment path.
2. Add a compatible OpenNext adapter version for Next.js 16.5.3, Wrangler, Worker configuration and scripts. Use OpenNext's current documented requirements and run the build in Linux/WSL/CI; its docs call out Windows tooling issues. [OpenNext setup](https://opennext.js.org/cloudflare/get-started)
3. Replace the worker-thread and synchronous database layer with an async, request-scoped data adapter; refactor DataStore callers and tests while preserving transaction boundaries, role/schema safeguards, schema marker checks, reconnect/error handling and current financial behavior.
4. Integrate the Hyperdrive binding, confirm `pg` behavior and role connection mode, and settle search path/timezone setup without unsafe assumptions about pooled session state.
5. Change recovery to use a Cloudflare-trusted visitor IP source and validate any forwarded chain policy. Preserve the generic unknown/known email response and shared Redis limits.
6. Measure login, recovery, SSR, reports, imports and writes within the Free 10 ms CPU budget. Evaluate password-hash work and the Free quota. If the budget cannot be met, the $0 Workers target is not viable; a paid CPU allowance or a different host is needed.
7. Test Nodemailer with the chosen existing SMTP service on the provider's TLS port from local Worker simulation and deployed Preview. Do not make recovery live until it works.
8. On a disposable Neon project only, provision roles, run the v27 baseline once with `psql`, and verify schema/grants and a full app test. Never use a production database for this validation.
9. Add an end-to-end staging matrix for login/password recovery, product photo and expense receipt upload/read, purchases/shipments, sales, cash/mobile money/split payments, expenses, balances, reports/exports, concurrency, cold starts and quota handling.
10. Decide whether the free quotas and lack of production-grade commitments are acceptable for a jewelry financial system. Set alerts/usage checks and test backups/restores before real business data.

## Readiness classification

**NOT RECOMMENDED** for deploying the existing application on Cloudflare Workers Free as-is. The Next.js version and `pg` dependency pass a narrow compatibility check, but the application's central synchronous database adapter uses unsupported worker-thread functionality and violates Hyperdrive's client lifecycle guidance. The 10 ms Free CPU limit and recovery IP-header mismatch are further blockers. Neon v27 clean-install appears feasible on a fresh Neon PostgreSQL 18 database after provider-specific role/collation validation, but was not executed there.

The current code was not altered, the v27 migration was not edited or run, and no production database or cloud account was accessed. A staging deployment or provider compatibility test was not performed. The report is an audit, not a claim that the proposed free stack is live or production-ready.
