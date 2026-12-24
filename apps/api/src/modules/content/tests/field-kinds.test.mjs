/**
 * Content · tests/field-kinds.test.mjs
 * Every kind of value and every rule: what is taken, how it is kept, what is refused.
 * Layer: tests.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CUSTOM_FIELD_TYPES, READY_MADE_FIELDS, READY_MADE_TYPES, freeTypeName, referencesIn, rulesFor } from '@deservefirst/contracts';

import { MetaobjectService, RecordFields } from '../../../../dist/modules/content/application/index.js';
import {
  assertDefinitionValid, assertSettingsValid, checkedValue, entryFieldsFrom, fieldRulesFrom, fieldTypeOf, readFieldValue, valueTypeOf,
} from '../../../../dist/modules/content/domain/index.js';

const EDITOR = { userId: 'editor', canPublish: true, canSeeFiles: true };

const target = (type, rules) => ({ name: 'F', type, pointer: 'values.f', rules });
const kept = (type, value, rules) => {
  const stored = checkedValue(target(type, rules), value);
  return stored === null ? null : readFieldValue(type, stored);
};
const refuses = (type, value, reason, rules) =>
  assert.throws(() => checkedValue(target(type, rules), value), (error) => error.status === 422 && error.reason === reason && error.field === 'values.f', `${type} ${JSON.stringify(value)}`);

test('every kind has its own stored name, and is found by it again', () => {
  assert.equal(new Set(CUSTOM_FIELD_TYPES.map(valueTypeOf)).size, CUSTOM_FIELD_TYPES.length);
  for (const type of CUSTOM_FIELD_TYPES) assert.equal(fieldTypeOf(valueTypeOf(type)), type);
  assert.equal(valueTypeOf('list.single_line_text'), 'list.single_line_text_field');
});

test('each new kind is kept in the agreed shape', () => {
  assert.equal(kept('color', ' #1A2B3C '), '#1a2b3c');
  assert.equal(kept('color', '#fa0'), '#ffaa00');
  assert.equal(kept('date_time', '2026-12-23T10:30:00+01:00'), '2026-12-23T09:30:00.000Z');
  assert.deepEqual(kept('rating', '4.5'), { value: 4.5, scale_min: 1, scale_max: 5 });
  assert.deepEqual(kept('rating', { value: 8, scale_min: 0, scale_max: 1000 }, { min: 0, max: 10 }), { value: 8, scale_min: 0, scale_max: 10 });
  assert.deepEqual(kept('link', { text: ' Read ', url: 'https://example.com', onclick: 'x' }), { text: 'Read', url: 'https://example.com' });
  assert.deepEqual(kept('link', { text: '', url: '/pages/about' }), { text: '', url: '/pages/about' });
  assert.equal(kept('link', { text: '', url: '' }), null);
  assert.deepEqual(kept('mixed_reference', { kind: 'page', id: 'p', extra: 1 }), { kind: 'page', id: 'p' });
  assert.deepEqual(kept('list.integer', ['3', 1, 3]), [3, 1, 3]);
  assert.deepEqual(kept('list.page_reference', ['a', 'b', 'a', '']), ['a', 'b']);
});

test('what cannot be of its kind is refused', () => {
  for (const color of ['red', '#12', '#12345g', '#1234567', 'url(x)', '#fff;x']) refuses('color', color, 'customField.error.color');
  for (const moment of ['2026-12-23', '2026-12-23T09:30', '2026-02-30T09:30:00Z', 'soon', 'x'.repeat(5000)]) refuses('date_time', moment, 'customField.error.moment');
  for (const rating of [0, 6, 'x', { value: 9 }, {}, null, ''].slice(0, 5)) refuses('rating', rating, 'customField.error.rating');
  for (const url of ['javascript:alert(1)', 'data:text/html,x', '//evil.example', '/\\evil.example', '/a b', 'https://x"y', 'java\nscript:x']) {
    refuses('url', url, 'customField.error.url');
    refuses('link', { text: 'x', url }, 'customField.error.url');
  }
  refuses('link', 'https://example.com', 'customField.error.url');
  for (const mixed of ['p', { kind: 'product', id: 'p' }, { kind: 'page' }, { kind: 'page', id: '' }]) refuses('mixed_reference', mixed, 'customField.error.reference');
  refuses('list.color', '#fff', 'customField.error.list');
  refuses('list.integer', Array(129).fill(1), 'customField.error.listTooLong');
});

test('each rule takes what keeps to it and refuses the rest', () => {
  const cases = [
    ['integer', { min: 1, max: 5 }, [1, 5], { 0: 'min', 6: 'max' }],
    ['decimal', { min: 0.5, precision: 2 }, ['0.5', '1.25'], { 0.4: 'min', 1.255: 'precision' }],
    ['single_line_text', { minLength: 2, maxLength: 3 }, ['ab', 'abc'], { a: 'minLength', abcd: 'maxLength' }],
    ['single_line_text', { pattern: '^[A-Z]{2}\\d$' }, ['AB1'], { ab1: 'pattern' }],
    ['single_line_text', { choices: ['S', 'M'] }, ['S'], { L: 'choices' }],
    ['integer', { choices: ['1', '2'] }, [2], { 3: 'choices' }],
    ['date', { min: '2026-01-01', max: '2026-12-31' }, ['2026-06-01'], { '2025-12-31': 'date.min', '2027-01-01': 'date.max' }],
    ['date_time', { min: '2026-01-01T00:00:00.000Z' }, ['2026-01-01T01:00:00+01:00'], { '2025-12-31T23:59:00Z': 'date_time.min' }],
    ['url', { hosts: ['example.com'] }, ['https://example.com/a', 'https://www.example.com'], { 'https://badexample.com': 'hosts', 'https://example.com.evil.net': 'hosts' }],
  ];
  for (const [type, rules, good, bad] of cases) {
    for (const value of good) assert.notEqual(kept(type, value, rules), null);
    for (const [value, reason] of Object.entries(bad)) {
      refuses(type, value, `fieldRule.value.${reason}`, rules);
      // A list's rules hold for each value in it.
      refuses(`list.${type}`, [good[0], value], `fieldRule.value.${reason}`, rules);
    }
  }
  refuses('mixed_reference', { kind: 'blog', id: 'b' }, 'fieldRule.value.kinds', { kinds: ['page'] });
  refuses('list.integer', [1], 'fieldRule.value.listMin', { listMin: 2 });
  refuses('list.integer', [1, 2, 3], 'fieldRule.value.listMax', { listMax: 2 });
  assert.equal(kept('list.integer', [], { listMin: 2 }), null);
});

test('a rule that makes no sense is refused when it is saved, and names itself', () => {
  const rules = (type, sent) => fieldRulesFrom(sent, { name: 'F', type }, 'rules');
  const bad = [
    ['integer', { min: 5, max: 1 }, 'max', 'order'], ['integer', { min: 1.5 }, 'min', 'number'], ['decimal', { precision: 10 }, 'precision', 'whole'],
    ['single_line_text', { pattern: '(?<=a)b' }, 'pattern', 'pattern.lookAround'], ['single_line_text', { pattern: '[' }, 'pattern', 'pattern.unsupported'],
    ['single_line_text', { pattern: 'a'.repeat(201) }, 'pattern', 'pattern.tooLong'], ['single_line_text', { pattern: '(a{1000}){1000}' }, 'pattern', 'pattern.tooLarge'],
    ['single_line_text', { choices: Array.from({ length: 129 }, (_, at) => `c${at}`) }, 'choices', 'tooMany'], ['integer', { choices: ['x'] }, 'choices', 'number'],
    ['url', { hosts: ['https://example.com'] }, 'hosts', 'host'], ['file_reference', { fileKinds: ['model'] }, 'fileKinds', 'list'],
    ['date', { min: 'soon' }, 'min', 'date'], ['boolean', { min: 1 }, 'min', 'unknown'], ['integer', { pattern: 'a' }, 'pattern', 'unknown'],
    ['integer', { listMin: 1 }, 'listMin', 'unknown'], ['list.integer', { listMax: 129 }, 'listMax', 'whole'], ['rating', { min: 5, max: 5 }, 'max', 'order'],
    ['integer', { __proto__x: 1 }, '__proto__x', 'unknown'],
  ];
  for (const [type, sent, rule, reason] of bad) {
    assert.throws(() => rules(type, sent), (error) => error.field === `rules.${rule}` && error.reason === `fieldRule.error.${reason}`, `${type} ${JSON.stringify(sent)}`);
  }
  assert.deepEqual(rules('integer', { min: '', max: null, choices: [] }), {});
  assert.deepEqual(rules('integer', { min: '2' }), { min: 2 });
});

test('a type’s fields keep their rules and switches, each only where its kind can have them', () => {
  const [code, body] = entryFieldsFrom([
    { key: 'code', type: 'single_line_text', rules: { maxLength: 5 }, filterable: true, uniqueValues: true },
    { key: 'body', type: 'rich_text', filterable: true, uniqueValues: true },
  ]);
  assert.deepEqual([code.rules, code.filterable, code.uniqueValues], [{ maxLength: 5 }, true, true]);
  assert.deepEqual([body.rules, body.filterable, body.uniqueValues], [undefined, undefined, undefined]);
  assert.throws(() => entryFieldsFrom([{ key: 'a', type: 'integer', rules: { min: 'x' } }]), { field: 'fields.a.rules.min' });
});

test('every ready-made type and field is one this platform would accept', () => {
  for (const { type, fields, displayNameKey, settings } of READY_MADE_TYPES) {
    const made = entryFieldsFrom(fields.map((field) => ({ ...field, name: field.key })));
    const full = { address: null, hasPages: false, seoTitleKey: null, seoDescriptionKey: null, thumbnailKey: null, ...settings };
    assertDefinitionValid({ type, name: type, fields: made, displayNameKey });
    assertSettingsValid({ fields: made, settings: full });
    assert.deepEqual(made.map(({ rules }) => rules ?? {}), fields.map(({ rules }) => rules ?? {}));
  }
  for (const field of Object.values(READY_MADE_FIELDS).flat()) {
    assert.deepEqual(fieldRulesFrom(field.rules, { name: field.key, type: field.type }, 'rules'), field.rules ?? {});
  }
  assert.equal(freeTypeName('recipe', ['recipe', 'recipe_2']), 'recipe_3');
  assert.equal(freeTypeName('recipe', ['recipes']), 'recipe');
});

test('a field points only at records of this store, of the kinds it takes', async () => {
  const look = {
    entries: async (ids) => ids.filter((id) => id === 'ann').map((id) => ({ id, contentTypeId: 'authors', name: 'Ann', status: 'published' })),
    file: async (id) => (id === 'pdf' ? { id, mimeType: 'application/pdf' } : id === 'png' ? { id, mimeType: 'image/png' } : null),
    records: async (kind, ids) => ids.filter((id) => id === `${kind}-here`).map((id) => ({ kind, id, name: id, status: 'draft' })),
  };
  const fields = [
    ['page', 'page_reference'], ['posts', 'list.article_reference'], ['blog', 'blog_reference'], ['any', 'mixed_reference'],
    ['pages', 'list.mixed_reference', { contentTypeIds: ['recipes'] }], ['photo', 'list.file_reference', { fileKinds: ['image'] }],
  ].map(([key, type, rules = {}]) => ({ id: key, owner: 'page', namespace: 'custom', key, name: key, type, contentTypeId: null, rules }));
  const own = new RecordFields('page', { list: async () => fields }, { forOwner: async () => new Map([['page', 'gone']]) }, look);
  const entries = new MetaobjectService(
    { findById: async () => ({ id: 'def', type: 't', name: 'T', fields: fields.map((field) => ({ ...field, required: false })), hiddenFields: [], settings: {}, displayNameKey: null }) },
    { withIds: async (ids) => ids.filter((id) => id === 'ann').map((id) => ({ id, definitionId: 'authors' })), takenHandlesFor: async () => new Set(), insert: async (entry) => entry },
    { newId: () => 'n', slugify: () => 'n', disambiguate: (base) => base, emit: async () => {} },
    async () => false, undefined, look,
  );
  const good = { page: 'page-here', posts: ['article-here'], blog: 'blog-here', any: { kind: 'entry', id: 'ann' }, photo: ['png'] };
  const bad = {
    page: ['article-here', 'page-there'], posts: [['article-here', 'article-there']], blog: ['page-here'],
    any: [{ kind: 'page', id: 'blog-here' }, { kind: 'entry', id: 'bob' }, { kind: 'file', id: 'gif' }], pages: [[{ kind: 'entry', id: 'ann' }]],
  };
  const save = (values) => entries.createEntry({ definitionId: 'def', values }, EDITOR);
  const asOwn = (values) => own.prepare('p1', Object.fromEntries(Object.entries(values).map(([key, value]) => [`custom.${key}`, value])));
  for (const run of [save, asOwn]) {
    await run(good);
    for (const [key, values] of Object.entries(bad)) for (const value of values) {
      await assert.rejects(run({ [key]: value }), { status: 422, reason: 'metaobject.reference.unknown' }, `${key} ${JSON.stringify(value)}`);
    }
    await assert.rejects(run({ photo: ['png', 'pdf'] }), { reason: 'fieldRule.value.fileKinds' });
  }
  // What a record already holds may be gone, and the rest must still be saved.
  await asOwn({ page: 'gone' });
  const labels = await own.labels({ 'custom.page': 'page-here', 'custom.any': { kind: 'entry', id: 'ann' }, 'custom.photo': ['png'] }, { canSeeFiles: false });
  assert.deepEqual([labels.records.map(({ id }) => id), labels.entries.map(({ id }) => id), labels.files], [['page-here'], ['ann'], []]);
});

test('references are read out of any kind, whatever it holds', () => {
  assert.deepEqual(referencesIn('list.mixed_reference', [{ kind: 'page', id: 'a' }, null, 'x', { kind: 'nope', id: 'b' }]), [{ kind: 'page', id: 'a' }]);
  assert.deepEqual(referencesIn('single_line_text', 'a'), []);
  assert.deepEqual(rulesFor('boolean'), []);
});
