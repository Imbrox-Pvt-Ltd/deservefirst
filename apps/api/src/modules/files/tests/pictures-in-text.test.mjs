/**
 * Files · tests/pictures-in-text.test.mjs
 * Pictures an editor put in a text get sizes; every other tag stays as written.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { withPictureSizes } from '../../../../dist/modules/files/application/index.js';

const [photo, small, gif, drawing, unmeasured, clip] = [1, 2, 3, 4, 5, 6].map((n) => `aaaaaaaa-1111-4111-8111-11111111111${n}`);
const files = new Map([
  [photo, { mimeType: 'image/jpeg', width: 4000, height: 3000 }],
  [small, { mimeType: 'image/png', width: 300, height: 100 }],
  [gif, { mimeType: 'image/gif', width: 500, height: 250 }],
  [drawing, { mimeType: 'image/svg+xml', width: 640, height: 480 }],
  [unmeasured, { mimeType: 'image/jpeg', width: null, height: null }],
  [clip, { mimeType: 'video/mp4', width: null, height: null }],
]);
const at = (id, store = 's1') => `http://x/files/${store}/files/${id}-a.jpg?v=0123456789abcdef`;
const sized = (html, resizes = true) => withPictureSizes(html, 's1', files, resizes);
const attributes = (tag) => Object.fromEntries([...tag.matchAll(/([a-z-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value]));

test('a photograph is offered in the sizes a screen needs, and keeps its room', () => {
  const got = attributes(sized(`<p><img src="${at(photo)}" alt="A &quot;view&quot;"></p>`));
  assert.equal(got.src, at(photo));
  assert.equal(got.alt, 'A &quot;view&quot;');
  assert.deepEqual([got.width, got.height, got.style], ['4000', '3000', 'height: auto']);
  assert.deepEqual(got.srcset.split(', '), [400, 800, 1200, 1600, 2000].map((width) => `${at(photo)}&amp;width=${width} ${width}w`));
  assert.equal(got.sizes, '(max-width: 1000px) 100vw, 1000px');
  assert.equal(got.loading, undefined, 'the first one does not wait');
});

test('every picture after the first waits until it is near, and measures itself', () => {
  const tags = sized(`<img src="${at(photo)}"><img src="${at(photo)}"><img loading="eager" src="${at(photo)}">`).match(/<img[^>]*>/g).map(attributes);
  assert.deepEqual(tags.map(({ loading }) => loading), [undefined, 'lazy', 'eager']);
  assert.deepEqual(tags.map(({ sizes }) => sizes.startsWith('auto, ')), [false, true, false]);
});

test('a size and a place the author chose are kept', () => {
  const got = attributes(sized(`<img src="${at(photo)}" width="320" style="float: left; margin: 0 16px 16px 0">`));
  assert.deepEqual([got.width, got.height], ['320', '240']);
  assert.equal(got.style, 'float: left; margin: 0 16px 16px 0; height: auto');
  assert.equal(got.sizes, '(max-width: 320px) 100vw, 320px');
  const both = attributes(sized(`<img src="${at(photo)}" width="320" height="100">`));
  assert.deepEqual([both.width, both.height, both.style], ['320', '100', undefined]);
});

test('a small picture is never offered larger than it is', () => {
  assert.equal(attributes(sized(`<img src="${at(small)}">`)).srcset, `${at(small)}&amp;width=300 300w`);
});

test('a moving picture and a drawing keep their file', () => {
  for (const id of [gif, drawing]) {
    const got = attributes(sized(`<img src="${at(photo)}"><img src="${at(id)}">`).match(/<img[^>]*>/g)[1]);
    assert.deepEqual([got.src, got.srcset, got.loading], [at(id), undefined, 'lazy']);
    assert.ok(got.width && got.height);
  }
});

test('nothing else on the page is touched', () => {
  const kept = [
    '<img src="https://elsewhere.test/a.jpg" alt="">',
    `<img src="${at(photo, 's2')}" alt="">`,
    `<img src="https://elsewhere.test/?u=${at(photo)}&amp;x=1">`,
    `<img src="${at('aaaaaaaa-1111-4111-8111-999999999999')}">`,
    `<img src="${at(photo)}&amp;width=200" alt="">`,
    `<img class="card__image" src="${at(photo)}">`,
    `<img src="${at(photo)}" srcset="x 1x">`,
    `<img src="${at(clip)}">`,
    `<script type="application/json">{"html":"<img src=\\"${at(photo)}\\">"}</script>`,
    `&lt;img src="${at(photo)}"&gt;`,
  ].join('\n');
  assert.equal(sized(kept), kept);
});

test('without copies, or without a measure, only what is known is said', () => {
  const plain = attributes(sized(`<img src="${at(photo)}">`, false));
  assert.deepEqual([plain.srcset, plain.width], [undefined, '4000']);
  assert.equal(sized(`<img src="${at(unmeasured)}">`), `<img src="${at(unmeasured)}">`);
});

test('a page made of tags that never end is read once', () => {
  const from = performance.now();
  sized('<img a="b"'.repeat(200_000));
  sized(`<img${' a="b"'.repeat(200_000)}`);
  sized(`<img${' '.repeat(1_000_000)}`);
  assert.ok(performance.now() - from < 1000);
});
