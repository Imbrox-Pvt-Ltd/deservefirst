/**
 * Core · mail/domain/delivery.ts
 * What can go wrong with a delivery, and what happens next.
 * Layer: domain.
 */

/** Why a delivery failed, in one word an operator can look up. */
export type MailFailure =
  | 'dns'
  | 'connection'
  | 'timeout'
  | 'tls'
  | 'certificate'
  | 'auth'
  | 'rejected'
  | 'deferred'
  | 'message'
  | 'unconfirmed'
  | 'expired'
  | 'unreadable';

/**
 * `unconfirmed` is the case with no right answer: the whole message was sent
 * and the server never said whether it took it. It is not sent again. A person
 * can ask for another link; nobody can take back a second copy.
 */
export class MailSendError extends Error {
  constructor(
    readonly code: MailFailure,
    /** Trying the same message again cannot help. */
    readonly permanent: boolean,
    /** Safe to store and log. */
    detail: string,
    readonly responseCode: number | null = null,
  ) {
    super(detail);
    this.name = 'MailSendError';
  }
}

export type MailStep = 'connected' | 'authenticated' | 'accepted';

export interface OutgoingMail {
  /** The same on every attempt, so a receiver can recognise a repeat. */
  readonly id: string;
  readonly to: string;
  readonly subject: string;
  readonly html: string;
  readonly text: string;
  readonly replyTo: string | null;
  readonly date: Date;
}

export interface DeliveryHooks {
  /** Awaited after the server agrees to take the message and before any of it is sent. */
  beforeBody?(): Promise<void>;
  onStep?(step: MailStep): void;
}

export interface MailDeliverer {
  /** The longest one delivery may take. */
  readonly timeoutMs: number;
  /** Resolves once the server has accepted the message. Throws `MailSendError`. */
  deliver(mail: OutgoingMail, hooks?: DeliveryHooks): Promise<void>;
}

const MINUTE = 60_000;
/** Waits between attempts. One try, then these: about four and a half hours in all. */
const BACKOFF_MS = [1, 5, 15, 60, 180].map((minutes) => minutes * MINUTE);

export const MAX_ATTEMPTS = BACKOFF_MS.length + 1;

/** When to try again after this many attempts, or null when there is no point. */
export function nextAttemptAt(attempts: number, now: Date, expiresAt: Date | null): Date | null {
  const wait = BACKOFF_MS[attempts - 1];
  if (wait === undefined) return null;
  const next = new Date(now.getTime() + wait);
  // A link that stopped working is worse than no email.
  return expiresAt && next >= expiresAt ? null : next;
}
