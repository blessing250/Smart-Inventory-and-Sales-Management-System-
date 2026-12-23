import { randomUUID } from 'node:crypto';
import { realpath, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';
import nodemailer from 'nodemailer';
import { productionAuthOrigin } from './server-config';
import { recoveryEmail } from '../../shared/validation/recovery-input';

export const normalizeSmtpPassword = (password: string | undefined) => password?.replace(/\s+/g, '');

function configuredOrigin(value: string | undefined, production: boolean) {
  if (!value) throw new Error('Missing recovery frontend URL.');
  const url = new URL(value);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && !production && local)) ||
      (production && local)) throw new Error('Invalid recovery frontend URL.');
  return url.origin;
}

export function recoveryOrigin() {
  const url = new URL(process.env.NEXTAUTH_URL ?? '');
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  const secure = url.protocol === 'https:';
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
      (!secure && (process.env.NODE_ENV === 'production' || !loopback || url.protocol !== 'http:'))) {
    throw new Error('Invalid recovery origin.');
  }
  return productionAuthOrigin() ?? url.origin;
}

export function recoveryFrontendOrigin() {
  const configured = process.env.APP_FRONTEND_URL ?? (process.env.NODE_ENV === 'production' ? undefined : process.env.NEXTAUTH_URL);
  return configuredOrigin(configured, process.env.NODE_ENV === 'production');
}

export function recoveryFailureCategory(error: unknown) {
  const cause = error && typeof error === 'object' ? error as { code?: unknown; responseCode?: unknown } : {};
  const code = typeof cause.code === 'string' ? cause.code.toUpperCase() : '';
  if (['EAUTH', 'ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ECONNREFUSED', 'EENVELOPE'].includes(code)) return code;
  if (typeof cause.responseCode === 'number' && cause.responseCode >= 400 && cause.responseCode < 600) return `SMTP_${cause.responseCode}`;
  return 'INTERNAL';
}

export function recoveryEmailTemplate(link: string) {
  const escapedLink = link.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const text = [
    'BizFlow Jewelry', '', 'Reset your password', '', 'Hello,', '',
    'We received a request to reset the password associated with your BizFlow Jewelry account.',
    'Use this link to securely choose a new password:', escapedLink, '',
    'This link expires in 30 minutes and can only be used once.',
    'If you did not request a password reset, you can safely ignore this email.', '',
    'BizFlow Jewelry', 'Business Management System', 'This is an automated security email. Please do not reply.',
  ].join('\n');
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#f3f5f4;font-family:Arial,Helvetica,sans-serif;color:#1f2933">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f5f4;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border:1px solid #e3e8e5;border-radius:12px;overflow:hidden">
<tr><td style="padding:24px 32px;background:#203b30;color:#ffffff;font-size:18px;font-weight:bold">BizFlow Jewelry</td></tr>
<tr><td style="padding:32px"><h1 style="margin:0 0 20px;font-size:26px;line-height:1.25;color:#203b30">Reset your password</h1>
<p style="margin:0 0 14px;font-size:16px;line-height:1.6">Hello,</p>
<p style="margin:0 0 24px;font-size:16px;line-height:1.6">We received a request to reset the password associated with your BizFlow Jewelry account. Use the button below to securely choose a new password.</p>
<table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="border-radius:8px;background:#203b30"><a href="${escapedLink}" style="display:inline-block;padding:14px 22px;color:#ffffff;text-decoration:none;font-size:16px;font-weight:bold">Reset My Password</a></td></tr></table>
<p style="margin:24px 0 8px;font-size:14px;line-height:1.6;color:#374151"><strong>Security information</strong></p>
<ul style="margin:0;padding-left:20px;color:#4b5563;font-size:14px;line-height:1.7"><li>This link expires in 30 minutes.</li><li>The reset link can only be used once.</li><li>If you did not request a password reset, you can safely ignore this email.</li></ul>
<p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#6b7280">If the button does not work, copy and paste this link into your browser:<br><a href="${escapedLink}" style="color:#176b50;word-break:break-all">${escapedLink}</a></p>
</td></tr><tr><td style="padding:20px 32px;border-top:1px solid #e5e7eb;color:#6b7280;font-size:12px;line-height:1.6">BizFlow Jewelry · Business Management System<br>This is an automated security email. Please do not reply.</td></tr>
</table></td></tr></table></body></html>`;
  return { text, html };
}

export function recoveryTransport() {
  const email = recoveryEmail.safeParse(process.env.BIZFLOW_VERIFIED_RECOVERY_EMAIL);
  if (!email.success) return;
  const mode = process.env.BIZFLOW_RECOVERY_TRANSPORT;
  if (mode === 'file' && process.env.NODE_ENV !== 'production') {
    const directory = process.env.BIZFLOW_RECOVERY_OUTBOX;
    if (!directory || !isAbsolute(directory)) return;
    return { email: email.data, async send(to: string, link: string) {
      const target = await realpath(directory);
      const scope = relative(await realpath(process.cwd()), target);
      if (!scope || (!isAbsolute(scope) && scope !== '..' && !scope.startsWith('..' + sep))) throw new Error('Use a private outbox.');
      if (process.platform !== 'win32' && ((await stat(target)).mode & 0o077)) throw new Error('Restrict outbox permissions.');
      await writeFile(join(target, randomUUID() + '.txt'), 'To: ' + to + '\n\n' + recoveryEmailTemplate(link).text,
        { flag: 'wx', mode: 0o600 });
    } };
  }
  if (mode !== 'smtp') return;
  const host = process.env.BIZFLOW_SMTP_HOST?.trim();
  const port = Number(process.env.BIZFLOW_SMTP_PORT ?? 587);
  const user = process.env.BIZFLOW_SMTP_USER;
  // Mail providers commonly display app passwords in groups separated by spaces.
  // Those separators are formatting and must not be sent as part of SMTP auth.
  const pass = normalizeSmtpPassword(process.env.BIZFLOW_SMTP_PASSWORD);
  const from = recoveryEmail.safeParse(process.env.BIZFLOW_SMTP_FROM);
  if (!host || ![465, 587].includes(port) || !user || !pass || !from.success) return;

  return { email: email.data, async send(to: string, link: string) {
    const transport = nodemailer.createTransport({
      host, port, secure: port === 465, requireTLS: true, auth: { user, pass },
      connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 10000,
      logger: false, debug: false,
    });
    try {
      const result = await transport.sendMail({
        from: { name: 'BizFlow Jewelry', address: from.data }, to,
        subject: 'Reset Your Password — BizFlow Jewelry', ...recoveryEmailTemplate(link),
      });
      if (!result.accepted.length) throw new Error('Recovery delivery failed.');
    } finally {
      transport.close();
    }
  }, async verify() {
    const transport = nodemailer.createTransport({
      host, port, secure: port === 465, requireTLS: true, auth: { user, pass },
      connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 10000,
      logger: false, debug: false,
    });
    try { await transport.verify(); }
    finally { transport.close(); }
  } };
}
