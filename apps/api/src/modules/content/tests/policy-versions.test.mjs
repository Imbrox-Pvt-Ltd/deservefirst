/**
 * Content · tests/policy-versions.test.mjs
 * Nobody's words are replaced by somebody who has not read them, and none are gone.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { PolicyService } from '../../../../dist/modules/content/application/index.js';

const MAY = { canPublish: true };

function shop() {
  const state = { row: null, versions: [], outdated: [], meanwhile: null };
  const stale = () => Object.assign(new Error('stale'), { name: 'StaleWriteError', status: 409 });
  const service = new PolicyService(
    {
      all: async () => (state.row ? [state.row] : []),
      findByKind: async () => state.row,
      insert: async (policy) => {
        state.meanwhile?.();
        if (state.row) throw new Error('Duplicate entry');
        return (state.row = policy);
      },
      update: async (policy, expected) => {
        state.meanwhile?.();
        if (state.row.version !== expected) throw stale();
        return (state.row = policy);
      },
    },
    { newId: () => 'p1', recordTimeline: async () => {} },
    { forOwner: async () => ({}), save: async () => {}, clear: async () => {}, markOutdated: async (_id, fields) => { state.outdated.push(fields); } },
    async () => ['en', 'fr'],
    {
      append: async (revision) => { state.versions.unshift({ id: `v${state.versions.length + 1}`, createdAt: '', ...revision }); },
      list: async (id, limit = 25) => state.versions.filter(({ pageId }) => pageId === id).slice(0, limit),
      find: async (id, revisionId) => state.versions.find((one) => one.pageId === id && one.id === revisionId) ?? null,
    },
    async (id) => `Name of ${id}`,
  );
  const save = (version, body, author = 'ana') => service.save('refund', { version, body }, MAY, author);
  return { state, service, save };
}
const conflict = { name: 'StaleWriteError', status: 409 };

test('a save from an older copy is refused, and so is one that names no copy', async () => {
  const { state, save } = shop();
  await save(0, '<p>One.</p>');
  await save(1, '<p>Two.</p>', 'ben');
  for (const version of [0, 1, 3, -1, Number.NaN]) await assert.rejects(save(version, '<p>Mine.</p>'), conflict);
  assert.deepEqual([state.row.body, state.row.version], ['<p>Two.</p>', 2]);
});

test('two who save at the same moment: one is kept, the other is told', async () => {
  const { state, save } = shop();
  // Between reading the row and writing it, where a check beforehand sees nothing.
  state.meanwhile = () => { state.meanwhile = null; state.row = { id: 'p9', policyType: 'refund', handle: 'refund-policy', title: 'T', body: 'Theirs', version: 1 }; };
  await assert.rejects(save(0, '<p>Mine.</p>'), conflict);
  assert.equal(state.row.body, 'Theirs');
  state.meanwhile = () => { state.meanwhile = null; state.row = { ...state.row, body: 'Theirs again', version: 2 }; };
  await assert.rejects(save(1, '<p>Mine.</p>'), conflict);
  assert.equal(state.row.body, 'Theirs again');
  assert.equal(state.versions.length, 0, 'a refused save is no version');
});

test('every version can be put back, as a new one', async () => {
  const { state, service, save } = shop();
  await save(0, '<p>One.</p>');
  await save(1, '<p>Two.</p>', 'ben');
  const list = await service.revisionsFor('refund');
  assert.deepEqual(list.map(({ pageVersion, body, authorName }) => [pageVersion, body, authorName]),
    [[2, '<p>Two.</p>', 'Name of ben'], [1, '<p>One.</p>', 'Name of ana']]);
  const back = await service.restoreRevision('refund', list[1].id, MAY, 'ana');
  assert.deepEqual([back.body, back.version], ['<p>One.</p>', 3]);
  assert.deepEqual((await service.revisionsFor('refund')).map(({ reason, restoredFromVersion }) => [reason, restoredFromVersion]),
    [['restored', 1], ['saved', null], ['saved', null]]);
  assert.deepEqual(state.outdated.at(-1), ['body']);
  await assert.rejects(service.restoreRevision('refund', 'v99', MAY), { status: 404 });
  await assert.rejects(service.restoreRevision('refund', list[1].id, { canPublish: false }), { reason: 'content.live.always' });
});

test('words written before versions were kept are in the list after the next save', async () => {
  const { state, service, save } = shop();
  state.row = { id: 'p1', policyType: 'refund', handle: 'refund-policy', title: 'Refunds', body: 'Old words', version: 7 };
  await save(7, '<p>New.</p>');
  assert.deepEqual((await service.revisionsFor('refund')).map(({ pageVersion, body }) => [pageVersion, body]),
    [[8, '<p>New.</p>'], [7, '<p>Old words</p>']]);
});

test('a policy nobody has written has no versions', async () => {
  const { service } = shop();
  assert.deepEqual([await service.revisionsFor('refund'), await service.revisionsFor('nonsense')], [[], []]);
});
