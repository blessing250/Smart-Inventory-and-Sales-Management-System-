# Owner account recovery

The recovery email must match the owner account registered in PostgreSQL. The owner registers through `/register/owner`; no owner email or password bootstrap environment variables are used. An authorized operator verifies control of the registered mailbox before setting `BIZFLOW_VERIFIED_RECOVERY_EMAIL`. Reverify it after any account-email change.

## Configure and validate SMTP

1. Use the [PostgreSQL backup and restore runbook](BACKUP_AND_RESTORE.md) to create and verify a backup. The connected schema must be at the release's required version.
2. Set `NEXTAUTH_URL` to the canonical HTTPS origin, configure the existing `NEXTAUTH_SECRET`, and store recovery settings as server-side secrets. Set `BIZFLOW_RECOVERY_TRANSPORT=smtp` and provide `BIZFLOW_SMTP_HOST`, `BIZFLOW_SMTP_PORT`, `BIZFLOW_SMTP_USER`, `BIZFLOW_SMTP_PASSWORD`, `BIZFLOW_SMTP_FROM`, and `BIZFLOW_VERIFIED_RECOVERY_EMAIL`. Use SMTP with STARTTLS on port 587 or implicit TLS on 465. Use a verified sender and disable provider click tracking and message-body logging for recovery mail. [Nodemailer SMTP configuration](https://nodemailer.com/smtp)
3. Keep request bodies out of reverse-proxy and application logs. Add per-client rate limits to `POST /api/recovery`. The app also enforces fixed one-minute per-process limits and a one-minute issuing cooldown per owner. Monitor sanitized `recovery.request_failed` events. Delivery runs after the generic response. If delivery fails, the unusable token is removed. The owner can request a new link.
4. In approved staging, verify delivery to a controlled mailbox, access via the HTTPS link, expiration and single use, old-session rejection, and sign-in with the replacement password. Review proxy and provider logs for accidental disclosure. Recovery remains pending for production until these checks pass.

With SMTP disabled or incompletely configured, the recovery form reports email recovery as unavailable. Valid requests on a configured instance show the same generic confirmation for all addresses, including when SMTP later fails. Reset links expire after 30 minutes and are single use. The browser removes the link fragment after loading it.

## Local recovery testing

Use an isolated PostgreSQL test database, synthetic owner, and private directory outside the app for `BIZFLOW_RECOVERY_OUTBOX`. Set `BIZFLOW_RECOVERY_TRANSPORT=file` and the synthetic `BIZFLOW_VERIFIED_RECOVERY_EMAIL`. Use an OS directory restricted to the operator and dev server account. On Windows restrict the ACL. On Unix use mode `0700`. Start `pnpm dev` on loopback. Open the generated message privately in the outbox and delete it after the test. The file transport is disabled in production builds.

## Recover without the registered mailbox

An operator with authenticated administrative access to the host must verify the owner's identity through the business's established offline process. Confirm the PostgreSQL target, stop the application and any other writers, and take a verified PostgreSQL backup. Apply any required reviewed schema upgrade before running recovery.

From the app directory in a private PowerShell session, enter the new password at the masked prompt. The command reads the private `.env` for `DATABASE_URL` and `BIZFLOW_POSTGRES_SCHEMA`:

```powershell
$secret = Read-Host 'New owner password' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
$previousEncoding = $OutputEncoding
try {
  $OutputEncoding = [Text.UTF8Encoding]::new($false)
  [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) |
    node --env-file=.env scripts/recover-owner.mjs --service-stopped-and-backup-verified
  if ($LASTEXITCODE -ne 0) { throw 'Owner recovery failed.' }
} finally {
  $OutputEncoding = $previousEncoding
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  $secret.Dispose()
}
```

The command requires exactly one existing owner and the current schema version. It changes the existing owner's password in one PostgreSQL transaction, preserves the registered email, removes outstanding reset links, invalidates old sessions and records an audit event. Restart the service and sign in using the original registered email and replacement password. If the owner also needs a new recovery email, update it in Settings after signing in, verify the new mailbox, and update the operator-managed recovery configuration.

If a restored backup predates a recovery or rolls back a password change, repeat the offline password recovery before reopening access. That invalidates sessions and reset links tied to the restored account state.
