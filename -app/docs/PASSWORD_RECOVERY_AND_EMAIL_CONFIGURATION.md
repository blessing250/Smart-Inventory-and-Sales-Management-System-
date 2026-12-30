# Password recovery and email configuration

## Implementation

This repository implements recovery in the Next.js API route at `backend/api/recovery/route.ts`; there is no Spring Boot controller/service in this app. The forgot-password page submits a generic request. The route preserves account-enumeration protection and schedules token creation and email delivery with Next.js `after()`. The token is generated with cryptographic randomness, only its SHA-256 digest is stored, it expires after 30 minutes, and successful reset consumes it. Passwords are hashed with bcrypt. The token remains in the URL fragment, which the reset page reads and removes from browser history before verification; the fragment is not sent in the HTTP request URL.

## Failure investigation

The provided `recovery.request_failed` events did not include an exception or phase, so those historical events cannot establish an exact root cause. A Gmail SMTP `verify()` check against the configured local environment succeeded with both the stored grouped password and a whitespace-normalized password. This verifies a connection and authentication at check time; it does not prove that a message was accepted or delivered to an inbox. No reset email was sent during this check.

Recovery now logs request receipt, delivery attempt, delivery success, delivery failure, and a safe failure category. It does not log account addresses, tokens, reset URLs, passwords, or raw SMTP errors. On the next failed delivery, the event's `phase` and `category` identify whether token/database work or delivery failed, and whether the SMTP failure was authentication, connection, timeout, socket, DNS, envelope, or a provider response code.

## Email and links

The recovery email includes inline-styled responsive HTML, an accessible text alternative, the Reset My Password button, a copyable fallback link, the expiration and single-use notices, and a security footer. The subject is `Reset Your Password — BizFlow Jewelry`.

`APP_FRONTEND_URL` controls reset links. Local development may use HTTP on localhost and defaults to `NEXTAUTH_URL` when unset. Production requires `APP_FRONTEND_URL` to be an HTTPS public origin; localhost, credentials, paths, query strings, and fragments are rejected. Keep `NEXTAUTH_URL` set to the canonical auth origin independently for same-origin request checks.

## Environment variables

- `APP_FRONTEND_URL`: local frontend URL (for example `http://localhost:3000`) or the public HTTPS production frontend origin.
- `BIZFLOW_RECOVERY_TRANSPORT`: `smtp` to use Gmail SMTP, `file` for a private local outbox, or blank to disable recovery.
- `BIZFLOW_VERIFIED_RECOVERY_EMAIL`: verified owner address permitted to receive recovery instructions.
- `BIZFLOW_SMTP_HOST`: Gmail host `smtp.gmail.com`.
- `BIZFLOW_SMTP_PORT`: `587` for STARTTLS or `465` for implicit TLS.
- `BIZFLOW_SMTP_USER`: full Gmail address.
- `BIZFLOW_SMTP_PASSWORD`: Gmail App Password, not the normal account password. Spaces used to group the displayed app password are stripped.
- `BIZFLOW_SMTP_FROM`: verified sender address.

Set local values in the ignored `.env` file. Set production values in the hosting provider's secret environment configuration (for example Vercel project settings or the backend host's environment settings); never commit credentials. Gmail SMTP uses `smtp.gmail.com`, requires authentication, and supports port 587 with TLS/STARTTLS or port 465 with SSL/TLS. Use an App Password where available and keep the sender aligned with the authenticated account. Google Workspace policies may require administrator configuration.

## Verification

- Added unit coverage for grouped app password normalization, URL validation, safe failure categories, and the HTML/text message template.
- Ran Gmail SMTP transport verification against local configured values; authentication and connection succeeded. This did not send an email.
- Ran lint and production build after code changes.
- Did not send a real recovery message, change a password, or verify Render/Vercel production secrets. Inbox delivery, rendering in Gmail, and the deployed public URL still require a controlled production configuration check.
