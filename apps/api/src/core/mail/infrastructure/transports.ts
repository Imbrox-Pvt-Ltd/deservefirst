/**
 * Core · mail/infrastructure/transports.ts
 * Choosing between delivering email and capturing it.
 *
 * `MemoryTransport` captures, on purpose. It returns a null message id rather
 * than inventing one, so nothing downstream can mistake a captured message for
 * a delivered one.
 * Layer: infrastructure.
 */

import type { MailTransport } from '../application/mailer';
import { MailConfigError, MailDisabledError } from '../domain/mail';
import { assertNoReplacedSetting, smtpSettings, type MailConfig } from './smtp-settings';
import { SmtpTransport } from './smtp-transport';

/** Captures. The developer reads what would have been sent. */
export class MemoryTransport implements MailTransport {
  readonly mode = 'memory' as const;

  async send(): Promise<string | null> {
    return null;
  }
}

/**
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
export function createMailTransport(
  config: MailConfig,
): SmtpTransport | MemoryTransport | DisabledTransport {
  assertNoReplacedSetting(config);
  const asked = config.transport?.trim().toLowerCase() ?? '';
  if (asked === 'disabled') return new DisabledTransport();

  const hasHost = Boolean(config.smtpHost?.trim());
  if (config.env === 'production' && !hasHost) {
    throw new MailConfigError(
      'Email is not configured. Set SMTP_HOST, or set MAIL_TRANSPORT=disabled to run without ' +
        'email: password resets, invitations and confirmations are then refused. On your own machine, ' +
        'start with `pnpm --filter @deservefirst/api run dev` instead, or set NODE_ENV=development: ' +
        'unset means production.',
    );
  }
  if (asked !== '' && asked !== 'smtp' && asked !== 'memory') {
    throw new MailConfigError('MAIL_TRANSPORT must be smtp, memory or disabled.');
  }
  if (asked === 'memory' && hasHost) {
    throw new MailConfigError('MAIL_TRANSPORT=memory and SMTP_HOST contradict each other. Remove one.');
  }
  return asked === 'smtp' || hasHost ? new SmtpTransport(smtpSettings(config)) : new MemoryTransport();
}
