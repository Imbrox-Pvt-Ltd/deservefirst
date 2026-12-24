/**
 * apps/api · tests/content-fields.e2e.test.mjs
 * A store's own fields, from the definition to the page a visitor reads.
 *
 * Over HTTP on a real database, because the parts that matter most are between
 * the layers: the version two people compete for, what a restore writes, and a
 * page that must forget an entry the moment it is taken down.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { askerOf, before, merchantOf } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, PREPARING_MS, startOwnApi } from './own-api.mjs';

const HOST = 'acme-us.localhost';
const HERE = 'seed-store-us';
const THERE = 'seed-store-in';
const run = Date.now().toString(36);

const SHOW = `<i id="own">{% assign f = article.metafields.f_${run} %}[{{ f.minutes.value | plus: 1 }}][{{ f.secret.value }}]
[{{ f.author.value.name.value }}][{{ f.author.value.system.handle }}][{% for p in f.people.value %}{{ p.name.value }};{% endfor %}{{ f.people.value.count }}]</i>`;

test('a field is defined, filled, versioned, shown and withdrawn', { skip: !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`, timeout: PREPARING_MS + 300_000 }, async (t) => {
  const api = await startOwnApi('fields', { MAIL_TRANSPORT: 'memory' });
  t.after(() => api.stop());
  const ask = askerOf(api);
  const here = await merchantOf(ask, { storeId: HERE });
  const there = await merchantOf(ask, { storeId: THERE });
  const okAs = ({ admin }) => async (...call) => {
    const answer = await admin(...call);
    assert.ok(answer.status < 300, `${call[0]} ${call[1]}: ${answer.text.slice(0, 400)}`);
    return answer.data;
  };
  const ok = okAs(here);

  const contentType = (say) =>
    say('POST', '/content/metaobject-definitions', {
      type: `person_${run}`, name: 'Person', displayNameKey: 'name',
      fields: [{ key: 'name', name: 'Name', type: 'single_line_text', required: true, description: null }],
    });
  const person = await contentType(ok);
  const entry = async (say, definitionId, name) => {
    const made = await say('POST', '/content/metaobjects', { definitionId, values: { name } });
    return say('PATCH', `/content/metaobjects/${made.id}`, { version: made.version, status: 'published' });
  };
  const ann = await entry(ok, person.id, 'Ann');
  const bob = await entry(ok, person.id, 'Bob');
  const foreign = await entry(okAs(there), (await contentType(okAs(there))).id, 'Foreigner');

  const define = (key, type, more = {}) =>
    ok('POST', '/content/field-definitions', { owner: 'article', namespace: `f_${run}`, key, name: key, type, onStorefront: true, ...more });
  const minutes = await define('minutes', 'integer');
  await define('secret', 'single_line_text', { onStorefront: false });
  await define('author', 'metaobject_reference', { contentTypeId: person.id });
  const people = await define('people', 'list.metaobject_reference', { contentTypeId: person.id });
  const f = (values) => Object.fromEntries(Object.entries(values).map(([key, value]) => [`f_${run}.${key}`, value]));

  const blog = await ok('POST', '/content/blogs', { title: `Fields ${run}` });
  const made = await ok('POST', '/content/blog_posts', {
    blogId: blog.id, title: `Fields ${run}`, body: '<p>Words</p>', status: 'published',
    fields: f({ minutes: 4, secret: 'costprice', author: ann.id, people: [bob.id, ann.id] }),
  });
  const path = `/content/blog_posts/${made.id}`;
  const now = () => ok('GET', `${path}/detail`);
  const save = async (fields) => here.admin('PATCH', path, { version: (await now()).version, fields: f(fields) });

  await ok('PUT', '/storefront/access', { state: 'open' });
  await here.wear({ 'sections/main-article.liquid': before(SHOW) });
  const page = async () => {
    const answer = await ask(HOST, `/blogs/${blog.handle}/${(await now()).handle}`);
    assert.equal(answer.status, 200);
    return /<i id="own">([\s\S]*?)<\/i>/.exec(answer.body)[1].replace(/\s+/g, '');
  };

  await t.test('a page shows public fields and what they point at, and nothing private', async () => {
    assert.equal(await page(), `[5][][Ann][${ann.handle}][Bob;Ann;2]`);
  });

  await t.test('only this store’s own entries, of the right type, may be chosen', async () => {
    for (const id of [foreign.id, 'no-such-entry']) {
      const refused = await save({ author: id });
      assert.equal(refused.status, 422, refused.text);
      assert.equal(refused.errors[0].pointer, `fields.f_${run}.author`);
    }
    const list = await here.admin('GET', `/content/metaobject-definitions/${foreign.definitionId}/choices?search=`);
    assert.equal(list.status, 404);
    const seen = await there.admin('GET', `/content/custom-fields/article/${made.id}`);
    assert.ok(!seen.text.includes('costprice'));
  });

  await t.test('two people cannot overwrite each other', async () => {
    const { version } = await now();
    assert.equal((await here.admin('PATCH', path, { version, fields: f({ minutes: 6 }) })).status, 200);
    assert.equal((await here.admin('PATCH', path, { version, fields: f({ minutes: 9 }) })).status, 409);
    assert.match(await page(), /^\[7\]/, 'the first one stands, and the page shows it at once');
  });

  await t.test('an entry taken down is gone from the next page, and says where it was used', async () => {
    const used = await ok('GET', `/content/metaobjects/${ann.id}/usage`);
    assert.deepEqual(used.map(({ kind, id }) => [kind, id]), [['post', made.id]]);
    const down = await ok('PATCH', `/content/metaobjects/${ann.id}`, { version: ann.version, status: 'draft' });
    assert.equal(await page(), '[7][][][][Bob;1]');
    await ok('PATCH', `/content/metaobjects/${ann.id}`, { version: down.version, status: 'published' });
    assert.match(await page(), /\[Ann\]/);
  });

  await t.test('an entry points at entries and files of this store only, and what it names says so', async () => {
    const team = (contentTypeId) => here.admin('POST', '/content/metaobject-definitions', {
      type: `team_${run}`, name: 'Team', displayNameKey: 'name',
      fields: [
        { key: 'name', name: 'Name', type: 'single_line_text', required: true },
        { key: 'lead', name: 'Lead', type: 'metaobject_reference', contentTypeId },
        { key: 'all', name: 'All', type: 'list.metaobject_reference', contentTypeId },
        { key: 'photo', name: 'Photo', type: 'file_reference' },
      ],
    });
    assert.equal((await team(foreign.definitionId)).status, 422);
    const type = (await team(person.id)).data;
    const make = (values) => here.admin('POST', '/content/metaobjects', { definitionId: type.id, values: { name: 'Core', ...values } });
    for (const values of [{ lead: foreign.id }, { all: [ann.id, foreign.id] }, { photo: 'no-such-file' }]) {
      const refused = await make(values);
      assert.equal(refused.status, 422, refused.text);
      assert.equal(refused.errors[0].pointer, `values.${Object.keys(values)[0]}`);
    }
    const core = (await make({ lead: ann.id, all: [bob.id, ann.id] })).data;
    const { entries } = await ok('GET', `/content/metaobjects/${core.id}/detail`);
    assert.deepEqual(entries.map(({ name }) => name).sort(), ['Ann', 'Bob']);
    for (const id of [ann.id, bob.id]) {
      assert.ok((await ok('GET', `/content/metaobjects/${id}/usage`)).some((use) => use.id === core.id));
    }
  });

  await t.test('an author and an editor fill fields, only an administrator defines them, and a reader changes nothing', async () => {
    const role = await ok('POST', '/auth/organization/roles', { name: `Reader ${run}`, permissions: ['store.read', 'content.read'] });
    const { roles } = await ok('GET', '/auth/organization/users');
    const join = async (preset) => {
      const email = `${preset ?? 'reader'}-${run}@staff.test`;
      const roleId = preset ? roles.find((one) => one.preset === preset).id : role.id;
      await ok('POST', '/auth/organization/invitations', { email, roleId, storeIds: [HERE] });
      const { messages } = await ok('GET', '/dev/mail?limit=100');
      const token = /token=([\w-]+)/.exec(JSON.stringify(messages.find((mail) => JSON.stringify(mail.to).includes(email))))[1];
      const password = 'a-perfectly-fine-passphrase';
      await ask('127.0.0.1', '/2026-01/auth/invitations/accept', { method: 'POST', body: { token, password, firstName: 'A', lastName: 'B', locale: 'en' } });
      return (await merchantOf(ask, { storeId: HERE, email })).admin;
    };
    const fill = async (say, value, at = path) => {
      const { version } = await ok('GET', `${at}/detail`);
      return (await say('PATCH', at, { version, fields: f({ minutes: value }) })).status;
    };
    const define = async (say) => (await say('POST', '/content/field-definitions', { owner: 'article', key: `by_${run}`, name: 'x', type: 'integer' })).status;
    const [author, editor, reader] = [await join('blog-author'), await join('content-editor'), await join(null)];
    // An author writes drafts; a post readers see is for somebody who may publish.
    const draft = await ok('POST', '/content/blog_posts', { title: `Draft ${run}` });
    assert.deepEqual([await fill(author, 11, `/content/blog_posts/${draft.id}`), await fill(author, 11), await define(author)], [200, 403, 403]);
    await ok('DELETE', `/content/blog_posts/${draft.id}`);
    assert.deepEqual([await fill(editor, 12), await define(editor)], [200, 403]);
    assert.deepEqual([await fill(reader, 13), await define(reader)], [403, 403]);
    assert.equal((await reader('GET', `/content/custom-fields/article/${made.id}`)).status, 200);
    // Arranging and erasing belong to whoever defines the fields.
    for (const say of [author, editor, reader]) {
      for (const call of [
        ['PUT', '/content/custom-fields/article/order', { ids: [] }],
        ['GET', '/content/hidden-fields/article'],
        ['DELETE', `/content/hidden-fields/article/${minutes.id}?records=1`],
        ['GET', `/content/metaobject-definitions/${ann.definitionId}/hidden-fields`],
        ['DELETE', `/content/metaobject-definitions/${ann.definitionId}/hidden-fields/name?records=1`],
      ]) assert.equal((await say(...call)).status, 403, `${call[0]} ${call[1]}`);
    }
  });

  await t.test('a restore brings back what still exists, and names what it left', async () => {
    const first = (await ok('GET', `${path}/revisions`)).at(-1);
    await ok('DELETE', `/content/field-definitions/${minutes.id}`);
    assert.equal((await save({ author: bob.id, secret: 'changed' })).status, 200);
    const restored = await ok('POST', `${path}/revisions/${first.id}/restore`, { version: (await now()).version });
    const { fields } = await now();
    assert.equal(fields[`f_${run}.secret`], 'costprice');
    assert.equal(fields[`f_${run}.minutes`], undefined);
    assert.equal(fields[`f_${run}.author`], ann.id);
    assert.deepEqual(fields[`f_${run}.people`], [bob.id, ann.id]);
    assert.deepEqual(restored.fieldsKept ?? [], []);
  });

  await t.test('a field turned private leaves the page at once', async () => {
    await ok('PATCH', `/content/field-definitions/${people.id}`, { version: people.version, onStorefront: false });
    assert.match(await page(), /\[\]$/);
  });
});
