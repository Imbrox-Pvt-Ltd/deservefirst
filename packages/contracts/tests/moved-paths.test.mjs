/**
 * Contracts · tests/moved-paths.test.mjs
 * A moved address leads to the present one in one step, with everything it carried.
 * Layer: contracts (tests).
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MOVED_PATHS, movedAddress, settingsPaths, settingsSectionAt } from '../dist/index.js';

const sample = (pattern) => pattern.replace(/:(\w+)/g, 'a-$1').replace('*', 'x/y');

test('every move is made in one step and keeps the query', () => {
  for (const { from, to } of MOVED_PATHS) {
    assert.equal(movedAddress(`${sample(from)}?q=a%26b&q=c#d`), `${sample(to)}?q=a%26b&q=c#d`);
    assert.equal(movedAddress(sample(to)), null, `${to} is where it stays`);
    if (from.endsWith('/*')) assert.equal(movedAddress(sample(from).replace('/x/y', '')), sample(to).replace('/x/y', ''));
    else assert.equal(movedAddress(`${sample(from)}/more`), null, `${from} has nothing below it`);
  }
});

test('only the place of a word counts, not the word', () => {
  for (const path of ['/store/blogs', '/store/blogs/pages', '/store/preferences', '/store/a/content/blogs', '/store/a/pages/navigation', '/', '']) {
    assert.equal(movedAddress(path), null, path);
  }
});

test('the theme of the editor goes from the query into the address', () => {
  const at = (query) => movedAddress(`/store/a/themes/editor${query}`);
  assert.equal(at('?theme=t1&template=index&resource=r%261'), '/store/a/themes/t1/editor?template=index&resource=r%261');
  assert.equal(at(''), '/store/a/themes/current/editor');
  // Never out of the store.
  assert.equal(at('?theme=..'), '/store/a/themes/current/editor');
  assert.equal(at('?theme=%2F%2Felsewhere.test'), '/store/a/themes/%2F%2Felsewhere.test/editor');
});

test('a section and its address find each other', () => {
  for (const [section, address] of [['policies', 'legal'], ['billing', 'organization-billing'], ['general', 'general']]) {
    assert.equal(settingsPaths.section('a', section), `/store/a/settings/${address}`);
    assert.equal(settingsSectionAt(address), section);
  }
});
