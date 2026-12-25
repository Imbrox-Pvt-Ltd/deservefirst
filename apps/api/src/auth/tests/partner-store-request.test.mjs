/**
 * Auth · tests/partner-store-request.test.mjs
 * Asking a merchant for access, by the address they would actually give you.
 *
 * The identifier is the security-relevant part. A handle is public — it is the
 * address the storefront answers on — but the mapping from handle to store id
 * must happen on the SERVER, because a client that mapped it would be a client
 * choosing which store the request lands on.
 *
 * These pin that: the resolution happens here, an unknown handle is refused
 * rather than guessed at, and nothing reaches the repository until it has.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PartnerService } from '../../../dist/auth/application/partner-service.js';

/** A partner whose acting user is an admin, so the seat check passes. */
const STAFF = { id: 'stf-1', partnerId: 'prt-1', userId: 'usr-1', role: 'admin', status: 'active' };

function serviceWith({ stores = {}, onInsert = () => {}, offersClientAccess = true, refusedBefore = false, taken = false, requestLimit } = {}) {
  const calls = { insertedFor: null, lookedUp: [] };

  const partners = {
    staffFor: async () => [STAFF],
    findStaff: async () => STAFF,
    byId: async () => ({ id: 'prt-1', name: 'Northbound', ownerUserId: 'usr-1', status: 'active' }),
    storeByHandle: async (handle) => {
      calls.lookedUp.push(handle);
      return stores[handle] ?? null;
    },
    storeByDomain: async (host) => (host === 'shop.acme.example' ? 'store-by-domain' : null),
    findLink: async () => null,
    refusedBy: async () => refusedBefore,
    // `(partnerId, link)`, matching the repository — getting this wrong is how
    // the first run of this file read `undefined` and looked like a bug in the
    // service.
    insertRequest: async (_partnerId, link) => {
      calls.insertedFor = link.storeId;
      onInsert(link);
      return !taken;
    },
  };

  const service = new PartnerService({
    partners,
    publish: async () => {},
    allStorePermissions: () => ['store.read', 'catalog.read', 'store.staff.manage', 'apps.manage'],
    storeDomain: 'shops.test',
    offersClientAccess,
    requestLimit,
  });

  return { service, calls };
}

test('a handle is resolved on the server, and the id it names is what is stored', async () => {
  const { service, calls } = serviceWith({
    stores: { 'acme-us': { id: 'store-real', name: 'Acme US', handle: 'acme-us' } },
  });

  await service.requestStoreAccess('prt-1', 'usr-1', {
    storeHandle: 'acme-us',
    accessLevel: 'limited',
    permissions: ['catalog.read'],
  });

  assert.deepEqual(calls.lookedUp, ['acme-us']);
  // The id came from the lookup, not from anything the caller sent.
  assert.equal(calls.insertedFor, 'store-real');
});

test('a handle is matched case-insensitively and trimmed', async () => {
  // People paste addresses with a stray space and a capital; refusing those
  // teaches nothing and helps nobody.
  const { service, calls } = serviceWith({
    stores: { 'acme-us': { id: 'store-real', name: 'Acme US', handle: 'acme-us' } },
  });

  await service.requestStoreAccess('prt-1', 'usr-1', {
    storeHandle: '  Acme-US  ',
    accessLevel: 'limited',
    permissions: ['catalog.read'],
  });

  assert.equal(calls.insertedFor, 'store-real');
});

test('an unknown handle is refused, and nothing is written', async () => {
  const { service, calls } = serviceWith({ stores: {} });

  await assert.rejects(
    () =>
      service.requestStoreAccess('prt-1', 'usr-1', {
        storeHandle: 'no-such-shop',
        accessLevel: 'limited',
    permissions: ['catalog.read'],
      }),
    { status: 422, reason: 'partner.error.noSuchStore' },
  );

  assert.equal(calls.insertedFor, null, 'a refused request must not create a link');
});

test('neither identifier is refused rather than defaulted', async () => {
  const { service, calls } = serviceWith();

  await assert.rejects(
    () => service.requestStoreAccess('prt-1', 'usr-1', { accessLevel: 'limited' }),
    /storeHandle/,
  );

  assert.equal(calls.insertedFor, null);
});

