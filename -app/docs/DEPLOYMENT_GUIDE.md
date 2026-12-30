# Deployment guide

## Prepare the service

1. Install Node.js 24, pnpm 10 and PostgreSQL 18 or a compatible managed PostgreSQL service. Use separate directories for each application release and database backups. Restrict PostgreSQL and backup access to the service account and authorized operators.
2. Run `pnpm install --frozen-lockfile` and `pnpm build` from the application directory. Build without attaching the live database. Run under an unprivileged service account and keep the deployment directory out of the database write path.
3. Set `DATABASE_URL` to the private PostgreSQL application connection string and `BIZFLOW_POSTGRES_SCHEMA` to the pre-provisioned BizFlow schema. Set `NEXTAUTH_URL` to the canonical HTTPS origin and `NEXTAUTH_SECRET` to an independently generated secret. Generate one with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"` in a private shell. Store secrets in the service manager or its protected environment file.
4. Provide `BIZFLOW_OWNER_EMAIL`, `BIZFLOW_OWNER_NAME` and a unique randomly generated `BIZFLOW_OWNER_PASSWORD` for the initial owner login. The password must be at least 12 characters and at most 72 UTF-8 bytes. Restrict access to the instance during initial provisioning. Remove the initial password and restart the service after the owner signs in.
5. Run `pnpm start -H 127.0.0.1 -p 3000` under a service manager configured to restart on failure and launch after reboot. Give the process time to exit after sending its normal termination signal. On a separate proxy host use a private interface with firewall rules restricting access to the proxy.
6. Terminate HTTPS at the reverse proxy. Forward the canonical host and protocol, overwrite client forwarding headers, set a 3 MiB request body cap with a tighter cap for auth, and configure per-client limits for credentials, imports and report exports. Keep private pages and API responses out of shared caches. Enable HSTS after verifying the final HTTPS setup.

An HTTP loopback `NEXTAUTH_URL` is supported for isolated production builds used in staging tests. Use unrelated secrets, credentials and database files for development, staging and production.

## Monitor and accept the release

- `/api/health/live` confirms HTTP service availability. `/api/health/ready` reads the database schema version and checks that an owner exists. Fresh installs become ready after owner provisioning. Treat repeated 503 responses as an operator alert. The readiness probe checks readable state. Confirm write permissions with a staged transaction and validate persistence across process restart and host reboot.
- Collect process stderr and backup job output with restricted access. Alert on repeat unexpected API failures, process restarts, failed backup jobs and stale backup timestamps. Audit entries in PostgreSQL record business actions independently of service logs.
- In staging, verify HTTPS cookie flags, lost-session and logout behavior, owner authorization, expense posting without a receipt, purchase and shipment workflows, sales and payments, reversals, and matching PDF/Excel totals. Run a restoration from off-server storage and rehearse the release rollback.
- For upgrades, use the [backup and restore runbook](BACKUP_AND_RESTORE.md) and keep the prior release and database path available. If writes have resumed on the new version, stop writes and reconcile those transactions before switching back to an older database.
