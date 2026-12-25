/**
 * apps/api · tests/entries-in-themes.e2e.test.mjs
 * What a theme can read of entries, and what it can never read, over a real
 * database: a page at every limit and what it costs, drafts, entries of the
 * future, closed types and the store next door.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { connect, createServer } from 'node:net';
import { after, before, test } from 'node:test';

import { askerOf, merchantOf } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { worktreeDatabase } from './stack.mjs';

const HERE = 'seed-store-us';
const THERE = 'seed-store-in';
const run = Date.now().toString(36);
const skip = !(OWN_API_WANTED && /^(mysql|mariadb):/.test(process.env.DATABASE_URL)) && `needs ${OWN_API_NEEDS}, on MySQL`;
const [HOLDER, TARGET, CLOSED, SECRET, DATED] = ['holder', 'target', 'closed', 'secret', 'dated'].map((name) => `${name}_${run}`);
/** Two of them ask what the store wants of its visitors and which pixels it has: the same two on every page. */
const MOST_QUERIES = 22;

let api;
let ask;
let owner;
let target;
let holder;

const ok = async (method, path, body) => {
  const answer = await owner.admin(method, path, body);
  if (answer.status === 429) {
    await new Promise((resolve) => setTimeout(resolve, answer.errors[0].params.seconds * 1000));
    return ok(method, path, body);
  }
  assert.ok(answer.status < 300, `${method} ${path}: ${answer.text.slice(0, 600)}`);
  return answer.data;
};
const typeOf = (type, fields, settings = {}) =>
  ok('POST', '/content/metaobject-definitions', {
    type, name: type, displayNameKey: 'name',
    fields: [{ key: 'name', name: 'Name', type: 'single_line_text' }, ...fields],
    settings: { hasPages: true, address: type.replaceAll('_', '-'), ...settings },
  });
const entryOf = (type, values, more = {}) =>
  ok('POST', '/content/metaobjects', { definitionId: type.id, values, status: 'published', ...more });

/**
 * The database behind a door that counts: statements, however many connections
 * ask them and whoever else uses the server. MySQL's own protocol, in which a
 * command is a packet numbered 0 whose first byte says what it is.
 */
let asked = 0;
let counter;
async function countingDoor(address) {
  const { hostname, port } = new URL(address);
  counter = createServer((client) => {
    const server = connect(Number(port) || 3306, hostname);
    let held = Buffer.alloc(0);
    client.on('data', (chunk) => {
      held = Buffer.concat([held, chunk]);
      while (held.length >= 5 && held.length >= 4 + held.readUIntLE(0, 3)) {
        if (held[3] === 0 && (held[4] === 0x03 || held[4] === 0x17)) asked += 1;
        held = held.subarray(4 + held.readUIntLE(0, 3));
      }
    });
    client.pipe(server).pipe(client);
    for (const end of [client, server]) end.on('error', () => { client.destroy(); server.destroy(); });
  });
  await new Promise((ready) => counter.listen(0, '127.0.0.1', ready));
  const door = new URL(address);
  door.hostname = '127.0.0.1';
  door.port = String(counter.address().port);
  return door.href;
}

/** The loops come first: every way of reading an entry draws on one allowance of 256 different records. */
const LIMITS = `{% assign looped = 0 %}{% for one in metaobjects['${TARGET}'].values %}{% assign looped = looped | plus: 1 %}{% endfor %}
{% assign paged = 0 %}{% paginate metaobjects['${TARGET}'].values by 250 %}{% for one in metaobjects['${TARGET}'].values %}{% assign paged = paged | plus: 1 %}{% endfor %}{% endpaginate %}
{% assign seen = 0 %}{% assign lists = 'a,b,c,d' | split: ',' %}
{% for key in lists %}{% for one in metaobject[key].value %}{% if one.name.value %}{% assign seen = seen | plus: 1 %}{% endif %}{% endfor %}{% endfor %}
[looped {{ looped }}][paged {{ paged }}][of {{ metaobjects['${TARGET}'].values_count }}][followed {{ seen }}]`;

const READS = `[draft {{ metaobjects['${TARGET}'].a-draft.name }}][future {{ metaobjects['${TARGET}'].a-future.name }}]
[closed {{ metaobjects['${CLOSED}'].a-closed.name }}{% for one in metaobjects['${CLOSED}'].values %}{{ one.name }}{% endfor %}{{ metaobjects['${CLOSED}'].values_count }}]
[there {{ metaobjects['${SECRET}'].a-secret.name }}{% for one in metaobjects['${SECRET}'].values %}{{ one.name }}{% endfor %}]
[references {% for one in metaobject.a.value %}{{ one.name }};{% endfor %}]
[loop {% for one in metaobjects['${TARGET}'].values %}{{ one.name }};{% endfor %}]`;

before(async () => {
  if (skip) return;
  api = await startOwnApi('_tentries', {
    MAIL_TRANSPORT: 'memory',
    // Every request is drawn, so that what is measured is the page.
    DF_PAGE_CACHE_TTL: '0',
    DATABASE_URL: await countingDoor(await worktreeDatabase('_tentries')),
  });
  ask = askerOf(api);
  owner = await merchantOf(ask, { storeId: THERE });
  await ok('PUT', '/storefront/access', { state: 'open' });
  await entryOf(await typeOf(SECRET, []), { name: 'NEXT DOOR' }, { handle: 'a-secret' });
  await ok('POST', '/auth/switch-store', { storeId: HERE });
  await ok('PUT', '/storefront/access', { state: 'open' });
  target = await typeOf(TARGET, []);
  const list = (key) => ({ key, name: key, type: 'list.metaobject_reference', contentTypeId: target.id });
  holder = await typeOf(HOLDER, ['a', 'b', 'c', 'd'].map(list));
  await owner.wear({
    [`templates/metaobject/${HOLDER}.liquid`]: LIMITS,
    [`templates/metaobject/${HOLDER}.reads.liquid`]: READS,
    [`templates/metaobject/${DATED}.liquid`]: '[{{ metaobject.day | metafield_tag }}]',
  });
});
after(async () => {
  await api?.stop();
  counter?.close();
});

