/**
 * Content · tests/blog-fan-out.test.mjs
 * What a blog rename does to every address underneath it (**B62-004**).
 *
 * A blog's handle is not only its own address — it is the FIRST SEGMENT of
 * every post URL in it. `/fr-ca/blogs/ancien` → `/fr-ca/blogs/nouveau` is
 * therefore not one address moving, it is `1 + N`: the index, plus every live
 * post at the address that post answers at in that language.
 *
 * **The fan-out decision, which this file pins.**
 *
 *   1. **What is written.** One rule for the index and one per LIVE post,
 *      using each post's address in this language — its translated handle when
 *      it has a published one, its source handle otherwise. Draft and
 *      scheduled posts are skipped: they have never been served, so no link to
 *      them can exist, and a redirect from a URL nobody could have held is a
 *      row a merchant reads past forever.
 *   2. **What happens when a rule is refused.** `RedirectService.create`
 *      refuses a source that already redirects — deliberately, so a rule the
 *      merchant fixed by hand is never repointed. The fan-out **continues and
 *      counts**. Stopping would leave the first half of a catalogue redirected
 *      and the rest broken; swallowing would be a half-success nobody is told
 *      about, which is what the brief forbids. The answer carries
 *      `addressFanOut: { written, skipped }` and the panel says it in the
 *      merchant's own language.
 *   3. **The four combinations** — blog translated, post translated, both,
 *      neither — are the ROUTER's half and are pinned in
 *      `storefront/tests/translated-article.test.mjs`.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { BlogService } from '../../../../dist/modules/content/application/index.js';

/** Everybody who writes says whether they may publish. */
const PUBLISHER = { userId: null, canPublish: true };

const BLOG = { id: 'blg_1', title: 'News', handle: 'news', commentPolicy: 'moderated', version: 1 };

const store = (rows) => ({
  list: async () => ({ nodes: Object.values(rows), pageInfo: {} }),
  findById: async (id) => rows[id] ?? null,
  insert: async (entity) => entity,
  update: async (entity) => entity,
  takenHandles: async () => new Set(),
});

function translationPort(initial = {}) {
  const rows = { ...initial };
  return {
    rows,
    forOwner: async (_ownerId, locale) => ({ ...(rows[locale] ?? {}) }),
    save: async (_ownerId, locale, field, value) => {
      rows[locale] = { ...(rows[locale] ?? {}), [field]: { value, outdated: false } };
    },
    clear: async (_ownerId, locale, field) => {
      const held = { ...(rows[locale] ?? {}) };
      delete held[field];
      rows[locale] = held;
    },
    markOutdated: async () => {},
  };
}

/**
 * A blog already translated to `ancien`, so a save is a MOVE rather than a
 * first translation — which is the only case that fans out.
 */
const translated = (handle = 'ancien') =>
  translationPort({ 'fr-CA': { handle: { value: handle, outdated: false } } });

const blogWith = ({
  port = translated(),
  addresses = ['prendre-soin-du-lin', 'choosing-wool'],
  recordRedirect,
  locales = ['en-US', 'fr-CA'],
} = {}) =>
  new BlogService(
    store({ [BLOG.id]: BLOG }),
    port,
    async () => locales,
    recordRedirect,
    addresses === null ? undefined : async () => addresses,
  );

const recorder = (refuse = () => false) => {
  const seen = [];
  return {
    seen,
    record: async (from, to) => {
      if (refuse(from)) throw new Error(`a rule already exists for ${from}`);
      seen.push({ from, to });
    },
  };
};

test('a rename moves the index AND every live post underneath it', async () => {
  /**
   * The whole point of this batch. Without the fan-out a merchant renaming one
   * blog silently breaks every link anyone ever shared to anything in it — the
   * index would redirect and the posts would 404.
   */
  const rules = recorder();
  const answer = await blogWith({ recordRedirect: rules.record }).saveTranslations(
    'blg_1',
    'fr-CA',
    { handle: 'nouveau' },
    PUBLISHER,
  );

  assert.deepEqual(rules.seen, [
    { from: '/fr-ca/blogs/ancien', to: '/fr-ca/blogs/nouveau' },
    {
      from: '/fr-ca/blogs/ancien/prendre-soin-du-lin',
      to: '/fr-ca/blogs/nouveau/prendre-soin-du-lin',
    },
    { from: '/fr-ca/blogs/ancien/choosing-wool', to: '/fr-ca/blogs/nouveau/choosing-wool' },
  ]);
  assert.deepEqual(answer.addressFanOut, { written: 3, skipped: [] });
});

test('the post segment is each post’s address IN THIS LANGUAGE', async () => {
  /**
   * A post with a published French handle lives at that handle; one without
   * lives at its source handle under the prefix. The reader supplies exactly
   * what the router serves, so a rule can never point at a URL that 404s.
   */
  const rules = recorder();
  await blogWith({
    addresses: ['prendre-soin-du-lin', 'cotton-basics'],
    recordRedirect: rules.record,
  }).saveTranslations('blg_1', 'fr-CA', { handle: 'nouveau' }, PUBLISHER);

  assert.deepEqual(
    rules.seen.slice(1).map((rule) => rule.from),
    ['/fr-ca/blogs/ancien/prendre-soin-du-lin', '/fr-ca/blogs/ancien/cotton-basics'],
  );
});