test('an explicit id still works, for callers that already hold one', async () => {
  /**
   * The handle is the improvement, not a replacement: anything that already has
   * an id — a link from elsewhere in the admin — should not have to find a
   * handle to use it.
   */
  const { service, calls } = serviceWith();

  await service.requestStoreAccess('prt-1', 'usr-1', {
    storeId: 'store-by-id',
    accessLevel: 'limited',
    permissions: ['catalog.read'],
  });

  assert.equal(calls.insertedFor, 'store-by-id');
  assert.deepEqual(calls.lookedUp, [], 'an id needs no handle lookup');
});

test('a handle wins when both are sent, so a client cannot smuggle an id past it', async () => {
  const { service, calls } = serviceWith({
    stores: { 'acme-us': { id: 'store-real', name: 'Acme US', handle: 'acme-us' } },
  });

  await service.requestStoreAccess('prt-1', 'usr-1', {
    storeHandle: 'acme-us',
    storeId: 'store-somebody-elses',
    accessLevel: 'limited',
    permissions: ['catalog.read'],
  });

  assert.equal(calls.insertedFor, 'store-real');
});

test('a whole address names the store it belongs to', async () => {
  const { service, calls } = serviceWith({ stores: { 'acme-us': { id: 'store-real' } } });
  for (const storeHandle of ['https://acme-us.shops.test/blog?a=1', 'acme-us.shops.test', 'shop.acme.example']) {
    calls.insertedFor = null;
    await service.requestStoreAccess('prt-1', 'usr-1', {
      storeHandle, accessLevel: 'limited', permissions: ['catalog.read'],
    });
    assert.equal(calls.insertedFor, storeHandle === 'shop.acme.example' ? 'store-by-domain' : 'store-real');
  }
});

test('what is asked for is named, and never what a store gives to nobody outside it', async () => {
  const { service, calls } = serviceWith({ stores: { 'acme-us': { id: 'store-real' } } });
  const ask = (input) => service.requestStoreAccess('prt-1', 'usr-1', { storeHandle: 'acme-us', ...input });
  for (const input of [{ accessLevel: 'full' }, { accessLevel: 'limited' }, { accessLevel: 'limited', permissions: [] }]) {
    await assert.rejects(ask(input), { status: 422, reason: 'partner.error.chooseRights' });
  }
  for (const key of ['store.staff.manage', 'apps.manage', 'no.such.right']) {
    await assert.rejects(ask({ accessLevel: 'limited', permissions: ['catalog.read', key] }), {
      status: 422, reason: 'partner.error.neverGiven',
    });
  }
  assert.equal(calls.insertedFor, null);
});

test('nothing is asked for unless the platform says it offers this', async () => {
  const { service, calls } = serviceWith({ offersClientAccess: false });
  await assert.rejects(
    service.requestStoreAccess('prt-1', 'usr-1', { storeHandle: 'acme-us', accessLevel: 'full' }),
    { status: 403, reason: 'partner.error.accessNotOffered' },
  );
  // Not even whether such a store exists.
  assert.deepEqual([calls.lookedUp, calls.insertedFor], [[], null]);
});

test('a request costs one question, and one that was not written costs none', async () => {
  const stores = { 'acme-us': { id: 'store-real' } };
  const spent = [];
  const requestLimit = {
    take: async (...who) => { spent.push(['take', ...who]); },
    giveBack: async (...who) => { spent.push(['back', ...who]); },
  };
  const ask = (service) => service.requestStoreAccess('prt-1', 'usr-1', {
    storeHandle: 'acme-us', accessLevel: 'limited', permissions: ['catalog.read'],
  });
  await ask(serviceWith({ stores, requestLimit }).service);
  assert.deepEqual(spent.splice(0), [['take', 'usr-1', 'store-real']]);

  // Somebody was quicker: the database kept one.
  await assert.rejects(ask(serviceWith({ stores, requestLimit, taken: true }).service), { reason: 'partner.error.asked' });
  assert.deepEqual(spent.splice(0).map(([what]) => what), ['take', 'back']);

  await assert.rejects(ask(serviceWith({ stores, requestLimit, refusedBefore: true }).service), { reason: 'partner.error.askedNo' });
  assert.deepEqual(spent, []);
});

test('a request always holds the right that opens the admin, once', async () => {
  const written = [];
  const { service } = serviceWith({ stores: { 'acme-us': { id: 'store-real' } }, onInsert: (link) => written.push(link.permissions) });
  for (const permissions of [['catalog.read'], ['catalog.read', 'store.read']]) {
    await service.requestStoreAccess('prt-1', 'usr-1', { storeHandle: 'acme-us', accessLevel: 'limited', permissions });
  }
  assert.deepEqual(written, [['store.read', 'catalog.read'], ['store.read', 'catalog.read']]);
});