test('a theme never sees a draft, an entry of the future, a closed type or another store', { skip }, async () => {
  const shown = await entryOf(target, { name: 'SHOWN' });
  const draft = await entryOf(target, { name: 'DRAFT' }, { status: 'draft', handle: 'a-draft' });
  const future = await entryOf(target, { name: 'FUTURE' }, { handle: 'a-future', publishedAt: '2099-01-01T00:00:00Z' });
  const closed = await typeOf(CLOSED, []);
  await entryOf(closed, { name: 'CLOSED' }, { handle: 'a-closed' });
  const open = await ok('GET', `/content/metaobject-definitions/${closed.id}`).catch(() => closed);
  await ok('PATCH', `/content/metaobject-definitions/${closed.id}`, {
    version: (open.definition ?? open).version, settings: { ...closed.settings, onStorefront: false },
  });
  const page = await entryOf(holder, { name: 'Reads', a: [draft.id, future.id, shown.id] }, { templateSuffix: 'reads' });

  const { status, body } = await ask('acme-us.localhost', `/pages/${HOLDER.replaceAll('_', '-')}/${page.handle}`);
  assert.equal(status, 200);
  assert.doesNotMatch(body, /DRAFT|FUTURE|CLOSED|NEXT DOOR/);
  assert.match(body, /\[draft \]\[future \]/);
  assert.match(body, /\[references SHOWN;\]/);
  assert.match(body, /\[loop SHOWN;\]/);
});

test('a page at every limit is answered in few queries, and no more than the limits', { skip }, async (t) => {
  const ids = [];
  for (let at = 0; at < 300; at += 1) ids.push((await entryOf(target, { name: `Target ${at}` })).id);
  const page = await entryOf(holder, { name: 'Full', a: ids.slice(0, 75), b: ids.slice(75, 150), c: ids.slice(150, 225), d: ids.slice(225) });
  const path = `/pages/${HOLDER.replaceAll('_', '-')}/${page.handle}`;

  // Which store, theme, domain and modules this is costs any page of an idle
  // site some queries of its own, and is remembered after that.
  const idle = asked;
  await ask('acme-us.localhost', path);
  t.diagnostic(`the first request of an idle site: ${asked - idle} queries`);

  const cost = [];
  for (let at = 0; at < 5; at += 1) {
    const from = asked;
    const answer = await ask('acme-us.localhost', `${path}?fresh=${at}`);
    cost.push({ queries: asked - from, ms: Math.round(answer.ms) });
    assert.equal(answer.status, 200);
    assert.equal(/\[looped[^\n]*/.exec(answer.body)?.[0], '[looped 50][paged 100][of 301][followed 256]');
  }
  t.diagnostic(`a page at the limit: ${JSON.stringify(cost)}`);
  assert.ok(Math.min(...cost.map(({ queries }) => queries)) > 0, 'nothing was counted');
  assert.ok(Math.max(...cost.map(({ queries }) => queries)) <= MOST_QUERIES, JSON.stringify(cost));
});

test('the theme editor opens a template for entries and shows it on a page that uses it', { skip }, async () => {
  const shownOn = async (template) => {
    const opened = await ok('GET', `/storefront/editor?template=${template}`);
    return { editable: opened.editable, sections: opened.sections.length, needs: opened.preview.needs, path: opened.preview.url && new URL(opened.preview.url).pathname };
  };
  const general = await shownOn('templates/metaobject.json');
  assert.equal(general.editable, true);
  assert.ok(general.sections > 0);
  // The holder has a template of its own, so the general one is shown on another type.
  assert.match(general.path, /^\/pages\/[^/]+\/[^/]+$/);
  assert.ok(!general.path.startsWith(`/pages/${HOLDER.replaceAll('_', '-')}/`), general.path);
  assert.match((await shownOn('templates/metaobject-list.json')).path, /^\/pages\/[^/]+$/);
  assert.match((await shownOn(`templates/metaobject/${HOLDER}.liquid`)).path, new RegExp(`^/pages/${HOLDER.replaceAll('_', '-')}/`));

  const recipe = await shownOn('templates/metaobject/recipe.json');
  assert.deepEqual([recipe.editable, recipe.sections > 0, recipe.path, recipe.needs], [true, true, null, 'entry']);
});

test('a filter that writes a date writes it in the language of the page', { skip }, async () => {
  await ok('PATCH', '/auth/store-profile', { locales: ['en-US', 'fr-FR'] });
  const dated = await typeOf(DATED, [{ key: 'day', name: 'Day', type: 'date' }]);
  const { handle } = await entryOf(dated, { name: 'One', day: '2026-12-31' });
  const day = async (language) =>
    /\[(<time.*?)\]/.exec((await ask('acme-us.localhost', `${language}/pages/${DATED.replaceAll('_', '-')}/${handle}`)).body)?.[1];
  assert.equal(await day(''), '<time datetime="2026-12-31" class="metafield-date">December 31, 2026</time>');
  assert.equal(await day('/fr-fr'), '<time datetime="2026-12-31" class="metafield-date">31 décembre 2026</time>');
});
