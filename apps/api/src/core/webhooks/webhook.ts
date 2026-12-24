/**
 * Core · webhooks/webhook.ts
 * Outbound delivery: the rules, with no I/O.
 *
 * Modules only publish events (§31.9). Everything about getting one to somebody
 * else's server — signing it, retrying it, giving up on it, letting an operator
 * send it again — belongs to the platform, because every module would otherwise
 * solve it slightly differently and none of them would solve the hard half.
 *
 * The hard half is that the receiver is somebody else's server. It will be down,
 * it will be slow, it will return 200 having done nothing, and it will
 * occasionally receive the same event twice no matter how careful the sender is.
 * The design admits that rather than pretending otherwise: delivery is recorded
 * before it is attempted, retries are bounded, and every payload carries an
 * event id the receiver can deduplicate on.
 * Layer: core (pure).
 */

import { assertTargetAllowed, isInternalHostname, type TargetPolicy } from '../net';

export type DeliveryStatus = 'pending' | 'delivered' | 'failed' | 'dead';
export type SubscriptionStatus = 'active' | 'paused' | 'disabled';

export interface WebhookSubscription {
  readonly id: string;
  /**
   * Set when this endpoint belongs to an installed app rather than the store.
   *
   * Without it, every app installed on a store receives every OTHER app's
   * lifecycle events — app A would be told, with an id, that app B had just
   * been uninstalled. Store-owned endpoints leave it null and see everything
   * the store emits, which is what a merchant's own integration wants.
   */
  readonly appId: string | null;
  /** The event this wants, e.g. `catalog.product.published`. */
  readonly eventType: string;
  readonly url: string;
  /** Shown once at creation and never again — see the service. */
  readonly secret: string;
  readonly status: SubscriptionStatus;
  /** Consecutive failures. Reset by a success, not by time. */
  readonly consecutiveFailures: number;
  readonly disabledReason: string | null;
  readonly version: number;
}

export interface WebhookDelivery {
  readonly id: string;
  readonly subscriptionId: string;
  readonly eventId: string;
  readonly eventType: string;
  readonly payload: string;
  readonly status: DeliveryStatus;
  readonly attempts: number;
  readonly responseStatus: number | null;
  readonly error: string | null;
  readonly nextAttemptAt: Date | null;
  readonly deliveredAt: Date | null;
}

export class WebhookError extends Error {
  readonly status = 422;
  constructor(
    readonly field: string,
    detail: string,
    /** The i18n key a screen says instead of the sentence above it. */
    readonly reason?: string,
  ) {
    super(`${field}: ${detail}`);
    this.name = 'WebhookError';
  }
}

/** Another store's delivery is answered like one that never was. */
export class DeliveryNotFoundError extends Error {
  readonly status = 404;
  readonly code = 'not_found';
  readonly reason = 'webhooks.error.deliveryGone';
  constructor() {
    super('This delivery is no longer in the list. Reload the page.');
    this.name = 'DeliveryNotFoundError';
  }
}

/** The same answer for one that never was, one removed before and another store's. */
export class SubscriptionNotFoundError extends Error {
  readonly status = 404;
  readonly code = 'not_found';
  readonly reason = 'webhooks.error.gone';
  constructor() {
    super('This webhook is no longer in the list. Reload the page.');
    this.name = 'SubscriptionNotFoundError';
  }
}

/** Give up after this many attempts and dead-letter the delivery. */
export const MAX_ATTEMPTS = 6;

/** Disable a subscription whose endpoint has failed this many times running. */
export const FAILURES_BEFORE_DISABLE = 20;

/**
 * Where the next attempt goes, in seconds: 30s, 2m, 8m, 32m, 2h.
 *
 * Exponential rather than fixed, because the common cause of failure is a
 * receiver that is down, and hammering it every thirty seconds neither helps it
 * recover nor gets the event delivered any sooner. The last gap is hours, which
 * is long enough to survive a deploy on the other side.
 */
export function backoffSeconds(attempt: number): number {
  return 30 * 4 ** Math.max(0, attempt - 1);
}

/**
 * Refuses an address the platform will not deliver to.
 *
 * What can be known from the text: the scheme, an address written as numbers,
 * and names that only exist inside a network. Where a public name really leads
 * is only known at delivery, and is checked there.
 */
export function assertWebhookUrlValid(url: string, policy: TargetPolicy = {}): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new WebhookError('url', 'must be an absolute URL', 'webhooks.error.notAUrl');
  }

  // Loopback only where development asked for it, and then without a
  // certificate, which nobody has for their own laptop.
  const loopback = /^(localhost|.+\.localhost|127(\.\d+){3}|\[::1\])$/.test(parsed.hostname);
  if (loopback && policy.allowLoopback && /^https?:$/.test(parsed.protocol)) return;

  let internal = isInternalHostname(parsed.hostname);
  try {
    assertTargetAllowed(parsed);
  } catch {
    internal = true;
  }
  if (internal) {
    throw new WebhookError(
      'url',
      'must be on the public internet, not on this server or a private network',
      'webhooks.error.internalAddress',
    );
  }

  if (parsed.protocol !== 'https:') {
    // Plain HTTP would put a signed payload — and often customer data — on the
    // wire in clear.
    throw new WebhookError('url', 'must use https', 'webhooks.error.notHttps');
  }
}

