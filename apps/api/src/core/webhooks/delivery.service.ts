/**
 * Core · webhooks/delivery.service.ts
 * Getting an event to somebody else's server.
 *
 * The order of operations is the design. A delivery row is written BEFORE any
 * request is attempted, so a crash between "we decided to send this" and "we
 * sent it" leaves a record that can be retried rather than an event that
 * silently never arrived. That is the outbox pattern, and it is the only part of
 * webhook delivery that cannot be bolted on afterwards.
 *
 * Delivery is at-least-once and says so. Exactly-once across a network to a
 * server we do not control is not available at any price; what IS available is a
 * stable event id on every attempt, so a receiver can make its own side
 * idempotent. Pretending otherwise just moves the duplicate somewhere nobody is
 * looking for it.
 * Layer: core.
 */

import { randomUUID } from 'node:crypto';

import type { StoreId } from '@deservefirst/contracts';

import { platformContext, withRequestContext } from '../tenant-context';
import { BlockedTargetError, guardedRequest, type GuardedRequest, type TargetPolicy } from '../net';
import {
  applyAttempt,
  applyToSubscription,
  deliversTo,
  isListening,
  MIN_SECRET_LENGTH,
  type WebhookDelivery,
  type WebhookSubscription,
} from './webhook';
import { EVENT_ID_HEADER, SIGNATURE_HEADER, TOPIC_HEADER, sign, webhookBody } from './signing';

export interface WebhookSubscriptionRepository {
  listening(storeId: StoreId, eventType: string): Promise<readonly WebhookSubscription[]>;
  findById(id: string): Promise<WebhookSubscription | null>;
  /** Written after the receiver answered, and only on a subscription still on. */
  recordOutcome(after: WebhookSubscription): Promise<void>;
}

export interface WebhookDeliveryRepository {
  create(storeId: StoreId, delivery: WebhookDelivery): Promise<void>;
  save(delivery: WebhookDelivery): Promise<void>;
  findInStore(storeId: StoreId, id: string): Promise<WebhookDelivery | null>;
  /** Deliveries whose next attempt is due, across all stores. */
  due(now: Date, limit: number): Promise<readonly { storeId: StoreId; delivery: WebhookDelivery }[]>;
  /** Takes one that was due at `now` for this caller alone, until `until`. False when somebody else has it. */
  claim(id: string, now: Date, until: Date): Promise<boolean>;
  /** The ids of one store's overdue deliveries, longest waiting first. */
  overdue(storeId: StoreId, now: Date): Promise<readonly string[]>;
  reschedule(ids: readonly string[], at: Date): Promise<void>;
}

/** How many held deliveries a reopened store sends in each minute. */
export const RESUME_PER_MINUTE = 10;

/**
 * How long a delivery belongs to whoever began to send it. Far longer than an
 * attempt may take, and short enough that one whose process died goes out soon.
 */
export const CLAIM_MS = 60_000;

/** Injected so tests do not reach the network and a timeout is enforceable. */
export type WebhookTransport = (request: {
  url: string;
  body: string;
  headers: Record<string, string>;
}) => Promise<{ status: number | null; error: string | null; refused?: boolean }>;

export interface DeliveryOptions {
  readonly subscriptions: WebhookSubscriptionRepository;
  readonly deliveries: WebhookDeliveryRepository;
  readonly transport: WebhookTransport;
  readonly now?: () => Date;
  /** Whether a store has a module. Absent means every store has every module. */
  readonly isModuleAvailable?: (storeId: StoreId, moduleId: string) => Promise<boolean>;
  /** A suspended store sends nothing. Absent means no store ever is. */
  readonly isStoreSuspended?: (storeId: StoreId) => Promise<boolean>;
  /** Which of the store's own events its apps may be told of. Absent means none. */
  readonly appNotices?: {
    isGuarded(eventType: string): boolean;
    mayHear(storeId: StoreId, appId: string, eventType: string): Promise<boolean>;
  };
}

export class WebhookDeliveryService {
  constructor(private readonly options: DeliveryOptions) {}

  private now(): Date {
    return this.options.now?.() ?? new Date();
  }

  private claimedUntil(): Date {
    return new Date(this.now().getTime() + CLAIM_MS);
  }

