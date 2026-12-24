/**
 * Core · webhooks/webhook.repository.ts
 * Persistence for subscriptions and the delivery outbox.
 *
 * The delivery table is the outbox: rows are written before anything is sent and
 * kept afterwards. That history is what an operator reads when a partner says
 * "we never got it" — the answer is either a 200 we recorded or a list of
 * attempts that says otherwise, and neither is available if rows are deleted on
 * success.
 * Layer: infrastructure.
 */

import type { StoreId } from '@deservefirst/contracts';

import type { QueryExecutor } from '../list-engine';
import type { SqlDialect } from '../list-engine/dialect';
import type { Allowed } from '../lasting-access';
import { Query, add, col, compare, now } from '../query';
import { requireStoreContext } from '../tenant-context';
import type {
  WebhookDelivery,
  WebhookDeliveryRepository,
  WebhookSubscription,
  WebhookSubscriptionRepository,
} from './index';

const date = (value: unknown): Date | null => (value ? new Date(value as string) : null);

interface SubscriptionRow extends Record<string, unknown> {
  id: string;
  app_id: string | null;
  event_type: string;
  url: string;
  secret: string;
  status: string;
  consecutive_failures: number;
  disabled_reason: string | null;
  version: number;
}

export class SqlWebhookSubscriptionRepository implements WebhookSubscriptionRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect,
    /**
     * `webhook_subscriptions` is store-scoped, and this file has three kinds of
     * caller — which is why the scoping is spelled out per method rather than
     * once at the top:
     *
     *   · a request, which has an ambient store — `table()`;
     *   · a caller holding a store id, from a screen that already resolved one
     *     — `forStore()`;
     *   · a TIMER, which has neither, and legitimately reads across stores —
     *     `scope: 'none'`, said out loud where it happens.
     *
     * The third is the one worth being careful about, and each of the four
     * places it appears carries its own reason.
     */
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: ['webhook_subscriptions'],
    }),
  ) {}

  /** The table, scoped to the ambient request's store. */
  private subscriptions() {
    return this.query.table<SubscriptionRow>('webhook_subscriptions');
  }

  private toDomain(row: SubscriptionRow): WebhookSubscription {
    return {
      id: row.id,
      appId: row.app_id,
      eventType: row.event_type,
      url: row.url,
      secret: row.secret,
      status: row.status as WebhookSubscription['status'],
      consecutiveFailures: Number(row.consecutive_failures ?? 0),
      disabledReason: row.disabled_reason,
      version: Number(row.version),
    };
  }

  /** An app's own endpoint on one store, if it has registered one. */
  async forApp(
    storeId: StoreId,
    appId: string,
    query: Query = this.query,
  ): Promise<readonly WebhookSubscription[]> {
    const rows = await query
      .table<SubscriptionRow>('webhook_subscriptions', { scope: 'none' })
      .where('store_id', storeId)
      .where('app_id', appId)
      .whereNull('deleted_at')
      .get();
    return rows.map((row) => this.toDomain(row));
  }

  /**
   * Every endpoint this app has registered, across every store it is installed on.
   *
   * Deliberately NOT store-scoped: an app author on the Dev Dashboard is asking
   * about their app, which spans installs, and `forApp` above answers the other
   * question — what this ONE store has for that app. Both are needed and they
   * are not the same query, which is why this is not a default argument.
   *
   * The store id comes back with each row because "which install is failing" is
   * the first thing an author asks when one of them is.
   */
  async subscriptionsForAppAcrossStores(
    appId: string,
    /**
     * The stores to look in — the ones this app is installed on.
     *
     * Required, not optional. `webhook_subscriptions` is store-scoped and the
     * platform refuses a query with no store predicate, because without
     * row-level security it would read every tenant's endpoints. Naming the
     * stores keeps this a legitimate question — "this app, on the stores it is
     * installed on" — rather than a table scan wearing an app id.
     */
    storeIds: readonly string[],
  ): Promise<readonly (WebhookSubscription & { storeId: string })[]> {
    if (storeIds.length === 0) return [];

    /**
     * `scope: 'none'` with the stores named explicitly, which is the whole
     * shape of this method: it spans installs on purpose, and the `IN` list is
     * what keeps that a legitimate question rather than a table scan wearing an
     * app id. An injected single store would answer a different question.
     */
    const rows = await this.query
      .table<SubscriptionRow & { store_id: string }>('webhook_subscriptions', { scope: 'none' })
      .where('app_id', appId)
      .whereIn('store_id', storeIds)
      .whereNull('deleted_at')
      .orderBy('created_at', 'DESC')
      .get();
    return rows.map((row) => ({ ...this.toDomain(row), storeId: String(row.store_id) }));
  }

  async listening(storeId: StoreId, eventType: string): Promise<readonly WebhookSubscription[]> {
    const rows = await this.query
      .forStore(storeId as unknown as string)
      .table<SubscriptionRow>('webhook_subscriptions')
      .where('event_type', eventType)
      // Only endpoints that are on. A disabled one is kept so its reason can be
      // read, and delivering to it would be delivering to something switched off.
      .where('status', 'active')
      .whereNull('deleted_at')
      .get();
    return rows.map((row) => this.toDomain(row));
  }

  /**
   * Looked up WITHOUT a store filter, because delivery runs on a timer outside
   * any request. The store is carried on the delivery row instead, which is
   * what scopes the work.
   */
  async findById(id: string): Promise<WebhookSubscription | null> {
    const row = await this.query
      .table<SubscriptionRow>('webhook_subscriptions', { scope: 'none' })
      .where('id', id)
      .whereNull('deleted_at')
      .first();
    return row ? this.toDomain(row) : null;
  }

  /**
   * How a delivery went, written by the timer once the receiver has answered.
   * That can be ten seconds after the row was read, so only an endpoint that is
   * still on is touched: one paused or removed meanwhile stays as it is.
   * `scope: 'none'` for the reason `findById` gives.
   */
  async recordOutcome(after: WebhookSubscription): Promise<void> {
    await this.query
      .table('webhook_subscriptions', { scope: 'none' })
      .where('id', after.id)
      .where('status', 'active')
      .whereNull('deleted_at')
      .update({
        consecutive_failures: after.consecutiveFailures,
        ...(after.status === 'disabled'
          ? { status: 'disabled', disabled_reason: after.disabledReason }
          : {}),
        version: add(col('version'), 1),
        updated_at: now(),
      });
  }

  /** Everything this store has registered, for the settings screen. */
  async listForStore(): Promise<readonly WebhookSubscription[]> {
    requireStoreContext('core.webhooks');
    const rows = await this.subscriptions()
      .whereNull('deleted_at')
      .orderBy('event_type', 'ASC')
      .get();
    return rows.map((row) => this.toDomain(row));
  }

  /** Lasting access: whoever holds the address is sent the store's data from now on. */
  async insert(allowed: Allowed, storeId: StoreId, subscription: WebhookSubscription): Promise<void> {
    await allowed.tx.table('webhook_subscriptions', { scope: 'none' }).insert([
      {
        store_id: storeId,
        id: subscription.id,
        handle: subscription.id,
        app_id: subscription.appId,
        event_type: subscription.eventType,
        url: subscription.url,
        secret: subscription.secret,
        status: subscription.status,
        // A new endpoint starts clean: the failure count and the reason belong
        // to what has happened since, not to what it was created as.
        consecutive_failures: 0,
        disabled_reason: null,
        version: 1,
      },
    ]);
  }

  async remove(id: string): Promise<boolean> {
    requireStoreContext('core.webhooks');
    const removed = await this.subscriptions()
      .where('id', id)
      .whereNull('deleted_at')
      .update({ deleted_at: now() });
    return removed > 0;
  }
}

