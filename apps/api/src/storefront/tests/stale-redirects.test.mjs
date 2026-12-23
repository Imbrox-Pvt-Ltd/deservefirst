/**
 * Storefront · tests/stale-redirects.test.mjs
 * Which redirects lead nowhere, and — more importantly — which are left alone.
 *
 * **B41-003 / B40-006.** This gap was filed twice and framed wrongly both
 * times, including by me. It asked for write-time validation of redirect
 * targets; Batch 41 measured that and found it structurally incapable of
 * catching the case that prompted it, because a redirect is written on a rename
 * and its target therefore resolves at the moment it is created. The demo's
 * `/products/paper-notebook → /products/paper-notebook-a5` broke later, when
 * the target was drafted.
 *
 * Batch 41 then declined to build the detection on the grounds that there was
 * no merchant surface to report on. **That was wrong** — the redirects screen
 * has existed since the module was written. The report lives there now.
 *
 * The tests that matter are the ones about NOT reporting. A check that flags
 * `/search`, `/cart` or a theme-served path teaches a merchant to ignore the
 * whole column, at which point the real finding is invisible again — which is
 * the failure this whole line of work keeps circling.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { redirectTargetOf } from '../../../dist/storefront/domain/index.js';
import { RedirectService } from '../../../dist/storefront/application/redirect-service.js';

test('a target naming a record says which record', () => {
  assert.deepEqual(redirectTargetOf('/products/paper-notebook-a5'), {
    kind: 'product',
    handle: 'paper-notebook-a5',
  });
  assert.deepEqual(redirectTargetOf('/collections/linen'), { kind: 'collection', handle: 'linen' });
  assert.deepEqual(redirectTargetOf('/pages/about'), { kind: 'page', handle: 'about' });
  assert.deepEqual(redirectTargetOf('/blogs/news'), { kind: 'blog', handle: 'news' });
  assert.deepEqual(redirectTargetOf('/blogs/news/caring-for-linen'), {
    kind: 'article',
    blogHandle: 'news',
    handle: 'caring-for-linen',
  });
});

test('a query string is not part of what a target resolves to', () => {
  /** `?variant=` on a product link is normal and says nothing about the product. */
  assert.deepEqual(redirectTargetOf('/products/linen-shirt?variant=7'), {
    kind: 'product',
    handle: 'linen-shirt',
  });
});

test('paths that always answer are not checked', () => {
  /**
   * The home page, search, the cart, and what the platform answers itself.
   * None of these name a record, so "I cannot find it" would mean "I did not
   * look", and reporting that as a broken link is how a column becomes noise.
   */
  for (const path of ['/', '/search?q=linen', '/cart', '/account', '/sitemap.xml']) {
    assert.equal(redirectTargetOf(path).kind, 'unverifiable', path);
  }
});

test('a path no page can answer is a broken target', () => {
  /**
   * `/tools` used to be "not checked", in case a theme served it. Fetched, it
   * is a 404: a theme template has no address of its own here.
   */
  for (const path of ['/tools', '/tools/ruler']) {
    assert.equal(redirectTargetOf(path).kind, 'nowhere', path);
  }
});

test('a target on another site is named as unverifiable, not as broken', () => {
  /**
   * `assertRedirectValid` refuses these at creation, so one in the table
   * predates that rule. It still is not this platform's to declare broken.
   */
  assert.equal(redirectTargetOf('https://example.com/x').kind, 'unverifiable');
  assert.equal(redirectTargetOf('//example.com/x').kind, 'unverifiable');
});

test('a policy is unverifiable rather than a missing page', () => {
  /**
   * A policy renders through the page template but is not a page record, so
   * the page lookup would answer null and the report would call a working link
   * broken.
   */
  assert.equal(redirectTargetOf('/policies/refund-policy').kind, 'unverifiable');
});

/** A repository holding the rules, and a store holding nothing. */
const repository = (rules) => ({ list: async () => rules });

const emptyStore = {
  productByHandle: async () => null,
  collectionByHandle: async () => null,
  pageByHandle: async () => null,
  blogByHandle: async () => null,
  articleByHandle: async () => null,
};