/** A secret worth signing with. Shorter means missing, or not one we made. */
export const MIN_SECRET_LENGTH = 32;

export function assertSubscriptionValid(
  subscription: WebhookSubscription,
  policy: TargetPolicy = {},
): void {
  assertWebhookUrlValid(subscription.url, policy);

  if (subscription.eventType.trim().length === 0) {
    throw new WebhookError('eventType', 'is required');
  }
  if (subscription.secret.length < MIN_SECRET_LENGTH) {
    throw new WebhookError('secret', 'must be at least 32 characters');
  }
}

/**
 * Whether a response counts as delivered.
 *
 * Any 2xx. Deliberately NOT "not an error": a 3xx means the endpoint moved and
 * the receiver should be told to update it rather than have us silently follow
 * a redirect to somewhere the signature was not meant for.
 */
export function isDelivered(responseStatus: number): boolean {
  return responseStatus >= 200 && responseStatus < 300;
}

/**
 * Whether it is worth trying again.
 *
 * A 4xx other than 408 or 429 means the receiver understood and refused — the
 * URL is wrong, the app is uninstalled, the payload is rejected. Retrying that
 * for two hours helps nobody and looks like an attack from the other side.
 */
export function isRetryable(responseStatus: number | null): boolean {
  if (responseStatus === null) return true; // a timeout or a connection refused
  if (responseStatus === 408 || responseStatus === 429) return true;
  return responseStatus >= 500;
}

export interface AttemptOutcome {
  readonly responseStatus: number | null;
  readonly error: string | null;
  /** This platform would not send it, so trying again changes nothing. */
  readonly refused?: boolean;
  readonly at: Date;
}

/** The delivery after an attempt: delivered, waiting to retry, or dead. */
export function applyAttempt(
  delivery: WebhookDelivery,
  outcome: AttemptOutcome,
): WebhookDelivery {
  const attempts = delivery.attempts + 1;

  if (outcome.responseStatus !== null && isDelivered(outcome.responseStatus)) {
    return {
      ...delivery,
      attempts,
      status: 'delivered',
      responseStatus: outcome.responseStatus,
      error: null,
      nextAttemptAt: null,
      deliveredAt: outcome.at,
    };
  }

  const base = {
    ...delivery,
    attempts,
    responseStatus: outcome.responseStatus,
    error: outcome.error,
    deliveredAt: null,
  };

  if (outcome.refused || !isRetryable(outcome.responseStatus) || attempts >= MAX_ATTEMPTS) {
    // Dead, not failed: "failed" invites an automatic retry somewhere, and this
    // is the state that means a human has to look.
    return { ...base, status: 'dead', nextAttemptAt: null };
  }

  return {
    ...base,
    status: 'pending',
    nextAttemptAt: new Date(outcome.at.getTime() + backoffSeconds(attempts) * 1000),
  };
}

/** The subscription after an attempt on one of its deliveries. */
export function applyToSubscription(
  subscription: WebhookSubscription,
  delivered: boolean,
): WebhookSubscription {
  if (delivered) {
    // Reset on success rather than decay over time: what matters is whether the
    // endpoint is working now, not how badly it behaved last week.
    return { ...subscription, consecutiveFailures: 0, version: subscription.version + 1 };
  }

  const consecutiveFailures = subscription.consecutiveFailures + 1;
  if (consecutiveFailures < FAILURES_BEFORE_DISABLE) {
    return { ...subscription, consecutiveFailures, version: subscription.version + 1 };
  }

  return {
    ...subscription,
    consecutiveFailures,
    status: 'disabled',
    disabledReason: `${consecutiveFailures} consecutive failures — the endpoint stopped responding.`,
    version: subscription.version + 1,
  };
}

/** Whether this subscription should receive anything right now. */
export function isListening(subscription: WebhookSubscription): boolean {
  return subscription.status === 'active';
}

/**
 * Whether this particular event belongs to this particular subscriber.
 *
 * Separate from `isListening` because they answer different questions — one is
 * about the endpoint's health, the other about whose business the event is —
 * and folding them together is how an app-scoped endpoint quietly starts
 * receiving another app's events after somebody edits the health check.
 */
export function deliversTo(
  subscription: WebhookSubscription,
  event: { readonly appId?: string | null },
): boolean {
  if (subscription.appId === null) return true;
  return subscription.appId === event.appId;
}
