/**
 * Core · mail/application/mailer.ts
 * Sending email, and being honest when it is not really being sent.
 *
 * Two ways. With a mail server configured the message goes to the queue, which
 * delivers it after the request has been answered. Otherwise `memory`, which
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

import { assertMailbox, headerText } from '../domain/address';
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
  send(input: SendMailInput, to: readonly string[], id: string): Promise<string | null>;
  /** Takes back what has not gone out. Absent where nothing ever waits. */
  forget?(id: string): Promise<void>;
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

  async send(given: SendMailInput): Promise<MailDelivery> {
    const input: SendMailInput = {
      ...given,
      subject: headerText(given.subject),
      ...(given.replyTo ? { replyTo: assertMailbox(given.replyTo) } : {}),
    };
    assertSendable(input);
    // Every one of them, or nothing: `a,b@c.com` must not become mail to b@c.com.
    const to = normalizeRecipients(input.to).map(assertMailbox);
    const captured = this.transport.mode === 'memory';

    const base = {
      id: input.id ?? this.ports.newId(),
      transport: this.transport.mode,
      to,
      subject: input.subject,
      createdAt: this.ports.now(),
      // Only what the developer mailbox shows. Real mail holds live links.
      html: captured ? input.html : '',
      text: captured ? input.text : '',
      metadata: input.metadata ?? null,
    };

    try {
      const providerMessageId = await this.transport.send(input, to, base.id);
      const delivery: MailDelivery = {
        ...base,
        status: captured ? 'sent' : 'queued',
        providerMessageId,
        error: null,
      };
      this.record(delivery);

      this.ports.info(
        captured
          ? `Captured local email "${input.subject}" to ${to.join(', ')}`
          : `Queued ${input.metadata?.kind ?? 'email'} ${delivery.id}`,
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
   * Removes a message and everything kept about it. One already on its way to
   * the mail server cannot be called back.
   */
  async forget(id: string): Promise<void> {
    await this.transport.forget?.(id);
    const at = this.deliveries.findIndex((delivery) => delivery.id === id);
    if (at >= 0) this.deliveries.splice(at, 1);
  }

  /**
   * What has been sent, newest first.
   *
   * On memory it is the developer's inbox. For a mail server it is only what
   * this process queued: `mail_messages` records what became of each one.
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
