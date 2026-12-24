/**
 * Content · tests/earlier-handles.test.mjs
 * A rename leaves the old handle behind, and never fails because of it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { rememberHandle } from '../../../../dist/modules/content/application/earlier-handles.js';
import { BlogService, MenuService } from '../../../../dist/modules/content/application/index.js';

const PUBLISHER = { canPublish: true };

const holding = (row) => ({
  findById: async (id) => (id === row.id ? { ...row } : null),
  update: async (next) => ({ ...(row = next) }),
  takenHandles: async () => new Set(),
});

const services = (earlier) => ({
  blog: new BlogService(
    holding({ id: 'b1', title: 'News', handle: 'news', commentPolicy: 'moderated', version: 1 }),
    undefined, undefined, undefined, undefined, { earlier },
  ),
  menu: new MenuService(holding({ id: 'm1', title: 'Links', handle: 'links', items: [], version: 1 }), {
    earlier, changed: async () => {}, remove: async () => {},
    targets: { resolve: async () => new Map(), offered: async () => [], search: async () => [] },
  }),
});

test('a blog and a menu are remembered by the handle they gave up', async () => {
  const kept = [];
  const { blog, menu } = services({ remember: async (entry) => void kept.push(entry) });
  await blog.update('b1', 1, { title: 'Daily news' }, PUBLISHER);
  assert.deepEqual(kept, [], 'the name alone changed');
  await blog.update('b1', 1, { handle: 'journal' }, PUBLISHER);
  await menu.save('m1', 1, { handle: 'elsewhere' }, PUBLISHER);
  assert.deepEqual(kept, [
    { kind: 'blog', was: 'news', subjectId: 'b1' },
    { kind: 'menu', was: 'links', subjectId: 'm1' },
  ]);
});

test('a rename that was saved is not refused because this could not be', async (t) => {
  const said = t.mock.method(console, 'warn', () => {});
  const { blog } = services({ remember: async () => { throw new Error('no table'); } });
  assert.equal((await blog.update('b1', 1, { handle: 'journal' }, PUBLISHER)).handle, 'journal');
  assert.equal(said.mock.callCount(), 1);
  await rememberHandle(undefined, PUBLISHER, { kind: 'page', was: 'a', subjectId: 'p' });
});

test('a writer renaming a draft does not take a name from what is live', async () => {
  const kept = [];
  const port = { remember: async (entry) => void kept.push(entry) };
  const entry = { kind: 'page', was: 'about', subjectId: 'draft' };
  await rememberHandle(port, { canPublish: false }, entry);
  assert.deepEqual(kept, []);
  await rememberHandle(port, PUBLISHER, entry);
  assert.deepEqual(kept, [entry]);
});
