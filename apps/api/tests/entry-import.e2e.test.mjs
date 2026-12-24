/**
 * apps/api · tests/entry-import.e2e.test.mjs
 * Entries out to a file and in again: preview, import, undo, and what stops one.
 *
 * On the API as it is deployed, because the work goes on after the request:
 * on a thread of its own, across a restart, by the rights of whoever confirmed.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { planCsv, readCsvRow } from '../dist/modules/content/domain/entry-csv.js';
import { askerOf, merchantOf } from './hostile-theme.mjs';
import { forgetContentTypes, OWN_API_NEEDS, OWN_API_WANTED, runApi, startOwnApi } from './own-api.mjs';

const HERE = 'seed-store-us';
const THERE = 'seed-store-in';
const run = Date.now().toString(36);
const skip = !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`;

let api;
let ask;
let pool;
let owner;
let author;
const authorEmail = `importer-${run}@staff.test`;

const asked = async (call, method, path, body) => {
  const answer = await call.admin(method, path, body);
  assert.ok(answer.status < 300, `${method} ${path}: ${answer.status} ${JSON.stringify(answer.errors)}`);
  return answer.data;
};
const ok = (method, path, body) => asked(owner, method, path, body);

let made = 0;
const typeOf = (fields, more = {}) =>
  ok('POST', '/content/metaobject-definitions', {
    type: `imp_${run}_${++made}`, name: 'Recipe',
    fields: Object.entries(fields).map(([key, type]) => ({ key, name: key, ...(typeof type === 'string' ? { type } : type) })), ...more,
  });
const entriesOf = async (type) => (await ok('GET', `/content/metaobject-definitions/${type.id}/entries?limit=250`)).entries;
const exportOf = async (type, query = '') => {
  let csv = '';
  for (let after = ''; after !== null;) {
    const piece = await ok('GET', `/content/metaobject-definitions/${type.id}/entries/export?${query}${after ? `&after=${encodeURIComponent(after)}` : ''}`);
    csv += piece.csv;
    after = piece.after;
  }
  return csv;
};
const settled = async (id, call = owner, seconds = 60) => {
  for (const end = Date.now() + seconds * 1000; ; await new Promise((resolve) => setTimeout(resolve, 150))) {
    const now = await asked(call, 'GET', `/content/entry-imports/${id}/detail`);
    if (!now.busy) return now;
    assert.ok(Date.now() < end, `still ${now.state} after ${seconds} s`);
  }
};
const preview = async (type, csv, call = owner) =>
  settled((await asked(call, 'POST', `/content/metaobject-definitions/${type.id}/imports`, { csv, fileName: 'recipes.csv' })).id, call);
const confirm = async ({ id, version }, call = owner) => {
  await asked(call, 'POST', `/content/entry-imports/${id}/confirm`, { version });
  return settled(id, call);
};
const counts = ({ createdRows, updatedRows, unchangedRows, failedRows }) => [createdRows, updatedRows, unchangedRows, failedRows];

before(async () => {
  if (skip) return;
  api = await startOwnApi('_eimport', { MAIL_TRANSPORT: 'memory' });
  await forgetContentTypes(api);
  pool = await createMysqlPool(api.database);
  await pool.query("UPDATE content_imports SET state = 'done', finished_at = NOW(3) WHERE finished_at IS NULL");
  ask = askerOf(api);
  owner = await merchantOf(ask, { storeId: HERE });
  await ok('PUT', '/storefront/access', { state: 'open' });

  const email = authorEmail;
  const { roles } = await ok('GET', '/auth/organization/users');
  await ok('POST', '/auth/organization/invitations', { email, roleId: roles.find(({ preset }) => preset === 'blog-author').id, storeIds: [HERE] });
  const { messages } = await ok('GET', '/dev/mail?limit=100');
  const token = /token=([A-Za-z0-9_-]+)/.exec(JSON.stringify(messages.find(({ to }) => JSON.stringify(to).includes(email))))[1];
  const password = 'a-perfectly-fine-passphrase';
  await ask('127.0.0.1', '/2026-01/auth/invitations/accept', { method: 'POST', body: { token, password, firstName: 'Ada', lastName: 'Writer', locale: 'en' } });
  author = await merchantOf(ask, { storeId: HERE, email, password });
});
after(async () => {
  await pool?.end();
  await api?.stop();
});

test('an export read back changes nothing, and one changed cell changes one entry', { skip }, async () => {
  const page = await ok('POST', '/content/pages', { title: `About ${run}`, body: '<p>x</p>' });
  const target = await typeOf({ name: 'single_line_text' });
  const other = await ok('POST', '/content/metaobjects', { definitionId: target.id, values: { name: 'Other thing' } });
  const type = await typeOf({
    name: 'single_line_text', body: 'rich_text', price: 'decimal', tags: 'list.single_line_text', go: 'link', page: 'page_reference',
    other: { type: 'metaobject_reference', contentTypeId: target.id }, any: 'mixed_reference',
  });
  await ok('POST', '/content/metaobjects', {
    definitionId: type.id, status: 'published', handle: 'pie',
    values: {
      name: '=HYPERLINK("http://evil.test")', body: '<p>Hot & <em>sweet</em></p>', price: '-1.50', tags: ['@one', 'two, three'],
      go: { text: 'Read', url: 'https://example.com/a' }, page: page.id, other: other.id, any: { kind: 'page', id: page.id },
    },
  });
  await ok('POST', '/content/metaobjects', { definitionId: type.id, values: { name: 'Plain' }, handle: 'plain' });

  const csv = await exportOf(type);
  assert.match(csv, /"'=HYPERLINK\(""http:\/\/evil\.test""\)"/);
  assert.ok(csv.includes(`"${page.handle}"`) && csv.includes('"other-thing"') && csv.includes(`"page:${page.handle}"`), csv);

  const same = await preview(type, csv);
  assert.deepEqual([same.state, ...counts(same)], ['preview', 0, 0, 2, 0], JSON.stringify(same.problems));
  const before = await entriesOf(type);
  assert.deepEqual(counts(await confirm(same)), [0, 0, 2, 0]);
  assert.deepEqual(await entriesOf(type), before, 'nothing was saved, so no version moved');

  const next = await preview(type, csv.replace('Plain', 'Plainer'));
  assert.deepEqual(counts(next), [0, 1, 1, 0]);
  assert.deepEqual((await entriesOf(type)).map(({ version }) => version), before.map(({ version }) => version), 'a preview writes nothing');
  await confirm(next);
  assert.deepEqual((await entriesOf(type)).map(({ displayName }) => displayName).sort(), ['=HYPERLINK("http://evil.test")', 'Plainer']);
});

test('visible and hidden are understood, and a text its commas broke is not cut short', { skip }, async () => {
  const type = await typeOf({ name: 'single_line_text' });
  const seen = await preview(type, 'status,name\nvisible,A\nmasquée,B\ngone,C\npublished,Salt, fine, white\n');
  assert.deepEqual(counts(seen), [2, 0, 0, 2]);
  assert.deepEqual(seen.problems.map(({ row, column, reason, params }) => [row, column, reason, params]), [
    [4, 'status', 'entryImport.error.status', {}], [5, null, 'entryImport.error.tooManyCells', { cells: 4, columns: 2 }],
  ]);
  await confirm(seen);
  assert.deepEqual((await entriesOf(type)).map(({ displayName, status }) => [displayName, status]).sort(), [['A', 'published'], ['B', 'draft']]);
});

test('every mistake has its row; the rest is imported, and undone as a whole', { skip }, async () => {
  const type = await typeOf({ name: { type: 'single_line_text', required: true }, count: 'integer', page: 'page_reference', file: 'file_reference' }, { settings: { hasPages: true, address: `imp-${run}` } });
  await ok('POST', '/content/metaobjects', { definitionId: type.id, status: 'published', handle: 'old', values: { name: 'Old', count: 1 } });
  const csv = [
    'handle,name,count,page,file,status,notes',
    'old,Old again,2,,,,x',
    'fresh,Fresh,3,,,published,x',
    ',Plain name,,,,,x',
    'bad-count,Bad,many,,,,x',
    'no-name,,4,,,,x',
    'no-page,Lost,5,not-a-page,,,x',
    'net,Net,6,,https://example.com/picture.png,,x',
    'fresh,Twice,7,,,,x',
  ].join('\n');
  const seen = await preview(type, csv);
  assert.deepEqual(counts(seen), [2, 1, 0, 5]);
  assert.deepEqual([seen.totalRows, seen.ignoredColumns], [8, ['notes']]);
  assert.deepEqual(seen.problems.map(({ row, column, reason }) => [row, column, reason]), [
    [5, 'count', 'content.error.wholeNumber'], [6, 'name', 'content.error.valueRequired'], [7, 'page', 'entryImport.error.nameUnknown'],
    [8, 'file', 'entryImport.error.nameUnknown'], [9, 'handle', 'entryImport.error.handleTwice'],
  ]);
  assert.equal((await entriesOf(type)).length, 1);
  const wrong = await owner.admin('POST', `/content/entry-imports/${seen.id}/confirm`, { version: seen.version - 1 });
  assert.deepEqual([wrong.status, wrong.errors[0].reason], [422, 'entryImport.error.moved']);

  const address = `/pages/imp-${run}`;
  assert.match((await ask('acme-us.localhost', address)).body, /Old/);
  const done = await confirm(seen);
  assert.deepEqual([done.state, done.canUndo, ...counts(done)], ['done', true, 2, 1, 0, 5]);
  const now = Object.fromEntries((await entriesOf(type)).map((entry) => [entry.handle, entry]));
  assert.deepEqual(Object.keys(now).sort(), ['fresh', 'old', 'plain-name']);
  assert.deepEqual([now.old.status, now.fresh.status, now['plain-name'].status], ['published', 'published', 'draft']);
  assert.deepEqual(now.old.values, { name: 'Old again', count: 2 });
  const shown = (await ask('acme-us.localhost', address)).body;
  assert.ok(/Old again/.test(shown) && /Fresh/.test(shown), 'the kept page was cleared');

  const [undone] = [await (async () => { await ok('POST', `/content/entry-imports/${done.id}/undo`); return settled(done.id); })()];
  assert.deepEqual([undone.state, undone.canUndo], ['undone', false]);
  const after = await entriesOf(type);
  assert.deepEqual(after.map(({ handle, status, values }) => [handle, status, values]), [['old', 'published', { name: 'Old', count: 1 }]]);
  assert.doesNotMatch((await ask('acme-us.localhost', address)).body, /Fresh|Old again/);
});

test('a value that must differ is told in the preview: in another entry, and in an earlier row', { skip }, async () => {
  const type = await typeOf({ name: 'single_line_text', code: { type: 'single_line_text', uniqueValues: true } });
  await ok('POST', '/content/metaobjects', { definitionId: type.id, handle: 'pie', values: { name: 'Pie', code: 'A1' } });
  const seen = await preview(type, 'handle,name,code\npie,Pies,A1\n,Stew,A1\n,Soup,B2\n,Cake,B2');
  assert.deepEqual(counts(seen), [1, 1, 0, 2], JSON.stringify(seen.problems));
  assert.deepEqual(seen.problems.map(({ row, column, reason, params }) => [row, column, reason, params.name ?? params.row]), [
    [3, 'code', 'content.error.valueTaken', 'Pie'], [5, 'code', 'entryImport.error.valueTwice', 4],
  ]);
  const done = await confirm(seen);
  assert.deepEqual(counts(done), [1, 1, 0, 2]);
});

test('an export is narrowed as its list is', { skip }, async () => {
  const type = await typeOf({ name: { type: 'single_line_text', filterable: true } });
  for (const [name, status] of [['Pie', 'published'], ['Stew', 'draft'], ['Soup', 'draft']]) await ok('POST', '/content/metaobjects', { definitionId: type.id, values: { name }, status });
  const names = async (query) => [...(await exportOf(type, query)).matchAll(/"(Pie|Stew|Soup)"/g)].map(([, name]) => name).sort();
  assert.deepEqual(await names(''), ['Pie', 'Soup', 'Stew']);
  assert.deepEqual(await names('query=status:draft'), ['Soup', 'Stew']);
  assert.deepEqual(await names('query=values.name:Soup'), ['Soup']);
});

test('an import is not undone once one of its entries was changed', { skip }, async () => {
  const type = await typeOf({ name: 'single_line_text' });
  const done = await confirm(await preview(type, 'handle,name\none,One\ntwo,Two'));
  const [entry] = await entriesOf(type);
  await ok('PATCH', `/content/metaobjects/${entry.id}`, { version: entry.version, values: { name: 'Mine now' } });
  const refused = await owner.admin('POST', `/content/entry-imports/${done.id}/undo`);
  assert.deepEqual([refused.status, refused.errors[0].reason], [422, 'entryImport.error.changedSince']);
  assert.equal((await entriesOf(type)).length, 2, 'and nothing was undone');
});

test('an import and its undo are versions like any other, and restoring one counts as a change', { skip }, async () => {
  const type = await typeOf({ name: 'single_line_text' });
  const entry = await ok('POST', '/content/metaobjects', { definitionId: type.id, handle: 'pie', values: { name: 'Pie' } });
  const versions = () => ok('GET', `/content/metaobjects/${entry.id}/revisions`);
  const nameNow = async () => (await entriesOf(type))[0].values.name;
  const imported = async (name) => confirm(await preview(type, `handle,name\npie,${name}`));

  const first = await imported('Tart');
  assert.equal((await versions()).length, 2, 'the import left a version');
  await ok('POST', `/content/entry-imports/${first.id}/undo`);
  assert.equal((await settled(first.id)).state, 'undone');
  assert.equal(await nameNow(), 'Pie');
  const kept = await versions();
  assert.equal(kept.length, 3, 'the undo left one too, and took none away');
  // What the import wrote can still be had back from the history.
  await ok('POST', `/content/metaobjects/${entry.id}/revisions/${kept[1].id}/restore`, {});
  assert.equal(await nameNow(), 'Tart');

  const second = await imported('Cake');
  const [, before] = await versions();
  await ok('POST', `/content/metaobjects/${entry.id}/revisions/${before.id}/restore`, {});
  assert.equal(await nameNow(), 'Tart');
  const refused = await owner.admin('POST', `/content/entry-imports/${second.id}/undo`);
  assert.equal(refused.status, 422, 'restored by hand since: the import is not undone over it');
  assert.equal(await nameNow(), 'Tart');
});

test('an author’s new entries are drafts, and theirs is not the right to show or hide one', { skip }, async () => {
  const type = await typeOf({ name: 'single_line_text' });
  await ok('POST', '/content/metaobjects', { definitionId: type.id, status: 'published', handle: 'live', values: { name: 'Live' } });
  const seen = await preview(type, 'handle,name,status\nnew,New,published\nlive,Live,draft\n', author);
  assert.deepEqual([seen.heldAsDrafts, ...counts(seen)], [1, 1, 0, 0, 1]);
  assert.equal(seen.problems[0].row, 3);
  // Confirmed by the owner, it still does what the preview said.
  await confirm(seen);
  const now = Object.fromEntries((await entriesOf(type)).map(({ handle, status }) => [handle, status]));
  assert.deepEqual(now, { live: 'published', new: 'draft' });
});

test('an author changes drafts only: not what readers see, nor what will be seen by its date', { skip }, async () => {
  const type = await typeOf({ name: 'single_line_text' }, { settings: { hasPages: true, address: `own-${run}`, translatable: true } });
  const make = (handle, more) => ok('POST', '/content/metaobjects', { definitionId: type.id, handle, values: { name: handle }, ...more });
  const draft = await make('draft', {});
  const live = await make('live', { status: 'published' });
  const later = await make('later', { status: 'published', publishedAt: new Date(Date.now() + 86_400_000).toISOString() });

  const writes = (entry) => [
    ['PATCH', `/content/metaobjects/${entry.id}`, { version: entry.version, values: { name: 'Mine' } }],
    ['PATCH', `/content/metaobjects/${entry.id}`, { version: entry.version, handle: 'moved' }],
    ['PATCH', `/content/metaobjects/${entry.id}/seo`, { title: 'Mine' }],
    ['PATCH', `/content/metaobjects/${entry.id}/translations`, { locale: 'fr', values: { 'fields.name': 'Mien' } }],
    ['DELETE', `/content/metaobjects/${entry.id}`],
  ];
  for (const [entry, reason] of [[live, 'content.live.live'], [later, 'content.live.scheduled']]) {
    for (const [method, path, body] of writes(entry)) {
      const answer = await author.admin(method, path, body);
      assert.deepEqual([answer.status, answer.errors?.[0]?.reason], [403, reason], `${method} ${path} ${JSON.stringify(answer.errors)}`);
    }
  }
  assert.deepEqual((await entriesOf(type)).map(({ handle, version }) => [handle, version]).sort(), [['draft', 1], ['later', 1], ['live', 1]]);
  await asked(author, 'PATCH', `/content/metaobjects/${draft.id}`, { version: 1, values: { name: 'Mine' } });
  await asked(author, 'PATCH', `/content/metaobjects/${draft.id}/seo`, { title: 'Mine' });

  const same = await preview(type, 'handle,name\nlive,live\nlater,later', author);
  assert.deepEqual(counts(same), [0, 0, 2, 0], 'what changes nothing is no mistake');
  const edits = await preview(type, 'handle,name\nlive,New\nlater,New\ndraft,New', author);
  assert.deepEqual(counts(edits), [0, 1, 0, 2]);
  assert.deepEqual(edits.problems.map(({ row, reason }) => [row, reason]), [[2, 'content.live.live'], [3, 'content.live.scheduled']]);

  const byOwner = await confirm(await preview(type, 'handle,name,status\nfresh,Fresh,published'));
  const refused = await author.admin('POST', `/content/entry-imports/${byOwner.id}/undo`, {});
  assert.deepEqual([refused.status, refused.errors[0].reason], [403, 'content.live.live']);
  await asked(author, 'DELETE', `/content/metaobjects/${draft.id}`);
});

test('a right taken away between the preview and the work is gone for the work', { skip }, async () => {
  const type = await typeOf({ name: 'single_line_text' });
  const seen = await preview(type, 'name\nPie', author);
  const theirs = '(SELECT id FROM users WHERE email = ?)';
  await pool.query(`UPDATE role_assignments SET user_id = CONCAT('x', SUBSTRING(user_id, 2)) WHERE user_id = ${theirs}`, [authorEmail]);
  const [[{ id }]] = await pool.query('SELECT id FROM users WHERE email = ?', [authorEmail]);
  try {
    // As it stands in the queue when its process has just ended.
    await pool.query("UPDATE content_imports SET state = 'queued', version = version + 1, updated_at = NOW(3) - INTERVAL 10 MINUTE WHERE id = ?", [seen.id]);
    const ended = await settled(seen.id, owner, 100);
    assert.deepEqual([ended.state, ended.problems[0].reason], ['failed', 'entryImport.error.notAllowed']);
    assert.deepEqual(await entriesOf(type), []);
  } finally {
    await pool.query("UPDATE role_assignments SET user_id = ? WHERE user_id = CONCAT('x', SUBSTRING(?, 2))", [id, id]);
  }
});

test('another store sees none of it, and none of its records can be named', { skip }, async () => {
  const type = await typeOf({ name: 'single_line_text', page: 'page_reference' });
  const seen = await preview(type, 'name\nOne');
  await ok('POST', '/auth/switch-store', { storeId: THERE });
  const theirs = await ok('POST', '/content/pages', { title: `Theirs ${run}`, body: '<p>x</p>' });
  for (const [method, path, body] of [
    ['GET', `/content/entry-imports/${seen.id}/detail`],
    ['POST', `/content/entry-imports/${seen.id}/confirm`, { version: seen.version }],
    ['POST', `/content/entry-imports/${seen.id}/cancel`],
    ['POST', `/content/entry-imports/${seen.id}/undo`],
    ['GET', `/content/metaobject-definitions/${type.id}/imports`],
    ['GET', `/content/metaobject-definitions/${type.id}/entries/export`],
    ['POST', `/content/metaobject-definitions/${type.id}/imports`, { csv: 'name\nx', fileName: 'x' }],
  ]) assert.equal((await owner.admin(method, path, body)).status, 404, `${method} ${path}`);
  await ok('POST', '/auth/switch-store', { storeId: HERE });
  const named = await preview(type, `name,page\nA,${theirs.handle}\nB,id:${theirs.id}`);
  assert.deepEqual(named.problems.map(({ reason }) => reason), ['entryImport.error.nameUnknown', 'metaobject.reference.unknown']);
});

test('reading a full file holds up nobody else', { skip }, async () => {
  const type = await typeOf(Object.fromEntries(Array.from({ length: 11 }, (_, n) => [`f${n}`, 'rich_text'])));
  const cells = Array.from({ length: 11 }, () => '<b>x</b><p>z</p>').join(',');
  // A mistake in every row, so that reading is all there is.
  const csv = `status,${Array.from({ length: 11 }, (_, n) => `f${n}`).join(',')}\n${`never,${cells}\n`.repeat(5000)}`;
  const asked = async () => {
    const { status, data, ms } = await owner.admin('GET', `/content/metaobject-definitions/${type.id}/imports`);
    assert.equal(status, 200);
    // The API lets one person ask only so often.
    await new Promise((resolve) => setTimeout(resolve, 40));
    return { data, ms };
  };
  // What reading it in one piece takes here and now: that long nobody else would be answered.
  const from = performance.now();
  const plan = planCsv(csv, { fields: type.fields });
  for (const line of plan.lines) readCsvRow(plan, line, 'UTC');
  const reading = performance.now() - from;
  const slowestOf = async (done) => {
    let longest = 0;
    for (let n = 1; ; n += 1) {
      const { data, ms } = await asked();
      longest = Math.max(longest, ms);
      if (done(data, n)) return longest;
    }
  };
  // A busy machine holds up a request now and then; a reading in one piece does so every time.
  const tries = [];
  for (let n = 0; n < 3; n += 1) {
    const quiet = await slowestOf((_, count) => count === 25);
    const before = (await asked()).data.length;
    // Asked from before the file is sent: the reading may start before that request is answered.
    const slowest = slowestOf((data) => data.length > before && !data[0].busy);
    const { id } = await ok('POST', `/content/metaobject-definitions/${type.id}/imports`, { csv, fileName: 'full.csv' });
    const waited = await slowest;
    assert.equal((await settled(id)).failedRows, 5000);
    tries.push(waited - quiet);
    if (waited - quiet < reading / 2) break;
  }
  const said = `an ordinary request waited ${tries.map(Math.round).join(', ')} ms longer; the reading takes ${Math.round(reading)} ms`;
  console.log(`# ${said}`);
  assert.ok(tries.at(-1) < reading / 2, said);
});

test('one stopped halfway keeps what it did; one whose process ended goes on from there', { skip }, async () => {
  const type = await typeOf({ name: 'single_line_text' });
  const rows = 1500;
  const csv = `handle,name\n${Array.from({ length: rows }, (_, n) => `r-${n},Row ${n}`).join('\n')}`;
  const begun = async () => {
    const seen = await preview(type, csv);
    await ok('POST', `/content/entry-imports/${seen.id}/confirm`, { version: seen.version });
    for (;;) {
      const now = await ok('GET', `/content/entry-imports/${seen.id}/detail`);
      if (now.createdRows + now.unchangedRows >= 50) return now;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  };

  const first = await begun();
  const busy = await owner.admin('POST', `/content/metaobject-definitions/${type.id}/imports`, { csv: 'name\nx', fileName: 'x' });
  assert.equal(busy.errors[0].reason, 'entryImport.error.busy');
  await ok('POST', `/content/entry-imports/${first.id}/cancel`);
  const stopped = await settled(first.id);
  assert.equal(stopped.state, 'cancelled');
  const [[{ kept }]] = await pool.query('SELECT COUNT(*) AS kept FROM metaobject_entries WHERE definition_id = ? AND deleted_at IS NULL', [type.id]);
  assert.ok(Number(kept) > 0 && Number(kept) < rows, `${kept} of ${rows}`);
  await ok('POST', `/content/entry-imports/${first.id}/undo`);
  assert.equal((await settled(first.id)).state, 'undone');
  const live = async () => Number((await pool.query('SELECT COUNT(*) AS n, COUNT(DISTINCT handle) AS handles FROM metaobject_entries WHERE definition_id = ? AND deleted_at IS NULL', [type.id]))[0][0].n);
  assert.equal(await live(), 0);

  const second = await begun();
  api.process.kill('SIGKILL');
  await new Promise((resolve) => api.process.once('exit', resolve));
  const early = await live();
  assert.ok(early >= 50 && early < rows, `${early} of ${rows}`);
  await pool.query('UPDATE content_imports SET updated_at = NOW(3) - INTERVAL 10 MINUTE WHERE id = ?', [second.id]);
  api = await runApi(api.database, { MAIL_TRANSPORT: 'memory' });
  ask = askerOf(api);
  owner = await merchantOf(ask, { storeId: HERE });
  const done = await settled(second.id, owner, 150);
  assert.deepEqual([done.state, ...counts(done)], ['done', rows, 0, 0, 0]);
  assert.equal(await live(), rows, 'each row once');
  const out = (await exportOf(type)).trimEnd().split('\r\n');
  assert.deepEqual([out.length, new Set(out).size, out.filter((line) => line.startsWith('"handle"')).length], [rows + 1, rows + 1, 1], 'every page of it, and one first row');
  await ok('POST', `/content/entry-imports/${second.id}/undo`);
  await settled(second.id);
  assert.equal(await live(), 0, 'and all of them can still be undone');
});

test('a file too large is refused before it is read', { skip }, async () => {
  const type = await typeOf({ name: 'single_line_text' });
  const large = await owner.admin('POST', `/content/metaobject-definitions/${type.id}/imports`, { csv: `name\n${'x'.repeat(1024 * 1024)}`, fileName: 'x' });
  assert.ok([413, 422].includes(large.status), String(large.status));
  const many = await preview(type, `name\n${'x\n'.repeat(5001)}`);
  assert.deepEqual([many.state, many.problems[0].reason], ['failed', 'entryImport.error.tooManyRows']);
});