test('the report names the rule, the target and the reason', async () => {
  const service = new RedirectService(
    repository([{ id: 'r1', from: '/products/paper-notebook', to: '/products/paper-notebook-a5' }]),
    undefined,
    emptyStore,
  );

  const [finding, ...rest] = await service.stale();

  assert.equal(rest.length, 0);
  assert.equal(finding.from, '/products/paper-notebook');
  assert.equal(finding.to, '/products/paper-notebook-a5');
  /**
   * A KEY, not a sentence (**B74-002**).
   *
   * This assertion used to read `/No published product/`, and it passing was
   * the problem: it pinned an English string travelling from the API to a
   * screen that had no way to translate it, so a French merchant read the
   * column in English. What the report owes the screen is the reason; the words
   * are the catalogue's business.
   */
  assert.equal(finding.reason, 'redirect.stale.productMissing');
});

test('a rule whose target resolves is not reported', async () => {
  const service = new RedirectService(
    repository([{ id: 'r1', from: '/products/old-shirt', to: '/products/linen-shirt' }]),
    undefined,
    { ...emptyStore, productByHandle: async () => ({ id: 'prd_1' }) },
  );

  assert.deepEqual(await service.stale(), []);
});

test('a service with no way to look anything up reports nothing', async () => {
  /**
   * Deliberately NOT the B42-002 shape. That rule is about a WRITER reporting a
   * save it did not make; this is a reader, and "no lookup, no finding" is a
   * true answer rather than a claim about something that did not happen.
   */
  const service = new RedirectService(
    repository([{ id: 'r1', from: '/a', to: '/products/gone' }]),
  );

  assert.deepEqual(await service.stale(), []);
});

// --- the redirect map (B17-009, Stream B) ------------------------------------

/** A repository that accepts writes and remembers which sources are taken. */
function writable(existing = []) {
  const rows = [...existing];
  return {
    rows,
    list: async () => rows,
    findByPath: async (path) => rows.find((row) => row.from === path) ?? null,
    findById: async (id) => rows.find((row) => row.id === id) ?? null,
    create: async (from, to) => {
      const row = { id: `r${rows.length + 1}`, from, to };
      rows.push(row);
      return row;
    },
    update: async (id, from, to) =>
      Object.assign(rows.find((row) => row.id === id), { from, to }),
  };
}

test('a redirect map imports rule by rule, and every refusal keeps its reason', async () => {
  /**
   * The other half of a migration's URLs. The catalog import writes a 301 per
   * product; a moved store also has collection pages, blog posts and years of
   * campaign links that no product row can carry.
   *
   * The refusals are not new rules invented for the import — they are the ones
   * `create` already makes, so a rule refused here would have been refused if
   * the merchant had typed it, and for the same stated reason.
   */
  const table = writable([{ id: 'r0', from: '/taken', to: '/a' }]);
  const service = new RedirectService(table);

  const report = await service.importCsv(
    [
      'from,to',
      '/old-summer-sale,/collections/sale',
      '/taken,/b',
      '/,/collections/all',
      '/loop,/loop',
      '/offsite,https://example.com/x',
    ].join('\n'),
  );

  assert.equal(report.created, 1);
  assert.equal(report.updated, 1);
  assert.equal(report.refused, 3);

  // Keys, in both languages by the time a merchant sees them (**B74-002**).
  // A source already here takes the file's target: a map is corrected and
  // imported again, and the reference product updates it too.
  assert.equal(report.rows[1].status, 'updated');
  assert.equal(table.rows[0].to, '/b');
  assert.equal(report.rows[2].reason, 'redirect.rule.homePage');
  assert.equal(report.rows[3].reason, 'redirect.rule.selfLoop');
  assert.equal(report.rows[4].reason, 'redirect.rule.targetOffSite');
});

test('a file that names no path to redirect is refused as a file', async () => {
  /**
   * Same reason the catalog import checks its headers first: the commonest
   * failed import is the wrong file, and two thousand rows of "the path must
   * start with /" never say so.
   */
  const service = new RedirectService(writable());

  await assert.rejects(
    () => service.importCsv('email,signed up at\nsomebody@example.com,2026-01-01'),
    (error) => /names a path to redirect/.test(error.message),
  );
});
