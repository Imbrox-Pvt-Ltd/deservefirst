/**
 * Core · mail/application/mail-queue.ts
 * Delivering email after the request has been answered.
 *
 * `send` stores the message and returns, so a slow mail server slows nobody's
 * signup. Delivery starts at once in the background, and the every-minute job
 * picks up retries and anything a stopped process left behind.
 *
 * AT MOST ONE COPY. A failure is repeated only while it is certain the server
 * does not have the message. Once the body has started, a crash or a dropped
 * connection ends it as `unconfirmed`: every email sent here can be asked for
 * again, and a second reset link that arrives by itself looks like an attack.
 * Layer: application.
 */

import {
  MailSendError,
  MAX_ATTEMPTS,
  nextAttemptAt,
  type MailDeliverer,
  type MailFailure,
} from '../domain/delivery';
import type { SendMailInput } from '../domain/mail';
import type { MailTransport } from './mailer';

export interface NewMailMessage {
  readonly id: string;
  readonly kind: string;
  readonly recipient: string;
  readonly sealedContent: string;
  readonly metadata: Readonly<Record<string, string>>;
  readonly at: Date;
  readonly expiresAt: Date | null;
}

export interface QueuedMail {
  readonly id: string;
  readonly kind: string;
  readonly recipient: string;
  readonly sealedContent: string | null;
  readonly metadata: Readonly<Record<string, string>>;
  /** Including the one under way. */
  readonly attempts: number;
  readonly expiresAt: Date | null;
}

export const MAIL_STATUSES = ['pending', 'sending', 'sent', 'failed'] as const;
export type MailStatus = (typeof MAIL_STATUSES)[number];

/** One message as an operator sees it: what became of it, and not what it said. */
export interface MailMessageSummary {
  readonly id: string;
  readonly kind: string;
  readonly status: MailStatus;
  /** `a***@example.com`. */
  readonly recipient: string;
  readonly attempts: number;
  readonly createdAt: string;
  readonly nextAttemptAt: string | null;
  readonly finishedAt: string | null;
  readonly failure: {
    readonly code: string;
    readonly detail: string;
    readonly responseCode: number | null;
  } | null;
}

export interface MailMessageRepository {
  add(messages: readonly NewMailMessage[]): Promise<void>;
  claim(token: string, at: Date, until: Date): Promise<QueuedMail | null>;
  /** False when the claim has passed to somebody else. */
  markBodyStarted(id: string, token: string, at: Date): Promise<boolean>;
  markSent(id: string, token: string, at: Date): Promise<void>;
  markRetry(id: string, token: string, error: MailSendError, next: Date): Promise<void>;
  markFailed(id: string, token: string, error: MailSendError, at: Date): Promise<boolean>;
  abandoned(at: Date): Promise<readonly { mail: QueuedMail; token: string; bodyStarted: boolean }[]>;
  removeFinishedBefore(at: Date): Promise<number>;
  /** In whatever state it is. A worker that holds it finds its claim gone. */
  remove(id: string): Promise<void>;
}

interface Sealer {
  seal(id: string, content: { subject: string; html: string; text: string; replyTo: string | null; date: string }): string;
  open(id: string, sealed: string): { subject: string; html: string; text: string; replyTo: string | null; date: string };
}

export interface MailQueuePorts {
  newId(): string;
  now(): Date;
  info(message: string): void;
  warn(message: string): void;
  /** Runs background work outside any one store or request. */
  inBackground<T>(work: () => Promise<T>): Promise<T>;
  /** A message was given up on. */
  onFailed(mail: { kind: string; metadata: Readonly<Record<string, string>>; code: MailFailure }): Promise<void>;
}

/** Messages in flight at once, so one slow delivery does not hold up the rest. */
const WORKERS = 4;
/** Past the longest delivery, before somebody else may take a message over. */
const CLAIM_MARGIN_MS = 60_000;
const KEEP_FINISHED_MS = 30 * 24 * 60 * 60 * 1000;
/** How long a shutdown waits for deliveries under way. */
const STOP_WAIT_MS = 10_000;

export class MailQueue implements MailTransport {
  readonly mode = 'smtp' as const;
  private readonly workers = new Set<Promise<void>>();
  /** Asked for more while every worker was busy. */
  private wanted = false;
  private stopped = false;

  constructor(
    private readonly messages: MailMessageRepository,
    private readonly deliverer: MailDeliverer,
    private readonly sealer: Sealer,
    private readonly ports: MailQueuePorts,
  ) {}

  /** One row per recipient, so a retry for one never repeats the other. */
  async send(input: SendMailInput, to: readonly string[], id: string): Promise<null> {
    const at = this.ports.now();
    await this.messages.add(
      to.map((recipient, index) => {
        const rowId = index === 0 ? id : this.ports.newId();
        return {
          id: rowId,
          kind: input.metadata?.kind ?? 'email',
          recipient,
          sealedContent: this.sealer.seal(rowId, {
            subject: input.subject,
            html: input.html,
            text: input.text,
            replyTo: input.replyTo ?? null,
            date: at.toISOString(),
          }),
          metadata: input.metadata ?? {},
          at,
          expiresAt: input.expiresAt ?? null,
        };
      }),
    );
    this.wake();
    return null;
  }

