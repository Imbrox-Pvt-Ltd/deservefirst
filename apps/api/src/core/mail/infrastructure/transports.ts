/**
 * Core · mail/infrastructure/transports.ts
 * Choosing where email actually goes.
 *
 * The choice is made from configuration ONCE at boot, not per message, so a
 * half-configured environment fails at startup where somebody is looking rather
 * than at 2am on the first password reset.
 * Layer: infrastructure.
 */

import type { MailTransport } from '../application/mailer';
import { MailConfigError, MailDisabledError, type SendMailInput } from '../domain/mail';

export interface MailConfig {
  /** The platform's environment. Production captures nothing. */
  readonly env?: string;
  readonly transport?: string;
  readonly smtpHost?: string;
  readonly smtpPort?: string;
  readonly smtpSecure?: string;
  readonly smtpUsername?: string;
  readonly smtpPassword?: string;
  readonly fromName?: string;
  readonly fromEmail?: string;
}

/**
 * Records and delivers nothing. The local development mode.
 *
 * It returns null for the provider id rather than inventing one, so nothing
 * downstream can mistake a captured message for a delivered one.
 */
export class MemoryTransport implements MailTransport {
  readonly mode = 'memory' as const;

  async send(): Promise<string | null> {
    return null;
  }
}

/**
 * Real delivery.
 *
 * Deliberately NOT built yet — it throws rather than pretending. An SMTP client
 * is a dependency and a set of failure modes (retries, a circuit breaker, TLS
 * verification) that deserve their own change, and a transport that silently
 * drops mail while claiming to be `smtp` is worse than one that refuses to
 * start. Configuring SMTP therefore fails loudly until this is implemented,
 * which is the honest behaviour.
 */
export class SmtpTransport implements MailTransport {
  readonly mode = 'smtp' as const;

  constructor(private readonly config: MailConfig) {}

  async send(input: SendMailInput): Promise<string | null> {
    throw new Error(
      `SMTP delivery is not implemented yet — refusing to silently drop "${input.subject}". ` +
        'Unset SMTP_HOST and MAIL_TRANSPORT to use the local in-memory transport.',
    );
  }
}

/** Sends nothing and says so. The only way production runs without a mail server. */
export class DisabledTransport implements MailTransport {
  readonly mode = 'disabled' as const;

  async send(): Promise<string | null> {
    throw new MailDisabledError();
  }
}

/**
 * `smtp` when asked for it or when a host is set; `memory` otherwise.
 *
 * A host without `MAIL_TRANSPORT` still means smtp — somebody who has gone to
 * the trouble of setting a host wants their mail delivered, and reading that as
 * "local development" would swallow it.
 *
 * Production never falls back to capturing. A platform that accepts a password
 * reset and keeps the email to itself looks exactly like one that works, so it
 * does not start until somebody has said where mail goes, or that it does not.
 */
export function createMailTransport(config: MailConfig): MailTransport {
  const asked = config.transport?.trim().toLowerCase();
  if (asked === 'disabled') return new DisabledTransport();

  const wantsSmtp = asked === 'smtp' || Boolean(config.smtpHost);
  if (config.env === 'production' && !config.smtpHost) {
    throw new MailConfigError(
      'Email is not configured. Set SMTP_HOST, or set MAIL_TRANSPORT=disabled to run without ' +
        'email: password resets, invitations and confirmations are then refused. On your own machine, ' +
        'start with `pnpm --filter @deservefirst/api run dev` instead, or set NODE_ENV=development: ' +
        'unset means production.',
    );
  }
  return wantsSmtp ? new SmtpTransport(config) : new MemoryTransport();
}