  /**
   * Records one delivery per listening subscription.
   *
   * Written and not sent. Sending happens on the drain, which means an event
   * emitted inside a request never makes that request wait on somebody else's
   * server — a slow receiver would otherwise make the merchant's save slow.
   */
  async enqueue(input: {
    storeId: StoreId;
    eventId: string;
    eventType: string;
    occurredAt: Date;
    payload: unknown;
    /** The module that published it, when a module did. */
    moduleId?: string;
  }): Promise<number> {
    // A module this store does not have publishes nothing here, and a store
    // without apps tells no app anything — only its own endpoints hear.
    const has = this.options.isModuleAvailable ?? (async () => true);
    if (input.moduleId && !(await has(input.storeId, input.moduleId))) return 0;
    const appsAvailable = await has(input.storeId, 'apps');

    // An app-scoped endpoint hears only about its own app. A store's own
    // endpoint hears everything — see `deliversTo`.
    const subject = (input.payload ?? {}) as { appId?: string | null };
    const active = (await this.options.subscriptions.listening(input.storeId, input.eventType))
      .filter(isListening)
      .filter((subscription) => subscription.appId === null || appsAvailable);
    const listening: WebhookSubscription[] = [];
    for (const subscription of active) {
      const { appId } = subscription;
      const notices = this.options.appNotices;
      const heard =
        appId !== null && notices?.isGuarded(input.eventType)
          ? await notices.mayHear(input.storeId, appId, input.eventType)
          : deliversTo(subscription, subject);
      if (heard) listening.push(subscription);
    }

    const body = webhookBody({
      eventId: input.eventId,
      eventType: input.eventType,
      occurredAt: input.occurredAt,
      storeId: input.storeId,
      payload: input.payload,
    });

    for (const subscription of listening) {
      await this.options.deliveries.create(input.storeId, {
        id: randomUUID(),
        subscriptionId: subscription.id,
        eventId: input.eventId,
        eventType: input.eventType,
        // The body is stored, not rebuilt at send time. A retry must deliver
        // what the event said WHEN IT HAPPENED, not what the record looks like
        // an hour later.
        payload: body,
        status: 'pending',
        attempts: 0,
        responseStatus: null,
        error: null,
        nextAttemptAt: this.now(),
        deliveredAt: null,
      });
    }

    return listening.length;
  }

  /**
   * Sends everything currently due. Returns what happened, for the caller to log.
   *
   * A suspended store's deliveries stay `pending` and are not attempted. Held
   * rather than marked skipped, because the events did happen and a receiver
   * keeping its own copy would be wrong about them for good; and not counted
   * as failures, because the endpoint did nothing wrong. `due` already leaves
   * them out. The check here is for a store suspended while this batch, which
   * can take minutes against slow receivers, was being sent.
   *
   * Drains overlap: the timer does not wait for the one before it, and a person
   * can press the button. So each delivery is claimed just before it is sent,
   * or a receiver slower than the timer would be sent the same one twice.
   */
  async drain(limit = 50): Promise<{ attempted: number; delivered: number; dead: number }> {
    const began = this.now();
    const due = await this.options.deliveries.due(began, limit);
    let delivered = 0;
    let dead = 0;
    let left = 0;

    for (const entry of due) {
      if (await this.options.isStoreSuspended?.(entry.storeId)) {
        left += 1;
        continue;
      }
      if (!(await this.options.deliveries.claim(entry.delivery.id, began, this.claimedUntil()))) {
        left += 1;
        continue;
      }
      const result = await this.attempt(entry.delivery, entry.storeId);
      if (result.status === 'delivered') delivered += 1;
      if (result.status === 'dead') dead += 1;
    }

    return { attempted: due.length - left, delivered, dead };
  }

  /**
   * Spreads out what a store had waiting, `RESUME_PER_MINUTE` at a time.
   *
   * Called BEFORE the store reopens, while nothing of its can be sent. Every
   * held delivery is overdue at once, so without this the first drain would
   * post the whole backlog at one endpoint and keep other stores waiting.
   */
  async spaceOut(storeId: StoreId): Promise<void> {
    const waiting = await this.options.deliveries.overdue(storeId, this.now());
    for (let start = 0; start < waiting.length; start += RESUME_PER_MINUTE) {
      const minutes = start / RESUME_PER_MINUTE;
      await this.options.deliveries.reschedule(
        waiting.slice(start, start + RESUME_PER_MINUTE),
        new Date(this.now().getTime() + minutes * 60_000),
      );
    }
  }

