/**
 * Web · tests/blog-redirects.test.mjs
 * A blog whose address changes keeps its old links, unless somebody says no.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, element, mount, one, source } from './mount.mjs';

const seo = { title: null, description: null, canonicalUrl: null, noIndex: false, noFollow: false };
const blog = { id: 'b1', version: 1, title: 'News', handle: 'news', commentPolicy: 'disabled', templateSuffix: null, seo };
const screen = (more = {}) => element(source('components/BlogDetail.tsx').BlogDetail, {
  handle: 'shop', blog, seo, templates: [], rights: { manage: true, publish: true }, postCount: 240, ...more,
});
const box = (key) => one('Checkbox', ({ label }) => label.startsWith(key));
const says = (sentence) => all('Text').some(({ children }) => children === sentence);
const save = () => act(() => one('ContextualSaveBar').saveAction.onAction());
const sent = () => asked.filter(({ method }) => method === 'PATCH').map(({ body }) => body);
const answer = ({ method, body }) => (method === 'PATCH' ? { ...blog, ...body, version: body.version + 1 } : []);

const moveTo = async (handle) => {
  if (all('TextField').every(({ label }) => label !== 'page.field.handle')) {
    await act(() => one('Button', ({ children }) => children === 'cms.listing.edit').onClick());
  }
  await act(() => one('TextField', ({ label }) => label === 'page.field.handle').onChange(handle));
};

let leave = async () => {};
afterEach(() => leave());

test('both boxes start ticked, with what they do and for how many posts', async () => {
  api(answer);
  leave = await mount(screen());
  await moveTo('stories');
  assert.equal(box('cms.redirect.one').checked, true);
  assert.equal(box('cms.redirect.posts').checked, true);
  assert.ok(says('cms.redirect.blog.many {"count":240}'));
  await save();
  assert.deepEqual(sent(), [{ version: 1, handle: 'stories', createRedirect: true, createPostRedirects: true }]);
});

test('an unticked box is obeyed once, and the next change starts ticked again', async () => {
  api(answer);
  leave = await mount(screen());
  await moveTo('stories');
  await act(() => box('cms.redirect.posts').onChange(false));
  await save();
  await moveTo('tales');
  await save();
  assert.deepEqual(sent().map(({ createRedirect, createPostRedirects }) => [createRedirect, createPostRedirects]), [[true, false], [true, true]]);
});

test('one post, no post and a count that could not be read each have their sentence', async () => {
  for (const [postCount, sentence] of [
    [1, 'cms.redirect.blog.one {"count":1}'], [0, 'cms.redirect.blog'], [null, 'cms.redirect.blog'],
  ]) {
    api(answer);
    leave = await mount(screen({ postCount }));
    await moveTo('stories');
    assert.ok(says(sentence), sentence);
    await leave();
  }
  leave = async () => {};
});
