/**
 * Web · tests/media.test.mjs
 * What a library URL means, what a picker offers, and that every value a filter
 * or a refusal can take has words in both languages.
 * Layer: test.
 */

import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

import { EN } from '../../../packages/ui/src/i18n/en.ts';
import { FR } from '../../../packages/ui/src/i18n/fr.ts';
import * as media from '../lib/media.ts';

test('a view survives its own URL, and an unknown value falls back', () => {
  const view = media.viewFrom({ query: ' a&b ', kind: 'image', size: 'medium', usedIn: 'none', alt: 'missing', sort: 'name-desc', layout: 'grid', page: '3', status: 'archived' });
  assert.deepEqual(media.viewFrom(Object.fromEntries(new URLSearchParams(media.searchOf(view)))), view);
  assert.equal(media.searchOf(media.viewFrom({})), '');
  const odd = media.viewFrom({ kind: 'nope', sort: 'nope', page: '-4', size: '__proto__' });
  assert.deepEqual([odd.kind, odd.sort, odd.page, odd.size], ['', 'newest', 1, '']);
});

test('a size range is sent to the API as bytes', () => {
  const search = new URLSearchParams(media.apiSearchOf(media.viewFrom({ size: 'medium' }), 24));
  assert.deepEqual([search.get('minBytes'), search.get('maxBytes'), search.get('pageSize')], ['1048576', '5242880', '24']);
  assert.equal(search.has('size'), false);
});

test('accept is matched on the whole type', () => {
  assert.equal(media.isAccepted('image/png', 'image/*'), true);
  assert.equal(media.isAccepted('image/png', 'application/pdf, image/png'), true);
  assert.equal(media.isAccepted('imagery/png', 'image/*'), false);
  assert.equal(media.isAccepted('text/plain', undefined), true);
});

test('a thumbnail keeps the version already in the address', () => {
  assert.equal(media.thumbnailOf({ url: '/f/a.png?v=1', mimeType: 'image/png' }, 80), '/f/a.png?v=1&width=80');
  assert.equal(media.thumbnailOf({ url: '/f/a.svg?v=1', mimeType: 'image/svg+xml' }, 80), '/f/a.svg?v=1');
});

test('a refusal is said in words, and one without a key keeps the server\'s', () => {
  const t = (key) => (key === 'files.error.svg' ? 'words' : key);
  assert.equal(media.failureText(t, { error: 'raw', reason: 'files.error.svg' }), 'words');
  assert.equal(media.failureText(t, { error: 'raw', reason: 'no.such.key' }), 'raw');
});

test('every kind of use the API can name leads to a screen that exists', () => {
  const ports = readFileSync(new URL('../../api/src/modules/files/application/ports.ts', import.meta.url), 'utf8');
  const kinds = [.../USAGE_KINDS = \[([^\]]+)\]/.exec(ports)[1].matchAll(/'(\w+)'/g)].map((match) => match[1]);
  assert.deepEqual([...media.USAGE_KINDS], kinds);

  /** The page file an address lands on, following `[param]` folders, or null. */
  const screenOf = (path) => {
    let folders = [new URL('../app/', import.meta.url)];
    for (const part of path.split('?')[0].split('/').filter(Boolean)) {
      folders = folders.flatMap((folder) =>
        readdirSync(folder, { withFileTypes: true })
          .filter((entry) => entry.isDirectory() && (entry.name === part || entry.name.startsWith('[')))
          .sort((left, right) => Number(right.name === part) - Number(left.name === part))
          .slice(0, 1)
          .map((entry) => new URL(`${encodeURIComponent(entry.name)}/`, folder)));
    }
    return folders.some((folder) => existsSync(new URL('page.tsx', folder)));
  };
  assert.equal(screenOf('/store/s/content/articles/b/posts/p'), false, 'the old address');
  for (const kind of kinds.filter((value) => value !== 'other')) {
    const path = media.usagePath('s', { kind, id: 'x', parentId: 'd', title: '' });
    assert.ok(path && screenOf(path), `${kind}: ${path}`);
  }
  assert.match(media.usagePath('s', { kind: 'post', id: 'x', parentId: 'd' }), /\/content\/articles\/x$/);
  assert.match(media.usagePath('s', { kind: 'theme', id: 'x', parentId: null }), /\/themes\/editor\?theme=x$/);
});