  /**
   * One attempt at one delivery.
   *
   * The subscription is re-read rather than trusted from the enqueue, because
   * it may have been paused, re-pointed or disabled since — and sending to a URL
   * the merchant has just removed is exactly the surprise this avoids.
   */
  async attempt(delivery: WebhookDelivery, storeId?: StoreId): Promise<WebhookDelivery> {
    const subscription = await this.options.subscriptions.findById(delivery.subscriptionId);
    // An empty key signs without complaint, and anybody could forge the result.
    const unsigned = subscription !== null && subscription.secret.length < MIN_SECRET_LENGTH;
    const notices = this.options.appNotices;
    // The merchant may have taken the app's access back while this was waiting.
    const unheard =
      subscription !== null && subscription.appId !== null && storeId !== undefined &&
      notices !== undefined && notices.isGuarded(delivery.eventType) &&
      !(await notices.mayHear(storeId, subscription.appId, delivery.eventType));
    if (!subscription || !isListening(subscription) || unsigned || unheard) {
      const stopped: WebhookDelivery = {
        ...delivery,
        status: 'dead',
        error: !subscription
          ? 'the subscription was removed'
          : unsigned
            ? 'the subscription has no signing secret — remove it and add it again'
            : unheard
              ? 'the app may no longer read this'
              : `the subscription is ${subscription.status}`,
        nextAttemptAt: null,
      };
      await this.options.deliveries.save(stopped);
      return stopped;
    }

    const at = this.now();
    const response = await this.options.transport({
      url: subscription.url,
      body: delivery.payload,
      headers: {
        'content-type': 'application/json',
        [SIGNATURE_HEADER]: sign(subscription.secret, delivery.payload, at),
        // Sent as a header as well as in the body, so a receiver can deduplicate
        // before it parses anything.
        [EVENT_ID_HEADER]: delivery.eventId,
        [TOPIC_HEADER]: delivery.eventType,
      },
    });

    const next = applyAttempt(delivery, {
      responseStatus: response.status,
      error: response.error,
      refused: response.refused,
      at,
    });
    await this.options.deliveries.save(next);

    await this.options.subscriptions.recordOutcome(
      applyToSubscription(subscription, next.status === 'delivered'),
    );

    return next;
  }

  /**
   * Sends a delivery again, whatever state it reached.
   *
   * A new row rather than resetting the old one: the history of what was tried
   * and what came back is the thing an operator is looking at when they decide
   * to replay, and overwriting it destroys the evidence mid-investigation.
   */
  async replay(storeId: StoreId, deliveryId: string): Promise<WebhookDelivery | null> {
    const found = await this.options.deliveries.findInStore(storeId, deliveryId);
    if (!found) return null;

    const copy: WebhookDelivery = {
      ...found,
      id: randomUUID(),
      status: 'pending',
      attempts: 0,
      responseStatus: null,
      error: null,
      // Claimed from the start: it is sent below, and not by the timer as well.
      nextAttemptAt: this.claimedUntil(),
      deliveredAt: null,
    };

    await this.options.deliveries.create(storeId, copy);
    // Sent the way the timer sends, which has no store. This one is known to be the caller's.
    return withRequestContext(platformContext(), () => this.attempt(copy, storeId));
  }
}

/**
 * The real transport: one guarded request, and no redirect following.
 *
 * Redirects are not followed on purpose. The signature was computed for one
 * destination, and quietly re-sending a signed customer payload to wherever a
 * redirect points is how a compromised DNS record becomes a data leak.
 */
export function httpTransport(
  options: TargetPolicy & Partial<Pick<GuardedRequest, 'timeoutMs' | 'resolve'>> = {},
): WebhookTransport {
  return async ({ url, body, headers }) => {
    try {
      const response = await guardedRequest(new URL(url), {
        ...options,
        timeoutMs: options.timeoutMs ?? 10_000,
        method: 'POST',
        headers: { 'user-agent': 'DeserveFirst-Webhooks/1.0', ...headers },
        body,
      });
      // Only the status is of interest, and the rest could be endless.
      response.on('error', () => {});
      response.destroy();
      return { status: response.statusCode ?? null, error: null };
    } catch (error) {
      return {
        status: null,
        error: error instanceof Error ? error.message : 'the request failed',
        refused: error instanceof BlockedTargetError,
      };
    }
  };
}
