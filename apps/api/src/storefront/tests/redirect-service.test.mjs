/**
 * Storefront · tests/redirect-service.test.mjs
 * The refusals a merchant sees at the moment they type, rather than never.
 *
 * The RULES are `domain/redirects.ts` and are tested next door. What is tested
 * here is that they run on the write path at all — because the storefront has
 * always applied the same rules when it compiles the table, and a rule it
 * refuses there simply sits in the list looking saved and never fires. Every
 * case below is one a merchant would otherwise discover by finding their link
 * still broken.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  RedirectService,
  RedirectRefused,
} from '../../../dist/storefront/application/index.js';

/** In-memory stand-in for one store's rows. */
class FakeRedirects {
  constructor(rows = []) {
    this.rows = rows;
    this.next = rows.length + 1;
  }

  async findByPath(path) {
    return this.rows.find((row) => row.from === path) ?? null;
  }

  async create(from, to, bySystem = false) {
    const row = { id: `r${this.next++}`, from, to, bySystem };
    this.rows.push(row);
    return row;
  }

  async remove(id) {
    const at = this.rows.findIndex((row) => row.id === id);
    if (at === -1) return false;
    this.rows.splice(at, 1);
    return true;
  }
}

const serviceWith = (rows = []) => {
  const store = new FakeRedirects(rows);
  const emitted = [];
  const service = new RedirectService(store, (type, payload) => {
    emitted.push({ type, payload });
  });
  return { service, store, emitted };
};

test('an ordinary rule is saved and announced', async () => {
  const { service, store, emitted } = serviceWith();

  const created = await service.create({ from: '/pages/summer', to: '/collections/sale' });

  assert.equal(created.from, '/pages/summer');
  assert.equal(store.rows.length, 1);
  // The event is declared in the manifest and was never emitted by anything.
  assert.equal(emitted[0]?.type, 'storefront.redirect.created');
  assert.equal(emitted[0]?.payload.to, '/collections/sale');
});

test('the source is stored in the shape the storefront matches on', async () => {
  /**
   * `compileRedirects` lowercases and drops the trailing slash before it
   * compares. A rule stored as typed would look correct in the list and never
   * fire — which is the whole failure mode this screen exists to end.
   */
  const { service, store } = serviceWith();
  await service.create({ from: 'Pages/Old-Name/', to: '/pages/new' });
  assert.equal(store.rows[0].from, '/pages/old-name');
});

test('a file can be reviewed before it is imported, and the review writes nothing', async () => {
  const rows = [{ id: 'r1', from: '/old', to: '/pages/one', bySystem: false }];
  const { service, store, emitted } = serviceWith(rows);
  const csv = 'Redirect from,Redirect to\n/old,/pages/two\n/new,/pages/a\n/new,/pages/b\n/bad,//evil.test\n';

  const review = await service.importCsv(csv, { check: true });

  assert.deepEqual([review.created, review.updated, review.refused], [1, 2, 1]);
  assert.deepEqual(store.rows, [{ id: 'r1', from: '/old', to: '/pages/one', bySystem: false }]);
  assert.equal(emitted.length, 0);
});

test('an export can be narrowed to the rules that were chosen', async () => {
  const { service, store } = serviceWith([
    { id: 'r1', from: '/a', to: '/pages/a' },
    { id: 'r2', from: '/b', to: '/pages/b' },
  ]);
  store.list = async () => store.rows;
  assert.match(await service.exportCsv(['r2']), /^Redirect from,Redirect to\r\n"?\/b"?,"?\/pages\/b"?\r\n$/);
  assert.match(await service.exportCsv(), /\/a.*\r\n.*\/b/);
  assert.equal(await service.exportCsv([]), 'Redirect from,Redirect to\r\n');
});

test('the home page cannot be redirected', async () => {
  // It would work, which is the problem: every visitor leaves, and the merchant
  // cannot reach the storefront they would use to notice.
  const { service } = serviceWith();
  await assert.rejects(() => service.create({ from: '/', to: '/pages/hello' }), RedirectRefused);
});

test('a target that hides where it goes is refused', async () => {
  const { service } = serviceWith();
  for (const to of ['https://shop.test@evil.test/login', '//evil.test', 'javascript:alert(1)']) {
    await assert.rejects(
      () => service.create({ from: '/pages/a', to }),
      (error) => error instanceof RedirectRefused && error.code === 'invalid',
      `"${to}" should be refused`,
    );
  }
});

test('a rule pointing at itself is refused', async () => {
  const { service } = serviceWith();
  await assert.rejects(
    () => service.create({ from: '/pages/a/', to: '/pages/a' }),
    (error) => error instanceof RedirectRefused && error.code === 'invalid',
  );
});

test('a second rule for the same source is refused, not silently dropped', async () => {
  /**
   * `compileRedirects` discards the loser at request time, on whichever row it
   * read first. The merchant who typed it would see it listed and never learn
   * why the old link still goes to the old place.
   */
  const { service } = serviceWith([
    { id: 'r1', from: '/pages/a', to: '/pages/b', bySystem: true },
  ]);

  await assert.rejects(
    () => service.create({ from: '/pages/a', to: '/pages/c' }),
    (error) => error instanceof RedirectRefused && error.code === 'taken',
  );
});

test('removing a rule that is not there is a not-found, not a success', async () => {
  const { service } = serviceWith();
  await assert.rejects(
    () => service.remove('nope'),
    (error) => error instanceof RedirectRefused && error.code === 'not_found',
  );
});

test('a rule the platform wrote can be removed like any other', async () => {
  // Automatic rules are marked, not protected: a merchant who renamed a page
  // back needs to be able to clear the redirect it left behind.
  const { service, store } = serviceWith([
    { id: 'r1', from: '/pages/a', to: '/pages/b', bySystem: true },
  ]);
  await service.remove('r1');
  assert.equal(store.rows.length, 0);
});

// --- who wrote the rule (B58-007) -------------------------------------------

test('a rule the platform writes says so, and a merchant’s does not', async () => {
  /**
   * The redirects screen badges these "Automatic" against "Added by you", and
   * that badge is the answer to the first question a merchant asks about a rule
   * they did not type. A handle rename — source language or translated — is the
   * platform keeping an old address alive on their behalf, so it labels itself;
   * anything typed on the screen or imported from a file is theirs.
   */
  const { service, store } = serviceWith();

  await service.create({ from: '/products/old', to: '/products/new', bySystem: true });
  await service.create({ from: '/pages/old', to: '/pages/new' });

  assert.deepEqual(
    store.rows.map((row) => [row.from, row.bySystem]),
    [
      ['/products/old', true],
      ['/pages/old', false],
    ],
  );
});

test('an imported rule is the merchant’s, however many there are', async () => {
  /**
   * The import is a merchant pasting their own list. Labelling those automatic
   * would tell them the platform invented rules they wrote themselves.
   */
  const { service, store } = serviceWith();

  await service.importCsv('from,to\n/a,/b\n/c,/d\n');

  assert.deepEqual(
    store.rows.map((row) => row.bySystem),
    [false, false],
  );
});