test('a refused rule does not stop the fan-out, and is reported', async () => {
  /**
   * The merchant already wrote their own rule for one of these addresses.
   * Theirs wins — `create` refuses rather than repointing it — and the other
   * two hundred posts still get theirs. Reported rather than swallowed: a
   * half-success nobody is told about is the failure mode this batch's brief
   * names.
   */
  const rules = recorder((from) => from === '/fr-ca/blogs/ancien/choosing-wool');
  const answer = await blogWith({ recordRedirect: rules.record }).saveTranslations(
    'blg_1',
    'fr-CA',
    { handle: 'nouveau' },
    PUBLISHER,
  );

  assert.equal(rules.seen.length, 2, 'the other two rules were still written');
  assert.deepEqual(answer.addressFanOut, {
    written: 2,
    skipped: ['/fr-ca/blogs/ancien/choosing-wool'],
  });
});

test('a refusal on the INDEX still moves the posts', async () => {
  const rules = recorder((from) => from === '/fr-ca/blogs/ancien');
  const answer = await blogWith({ recordRedirect: rules.record }).saveTranslations(
    'blg_1',
    'fr-CA',
    { handle: 'nouveau' },
    PUBLISHER,
  );

  assert.deepEqual(
    rules.seen.map((rule) => rule.from),
    ['/fr-ca/blogs/ancien/prendre-soin-du-lin', '/fr-ca/blogs/ancien/choosing-wool'],
  );
  assert.deepEqual(answer.addressFanOut.skipped, ['/fr-ca/blogs/ancien']);
});

test('the translation is saved whatever the fan-out did', async () => {
  /**
   * The rename is the merchant's instruction; the redirects are the platform
   * keeping their old links alive. Refusing the save because a rule collided
   * would mean a merchant cannot fix a typo until they clean up a redirect
   * they may not remember making.
   */
  const port = translated();
  const rules = recorder(() => true);
  const answer = await blogWith({ port, recordRedirect: rules.record }).saveTranslations(
    'blg_1',
    'fr-CA',
    { handle: 'nouveau' },
    PUBLISHER,
  );

  assert.equal(port.rows['fr-CA'].handle.value, 'nouveau');
  assert.equal(answer.addressFanOut.written, 0);
  assert.equal(answer.addressFanOut.skipped.length, 3, 'and every one of them is named');
});

test('a FIRST translation fans out nothing', async () => {
  /**
   * There is no old address to keep alive: the source handle keeps resolving
   * under the prefix by the router's own rule, for the blog and for every post
   * underneath it.
   */
  const rules = recorder();
  const answer = await blogWith({
    port: translationPort(),
    recordRedirect: rules.record,
  }).saveTranslations('blg_1', 'fr-CA', { handle: 'nouveau' }, PUBLISHER);

  assert.deepEqual(rules.seen, []);
  assert.equal(answer.addressFanOut, undefined, 'and nothing is reported, because nothing moved');
});

test('clearing a translated handle fans out nothing either', async () => {
  const rules = recorder();
  const answer = await blogWith({ recordRedirect: rules.record }).saveTranslations(
    'blg_1',
    'fr-CA',
    { handle: '   ' },
    PUBLISHER,
  );

  assert.deepEqual(rules.seen, []);
  assert.equal(answer.addressFanOut, undefined);
});

test('translating only the TITLE fans out nothing', async () => {
  /**
   * The common case, and the one it would be most annoying to get wrong: a
   * merchant fixing the heading of their blog must not rewrite two hundred
   * redirect rules.
   */
  const rules = recorder();
  const answer = await blogWith({ recordRedirect: rules.record }).saveTranslations(
    'blg_1',
    'fr-CA',
    { title: 'Le Journal' },
    PUBLISHER,
  );

  assert.deepEqual(rules.seen, []);
  assert.equal(answer.addressFanOut, undefined);
});

test('a blog with no live posts moves only its index', async () => {
  const rules = recorder();
  const answer = await blogWith({ addresses: [], recordRedirect: rules.record }).saveTranslations(
    'blg_1',
    'fr-CA',
    { handle: 'nouveau' },
    PUBLISHER,
  );

  assert.deepEqual(rules.seen, [{ from: '/fr-ca/blogs/ancien', to: '/fr-ca/blogs/nouveau' }]);
  assert.equal(answer.addressFanOut.written, 1);
});

test('a service with no post reader still moves the index', async () => {
  /**
   * Optional like every other port on this service. Absent means the blog's
   * own address is kept alive and the posts are not — honest for a
   * construction that cannot see them, and never silently wrong, because the
   * count says one.
   */
  const rules = recorder();
  const answer = await blogWith({ addresses: null, recordRedirect: rules.record }).saveTranslations(
    'blg_1',
    'fr-CA',
    { handle: 'nouveau' },
    PUBLISHER,
  );

  assert.deepEqual(rules.seen, [{ from: '/fr-ca/blogs/ancien', to: '/fr-ca/blogs/nouveau' }]);
  assert.equal(answer.addressFanOut.written, 1);
});

test('the prefix is the one lowercase spelling the storefront serves', async () => {
  const rules = recorder();
  await blogWith({ recordRedirect: rules.record }).saveTranslations('blg_1', 'fr-CA', {
    handle: 'nouveau',
  }, PUBLISHER);

  assert.ok(
    rules.seen.every((rule) => rule.from.startsWith('/fr-ca/') && rule.to.startsWith('/fr-ca/')),
    JSON.stringify(rules.seen),
  );
});

test('a store with no redirect writer still saves the rename', async () => {
  const port = translated();
  const answer = await blogWith({ port, recordRedirect: undefined }).saveTranslations(
    'blg_1',
    'fr-CA',
    { handle: 'nouveau' },
    PUBLISHER,
  );

  assert.equal(port.rows['fr-CA'].handle.value, 'nouveau');
  assert.equal(answer.addressFanOut, undefined);
});
