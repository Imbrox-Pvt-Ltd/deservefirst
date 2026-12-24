/**
 * Core · tests/seo-write.test.mjs
 * The one rule about saving a search listing, now that four entities have one.
 *
 * **B42-002 generalised.** The product service's first write path did
 * `if (this.seo) await this.seo.put(…)` and returned the fields either way, so
 * a service built without a satellite table answered 200 with the merchant's
 * text and stored nothing. Batch 42 fixed that service. Writing the third and
 * fourth writers this batch found the SAME forgiving code still live in the
 * PAGE service — the fix had been applied to an instance rather than to the
 * rule, which is how a defect comes back wearing a different entity's name.
 *
 * So the rule moved here, and this file is what stops it drifting: optional is
 * right for a reader (`EMPTY_SEO` is a truthful answer to "no row") and wrong
 * for a writer, where the only truthful answers are *stored* and *could not*.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { EMPTY_SEO, readSeo, writeSeo } from '../../../dist/core/entity-toolkit/index.js';
import { seoRoutes } from '../../../dist/core/http/index.js';

const FIELDS = {
  title: 'Linen clothing, made in Portland',
  description: 'Cut from Belgian linen in our Portland workshop.',
  canonicalUrl: null,
  ogImageUrl: null,
  noIndex: false,
  noFollow: false,
};

/** A port that records what it was asked to store. */
function port(initial) {
  const rows = new Map(initial ? [[initial[0], initial[1]]] : []);
  return {
    rows,
    get: async (ownerId) => rows.get(ownerId) ?? EMPTY_SEO,
    put: async (ownerId, fields) => {
      rows.set(ownerId, fields);
    },
  };
}

test('a reader with no port answers empty rather than failing', async () => {
  /**
   * A store with no satellite table wired has no overrides — every field null,
   * so every field falls back to what the entity itself says. That is a true
   * answer to "no row", which is why optional is right on this side.
   */
  assert.deepEqual(await readSeo(undefined, 'col_1'), EMPTY_SEO);
});

test('a reader with a port answers what was stored', async () => {
  const rows = port(['col_1', { ...FIELDS, title: 'Stored' }]);
  assert.equal((await readSeo(rows, 'col_1')).title, 'Stored');
});

test('a writer with a port stores the fields and returns them', async () => {
  const rows = port();
  const saved = await writeSeo(rows, 'col_1', FIELDS, 'collections');

  assert.equal(saved.description, 'Cut from Belgian linen in our Portland workshop.');
  assert.equal(rows.rows.get('col_1')?.title, 'Linen clothing, made in Portland');
});

test('a writer with NOWHERE to save refuses rather than reporting success', async () => {
  /**
   * The whole point. A 500 says the merchant's edit did not happen; a 200 with
   * their own text handed back says it did, and there is no way to tell from
   * the response which one was true. The entity is named because this message
   * reaches a log where "cannot store search listings" alone would not say
   * which screen a merchant was on.
   */
  await assert.rejects(
    () => writeSeo(undefined, 'col_1', FIELDS, 'collections'),
    (error) => error.status === 500 && /collections/.test(error.message),
  );
});

test('validation runs before the port is touched', async () => {
  /**
   * Order matters: validating after the put would store the bad canonical URL
   * and then report a 422, leaving the table holding a value the API says it
   * refused.
   */
  const rows = port();

  await assert.rejects(
    () => writeSeo(rows, 'col_1', { ...FIELDS, canonicalUrl: 'not a url' }, 'collections'),
    (error) => error.status === 422 && error.pointer === 'canonicalUrl',
  );
  assert.equal(rows.rows.size, 0, 'a refused save writes nothing');
});

test('a save changes the fields it names, and a name nobody knows changes nothing', async () => {
  const rows = port(['p1', { ...FIELDS, noIndex: true }]);
  const [, save] = seoRoutes({
    path: '/pages/:id/seo',
    readPermission: 'r',
    writePermission: 'w',
    load: async () => ({ title: 'Page', description: '', url: '/pages/page' }),
    read: (_request, id) => rows.get(id),
    write: async (_request, id, fields) => (await rows.put(id, fields), fields),
  });
  const send = (body) => save.handle({ params: { id: 'p1' }, body });

  // 200 and an empty listing, before.
  await assert.rejects(() => send({ metaTitle: 'New' }), { status: 422, reason: 'seo.error.unknownField', pointer: 'metaTitle' });
  assert.deepEqual(rows.rows.get('p1'), { ...FIELDS, noIndex: true });

  await send({ title: 'New' });
  assert.deepEqual(rows.rows.get('p1'), { ...FIELDS, title: 'New', noIndex: true });
  // What the address itself answered may be sent back whole.
  await send(await send({ description: ' ', noIndex: false }));
  assert.deepEqual(rows.rows.get('p1'), { ...FIELDS, title: 'New', description: null });
});
