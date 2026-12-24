/**
 * apps/api · tests/field-rules.e2e.test.mjs
 * Every kind of field over HTTP on a real database: kept, held to its rules,
 * pointing only at this store's own records, put in order, and erased.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { askerOf, merchantOf } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, PREPARING_MS, startOwnApi } from './own-api.mjs';

const run = Date.now().toString(36);
const ns = `r_${run}`;

test('fields of every kind', { skip: !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`, timeout: PREPARING_MS + 300_000 }, async (t) => {
  const api = await startOwnApi('field_rules', { MAIL_TRANSPORT: 'memory' });
  t.after(() => api.stop());
  const ask = askerOf(api);
  const here = await merchantOf(ask, { storeId: 'seed-store-us' });
  const there = await merchantOf(ask, { storeId: 'seed-store-in' });
  const okAs = ({ admin }) => async (...call) => {
    const answer = await admin(...call);
    assert.ok(answer.status < 300, `${call[0]} ${call[1]}: ${answer.text.slice(0, 500)}`);
    return answer.data;
  };
  const ok = okAs(here);
  const refused = async (call, pointer, status = 422) => {
    const answer = await here.admin(...call);
    assert.equal(answer.status, status, answer.text.slice(0, 300));
    if (pointer) assert.equal(answer.errors[0].pointer, pointer, answer.text.slice(0, 300));
    return answer;
  };

  const records = async (say) => {
    const page = await say('POST', '/content/pages', { title: `P ${run}`, body: '<p>x</p>' });
    const blog = await say('POST', '/content/blogs', { title: `B ${run}` });
    const post = await say('POST', '/content/blog_posts', { blogId: blog.id, title: `A ${run}`, body: '<p>x</p>' });
    return { page: page.id, blog: blog.id, article: post.id };
  };
  const mine = await records(ok);
  const theirs = await records(okAs(there));

  const VALUES = {
    date_time: '2026-12-23T09:30:00.000Z', link: { text: 'Read', url: '/pages/about' }, color: '#1a2b3c',
    rating: { value: 4.5, scale_min: 1, scale_max: 5 }, page_reference: mine.page, article_reference: mine.article,
    blog_reference: mine.blog, mixed_reference: { kind: 'article', id: mine.article },
    'list.single_line_text': ['b', 'a', 'b'], 'list.integer': [3, 1], 'list.decimal': ['1.50'], 'list.date': ['2026-12-23'],
    'list.color': ['#ffffff'], 'list.link': [{ text: '', url: 'https://example.com' }], 'list.rating': [{ value: 1, scale_min: 1, scale_max: 5 }],
    'list.article_reference': [mine.article], 'list.mixed_reference': [{ kind: 'page', id: mine.page }, { kind: 'blog', id: mine.blog }],
  };
  const keyOf = (type) => type.replace('.', '_');
  const type = await ok('POST', '/content/metaobject-definitions', {
    type: `all_${run}`, name: 'All', displayNameKey: 'name',
    fields: [
      { key: 'name', name: 'Name', type: 'single_line_text', required: true },
      { key: 'code', name: 'Code', type: 'single_line_text', rules: { pattern: '^[A-Z]{3}$' }, uniqueValues: true },
      ...Object.keys(VALUES).map((kind) => ({ key: keyOf(kind), name: kind, type: kind })),
    ],
  });
  const entryValues = Object.fromEntries(Object.entries(VALUES).map(([kind, value]) => [keyOf(kind), value]));

  await t.test('an entry keeps each kind as it was sent, and names what it points at', async () => {
    const made = await ok('POST', '/content/metaobjects', { definitionId: type.id, values: { name: 'One', code: 'ABC', ...entryValues } });
    const { entry, records: named } = await ok('GET', `/content/metaobjects/${made.id}/detail`);
    assert.deepEqual(entry.values, { name: 'One', code: 'ABC', ...entryValues });
    assert.deepEqual(named.map(({ kind, name }) => `${kind} ${name}`).sort(), [`article A ${run}`, `blog B ${run}`, `page P ${run}`]);
  });

  const f = (values) => Object.fromEntries(Object.entries(values).map(([key, value]) => [`${ns}.${key}`, value]));
  const defined = {};
  await t.test('a post keeps the same kinds the same way', async () => {
    for (const kind of Object.keys(VALUES)) {
      defined[kind] = await ok('POST', '/content/field-definitions', { owner: 'article', namespace: ns, key: keyOf(kind), name: kind, type: kind });
    }
    const path = `/content/blog_posts/${mine.article}`;
    const { version } = await ok('GET', `${path}/detail`);
    await ok('PATCH', path, { version, fields: f(entryValues) });
    const form = await ok('GET', `/content/custom-fields/article/${mine.article}`);
    assert.deepEqual(Object.fromEntries(Object.entries(form.values).filter(([name]) => name.startsWith(ns))), f(entryValues));
    assert.equal(form.records.length, 3);
  });

  await t.test('another store’s page, post and blog are refused in every place', async () => {
    const tries = {
      page_reference: theirs.page, article_reference: theirs.article, blog_reference: theirs.blog,
      mixed_reference: { kind: 'page', id: theirs.page }, list_mixed_reference: [{ kind: 'page', id: mine.page }, { kind: 'article', id: theirs.article }],
    };
    const path = `/content/blog_posts/${mine.article}`;
    const { version } = await ok('GET', `${path}/detail`);
    for (const [key, value] of Object.entries(tries)) {
      await refused(['POST', '/content/metaobjects', { definitionId: type.id, values: { name: 'x', [key]: value } }], `values.${key}`);
      await refused(['PATCH', path, { version, fields: f({ [key]: value }) }], `fields.${ns}.${key}`);
    }
    for (const kind of ['page', 'article', 'blog']) {
      const chosen = await ok('GET', `/content/field-choices/${kind}?search=${run}`);
      assert.deepEqual(chosen.map(({ id }) => id), [mine[kind]], kind);
    }
  });

  await t.test('rules hold on every save, and one that cannot work is never stored', async () => {
    const refusal = await refused(['POST', '/content/metaobjects', { definitionId: type.id, values: { name: 'x', code: 'abc' } }], 'values.code');
    assert.equal(refusal.errors[0].reason, 'fieldRule.value.pattern');
    const field = { owner: 'page', namespace: ns, key: 'bad', name: 'Bad', type: 'single_line_text' };
    await refused(['POST', '/content/field-definitions', { ...field, rules: { pattern: '(?<=a)b' } }], 'rules.pattern');
    const made = await ok('POST', '/content/field-definitions', { ...field, rules: { maxLength: 3 } });
    const { version } = await ok('GET', `/content/pages/${mine.page}/detail`);
    await refused(['PATCH', `/content/pages/${mine.page}`, { version, fields: { [`${ns}.bad`]: 'four' } }], `fields.${ns}.bad`);
    const loosened = await ok('PATCH', `/content/field-definitions/${made.id}`, { version: made.version, rules: { maxLength: 4 } });
    assert.deepEqual(loosened.rules, { maxLength: 4 });
    await ok('PATCH', `/content/pages/${mine.page}`, { version, fields: { [`${ns}.bad`]: 'four' } });
  });

  await t.test('the order somebody chose is the order everybody gets, and only over the fields there are', async () => {
    const before = await ok('GET', '/content/field-definitions?owner=article');
    const ids = before.map(({ id }) => id).reverse();
    const after = await ok('PUT', '/content/custom-fields/article/order', { ids });
    assert.deepEqual(after.map(({ id }) => id), ids);
    await refused(['PUT', '/content/custom-fields/article/order', { ids: ids.slice(1) }], 'ids');
    await refused(['PUT', '/content/custom-fields/article/order', { ids: [...ids.slice(1), ids[1]] }], 'ids');
    const foreign = await there.admin('PUT', '/content/custom-fields/article/order', { ids });
    assert.equal(foreign.status, 422);
    assert.deepEqual((await ok('GET', '/content/field-definitions?owner=article')).map(({ id }) => id), ids);
  });

  await t.test('a removed field keeps its values until somebody erases them, with the right number', async () => {
    const keep = type.fields.filter(({ key }) => key !== 'color');
    const path = `/content/metaobject-definitions/${type.id}`;
    await ok('PATCH', path, { version: type.version, fields: keep });
    assert.deepEqual(await ok('GET', `${path}/hidden-fields`), [{ key: 'color', name: 'color', type: 'color', records: 1, published: 0 }]);
    await refused(['DELETE', `${path}/hidden-fields/color?records=2`], 'records');
    await refused(['DELETE', `${path}/hidden-fields/color`], 'records');
    await refused(['DELETE', `${path}/hidden-fields/name?records=1`], null, 404);
    assert.equal((await there.admin('DELETE', `${path}/hidden-fields/color?records=1`)).status, 404);
    await ok('DELETE', `${path}/hidden-fields/color?records=1`);
    assert.deepEqual(await ok('GET', `${path}/hidden-fields`), []);

    // Taken back in, it is empty: the value is gone, not hidden.
    const now = await ok('GET', `${path}/detail`);
    await ok('PATCH', path, { version: now.version, fields: type.fields });
    const { entries } = await ok('GET', `${path}/entries`);
    assert.equal(entries[0].values.color, undefined);
    assert.deepEqual(entries[0].values.link, VALUES.link, 'and nothing else went with it');
  });

  await t.test('a post’s erased field is gone from its earlier versions too', async () => {
    const path = `/content/blog_posts/${mine.article}`;
    const { id } = defined.color;
    const versions = async () => {
      const answer = await ok('GET', `${path}/revisions`);
      return Array.isArray(answer) ? answer : (answer.revisions ?? answer.nodes);
    };
    assert.ok((await versions()).some(({ fields }) => fields[`${ns}.color`] === '#1a2b3c'), 'a version holds it to begin with');
    await ok('DELETE', `/content/field-definitions/${id}`);
    const hidden = async (say = ok) => (await say('GET', '/content/hidden-fields/article')).filter((one) => one.id === id);
    assert.deepEqual((await hidden()).map(({ records: count }) => count), [1]);
    assert.deepEqual(await hidden(okAs(there)), []);
    await refused(['DELETE', `/content/hidden-fields/article/${id}?records=0`], 'records');
    assert.equal((await there.admin('DELETE', `/content/hidden-fields/article/${id}?records=1`)).status, 404);
    await ok('DELETE', `/content/hidden-fields/article/${id}?records=1`);
    assert.deepEqual(await hidden(), []);

    const again = await ok('POST', '/content/field-definitions', { owner: 'article', namespace: ns, key: 'color', name: 'color', type: 'color' });
    assert.equal(again.id, id, 'the same field, taken back');
    const left = await versions();
    assert.ok(left.every(({ fields }) => fields[`${ns}.color`] === undefined));
    assert.ok(left.some(({ fields }) => fields[`${ns}.link`] !== undefined), 'the other fields are still in them');
  });
});
