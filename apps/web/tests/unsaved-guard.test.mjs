/**
 * Web · tests/unsaved-guard.test.mjs
 * Every way out of an unsaved form asks, and asks once.
 *
 * The history below behaves as the browser's does: a move happens first and is
 * announced afterwards, and a move back made by the guard is announced too.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { act, all, element, mount, window } from './mount.mjs';
import * as harness from './mount.mjs';

const { UnsavedGuardProvider, useLeave, useUnsavedChanges } = harness.source('components/platform/UnsavedGuard.tsx');

let leave;
let unmount;
let routed;
let left;

function Form({ dirty }) {
  leave = useLeave();
  useUnsavedChanges(dirty);
  return null;
}

const open = async (dirty) => {
  unmount = await mount(element(UnsavedGuardProvider, null, element(Form, { dirty })));
};
const questions = () => all('Modal', (props) => props.open && props.title === 'platform.leave.title');
const move = (by) => {
  window.navigation.currentEntry = { index: window.navigation.currentEntry.index + by };
  // The router's own listener: hearing it is the screen being left.
  window.emit('popstate');
};
const travel = (by) => act(() => move(by));

const router = () => void routed.push(window.navigation.currentEntry.index);
beforeEach(() => {
  routed = [];
  left = 0;
  window.navigation = { currentEntry: { index: 5 } };
  window.history.go = (by) => setTimeout(() => move(by));
  window.addEventListener('popstate', router);
});
afterEach(async () => {
  window.removeEventListener('popstate', router);
  await unmount();
});

for (const [name, by] of [['Back', -1], ['Forward', 1]]) {
  test(`${name} asks once, stays put, asks once again, and goes when told to`, async () => {
    await open(true);
    for (let turn = 0; turn < 2; turn += 1) {
      await travel(by);
      assert.equal(questions().length, 1);
      assert.equal(window.navigation.currentEntry.index, 5);
      await act(() => questions()[0].secondaryAction.onAction());
      assert.equal(questions().length, 0);
    }
    assert.deepEqual(routed, [], 'the router never heard of it');

    await travel(by);
    await act(() => questions()[0].primaryAction.onAction());
    assert.equal(questions().length, 0, 'not asked a second time on the way out');
    assert.deepEqual(routed, [5 + by]);
  });
}

test('a move through the shell asks once and runs once', async () => {
  await open(true);
  await act(() => leave(() => { left += 1; }));
  assert.equal(questions().length, 1);
  assert.equal(left, 0);
  await act(() => questions()[0].primaryAction.onAction());
  assert.equal(questions().length, 0);
  assert.equal(left, 1);
});

test('leaving the document is the browser’s question, and only its question', async () => {
  await open(true);
  assert.equal(window.emit('beforeunload').event.defaultPrevented, true);
  assert.equal(questions().length, 0);
});

test('nothing unsaved, nothing asked', async () => {
  await open(false);
  await act(() => leave(() => { left += 1; }));
  await travel(-1);
  assert.equal(window.emit('beforeunload').event.defaultPrevented, false);
  assert.equal(questions().length, 0);
  assert.equal(left, 1);
  assert.deepEqual(routed, [4]);
});
