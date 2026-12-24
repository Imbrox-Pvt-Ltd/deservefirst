/**
 * Content · tests/entry-csv.test.mjs
 * An entry written as a row and read back, and what a spreadsheet does in between.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { test } from 'node:test';

import { parseCsvLine } from '../../../../dist/core/entity-toolkit/index.js';
import { csvHeader, csvRow, namesIn, planCsv, readCsvRow, withIds } from '../../../../dist/modules/content/domain/index.js';
import { openEntryFile } from '../../../../dist/modules/content/infrastructure/entry-file-reader.js';

const field = (key, type, more = {}) => ({ key, name: key.toUpperCase(), type, required: false, description: null, ...more });
const KINDS = {
  title: ['single_line_text', '=SUM(A1), "quoted"'],
  marked: ['single_line_text', "'=already marked"],
  apostrophe: ['single_line_text', "'tis"],
  note: ['multi_line_text', 'one\ntwo, three\n\n@four'],
  body: ['rich_text', '<p>Hé &amp; <strong>ho</strong></p>'],
  count: ['integer', -5],
  price: ['decimal', '-12.50'],
  yes: ['boolean', true],
  no: ['boolean', false],
  day: ['date', '2026-12-23'],
  at: ['date_time', '2026-12-23T10:00:00.000Z'],
  hue: ['color', '#1a2b3c'],
  site: ['url', 'https://example.com/a?b=1'],
  go: ['link', { text: 'Read <more>', url: 'https://example.com/x' }],
  bare: ['link', { text: '', url: '/pages/about' }],
  stars: ['rating', { value: 4, scale_min: 1, scale_max: 5 }],
  picture: ['file_reference', 'file-1'],
  parent: ['metaobject_reference', 'entry-1', { contentTypeId: 'type-1' }],
  any: ['mixed_reference', { kind: 'article', id: 'post-1' }],
  words: ['list.single_line_text', ['-a', 'b, c']],
  numbers: ['list.integer', [1, -2]],
  relatives: ['list.metaobject_reference', ['entry-1', 'entry-2'], { contentTypeId: 'type-1' }],
};
const type = { type: 'all', fields: Object.entries(KINDS).map(([key, [kind, , more]]) => field(key, kind, more)) };
const NAMES = { 'entry|entry-1': 'recipe/pie', 'entry|entry-2': 'recipe/stew', 'article|post-1': 'news/first', 'file|file-1': 'https://shop.test/files/s1/files/file-1-a.png' };
const nameOf = ({ kind, id }) => NAMES[`${kind}|${id}`] ?? null;
const entry = {
  id: 'e', handle: 'pie', status: 'published', publishedAt: new Date('2026-01-02T03:04:05.678Z'), templateSuffix: 'wide',
  values: Object.fromEntries(Object.entries(KINDS).map(([key, [, value]]) => [key, value])),
};
const read = (csv, of = type, zone = 'UTC') => {
  const plan = planCsv(csv, of);
  return { plan, rows: plan.lines.map((line) => readCsvRow(plan, line, zone)) };
};
const refusal = (csv, of = type) => { try { planCsv(csv, of); } catch (error) { return error.reason; } return null; };

test('every kind of value comes back as it went out', () => {
  const { rows: [row] } = read(`${csvHeader(type)}\r\n${csvRow(type, entry, nameOf)}\r\n`);
  assert.deepEqual(row.problems, []);
  assert.deepEqual([row.handle, row.status, row.publishAt, row.template], ['pie', 'published', '2026-01-02T03:04:05.678Z', 'wide']);
  const back = Object.fromEntries(type.fields.map((one) => [
    one.key,
    withIds(one, row.values[one.key], ({ kind, contentTypeId, name }) => {
      const full = kind === 'entry' && contentTypeId ? `recipe/${name}` : name;
      return Object.entries(NAMES).find(([key, value]) => key.startsWith(`${kind}|`) && value === full)?.[0].split('|')[1] ?? null;
    }).value,
  ]));
  assert.deepEqual(back, entry.values);
});

test('no cell of an export begins as a formula, and a negative number stays a number', () => {
  const cells = parseCsvLine(csvRow(type, entry, nameOf));
  const at = Object.fromEntries(parseCsvLine(csvHeader(type)).map((name, index) => [name, cells[index]]));
  for (const [name, cell] of Object.entries(at)) {
    if (['count', 'price'].includes(name)) continue;
    assert.doesNotMatch(cell, /^[=+\-@\t\r＝＋－＠]/, name);
  }
  assert.deepEqual([at.title, at.marked, at.count, at.words], ['\'=SUM(A1), "quoted"', "''=already marked", '-5', "'-a\nb, c"]);
});

test('a file as spreadsheets save it: other separators, a byte mark, capitals, day and comma', () => {
  const small = { type: 't', fields: [field('name', 'single_line_text'), field('price', 'decimal'), field('ok', 'boolean')] };
  for (const separator of [',', ';', '\t']) {
    const csv = `\ufeffHandle${separator}NAME${separator}price${separator}ok${separator}Notes\n\n${separator}${separator}\na${separator}"x${separator}y"${separator}1.5${separator}TRUE${separator}z`;
    const { plan, rows } = read(csv, small);
    assert.deepEqual(plan.ignored, ['Notes']);
    assert.deepEqual(rows.map(({ row, handle, values }) => [row, handle, values]), [[4, 'a', { name: `x${separator}y`, price: '1.5', ok: true }]], JSON.stringify(separator));
  }
  assert.equal(read('name;price\na;1,5', small).rows[0].values.price, '1.5');
  assert.equal(read('handle,publish_date\na,2026-07-01 09:30', small, 'America/New_York').rows[0].publishAt, '2026-07-01T13:30:00.000Z');
});

test('an empty cell clears, a missing column says nothing', () => {
  const { rows: [row] } = read('handle,title,status,template\npie,,,', type);
  assert.deepEqual([row.values, row.status, row.template], [{ title: null }, null, null]);
  assert.equal(read('handle\npie').rows[0].template, undefined);
});

test('each mistake is told by its row and its column, and the rest of the row is still read', () => {
  const { rows } = read('handle,count,day,status,hue,title\na,many,2026-02-30,gone,red,fine\nb,1,2026-02-28,draft,#fff,fine');
  assert.deepEqual(rows[0].problems.map(({ row, column, reason }) => [row, column, reason]), [
    [2, 'count', 'content.error.wholeNumber'], [2, 'day', 'content.error.date'], [2, 'hue', 'customField.error.color'], [2, 'status', 'entryImport.error.status'],
  ]);
  assert.equal(rows[0].values.title, 'fine');
  assert.deepEqual(rows[1].problems, []);
});

test('a status is understood in the words of the screens, in English and French', () => {
  const words = ['published', 'Visible', 'publiée', 'Active', 'draft', 'Hidden', 'brouillon', ''];
  const { rows } = read(`title,status\n${words.map((word) => `x,${word}`).join('\n')}`);
  assert.deepEqual(rows.map(({ status }) => status), ['published', 'published', 'published', 'published', 'draft', 'draft', 'draft', null]);
  assert.ok(rows.every(({ problems }) => problems.length === 0));
});

test('text past the last column is told, not dropped; empty cells there are nothing', () => {
  const { rows } = read('title\nSalt, fine, white\n"Salt, fine, white"\nSalt,,');
  assert.deepEqual(rows.map(({ problems }) => problems.map(({ row, column, reason, params }) => [row, column, reason, params])), [
    [[2, null, 'entryImport.error.tooManyCells', { cells: 3, columns: 1 }]], [], [],
  ]);
});

test('a field called like a column of the entry has a column of its own', () => {
  const own = { type: 't', fields: [field('status', 'single_line_text')] };
  assert.equal(csvHeader(own), '"handle","status","publish_date","template","values.status"');
  const { rows: [row] } = read('status,values.status\ndraft,mine', own);
  assert.deepEqual([row.status, row.values], ['draft', { status: 'mine' }]);
});

test('a file that cannot be read as a whole says why', () => {
  assert.equal(refusal(''), 'entryImport.error.empty');
  assert.equal(refusal('title\n'), 'entryImport.error.empty');
  assert.equal(refusal('nothing,known\n1,2'), 'entryImport.error.noColumns');
  assert.equal(refusal('title,TITLE\n1,2'), 'entryImport.error.columnTwice');
  assert.equal(refusal(`title\n${'x\n'.repeat(5001)}`), 'entryImport.error.tooManyRows');
  assert.equal(refusal(`title\n${'x\n'.repeat(5000)}`), null);
  assert.equal(refusal(`${'a,'.repeat(600)}title\nx`), 'entryImport.error.tooWide');
});

test('names are gathered once for a batch, and one not found is named', () => {
  const { rows } = read('handle,parent,any\na,pie,page:about\nb,id:entry-9,entry:recipe/pie');
  assert.deepEqual(namesIn(type.fields, rows), [
    { kind: 'entry', contentTypeId: 'type-1', name: 'pie' }, { kind: 'page', contentTypeId: null, name: 'about' }, { kind: 'entry', contentTypeId: null, name: 'recipe/pie' },
  ]);
  const parent = type.fields.find(({ key }) => key === 'parent');
  assert.deepEqual(withIds(parent, 'pie', () => null), { value: null, missing: 'pie' });
  assert.deepEqual(withIds(parent, 'id:entry-9', () => null), { value: 'entry-9', missing: null });
});

test('a handle that is there twice is told by its row, wherever reading begins', () => {
  const { plan, rows } = read('handle,title\nApple Pie,1\n,2\n,3\napple-pie,4');
  assert.deepEqual(rows.map(({ problems }) => problems.map(({ reason, params }) => [reason, params.row])), [[], [], [], [['entryImport.error.handleTwice', 2]]]);
  assert.equal(readCsvRow(plan, plan.lines.at(-1), 'UTC').problems.length, 1);
});

test('a full file is read on a thread of its own: this one stays free', async () => {
  const fields = Array.from({ length: 11 }, (_, n) => ({ key: `f${n}`, name: `f${n}`, type: 'rich_text', rules: {}, contentTypeId: null }));
  const line = `never,${fields.map(() => '<b>x</b><p>z</p>').join()}`;
  const csv = `status,${fields.map(({ key }) => key).join()}\n${`${line}\n`.repeat(4000)}`;
  const here = () => {
    const plan = planCsv(csv, { fields });
    for (const each of plan.lines) readCsvRow(plan, each, 'UTC');
  };
  here();
  const busy = async (work) => {
    const from = performance.eventLoopUtilization();
    await work();
    return performance.eventLoopUtilization(from).active;
  };
  // Not by the clock alone: only what this thread itself did counts, so a busy machine changes little.
  const read = await busy(async () => {
    await new Promise((resolve) => setImmediate(resolve));
    here();
  });
  let rows = 0;
  const elsewhere = await busy(async () => {
    const file = await openEntryFile({ csv, fields, timeZone: 'UTC', after: 0 });
    for (let some = await file.next(); some; some = await file.next()) rows += some.length;
    await file.close();
  });
  assert.equal(rows, 4000);
  assert.ok(elsewhere < read * 0.7, `${Math.round(elsewhere)} ms of this thread, where reading it here takes ${Math.round(read)}`);
  console.log(`# ${Math.round(elsewhere)} ms of this thread, where reading it here takes ${Math.round(read)}`);
});
