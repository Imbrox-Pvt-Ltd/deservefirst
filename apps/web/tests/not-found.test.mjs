/**
 * Web · tests/not-found.test.mjs
 * An address with nothing behind it gets our page, not the framework's.
 * Layer: test.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { EN } from '../../../packages/ui/src/i18n/en.ts';
import { FR } from '../../../packages/ui/src/i18n/fr.ts';
import { element, mount, one, source, text } from './mount.mjs';

const { default: NotFound } = source('app/not-found.tsx');

test('the page speaks from the catalogue and leads somewhere', async () => {
  const unmount = await mount(element(NotFound));
  assert.match(text(), /notFound\.title.*notFound\.body/s);
  assert.equal(one('Button').url, '/');
  for (const key of ['notFound.title', 'notFound.body', 'notFound.home']) {
    assert.ok(EN[key] && FR[key] && EN[key] !== FR[key], key);
  }
  await unmount();
});