  forget(id: string): Promise<void> {
    return this.messages.remove(id);
  }

  /** Starts delivering what is due. Returns at once. */
  wake(): void {
    if (this.stopped) return;
    if (this.workers.size >= WORKERS) {
      this.wanted = true;
      return;
    }
    const worker: Promise<void> = this.ports
      .inBackground(() => this.work())
      .catch((error: unknown) => this.trouble(error))
      .finally(() => {
        this.workers.delete(worker);
        if (this.wanted) {
          this.wanted = false;
          this.wake();
        }
      });
    this.workers.add(worker);
  }

  /** The every-minute run. It never throws: a job that keeps failing is switched off. */
  async tick(): Promise<void> {
    try {
      await this.ports.inBackground(() => this.recover());
      for (let started = this.workers.size; started < WORKERS; started += 1) this.wake();
      await this.idle();
    } catch (error) {
      this.trouble(error);
    }
  }

  /** Resolves when nothing is being delivered. */
  async idle(): Promise<void> {
    while (this.workers.size > 0) await Promise.all(this.workers);
  }

  async purge(): Promise<void> {
    const before = new Date(this.ports.now().getTime() - KEEP_FINISHED_MS);
    await this.ports.inBackground(() => this.messages.removeFinishedBefore(before));
  }

  /** Takes no more, and waits a little for what is under way. */
  async stop(): Promise<void> {
    this.stopped = true;
    let timer: NodeJS.Timeout | undefined;
    const enough = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, STOP_WAIT_MS);
    });
    await Promise.race([this.idle(), enough]);
    clearTimeout(timer);
  }

  private trouble(error: unknown): void {
    // The name only. A database error can quote the row it was writing.
    const name = error instanceof Error ? ((error as { code?: string }).code ?? error.name) : 'unknown';
    this.ports.warn(`the mail queue could not be read or written (${name})`);
  }

  private async work(): Promise<void> {
    while (!this.stopped) {
      const token = this.ports.newId();
      const at = this.ports.now();
      const until = new Date(at.getTime() + this.deliverer.timeoutMs + CLAIM_MARGIN_MS);
      const mail = await this.messages.claim(token, at, until);
      if (!mail) return;
      await this.deliver(mail, token);
    }
  }

  private async deliver(mail: QueuedMail, token: string): Promise<void> {
    try {
      if (mail.expiresAt && mail.expiresAt <= this.ports.now()) {
        throw new MailSendError('expired', true, 'The link in it stopped working before it could be sent.');
      }
      await this.deliverer.deliver(
        { id: mail.id, to: mail.recipient, ...this.open(mail) },
        {
          beforeBody: async () => {
            if (!(await this.messages.markBodyStarted(mail.id, token, this.ports.now()))) {
              throw new Error('claim lost');
            }
          },
        },
      );
    } catch (error) {
      if (!(error instanceof MailSendError)) throw error;
      await this.settle(mail, token, error);
      return;
    }
    await this.messages.markSent(mail.id, token, this.ports.now());
    this.ports.info(`Sent ${mail.kind} ${mail.id}`);
  }

  private open(mail: QueuedMail) {
    try {
      const { date, ...content } = this.sealer.open(mail.id, mail.sealedContent ?? '');
      return { ...content, date: new Date(date) };
    } catch {
      throw new MailSendError('unreadable', true, 'It was stored under a different SESSION_SECRET.');
    }
  }

  /** Records a failure: another try later, or the end of it. */
  private async settle(mail: QueuedMail, token: string, error: MailSendError): Promise<void> {
    const next = error.permanent
      ? null
      : nextAttemptAt(mail.attempts, this.ports.now(), mail.expiresAt);
    const about = `${mail.kind} ${mail.id}, try ${mail.attempts} of ${MAX_ATTEMPTS}: ${error.code} (${error.message})`;

    if (next) {
      await this.messages.markRetry(mail.id, token, error, next);
      this.ports.warn(`not sent yet, next try ${next.toISOString()}: ${about}`);
      return;
    }
    if (!(await this.messages.markFailed(mail.id, token, error, this.ports.now()))) return;
    this.ports.warn(`GAVE UP on ${about}`);
    await this.ports.onFailed({ kind: mail.kind, metadata: mail.metadata, code: error.code });
  }

  private async recover(): Promise<void> {
    for (const { mail, token, bodyStarted } of await this.messages.abandoned(this.ports.now())) {
      await this.settle(
        mail,
        token,
        bodyStarted
          ? new MailSendError('unconfirmed', true, 'The platform stopped while sending it. It may have arrived.')
          : new MailSendError('connection', false, 'The platform stopped before sending it.'),
      );
    }
  }
}
