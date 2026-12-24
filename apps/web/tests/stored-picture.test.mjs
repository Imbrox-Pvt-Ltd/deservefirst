/**
 * Web · tests/stored-picture.test.mjs
 * A picture whose file is gone is said to be, and a new one in its place is shown.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, element, mount, source } from './mount.mjs';

const { StoredPicture } = source('components/content/StoredPicture.tsx');
const below = (node) => node.childNodes.flatMap((child) => [child, ...below(child)]);
const found = (name) => below(document.body).filter((node) => node.nodeName === name);

let unmount = async () => {};
afterEach(() => unmount());

test('a sentence takes the place of a picture that cannot be shown, until another is chosen', async () => {
  const { useState } = await import('react');
  let turn;
  function Screen() {
    const [src, set] = useState('/a.jpg');
    turn = set;
    return element(StoredPicture, { src, alt: 'Hills' });
  }
  unmount = await mount(element(Screen));
  const [picture] = found('IMG');
  const kept = Object.keys(picture).find((key) => key.startsWith('__reactProps'));
  await act(() => picture[kept].onError());
  assert.equal(found('IMG').length, 0);
  assert.match(document.body.textContent, /richtext\.image\.missing/);
  await act(() => turn('/b.jpg'));
  assert.equal(found('IMG').length, 1);
});