test('a store without products is not offered them as a filter', () => {
  const access = (catalog) => ['content', 'storefront', 'catalog'].map((id) => ({ id, available: id !== 'catalog' || catalog, routes: [] }));
  assert.deepEqual(media.usedInChoices(access(false)), ['any', 'none', 'post', 'page', 'theme']);
  assert.deepEqual(media.usedInChoices(access(true)), [...media.USED_IN]);
});

test('a video has its own limit', () => {
  const limits = { maxBytes: 20, maxVideoBytes: 1024 };
  assert.equal(media.sizeRefusal({ size: 1000, type: 'video/mp4' }, limits), null);
  assert.equal(media.sizeRefusal({ size: 1000, type: 'image/png' }, limits).reason, 'files.error.tooLarge');
  assert.equal(media.sizeText(1024 ** 3, 'en-US'), '1\u00a0GB');
});

test('a size reads properly at 0 and 1, and is the same text on the server and in a browser', () => {
  const stored = (bytes, locale, words) =>
    words[`files.storage.used.${media.sizePlural(bytes, locale)}`].replace('{used}', media.sizeText(bytes, locale)).replaceAll('\u00a0', ' ');
  const sizes = [0, 1, 2, 1.2 * 1024 ** 2, 42 * 1024];
  assert.deepEqual(sizes.map((size) => stored(size, 'fr', FR)),
    ['0 octet stocké', '1 octet stocké', '2 octets stockés', '1,2 Mo stocké', '42 ko stockés']);
  assert.deepEqual(sizes.map((size) => stored(size, 'en', EN)),
    ['0 bytes stored', '1 byte stored', '2 bytes stored', '1.2 MB stored', '42 kB stored']);
  assert.deepEqual([0, 1, 2].map((count) => FR[`files.count.${media.pluralOf(count, 'fr')}`]), ['{count} fichier', '{count} fichier', '{count} fichiers']);
  assert.deepEqual([0, 1, 2].map((count) => EN[`files.count.${media.pluralOf(count, 'en')}`]), ['{count} files', '{count} file', '{count} files']);
  // Which space goes before the unit varies by engine; only one kind may leave here.
  for (const locale of ['fr', 'fr-CA', 'en']) for (const size of [5, 1023 * 1024]) {
    assert.doesNotMatch(media.sizeText(size, locale), /[^\S\u00a0]/);
  }
});

test('every filter value, use and refusal is written in both languages', () => {
  const keys = [
    ...media.KINDS.map((value) => `files.kind.${value}`),
    ...Object.keys(media.SIZES).map((value) => `files.size.${value}`),
    ...media.USED_IN.map((value) => `files.usedIn.${value}`),
    ...media.ALTS.map((value) => `files.alt.${value}`),
    ...media.SORT_FIELDS.map(({ id }) => `files.sort.by.${id}`),
    ...media.USAGE_KINDS.map((value) => `files.used.${value}`),
    ...['waiting', 'sending', 'checking', 'done'].map((value) => `files.upload.state.${value}`),
  ];
  for (const file of ['domain/file.ts', 'domain/svg.ts', 'infrastructure/upload-spool.ts', 'application/file-service.ts']) {
    const source = readFileSync(new URL(`../../api/src/modules/files/${file}`, import.meta.url), 'utf8');
    keys.push(...source.matchAll(/'(files\.error\.[a-zA-Z]+)'/g).map((match) => match[1]));
  }
  assert.ok(keys.length > 30);
  for (const key of keys) for (const catalogue of [EN, FR]) assert.ok(catalogue[key], key);
});
