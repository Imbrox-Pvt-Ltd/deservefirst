/**
 * Payments · domain/session.ts
 * One attempt to move money, and the states it may pass through.
 *
 * The platform never touches card data (§20 — PCI SAQ-A). It opens a SESSION,
 * hands it to a provider, and waits to be told what happened. That indirection
 * is the entire security posture: the sensitive part happens on the provider's
 * infrastructure, and what comes back is an outcome, not a card.
 *
 * A session is therefore a state machine owned by us and advanced by somebody
 * else, which is the hardest kind to get right. Two properties matter more than
 * any feature built on top:
 *
 *   **Terminal states are final.** A provider that retries a callback, or sends
 *   `resolve` and then `reject` because two of their workers raced, must not be
 *   able to turn a captured payment into a failed one. A merchant would ship
 *   goods against a payment that later said it never happened.
 *
 *   **Every transition is explicit.** There is no default branch that accepts
 *   an unexpected move; an unknown transition is refused and recorded, because
 *   a provider behaving in a way we did not model is exactly the case where
 *   guessing costs somebody real money.
 *
 * Layer: domain (pure).
 */

/**
 * What a session is for.
 *
 * The four kinds share a lifecycle because they share a risk: each is a request
 * to a third party whose answer arrives later, out of band, possibly twice.
 */
export type SessionKind = 'payment' | 'refund' | 'void' | 'verification';

export type SessionStatus =
  /** Opened, handed to the provider, no answer yet. */
  | 'open'
  /** The customer is away at the provider — a bank's 3-D Secure page, a wallet. */
  | 'redirected'
  /** Accepted but not settled: a bank transfer that clears in three days. */
  | 'pending'
  /** Money moved. Terminal. */
  | 'resolved'
  /** It did not. Terminal. */
  | 'rejected'
  /** Nobody answered in time. Terminal. */
  | 'expired';

export const TERMINAL_STATUSES: readonly SessionStatus[] = ['resolved', 'rejected', 'expired'];

export function isTerminal(status: SessionStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

/**
 * Every move a session may make, and nothing else.
 *
 * Written as a table rather than as branching code so the whole lifecycle can
 * be read at once — a state machine spread across `if` statements is one nobody
 * audits, and this is the part where being wrong costs money.
 *
 * Note what is absent: nothing leaves a terminal state, and `pending` cannot
 * return to `open`. A provider re-opening a settled payment is not a transition
 * we are missing, it is one that must never happen.
 */
const ALLOWED: Readonly<Record<SessionStatus, readonly SessionStatus[]>> = {
  open: ['redirected', 'pending', 'resolved', 'rejected', 'expired'],
  // Coming back from a redirect can land anywhere an open session can, except
  // being redirected again — a loop between two providers' pages is a bug, and
  // a customer bounced between them cannot tell it from a broken checkout.
  redirected: ['pending', 'resolved', 'rejected', 'expired'],
  // A pending payment settles, fails, or runs out of time. It never becomes
  // "not yet asked" again.
  pending: ['resolved', 'rejected', 'expired'],
  resolved: [],
  rejected: [],
  expired: [],
};

export class SessionTransitionError extends Error {
  readonly status = 409;
  constructor(
    readonly from: SessionStatus,
    readonly to: SessionStatus,
  ) {
    super(
      isTerminal(from)
        ? `This session already ${from === 'resolved' ? 'succeeded' : from}; it cannot become "${to}".`
        : `A session cannot go from "${from}" to "${to}".`,
    );
    this.name = 'SessionTransitionError';
  }
}

export function canTransition(from: SessionStatus, to: SessionStatus): boolean {
  return (ALLOWED[from] ?? []).includes(to);
}

/**
 * Whether a repeated callback is the same one arriving twice.
 *
 * Providers retry. A network timeout on their side means the same `resolve`
 * lands two or three times, and treating the second as a conflict would fill a
 * merchant's log with errors for a payment that worked perfectly.
 *
 * So a repeat of the state we are already in is accepted and does nothing,
 * while a DIFFERENT terminal state is refused loudly — that is not a retry, it
 * is two answers to one question, and somebody needs to look at it.
 */
export function assertTransitionAllowed(from: SessionStatus, to: SessionStatus): 'apply' | 'ignore' {
  if (from === to) return 'ignore';
  if (!canTransition(from, to)) throw new SessionTransitionError(from, to);
  return 'apply';
}

/** Why a session ended without money moving. */
export type RejectionReason =
  | 'declined'
  | 'insufficient_funds'
  | 'fraud_suspected'
  | 'authentication_failed'
  | 'expired_card'
  | 'processing_error'
  | 'canceled_by_customer';

const REJECTION_REASONS: readonly RejectionReason[] = [
  'declined', 'insufficient_funds', 'fraud_suspected', 'authentication_failed',
  'expired_card', 'processing_error', 'canceled_by_customer',
];

/**
 * A rejection reason from a provider, narrowed to one we understand.
 *
 * Anything unrecognised becomes `processing_error` rather than being stored raw.
 * A merchant reads these to decide whether to ask the customer to try again, and
 * a provider's own vocabulary in that field would make the decision unanswerable
 * — while the provider's exact text is kept alongside for support to read.
 */
export function narrowRejection(reason: unknown): RejectionReason {
  const given = String(reason ?? '').trim().toLowerCase();
  return (REJECTION_REASONS as readonly string[]).includes(given)
    ? (given as RejectionReason)
    : 'processing_error';
}
