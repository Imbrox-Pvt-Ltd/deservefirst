/**
 * Web · tests/blog-draft.test.mjs
 * What somebody writes for a blog is kept on the device like the text of a post.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { device } from './device.mjs';
import { act, all, api, asked, element, mount, one, source, text } from './mount.mjs';

const { DraftsOf } = source('components/platform/DeviceDraft.tsx');
const { UnsavedGuardProvider } = source('components/platform/UnsavedGuard.tsx');
const { BlogDetail } = source('components/BlogDetail.tsx');

const NOTE = '<p>Stored</p>';
const own = { 'custom.about': NOTE };
const BLOG = {
  id: 'b1', version: 1, title: 'News', handle: 'news', commentPolicy: 'disabled', templateSuffix: null, fields: own,
};
const fields = {
  definitions: [{
    id: 'n', owner: 'blog', namespace: 'custom', key: 'about', name: 'about', description: null, type: 'multi_line_text',
    contentTypeId: null, onStorefront: true, version: 1,
  }],
  values: own, entries: [], files: [],
};
const rights = { manage: true, publish: true, comments: true };
const listing = { title: '', description: '', canonicalUrl: null, noIndex: false, noFollow: false };

let here;
let leave;
beforeEach(() => {
  here = device();
  api(({ body }) => ({ ...BLOG, ...body, fields: { ...own, ...body?.fields }, version: 2 }));
});
afterEach(async () => { await leave?.(); leave = null; });

const show = async (screen, person = 'ann') => {
  leave = await mount(element(UnsavedGuardProvider, null, element(DraftsOf, { person, store: 's1' }, screen)));
  await act(() => {});
};
const open = (blog = BLOG, person = 'ann') => show(element(BlogDetail, {
  handle: 'shop', blog, seo: blog && listing, templates: [], rights, fields: { ...fields, values: blog?.fields ?? {} },
}), person);
const crash = async () => { await here.crash(leave); leave = null; };
const field = (label) => one('TextField', (props) => props.label === label);
const type = (label, value) => act(() => field(label).onChange(value));
const buttons = (words) => all('Button', ({ children }) => children === words);

test("a long text in a blog's own field is offered after the tab died, put back, saved and forgotten", async () => {
  await open();
  await type('about', 'An hour of work');
  await crash();
  await open();
  assert.equal(field('about').value, NOTE);
  await act(() => buttons('unsaved.device.restore')[0].onClick());
  assert.equal(field('about').value, 'An hour of work');
  await act(() => one('ContextualSaveBar').saveAction.onAction());
  assert.deepEqual(asked.findLast(({ method }) => method === 'PATCH').body.fields, { 'custom.about': 'An hour of work' });
  await here.written();
  assert.deepEqual([here.drafts(), buttons('unsaved.device.restore').length], [0, 0]);
});

test('a blog nobody has saved yet is kept as well, and nobody else on the device is told', async () => {
  await open(null);
  await type('blogs.field.title', 'Recipes');
  await crash();
  await open(null, 'ben');
  assert.equal(buttons('unsaved.device.restore').length, 0);
  await leave();
  await open(null);
  await act(() => buttons('unsaved.device.restore')[0].onClick());
  assert.equal(field('blogs.field.title').value, 'Recipes');
});

test('a text saved by somebody else meanwhile stays, and mine can be copied', async () => {
  await open();
  await type('about', 'Mine');
  await crash();
  await open({ ...BLOG, version: 2, fields: { 'custom.about': 'Theirs' } });
  assert.equal(field('about').value, 'Theirs');
  assert.deepEqual([buttons('unsaved.device.restore').length, buttons('unsaved.device.copy').length], [0, 1]);
  assert.match(text(), /unsaved\.device\.behind/);
});
