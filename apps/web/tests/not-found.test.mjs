/**
 * Web · tests/not-found.test.mjs
 * An address with nothing behind it gets our page, not the framework's.
 * Layer: test.
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import { EN } from '../../../packages/ui/src/i18n/en.ts';
import { FR } from '../../../packages/ui/src/i18n/fr.ts';
import { element, mount, one, source, text } from './mount.mjs';

const { renderToStaticMarkup } = createRequire(import.meta.url)('react-dom/server');
const { default: NotFound } = source('app/not-found.tsx');

test('the page speaks from the catalogue and leads somewhere', async () => {
  const unmount = await mount(element(NotFound));
  assert.equal(one('Page').title, 'notFound.title');
  assert.match(text(), /notFound\.body/);
  assert.equal(one('Button').url, '/');
  for (const key of ['notFound.title', 'notFound.body', 'notFound.home']) {
    assert.ok(EN[key] && FR[key] && EN[key] !== FR[key], key);
  }
  await unmount();
});

test('inside a frame it stands in the frame, and brings no second main region', async () => {
  for (const [place, mains] of [
    ['app/not-found.tsx', 1], ['app/store/[handle]/not-found.tsx', 0], ['app/platform/not-found.tsx', 0],
    ['app/partners/[partnerId]/not-found.tsx', 0], ['app/dashboard/[orgId]/not-found.tsx', 0],
  ]) {
    const drawn = renderToStaticMarkup(element(source(place).default));
    assert.equal(drawn.split('<main').length - 1, mains, place);
  }
});
