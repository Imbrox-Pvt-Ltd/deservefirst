/**
 * Core · mail/application/mailer.ts
 * Sending email, and being honest when it is not really being sent.
 *
 * Two transports. `smtp` when one is configured; `memory` otherwise, which
 * records the message and delivers it nowhere. The memory transport is not a
 * stub — it is the local development mode, and the whole point is that a
 * developer can read what would have been sent instead of wiring a mail server
 * to see a verification link.
 *
 * IT SAYS SO, LOUDLY, ONCE, AT BOOT. A system that silently swallows email
 * looks identical to one that is working until somebody waits for a message
 * that was never coming. The warning is the difference between a known local
 * mode and a production incident.
 * Layer: application.
 */

import {
  assertSendable,
  MailDisabledError,
  normalizeRecipients,
  type MailDelivery,
  type MailTransportMode,
  type SendMailInput,
} from '../domain/mail';

export interface MailTransport {
  readonly mode: MailTransportMode;
  /** Resolves to the provider's message id, when it gives one. */
  send(input: SendMailInput, to: readonly string[]): Promise<string | null>;
}

export interface MailerPorts {
  newId(): string;
  now(): Date;
  warn(message: string): void;
  info(message: string): void;
}

/**
 * How many deliveries the memory transport keeps.
 *
 * Bounded because this is a long-running process and an unbounded list of full
 * message bodies is a slow memory leak that only shows up after a week of
 * development. Newest first, so the cap drops the least interesting ones.
 */
const MEMORY_LOG_LIMIT = 200;

export class Mailer {
  private readonly deliveries: MailDelivery[] = [];

  constructor(
    private readonly transport: MailTransport,
    private readonly ports: MailerPorts,
  ) {
    if (transport.mode === 'memory') {
      this.ports.warn(
        'SMTP is not configured. Email delivery is using the in-memory transport for local development.',
      );
    }
    if (transport.mode === 'disabled') {
      this.ports.warn(
        'EMAIL IS TURNED OFF (MAIL_TRANSPORT=disabled). Password resets, invitations and ' +
          'confirmations are refused until SMTP_HOST is set.',
      );
    }
  }

  /** Throws when nothing can be sent. For a caller that must not begin. */
  assertEnabled(): void {
    if (this.transport.mode === 'disabled') throw new MailDisabledError();
  }

  get mode(): MailTransportMode {
    return this.transport.mode;
  }

  async send(input: SendMailInput): Promise<MailDelivery> {
    assertSendable(input);
    const to = normalizeRecipients(input.to);

    const base = {
      id: this.ports.newId(),
      transport: this.transport.mode,
      to,
      subject: input.subject,
      createdAt: this.ports.now(),
      html: input.html,
      text: input.text,
      metadata: input.metadata ?? null,
    };

    try {
      const providerMessageId = await this.transport.send(input, to);
      const delivery: MailDelivery = {
        ...base,
        status: 'sent',
        providerMessageId,
        error: null,
      };
      this.record(delivery);

      this.ports.info(
        this.transport.mode === 'memory'
          ? `Captured local email "${input.subject}" to ${to.join(', ')}`
          : `Delivered email "${input.subject}" to ${to.join(', ')}`,
      );
      return delivery;
    } catch (error) {
      /**
       * A failed send is RECORDED and rethrown, not swallowed.
       *
       * The caller decides what a failure means — a verification email that
       * cannot be sent should fail the signup loudly, where a receipt probably
       * should not — and it cannot decide if this returns as though it worked.
       */
      const delivery: MailDelivery = {
        ...base,
        status: 'failed',
        providerMessageId: null,
        error: error instanceof Error ? error.message : String(error),
      };
      this.record(delivery);
      throw error;
    }
  }

  /**
   * What has been sent, newest first.
   *
   * Available for both transports. On smtp it is a short audit trail; on memory
   * it is the developer's inbox.
   */
  recent(limit = 50): readonly MailDelivery[] {
    return this.deliveries.slice(0, Math.max(0, limit));
  }

  find(id: string): MailDelivery | null {
    return this.deliveries.find((delivery) => delivery.id === id) ?? null;
  }

  private record(delivery: MailDelivery): void {
    this.deliveries.unshift(delivery);
    if (this.deliveries.length > MEMORY_LOG_LIMIT) {
      this.deliveries.length = MEMORY_LOG_LIMIT;
    }
  }
}
