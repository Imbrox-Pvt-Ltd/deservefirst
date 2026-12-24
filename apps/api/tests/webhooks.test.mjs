/**
 * Tests · webhooks.test.mjs
 * Outbound delivery: signing, retry, giving up, and replay.
 *
 * The rules here are the ones that only bite in production — a receiver that is
 * down for an hour, one that refuses forever, and a captured request replayed
 * next week. None of them show up in a happy-path test.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import {
  MAX_ATTEMPTS,
  deliversTo,
  WebhookDeliveryService,
  applyAttempt,
  applyToSubscription,
  assertSubscriptionValid,
  backoffSeconds,
  isRetryable,
  sign,
  verify,
  webhookBody,
} from '../dist/core/webhooks/index.js';

const SECRET = 'a'.repeat(48);

const subscription = (over = {}) => ({
  id: 'sub-1',
  eventType: 'catalog.product.published',
  url: 'https://example.test/hook',
  secret: SECRET,
  status: 'active',
  consecutiveFailures: 0,
  disabledReason: null,
  version: 1,
  ...over,
});

const delivery = (over = {}) => ({
  id: 'del-1',
  subscriptionId: 'sub-1',
  eventId: 'evt-1',
  eventType: 'catalog.product.published',
  payload: '{"id":"evt-1"}',
  status: 'pending',
  attempts: 0,
  responseStatus: null,
  error: null,
  nextAttemptAt: new Date('2026-01-01T00:00:00Z'),
  deliveredAt: null,
  ...over,
});

// --- signing -------------------------------------------------------------

test('a signature made now verifies now', () => {
  const body = '{"hello":"world"}';
  const header = sign(SECRET, body, new Date('2026-01-01T12:00:00Z'));
  assert.deepEqual(verify(SECRET, body, header, new Date('2026-01-01T12:00:10Z')), { valid: true });
});

test('a captured request stops verifying once it is old', () => {
  const body = '{"hello":"world"}';
  const header = sign(SECRET, body, new Date('2026-01-01T12:00:00Z'));

  // Genuinely ours, genuinely signed, and refused — which is the point of
  // binding the timestamp into the digest.
  const later = verify(SECRET, body, header, new Date('2026-01-01T12:30:00Z'));
  assert.equal(later.valid, false);
  assert.match(later.reason, /tolerance/);
});

test('a changed body does not verify', () => {
  const header = sign(SECRET, '{"amount":1}', new Date('2026-01-01T12:00:00Z'));
  const tampered = verify(SECRET, '{"amount":9999}', header, new Date('2026-01-01T12:00:05Z'));
  assert.equal(tampered.valid, false);
  assert.match(tampered.reason, /does not match/);
});

test('a different secret does not verify', () => {
  const body = '{"a":1}';
  const header = sign(SECRET, body, new Date('2026-01-01T12:00:00Z'));
  assert.equal(verify('b'.repeat(48), body, header, new Date('2026-01-01T12:00:05Z')).valid, false);
});

test('a malformed header is refused rather than throwing', () => {
  assert.equal(verify(SECRET, '{}', 'nonsense').valid, false);
  assert.equal(verify(SECRET, '{}', '').valid, false);
});

test('the body carries the EVENT id, so a retry can be deduplicated', () => {
  const body = JSON.parse(
    webhookBody({
      eventId: 'evt-7',
      eventType: 'catalog.product.published',
      occurredAt: new Date('2026-01-01T00:00:00Z'),
      storeId: 'store-1',
      payload: { productId: 'p1' },
    }),
  );

  assert.equal(body.id, 'evt-7');
  assert.equal(body.type, 'catalog.product.published');
  assert.deepEqual(body.data, { productId: 'p1' });
});

// --- what counts as worth retrying ---------------------------------------

test('a refusal is not retried; an outage is', () => {
  assert.equal(isRetryable(500), true);
  assert.equal(isRetryable(503), true);
  assert.equal(isRetryable(null), true); // timeout or connection refused
  assert.equal(isRetryable(429), true);
  assert.equal(isRetryable(408), true);

  // The receiver understood and said no. Retrying for two hours helps nobody
  // and looks like an attack from their side.
  assert.equal(isRetryable(404), false);
  assert.equal(isRetryable(401), false);
  assert.equal(isRetryable(422), false);
});

test('backoff grows, so a downed receiver is not hammered', () => {
  assert.deepEqual(
    [1, 2, 3, 4, 5].map(backoffSeconds),
    [30, 120, 480, 1920, 7680],
  );
});

test('a 2xx is delivered and clears the retry', () => {
  const next = applyAttempt(delivery(), {
    responseStatus: 200,
    error: null,
    at: new Date('2026-01-01T00:00:01Z'),
  });

  assert.equal(next.status, 'delivered');
  assert.equal(next.nextAttemptAt, null);
  assert.ok(next.deliveredAt);
});

test('a redirect is not treated as success', () => {
  // The signature was computed for one destination; following a redirect would
  // send a signed customer payload somewhere it was not meant for.
  const next = applyAttempt(delivery(), {
    responseStatus: 302,
    error: null,
    at: new Date('2026-01-01T00:00:01Z'),
  });
  assert.notEqual(next.status, 'delivered');
});

test('a permanent refusal dies immediately rather than retrying', () => {
  const next = applyAttempt(delivery(), {
    responseStatus: 404,
    error: null,
    at: new Date('2026-01-01T00:00:01Z'),
  });

  assert.equal(next.status, 'dead');
  assert.equal(next.attempts, 1);
  assert.equal(next.nextAttemptAt, null);
});

test('an outage retries until the attempt cap, then dies', () => {
  let current = delivery();
  for (let i = 0; i < MAX_ATTEMPTS - 1; i += 1) {
    current = applyAttempt(current, {
      responseStatus: 503,
      error: null,
      at: new Date('2026-01-01T00:00:00Z'),
    });
    assert.equal(current.status, 'pending');
    assert.ok(current.nextAttemptAt);
  }

  current = applyAttempt(current, {
    responseStatus: 503,
    error: null,
    at: new Date('2026-01-01T00:00:00Z'),
  });
  assert.equal(current.status, 'dead');
  assert.equal(current.attempts, MAX_ATTEMPTS);
});

test('a working endpoint clears the failure count; a broken one is disabled', () => {
  assert.equal(applyToSubscription(subscription({ consecutiveFailures: 9 }), true).consecutiveFailures, 0);

  const failing = applyToSubscription(subscription({ consecutiveFailures: 19 }), false);
  assert.equal(failing.status, 'disabled');
  assert.match(failing.disabledReason, /consecutive failures/);
});

// --- validation ------------------------------------------------------------

test('an endpoint must be https, and on this machine only where development says so', () => {
  assert.throws(() => assertSubscriptionValid(subscription({ url: 'http://example.test/hook' })), /https/);
  const at = (url, policy) => () => assertSubscriptionValid(subscription({ url }), policy);
  assert.doesNotThrow(at('https://hooks.example.com/in'));
  for (const url of [
    'http://localhost:9999/hook', 'https://127.0.0.1/', 'https://[::1]/', 'https://10.0.0.5/',
    'https://169.254.169.254/latest', 'https://2130706433/', 'https://[::ffff:10.0.0.1]/',
    'https://redis/', 'https://db.internal/', 'https://printer.local./',
  ]) {
    assert.throws(at(url), (e) => e.reason === 'webhooks.error.internalAddress' && e.status === 422, url);
  }
  assert.doesNotThrow(at('http://localhost:9999/hook', { allowLoopback: true }));
  // This machine, and not the network it is on.
  assert.throws(at('https://10.0.0.5/', { allowLoopback: true }), /public internet/);
  assert.throws(() => assertSubscriptionValid(subscription({ url: 'not a url' })), /absolute URL/);
});

test('a short secret is refused', () => {
  assert.throws(() => assertSubscriptionValid(subscription({ secret: 'short' })), /32 characters/);
});

// --- the service -----------------------------------------------------------

function harness(transport, extra = {}) {
  const subs = new Map([['sub-1', subscription()]]);
  const rows = new Map();

  return {
    subs,
    rows,
    service: new WebhookDeliveryService({
      isModuleAvailable: extra.isModuleAvailable,
      subscriptions: {
        listening: async (_store, eventType) =>
          [...subs.values()].filter((s) => s.eventType === eventType && s.status === 'active'),
        findById: async (id) => subs.get(id) ?? null,
        // As the repository does: only while it is active, and nothing but the outcome.
        recordOutcome: async ({ id, status, consecutiveFailures, disabledReason }) => {
          const now = subs.get(id);
          if (now?.status !== 'active') return;
          subs.set(id, { ...now, consecutiveFailures, ...(status === 'disabled' && { status, disabledReason }) });
        },
      },
      deliveries: {
        create: async (storeId, d) => void rows.set(d.id, { storeId, delivery: d }),
        save: async (d) => void rows.set(d.id, { storeId: rows.get(d.id).storeId, delivery: d }),
        findInStore: async (storeId, id) => (rows.get(id)?.storeId === storeId ? rows.get(id).delivery : null),
        due: async (at) =>
          [...rows.values()].filter((r) => r.delivery.status === 'pending' && r.delivery.nextAttemptAt <= at),
        claim: async (id, at, until) => {
          const row = rows.get(id);
          if (row.delivery.status !== 'pending' || row.delivery.nextAttemptAt > at) return false;
          rows.set(id, { ...row, delivery: { ...row.delivery, nextAttemptAt: until } });
          return true;
        },
        overdue: async () => [...rows.keys()],
        reschedule: async (ids, at) => {
          for (const id of ids) {
            const row = rows.get(id);
            rows.set(id, { ...row, delivery: { ...row.delivery, nextAttemptAt: at } });
          }
        },
      },
      transport,
      now: extra.now ?? (() => new Date('2026-01-01T00:00:00Z')),
      isStoreSuspended: extra.isStoreSuspended,
    }),
  };
}

let sent;

beforeEach(() => {
  sent = [];
});

test('enqueue records one delivery per listening subscription, and sends nothing', async () => {
  const { service, rows } = harness(async (request) => {
    sent.push(request);
    return { status: 200, error: null };
  });

  const count = await service.enqueue({
    storeId: 'store-1',
    eventId: 'evt-1',
    eventType: 'catalog.product.published',
    occurredAt: new Date('2026-01-01T00:00:00Z'),
    payload: { productId: 'p1' },
  });

  assert.equal(count, 1);
  assert.equal(rows.size, 1);
  // Written, not sent: an event emitted inside a request must never make that
  // request wait on somebody else's server.
  assert.equal(sent.length, 0);
});

test('an event nobody subscribed to records nothing', async () => {
  const { service, rows } = harness(async () => ({ status: 200, error: null }));
  const count = await service.enqueue({
    storeId: 'store-1',
    eventId: 'evt-2',
    eventType: 'orders.request.accepted',
    occurredAt: new Date(),
    payload: {},
  });

  assert.equal(count, 0);
  assert.equal(rows.size, 0);
});

test('the drain sends, signs, and marks delivered', async () => {
  const { service } = harness(async (request) => {
    sent.push(request);
    return { status: 200, error: null };
  });

  await service.enqueue({
    storeId: 'store-1',
    eventId: 'evt-1',
    eventType: 'catalog.product.published',
    occurredAt: new Date('2026-01-01T00:00:00Z'),
    payload: { productId: 'p1' },
  });

  const result = await service.drain();
  assert.deepEqual(result, { attempted: 1, delivered: 1, dead: 0 });

  const request = sent[0];
  const verified = verify(
    SECRET,
    request.body,
    request.headers['df-webhook-signature'],
    new Date('2026-01-01T00:00:05Z'),
  );
  assert.equal(verified.valid, true);
  assert.equal(request.headers['df-webhook-event-id'], 'evt-1');
});

test('a subscription paused after enqueue is not delivered to', async () => {
  const { service, subs } = harness(async (request) => {
    sent.push(request);
    return { status: 200, error: null };
  });

  await service.enqueue({
    storeId: 'store-1',
    eventId: 'evt-1',
    eventType: 'catalog.product.published',
    occurredAt: new Date(),
    payload: {},
  });

  // Re-read at send time rather than trusted from the enqueue: sending to a URL
  // the merchant has just removed is exactly the surprise this avoids.
  subs.set('sub-1', subscription({ status: 'paused' }));

  const result = await service.drain();
  assert.equal(sent.length, 0);
  assert.equal(result.dead, 1);
});

test('replay sends again and keeps the original attempt history', async () => {
  const { service, rows } = harness(async (request) => {
    sent.push(request);
    return { status: sent.length === 1 ? 500 : 200, error: null };
  });

  await service.enqueue({
    storeId: 'store-1',
    eventId: 'evt-1',
    eventType: 'catalog.product.published',
    occurredAt: new Date(),
    payload: {},
  });
  await service.drain();

  const [originalId] = [...rows.keys()];
  assert.equal(await service.replay('store-2', originalId), null, 'another store has no such delivery');
  const replayed = await service.replay('store-1', originalId);

  assert.equal(replayed.status, 'delivered');
  // A new row: the failed attempt is what an operator is looking at when they
  // decide to replay, and overwriting it destroys the evidence.
  assert.notEqual(replayed.id, originalId);
  assert.equal(rows.get(originalId).delivery.responseStatus, 500);
  // Same event id, so the receiver can deduplicate.
  assert.equal(replayed.eventId, 'evt-1');
});


test('drains that overlap send a delivery once, and one nobody finished is sent again', async () => {
  let at = new Date('2026-01-01T00:00:00Z');
  const answers = [];
  const { service, rows } = harness(
    (request) => new Promise((resolve) => {
      sent.push(request);
      answers.push(() => resolve({ status: 200, error: null }));
    }),
    { now: () => at },
  );
  await publish(service, 'store-1', 'evt-slow');
  const first = service.drain();
  while (sent.length === 0) await new Promise((resolve) => setImmediate(resolve));

  // The receiver has it and has not answered: the timer comes round, twice.
  for (const later of [5_000, 10_000]) {
    at = new Date(Date.parse('2026-01-01T00:00:00Z') + later);
    assert.deepEqual(await service.drain(), { attempted: 0, delivered: 0, dead: 0 });
  }
  assert.equal(sent.length, 1);

  // As if the process had died there.
  at = new Date('2026-01-01T00:01:00Z');
  const again = service.drain();
  while (sent.length === 1) await new Promise((resolve) => setImmediate(resolve));
  for (const answer of answers) answer();
  await Promise.all([first, again]);
  assert.equal([...rows.values()][0].delivery.status, 'delivered');

  // One sent again by hand is that request's own, and not the timer's as well.
  const replayed = service.replay('store-1', [...rows.keys()][0]);
  while (sent.length === 2) await new Promise((resolve) => setImmediate(resolve));
  assert.equal((await service.drain()).attempted, 0);
  answers[2]();
  assert.equal((await replayed).status, 'delivered');
  assert.equal(sent.length, 3);
});

test('an app-scoped endpoint hears only about its own app', () => {
  const forApp = (appId) => ({
    id: 's-1', appId, eventType: 'apps.app.uninstalled', url: 'https://a.test/h',
    secret: 'x'.repeat(32), status: 'active', consecutiveFailures: 0,
    disabledReason: null, version: 1,
  });

  assert.equal(deliversTo(forApp('app-1'), { appId: 'app-1' }), true);
  // Without this, every app installed on a store learns — with an id — that a
  // competitor was just uninstalled from it.
  assert.equal(deliversTo(forApp('app-1'), { appId: 'app-2' }), false);
  assert.equal(deliversTo(forApp('app-1'), {}), false);

  // A store's own endpoint is not app-scoped and sees everything it subscribed
  // to, which is what a merchant's own integration wants.
  assert.equal(deliversTo(forApp(null), { appId: 'app-2' }), true);
  assert.equal(deliversTo(forApp(null), {}), true);
});

// --- modules a store does not have -------------------------------------------

test('a module a store does not have delivers nothing, and its neighbour does', async () => {
  const { service } = harness(undefined, {
    isModuleAvailable: async (store, id) => id !== 'catalog' || store === 'store-1',
  });
  const publish = (storeId) =>
    service.enqueue({
      storeId, moduleId: 'catalog', eventId: 'e', eventType: 'catalog.product.published',
      occurredAt: new Date(), payload: {},
    });
  assert.equal(await publish('store-1'), 1);
  assert.equal(await publish('store-2'), 0);
});

test('without apps, a store’s own endpoint still hears and an app’s does not', async () => {
  const { service, subs } = harness(undefined, { isModuleAvailable: async (_store, id) => id !== 'apps' });
  subs.set('sub-1', subscription({ appId: null }));
  subs.set('sub-app', subscription({ id: 'sub-app', appId: 'app-1' }));
  const count = await service.enqueue({
    storeId: 'store-1', moduleId: 'catalog', eventId: 'e', eventType: 'catalog.product.published',
    occurredAt: new Date(), payload: { appId: 'app-1' },
  });
  assert.equal(count, 1);
});

// --- a suspended store -------------------------------------------------------

const publish = (service, storeId, eventId) =>
  service.enqueue({
    storeId, eventId, eventType: 'catalog.product.published', occurredAt: new Date(), payload: {},
  });

test('a suspended store’s delivery is held untouched, and its neighbour’s is sent', async () => {
  let suspended = true;
  const { service, rows } = harness(
    async (request) => (sent.push(request), { status: 200, error: null }),
    { isStoreSuspended: async (storeId) => suspended && storeId === 'store-1' },
  );
  await publish(service, 'store-1', 'held');
  await publish(service, 'store-2', 'sent');

  assert.deepEqual(await service.drain(), { attempted: 1, delivered: 1, dead: 0 });
  const held = [...rows.values()].find((row) => row.storeId === 'store-1').delivery;
  assert.deepEqual([held.status, held.attempts], ['pending', 0]);

  suspended = false;
  assert.deepEqual(await service.drain(), { attempted: 1, delivered: 1, dead: 0 });
});

test('what a store had waiting leaves ten a minute, oldest first', async () => {
  const { service, rows } = harness(async () => ({ status: 200, error: null }));
  for (let index = 0; index < 23; index += 1) await publish(service, 'store-1', `e${index}`);

  await service.spaceOut('store-1');
  const minutes = [...rows.values()].map(
    ({ delivery }) => (delivery.nextAttemptAt - new Date('2026-01-01T00:00:00Z')) / 60_000,
  );
  assert.deepEqual(minutes, [...Array(10).fill(0), ...Array(10).fill(1), ...Array(3).fill(2)]);
});

// --- destinations the platform refuses ---------------------------------------

test('a refused destination is recorded once, and not tried again', async () => {
  const { httpTransport } = await import('../dist/core/webhooks/index.js');
  let lookups = 0;
  const { service, rows, subs } = harness(
    httpTransport({
      resolve: (_name, _options, done) => {
        lookups += 1;
        done(null, [{ address: '93.184.216.34', family: 4 }, { address: '10.0.0.5', family: 4 }]);
      },
    }),
  );
  subs.set('sub-1', subscription({ url: 'https://rebind.example.com/in' }));
  rows.set('d', { storeId: 's', delivery: delivery({ id: 'd', status: 'pending' }) });

  await service.drain();
  await service.drain();
  const { status, attempts, error, nextAttemptAt } = rows.get('d').delivery;
  assert.deepEqual([status, attempts, nextAttemptAt, lookups], ['dead', 1, null, 1]);
  assert.match(error, /private network/);
  assert.doesNotMatch(error, /10\.0\.0\.5/, 'what a name resolves to in here is not for them');
});

test('a subscription without a signing secret sends nothing', async () => {
  for (const secret of ['', 'short']) {
    const { service, rows, subs } = harness(async () => assert.fail('it was sent'));
    subs.set('sub-1', subscription({ secret }));
    rows.set('d', { storeId: 's', delivery: delivery({ id: 'd', status: 'pending' }) });
    await service.drain();
    assert.equal(rows.get('d').delivery.status, 'dead');
    assert.match(rows.get('d').delivery.error, /no signing secret/);
  }
});
