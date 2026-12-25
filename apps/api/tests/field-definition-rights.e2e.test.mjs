/**
 * apps/api · tests/field-definition-rights.e2e.test.mjs
 * Somebody who defines fields and may not publish changes nothing that readers
 * have of one, whatever way they take.
 *
 * One table names every route that writes and touches a definition, as the
 * server itself registers them, and says what it does to a field that published
 * content fills. A route that is not in it fails the first test. Over HTTP, by
 * a real account, in the page a visitor is served.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

import { askerOf, before as first, merchantOf } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { people } from './people.mjs';
import { ROOT } from './stack.mjs';

const US = 'seed-store-us';
const HOST = 'acme-us.localhost';
const run = Date.now().toString(36);
const skip = !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`;
const LATER = new Date(Date.now() + 7 * 86_400_000).toISOString();
const RECORD = join(tmpdir(), `df-field-routes-${process.pid}.json`);

const TYPES = 'a content type’s: `entry-live-rights.e2e` has these';
const VIEW = 'how one person looks at the list of types; it holds words and filters, and no definition';

/**
 * `tries`: each way to use the route on a field that published content fills,
 * by what is done to the field first. Every one is refused, and the page is as
 * it was. `safe`: why the route cannot. `own`: the test here that has it.
 */
const ROUTES = {
  'PATCH /content/field-definitions/:id': {
    tries: ({ version }) => ({
      hide: { body: { version, onStorefront: false } },
      'other choices': { body: { version, rules: { choices: ['Seen', 'Other'] } } },
      'no choices': { body: { version, rules: {} } },
    }),
  },
  'DELETE /content/field-definitions/:id': { tries: () => ({ delete: {} }) },
  'POST /content/field-definitions': { own: 'put back' },
  'DELETE /content/hidden-fields/:owner/:id': { own: 'put back' },
  'PUT /content/custom-fields/:owner/order': { safe: 'the order of the form; themes read a field by its name' },
  'PATCH /catalog/products/:id/metafields': { safe: 'what one product holds; it reads definitions and writes none' },
  'PATCH /content/shop-fields': { safe: 'what the shop itself holds; it reads definitions and writes none' },
  'POST /content/metaobject-definitions': { safe: TYPES },
  'PATCH /content/metaobject-definitions/:id': { safe: TYPES },
  'DELETE /content/metaobject-definitions/:id': { safe: TYPES },
  'DELETE /content/metaobject-definitions/:id/hidden-fields/:key': { safe: TYPES },
  'PATCH /content/metaobject-definitions/:id/seo': { safe: TYPES },
  'PATCH /content/metaobject-definitions/:id/translations': { safe: TYPES },
  'POST /content/metaobject-definitions/:id/imports': { safe: TYPES },
  'POST /content/views/metaobject-definitions': { safe: VIEW },
  'POST /content/views/metaobject-definitions/:viewId/duplicate': { safe: VIEW },
  'PATCH /content/views/metaobject-definitions/:viewId': { safe: VIEW },
  'DELETE /content/views/metaobject-definitions/:viewId': { safe: VIEW },
};

let api;
let ask;
let owner;
let shaper;
let routes;
let made = 0;

const ok = async (answer) => {
  const given = await answer;
  assert.ok(given.status < 300, JSON.stringify(given));
  return given.data;
};

const blogOf = async () => ok(owner('POST', '/content/blogs', { title: `Fields ${run} ${++made}` }));

/** How each kind of record is made, shown and visited. A blog is always on the site. */
const KINDS = {
  page: {
    make: async (state, fields) => {
      const { id, version } = await ok(owner('POST', '/content/pages', { title: `Fields ${run} ${++made}`, body: '<p>Words</p>' }));
      const filled = await ok(owner('PATCH', `/content/pages/${id}`, { version, fields }));
      if (state === 'live') await ok(owner('POST', `/content/pages/${id}/status`, { status: 'published', version: filled.version }));
      if (state === 'scheduled') await ok(owner('POST', `/content/pages/${id}/schedule`, { scheduledAt: LATER, version: filled.version }));
      return `/pages/${filled.handle}`;
    },
  },
  article: {
    make: async (state, fields) => {
      const blog = await blogOf();
      const post = await ok(owner('POST', '/content/blog_posts', {
        blogId: blog.id, title: `Fields ${run} ${++made}`, body: '<p>Words</p>', fields,
        status: state === 'draft' ? 'draft' : 'published', ...(state === 'scheduled' ? { publishedAt: LATER } : {}),
      }));
      return `/blogs/${blog.handle}/${post.handle}`;
    },
  },
  blog: {
    make: async (_state, fields) => {
      const { id, version, handle } = await blogOf();
      await ok(owner('PATCH', `/content/blogs/${id}`, { version, fields }));
      return `/blogs/${handle}`;
    },
  },
};