interface DeliveryRow extends Record<string, unknown> {
  id: string;
  store_id: string;
  subscription_id: string;
  event_id: string;
  event_type: string;
  payload: string;
  status: string;
  attempts: number;
  response_status: number | null;
  error: string | null;
  next_attempt_at: unknown;
  delivered_at: unknown;
}

/** Named, because the read that joins `stores` must not take its columns too. */
const DELIVERY_COLUMNS = [
  'id', 'store_id', 'subscription_id', 'event_id', 'event_type', 'payload', 'status',
  'attempts', 'response_status', 'error', 'next_attempt_at', 'delivered_at',
] as const;

export class SqlWebhookDeliveryRepository implements WebhookDeliveryRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect,
    /**
     * The same three kinds of caller as the subscriptions above, and the timer
     * is the majority here: a delivery is created inside a request and then
     * retried by a job that has no store at all. Each crossing says so.
     */
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: ['webhook_deliveries'],
    }),
  ) {}

  private deliveries() {
    return this.query.table<DeliveryRow>('webhook_deliveries');
  }

  /** Every store's, for the timer — which has no store to be scoped to. */
  private acrossStores() {
    return this.query.table<DeliveryRow>('webhook_deliveries', { scope: 'none' });
  }

  private toDomain(row: DeliveryRow): { storeId: StoreId; delivery: WebhookDelivery } {
    return {
      storeId: row.store_id as StoreId,
      delivery: {
        id: row.id,
        subscriptionId: row.subscription_id,
        eventId: row.event_id,
        eventType: row.event_type,
        payload: row.payload,
        status: row.status as WebhookDelivery['status'],
        attempts: Number(row.attempts ?? 0),
        responseStatus: row.response_status === null ? null : Number(row.response_status),
        error: row.error,
        nextAttemptAt: date(row.next_attempt_at),
        deliveredAt: date(row.delivered_at),
      },
    };
  }

  async create(storeId: StoreId, delivery: WebhookDelivery): Promise<void> {
    /**
     * The store is passed rather than ambient: an event can be raised by a job
     * as well as by a request, and the envelope carries which store it belongs
     * to. `forStore` puts it in the VALUES, which the hand-written version did
     * by naming the column.
     */
    await this.query
      .forStore(storeId as unknown as string)
      .table('webhook_deliveries')
      .insert([
        {
          id: delivery.id,
          handle: delivery.id,
          subscription_id: delivery.subscriptionId,
          event_id: delivery.eventId,
          event_type: delivery.eventType,
          payload: delivery.payload,
          status: delivery.status,
          attempts: delivery.attempts,
          response_status: delivery.responseStatus,
          error: delivery.error,
          next_attempt_at: delivery.nextAttemptAt,
          delivered_at: delivery.deliveredAt,
          version: 1,
        },
      ]);
  }

  /** Written by the retry timer, which has no store — see `acrossStores`. */
  async save(delivery: WebhookDelivery): Promise<void> {
    await this.acrossStores().where('id', delivery.id).update({
      status: delivery.status,
      attempts: delivery.attempts,
      response_status: delivery.responseStatus,
      error: delivery.error,
      next_attempt_at: delivery.nextAttemptAt,
      delivered_at: delivery.deliveredAt,
      updated_at: now(),
    });
  }

  async findInStore(storeId: StoreId, id: string): Promise<WebhookDelivery | null> {
    const row = await this.query
      .forStore(storeId as unknown as string)
      .table<DeliveryRow>('webhook_deliveries')
      .where('id', id)
      .first();
    return row ? this.toDomain(row).delivery : null;
  }

  /**
   * Suspended stores are left out HERE rather than after the read: theirs are
   * the oldest rows, so a page full of them would hide every other store's.
   */
  async due(at: Date, limit: number) {
    const rows = await this.query
      .table<DeliveryRow>('webhook_deliveries', { scope: 'none', alias: 'd' })
      .select(...DELIVERY_COLUMNS.map((name) => `d.${name}`))
      .join('stores', compare(col('s.id'), '=', col('d.store_id')), 's')
      .where('d.status', 'pending')
      .where('d.next_attempt_at', '<=', at)
      .where('s.status', '<>', 'paused')
      .orderBy('d.next_attempt_at', 'ASC')
      .limit(limit)
      .get();
    return rows.map((row) => this.toDomain(row));
  }

  /**
   * One statement, so of two who read the same row only one changes it. The
   * claim is the time of the next attempt: when nobody writes an outcome, the
   * delivery is simply due again.
   */
  async claim(id: string, at: Date, until: Date): Promise<boolean> {
    const taken = await this.acrossStores()
      .where('id', id)
      .where('status', 'pending')
      .where('next_attempt_at', '<=', at)
      .update({ next_attempt_at: until, updated_at: now() });
    return taken > 0;
  }

  async overdue(storeId: StoreId, at: Date): Promise<readonly string[]> {
    const rows = await this.query
      .forStore(storeId as unknown as string)
      .table<DeliveryRow>('webhook_deliveries')
      .select('id')
      .where('status', 'pending')
      .where('next_attempt_at', '<=', at)
      .orderBy('next_attempt_at', 'ASC')
      .orderBy('id', 'ASC')
      .get();
    return rows.map((row) => row.id);
  }

  async reschedule(ids: readonly string[], at: Date): Promise<void> {
    if (ids.length === 0) return;
    await this.acrossStores()
      .whereIn('id', ids)
      .where('status', 'pending')
      .update({ next_attempt_at: at, updated_at: now() });
  }

  /**
   * Recent deliveries for a set of subscriptions, across stores.
   *
   * Takes the ids rather than an app id so the caller decides which
   * subscriptions it is asking about — the app's own screen has already read
   * them, and a second join here would be a second definition of "this app's
   * endpoints".
   */
  async recentForSubscriptions(
    subscriptionIds: readonly string[],
    storeIds: readonly string[],
    limit = 50,
  ) {
    if (subscriptionIds.length === 0 || storeIds.length === 0) return [];

    // Store predicate for the same reason as the subscriptions read above: it
    // spans installs on purpose, and the named stores are what keep it narrow.
    const rows = await this.acrossStores()
      .whereIn('store_id', storeIds)
      .whereIn('subscription_id', subscriptionIds)
      .orderBy('created_at', 'DESC')
      .limit(limit)
      .get();
    return rows.map((row) => this.toDomain(row).delivery);
  }

  /** This store's recent deliveries, newest first, for the settings screen. */
  async recentForStore(limit = 50) {
    requireStoreContext('core.webhooks');
    const rows = await this.deliveries()
      .orderBy('created_at', 'DESC')
      .limit(limit)
      .get();
    return rows.map((row) => this.toDomain(row).delivery);
  }
}
