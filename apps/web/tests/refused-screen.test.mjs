/**
 * Web · tests/refused-screen.test.mjs
 * A screen somebody has no right to does not tell them to try again in a moment.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { element, mount, source } from './mount.mjs';

const { ErrorState } = source('components/ErrorState.tsx');
const below = (node) => node.childNodes.flatMap((child) => [child, ...below(child)]);
const lines = () => below(document.body).filter((node) => node.nodeName === 'P').map((node) => node.textContent);

let unmount = async () => {};
afterEach(() => unmount());
const open = async (message, hint = 'error.hint.temporary') => {
  unmount = await mount(element(ErrorState, { pageTitle: 'error.page.messages', title: 'error.load', message, hint }));
};

test('a missing right is said, without the hint that it will pass', async () => {
  await open('access.denied.permissionMissing');
  assert.equal(lines().length, 1, lines().join(' | '));
});

test('a failure that may pass still says so', async () => {
  await open('error.unknown');
  assert.equal(lines().length, 2, lines().join(' | '));
});