const FIELD = { name: 'Mood', namespace: `r_${run}`, type: 'single_line_text' };
const RULES = { choices: ['Seen', 'Unseen'] };

/** A field, and one record that holds `Seen` in it. */
async function world(kind, state) {
  const key = `k${++made}`;
  const sent = { ...FIELD, owner: kind, key, rules: RULES };
  const field = await ok(owner('POST', '/content/field-definitions', sent));
  const path = await KINDS[kind].make(state, { [`${FIELD.namespace}.${key}`]: 'Seen' });
  const visit = async () => {
    const { status, body } = await ask(HOST, path);
    return status === 200 ? new RegExp(`<i id="own">[^<]*\\[${key}=([^\\]]*)\\]`).exec(body)?.[1] ?? '' : status;
  };
  const now = () => ok(owner('GET', `/content/field-definitions/${field.id}`));
  const hidden = async (call = owner) => (await ok(call('GET', `/content/hidden-fields/${kind}`))).find(({ id }) => id === field.id);
  return { kind, sent, field, visit, now, hidden };
}

before(async () => {
  if (skip) return;
  api = await startOwnApi('_fieldrights', {
    MAIL_TRANSPORT: 'memory',
    NODE_OPTIONS: `--require ${JSON.stringify(join(ROOT, 'apps/api/tests/recorded-routes.cjs'))}`,
    DF_TEST_ROUTES: RECORD,
  });
  routes = JSON.parse(readFileSync(RECORD, 'utf8'));
  ask = askerOf(api);
  const here = await merchantOf(ask, { storeId: US });
  const show = (record) => first(`<i id="own">{% for f in ${record}.metafields.r_${run} %}[{{ f[0] }}={{ f[1].value }}]{% endfor %}</i>`);
  await here.wear({
    'sections/main-page.liquid': show('page'), 'sections/main-article.liquid': show('article'), 'sections/main-blog.liquid': show('blog'),
  });
  const crowd = people(api.url, run);
  owner = await crowd.signIn('dev@acme.test');
  await owner('POST', '/auth/switch-store', { storeId: US });
  await ok(owner('PUT', '/storefront/access', { state: 'open' }));
  const role = await ok(owner('POST', '/auth/organization/roles', {
    name: `Shapes ${run}`, permissions: ['store.read', 'content.read', 'content.manage', 'content.definitions.manage'],
  }));
  shaper = await crowd.hire(owner, 'shaper', role.id, 'everywhere');
  await shaper('POST', '/auth/switch-store', { storeId: US });
});
after(async () => {
  rmSync(RECORD, { force: true });
  await api?.stop();
});

test('every route that writes and touches a definition says what it does to one that published content fills', { skip }, () => {
  const writes = routes
    .filter(({ method, url }) => !['GET', 'HEAD', 'OPTIONS'].includes(method) && /field|definition/i.test(url))
    .map(({ method, url }) => `${method} ${url.replace(/^\/[\d-]+/, '')}`);
  assert.deepEqual([...new Set(writes)].sort(), Object.keys(ROUTES).sort(), 'Decide what a new route does to a field readers see, and say it in ROUTES.');
});

