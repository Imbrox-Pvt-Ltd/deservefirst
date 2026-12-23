/**
 * Core · mail/infrastructure/smtp-settings.ts
 * The mail server settings, read once and refused when they cannot work.
 *
 * Every refusal names the variable and never its value: one of them is a
 * password, and people paste the wrong thing into the wrong line.
 * Layer: infrastructure.
 */

import { isIP } from 'node:net';

import { headerText, mailbox } from '../domain/address';
import { MailConfigError } from '../domain/mail';

export interface MailConfig {
  /** The platform's environment. Anything but development and test is held to production's rules. */
  readonly env?: string;
  readonly transport?: string;
  readonly smtpHost?: string;
  readonly smtpPort?: string;
  readonly smtpTls?: string;
  /** The setting `SMTP_TLS` replaced. Read only to be refused. */
  readonly smtpSecure?: string;
  readonly smtpUsername?: string;
  readonly smtpPassword?: string;
  readonly smtpConnectTimeoutSeconds?: string;
  readonly smtpSendTimeoutSeconds?: string;
  readonly fromName?: string;
  readonly fromEmail?: string;
  /** Where links in emails point. */
  readonly webPublicUrl?: string;
}

export type SmtpTlsMode = 'starttls' | 'implicit' | 'none';

export interface SmtpSettings {
  readonly host: string;
  readonly port: number;
  readonly tls: SmtpTlsMode;
  readonly auth: { readonly user: string; readonly pass: string } | null;
  readonly fromName: string;
  readonly fromEmail: string;
  readonly connectTimeoutMs: number;
  readonly sendTimeoutMs: number;
}

/** The settings, by the names `.env.example` documents. */
export const mailConfigFromEnv = (env: NodeJS.ProcessEnv, platformEnv?: string): MailConfig => ({
  env: platformEnv,
  transport: env.MAIL_TRANSPORT,
  smtpHost: env.SMTP_HOST,
  smtpPort: env.SMTP_PORT,
  smtpTls: env.SMTP_TLS,
  smtpSecure: env.SMTP_SECURE,
  smtpUsername: env.SMTP_USERNAME,
  smtpPassword: env.SMTP_PASSWORD,
  smtpConnectTimeoutSeconds: env.SMTP_CONNECT_TIMEOUT_SECONDS,
  smtpSendTimeoutSeconds: env.SMTP_SEND_TIMEOUT_SECONDS,
  fromName: env.MAIL_FROM_NAME,
  fromEmail: env.MAIL_FROM_EMAIL,
  webPublicUrl: env.WEB_PUBLIC_URL,
});

const DEFAULT_PORT: Readonly<Record<SmtpTlsMode, number>> = { starttls: 587, implicit: 465, none: 25 };
const HOST_NAME = /^[a-z0-9]([a-z0-9._-]*[a-z0-9])?$/i;

const isLoopback = (host: string) =>
  host.toLowerCase() === 'localhost' || host === '::1' || (isIP(host) === 4 && host.startsWith('127.'));

function wholeNumber(name: string, value: string | undefined, fallback: number, min: number, max: number): number {
  const given = value?.trim();
  if (!given) return fallback;
  const parsed = /^\d{1,9}$/.test(given) ? Number(given) : NaN;
  if (!(parsed >= min && parsed <= max)) {
    throw new MailConfigError(`${name} must be a whole number from ${min} to ${max}.`);
  }
  return parsed;
}

/** Ignoring it would leave somebody believing a choice they made still holds. */
export function assertNoReplacedSetting(config: MailConfig): void {
  if (!config.smtpSecure?.trim()) return;
  throw new MailConfigError(
    'SMTP_SECURE is no longer used. Remove it and set SMTP_TLS: implicit where it was true (port 465), ' +
      'or starttls where it was false (port 587).',
  );
}

function assertLinkBase(value: string | undefined, development: boolean): void {
  const given = value?.trim();
  if (!given) {
    if (development) return;
    throw new MailConfigError('Set WEB_PUBLIC_URL: without it, links in emails point at localhost.');
  }
  const url = URL.canParse(given) ? new URL(given) : null;
  if (url?.protocol !== 'https:' && url?.protocol !== 'http:') {
    throw new MailConfigError('WEB_PUBLIC_URL must be a full address, such as https://admin.example.com.');
  }
}

export function smtpSettings(config: MailConfig): SmtpSettings {
  assertNoReplacedSetting(config);
  const development = config.env === 'development' || config.env === 'test';

  const host = config.smtpHost?.trim() ?? '';
  if (!host) throw new MailConfigError('Set SMTP_HOST to the mail server.');
  if (!isIP(host) && !HOST_NAME.test(host)) {
    throw new MailConfigError('SMTP_HOST must be a host name only, without smtp:// or a port.');
  }

  const askedPort = config.smtpPort?.trim();
  const tls = config.smtpTls?.trim().toLowerCase() || (askedPort === '465' ? 'implicit' : 'starttls');
  if (tls !== 'starttls' && tls !== 'implicit' && tls !== 'none') {
    throw new MailConfigError('SMTP_TLS must be starttls, implicit or none.');
  }
  const port = wholeNumber('SMTP_PORT', askedPort, DEFAULT_PORT[tls], 1, 65535);
  if (port === 465 && tls === 'starttls') {
    throw new MailConfigError('Port 465 is encrypted from the start: set SMTP_TLS=implicit.');
  }

  const user = config.smtpUsername?.trim() ?? '';
  // Not trimmed: a space may be part of it.
  const pass = config.smtpPassword ?? '';
  if (Boolean(user) !== Boolean(pass)) {
    throw new MailConfigError('Set both SMTP_USERNAME and SMTP_PASSWORD, or neither.');
  }
  if (tls === 'none' && !isLoopback(host)) {
    throw new MailConfigError(
      'SMTP_TLS=none would send password-reset links unencrypted. It is allowed only when SMTP_HOST is this ' +
        'machine. Use starttls or implicit, or run a relay here that encrypts what it passes on.',
    );
  }
  if (tls === 'none' && user && !development) {
    throw new MailConfigError(
      'SMTP_TLS=none would send the password unencrypted. That is allowed only in development.',
    );
  }

  const fromEmail = mailbox(config.fromEmail ?? '');
  if (!fromEmail) throw new MailConfigError('Set MAIL_FROM_EMAIL to the address emails come from.');

  assertLinkBase(config.webPublicUrl, development);

  return {
    host,
    port,
    tls,
    auth: user ? { user, pass } : null,
    fromName: headerText(config.fromName ?? ''),
    fromEmail,
    connectTimeoutMs:
      wholeNumber('SMTP_CONNECT_TIMEOUT_SECONDS', config.smtpConnectTimeoutSeconds, 10, 1, 120) * 1000,
    sendTimeoutMs:
      wholeNumber('SMTP_SEND_TIMEOUT_SECONDS', config.smtpSendTimeoutSeconds, 60, 1, 600) * 1000,
  };
}
