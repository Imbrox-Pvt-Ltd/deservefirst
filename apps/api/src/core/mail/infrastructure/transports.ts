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
import { MailConfigError, smtpSettings, type MailConfig } from './smtp-settings';
import { SmtpTransport } from './smtp-transport';

/** Captures. The developer reads what would have been sent. */
export class MemoryTransport implements MailTransport {
  readonly mode = 'memory' as const;

  async send(): Promise<string | null> {
    return null;
  }
}

/**
 * `smtp` when asked for it or when a host is set; `memory` otherwise.
 *
 * A host without `MAIL_TRANSPORT` still means smtp — somebody who has gone to
 * the trouble of setting a host wants their mail delivered, and reading that as
 * "local development" would swallow it.
 */
export function createMailTransport(config: MailConfig): SmtpTransport | MemoryTransport {
  const asked = config.transport?.trim().toLowerCase() ?? '';
  const hasHost = Boolean(config.smtpHost?.trim());
  if (asked !== '' && asked !== 'smtp' && asked !== 'memory') {
    throw new MailConfigError('MAIL_TRANSPORT must be smtp or memory.');
  }
  if (asked === 'memory' && hasHost) {
    throw new MailConfigError('MAIL_TRANSPORT=memory and SMTP_HOST contradict each other. Remove one.');
  }
  return asked === 'smtp' || hasHost ? new SmtpTransport(smtpSettings(config)) : new MemoryTransport();
}