describe('without the right to publish', { concurrency: 1, skip }, () => {
  for (const [kind, state] of [['page', 'live'], ['page', 'scheduled'], ['article', 'live'], ['article', 'scheduled'], ['blog', 'live']]) {
    const reason = state === 'live' ? 'content.live.always' : 'content.live.scheduled';
    const refused = async (what, answer) => {
      const { status, reason: said } = await answer;
      assert.deepEqual([status, said], [403, reason], what);
    };

    test(`a field that a ${state} ${kind} fills stays as readers have it`, async () => {
      const held = await world(kind, state);
      const { field, visit, now } = held;
      const seen = state === 'live' ? 'Seen' : 404;
      assert.equal(await visit(), seen);
      assert.equal((await ok(shaper('GET', `/content/field-reach/${kind}`))).find(({ id }) => id === field.id).reach, state);

      for (const [route, { tries }] of Object.entries(ROUTES)) {
        const [method, pattern] = route.split(' ');
        for (const [what, { body }] of Object.entries(tries?.(field) ?? {})) {
          await refused(`${route}, ${what}`, shaper(method, pattern.replace(':id', field.id), body));
        }
      }
      assert.deepEqual(await now(), field);
      assert.equal(await visit(), seen);

      // What readers do not get of it stays theirs to change.
      const free = await ok(shaper('PATCH', `/content/field-definitions/${field.id}`, {
        version: field.version, name: 'Tone', description: 'For us', pinned: false, rules: { choices: ['Unseen', 'Seen'], maxLength: 20 },
      }));
      assert.equal(free.name, 'Tone');
      assert.equal(await visit(), seen);
      // A field nobody has filled is an addition, and may go again.
      const extra = await ok(shaper('POST', '/content/field-definitions', { ...held.sent, key: `x${made}` }));
      await ok(shaper('PATCH', `/content/field-definitions/${extra.id}`, { version: 1, onStorefront: false }));
      await ok(shaper('DELETE', `/content/field-definitions/${extra.id}`));

      // Hidden by somebody who may publish, it is not theirs to show either.
      await ok(owner('PATCH', `/content/field-definitions/${field.id}`, { version: free.version, onStorefront: false }));
      assert.equal(await visit(), state === 'live' ? '' : 404);
      await refused('show', shaper('PATCH', `/content/field-definitions/${field.id}`, { version: free.version + 1, onStorefront: true }));
      assert.equal(await visit(), state === 'live' ? '' : 404);
    });

    test(`one that a ${state} ${kind} still fills is not put back, nor erased for good`, async () => {
      const { field, sent, visit, hidden } = await world(kind, state);
      await ok(owner('DELETE', `/content/field-definitions/${field.id}`));
      const gone = state === 'live' ? '' : 404;
      const before = await hidden(shaper);
      assert.deepEqual([before.records, before.published, before.reach], [1, 1, state]);

      await refused('put back', shaper('POST', '/content/field-definitions', sent));
      await refused('erase', shaper('DELETE', `/content/hidden-fields/${kind}/${field.id}?records=1`));
      assert.deepEqual(await hidden(), before);
      assert.equal(await visit(), gone);

      // Put back for staff alone it shows nobody anything. Opening it does.
      const back = await ok(shaper('POST', '/content/field-definitions', { ...sent, onStorefront: false }));
      assert.equal(back.id, field.id);
      await refused('put back, then shown', shaper('PATCH', `/content/field-definitions/${field.id}`, { version: back.version, onStorefront: true }));
      await ok(owner('PATCH', `/content/field-definitions/${field.id}`, { version: back.version, onStorefront: true }));
      assert.equal(await visit(), state === 'live' ? 'Seen' : 404);

      await ok(owner('DELETE', `/content/field-definitions/${field.id}`));
      assert.equal((await owner('DELETE', `/content/hidden-fields/${kind}/${field.id}?records=2`)).reason, 'customField.error.held');
      await ok(owner('DELETE', `/content/hidden-fields/${kind}/${field.id}?records=1`));
      assert.equal(await hidden(), undefined);
      const [last] = await ok(shaper('GET', `/content/field-erasures/${kind}`));
      assert.deepEqual([last.name, last.records], ['Mood', 1]);
      assert.ok(last.by && !last.by.includes('@'), `by ${last.by}`);
      assert.ok(Math.abs(Date.now() - Date.parse(last.at)) < 120_000, last.at);
      // Another kind of record has a history of its own.
      const other = kind === 'page' ? 'blog' : 'page';
      assert.ok((await ok(owner('GET', `/content/field-erasures/${other}`))).every(({ id }) => id !== last.id));
    });
  }

  for (const kind of ['page', 'article']) {
    test(`a field that only a draft ${kind} fills is theirs, to the end`, async () => {
      const { field, sent, hidden } = await world(kind, 'draft');
      const path = `/content/field-definitions/${field.id}`;
      await ok(shaper('PATCH', path, { version: 1, onStorefront: false }));
      await ok(shaper('PATCH', path, { version: 2, onStorefront: true, rules: {} }));
      await ok(shaper('DELETE', path));
      assert.equal((await hidden()).published, 0);
      assert.equal((await ok(shaper('POST', '/content/field-definitions', sent))).id, field.id);
      await ok(shaper('DELETE', path));
      await ok(shaper('DELETE', `/content/hidden-fields/${kind}/${field.id}?records=1`));
      assert.equal((await ok(owner('GET', `/content/field-erasures/${kind}`)))[0].by, 'shaper Builder');
    });
  }

  test('what a field is and is called by never changes, for anybody', async () => {
    const { field } = await world('page', 'draft');
    for (const more of [{ key: 'other' }, { namespace: 'other' }, { type: 'integer' }, { owner: 'blog' }, { contentTypeId: 'x' }]) {
      const answer = await owner('PATCH', `/content/field-definitions/${field.id}`, { version: 1, ...more });
      assert.deepEqual([answer.status, answer.reason], [422, 'content.field.unknown'], JSON.stringify(more));
    }
  });
});
