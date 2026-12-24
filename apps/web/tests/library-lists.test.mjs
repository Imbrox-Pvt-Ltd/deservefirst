/**
 * Web · tests/library-lists.test.mjs
 * What the files and redirects lists make of an address, a type and a day.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { SORTS, apiSearchOf, downloadOf, formatOf, searchOf, sortOf, sortParts, viewFrom } from '../lib/media.ts';
import { addedSince, addedWithinFrom } from '../lib/redirects.ts';

test('a file is asked for as a download without losing its version', () => {
  assert.equal(downloadOf({ url: 'http://x.test/a.png?v=1' }), 'http://x.test/a.png?v=1&download=1');
  assert.equal(downloadOf({ url: 'http://x.test/a.png' }), 'http://x.test/a.png?download=1');
});

test('a type is written the way people name it', () => {
  const written = ['image/jpeg', 'image/svg+xml', 'application/pdf', 'video/quicktime', 'audio/mpeg', 'text/plain'].map(formatOf);
  assert.deepEqual(written, ['JPEG', 'SVG', 'PDF', 'MOV', 'MP3', 'TXT']);
});

test('the date filter begins where its name says, and an unknown one narrows nothing', () => {
  assert.equal(addedSince('week', new Date('2026-12-25T10:00:00.000Z')), '2026-12-18T10:00:00.000Z');
  assert.equal(addedWithinFrom('month'), 'month');
  assert.equal(addedWithinFrom('for-ever'), '');
  assert.equal(addedWithinFrom(null), '');
});

test('every order of the library is a field and a direction, and back', () => {
  for (const sort of SORTS) {
    const { selected, direction } = sortParts(sort);
    assert.equal(sortOf(selected, direction), sort);
  }
});

test('a view of one’s own stays open while it is narrowed further, and is not taken for a folder', () => {
  const view = viewFrom({ view: 'v1', kind: 'image', folder: 'f1' });
  assert.equal(searchOf(view), 'folder=f1&kind=image&view=v1');
  assert.doesNotMatch(apiSearchOf(view), /view/);
});
