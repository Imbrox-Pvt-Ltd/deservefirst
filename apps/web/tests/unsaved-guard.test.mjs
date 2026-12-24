/**
 * Web · tests/unsaved-guard.test.mjs
 * Every way out of an unsaved form asks, and asks once.
 *
 * The history below behaves as the browser's does: a move happens first and is
 * announced afterwards, and a move back made by the guard is announced too. There
 * is no Navigation API in it, as in Firefox 146: nothing may depend on one.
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

/** The tab's history: each entry's address and state. */
let entries;
let index;
const show = () => Object.assign(window.location, { pathname: entries[index].url, search: '' });
const move = (by) => {
  index += by;
  show();
  // The router's own listener: hearing it is the screen being left.
  window.emit('popstate', { state: entries[index].state });
};
/** As the router adds a screen, or changes the one that is open. */
const goTo = (url) => window.history.pushState({ __NA: true }, '', url);
Object.defineProperty(window.history, 'state', { get: () => entries[index].state });
window.history.pushState = (state, _, url) => {
  entries = [...entries.slice(0, index + 1), { url, state }];
  index += 1;
  show();
};
window.history.replaceState = (state, _, url) => {
  entries[index] = { url: url ?? entries[index].url, state };
};
window.history.go = (by) => setTimeout(() => move(by));
const travel = (by) => act(() => move(by));

const router = () => void routed.push(entries[index].url);
beforeEach(() => {
  routed = [];
  left = 0;
  entries = [{ url: '/before', state: { __NA: true } }, { url: '/start', state: { __NA: true } }];
  index = 1;
  window.addEventListener('popstate', router);
});
afterEach(async () => {
  window.removeEventListener('popstate', router);
  await unmount();
});

/** A list, the form, and a screen after it that was gone back from. */
async function openBetweenTwo() {
  const list = await mount(element(UnsavedGuardProvider, null, null));
  goTo('/list');
  goTo('/form');
  goTo('/next');
  move(-1);
  routed.length = 0;
  await list();
  await open(true);
}

for (const [name, by] of [['Back', -1], ['Forward', 1]]) {
  test(`${name} asks once, stays put, asks once again, and goes when told to`, async () => {
    await openBetweenTwo();
    for (let turn = 0; turn < 2; turn += 1) {
      await travel(by);
      assert.equal(questions().length, 1);
      assert.equal(entries[index].url, '/form');
      await act(() => questions()[0].secondaryAction.onAction());
      assert.equal(questions().length, 0);
    }
    assert.deepEqual(routed, [], 'the router never heard of it');

    await travel(by);
    await act(() => questions()[0].primaryAction.onAction());
    assert.equal(questions().length, 0, 'not asked a second time on the way out');
    assert.deepEqual(routed, [by < 0 ? '/list' : '/next']);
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
  assert.deepEqual(routed, ['/before']);
});

test('several screens back is undone by as many', async () => {
  await openBetweenTwo();
  await travel(-2);
  assert.equal(entries[index].url, '/form');
  await act(() => questions()[0].primaryAction.onAction());
  assert.deepEqual(routed, ['/start']);
});

test('the router replacing the open screen does not lose the count', async () => {
  await openBetweenTwo();
  window.history.replaceState({ __NA: true }, '', '/form');
  await travel(-1);
  assert.equal(questions().length, 1);
  assert.equal(entries[index].url, '/form');
});

test('a jump within the page, and Back from it, is not leaving', async () => {
  await openBetweenTwo();
  // What a link to `#main` does: an entry with no state, announced at once.
  entries = [...entries.slice(0, index + 1), { url: '/form', state: null }];
  await travel(1);
  await travel(-1);
  assert.equal(questions().length, 0);
  await travel(-1);
  assert.equal(questions().length, 1, 'and Back out of the form still asks');
  assert.equal(entries[index].url, '/form');
});

test('agreeing to leave is told to the form, and staying is not', async () => {
  let lost = 0;
  const onLost = () => { lost += 1; };
  function Losing() {
    leave = useLeave();
    useUnsavedChanges(true, { onLost });
    return null;
  }
  unmount = await mount(element(UnsavedGuardProvider, null, element(Losing)));
  await act(() => leave(() => {}));
  await act(() => questions()[0].secondaryAction.onAction());
  assert.equal(lost, 0);
  await act(() => leave(() => {}));
  await act(() => questions()[0].primaryAction.onAction());
  assert.equal(lost, 1);
});

/** A form that saves by itself, as the theme editor does. */
async function openSettling(settle) {
  function Settling() {
    leave = useLeave();
    useUnsavedChanges(true, { settle });
    return null;
  }
  unmount = await mount(element(UnsavedGuardProvider, null, element(Settling)));
}

test('a form that can finish by itself is finished before the screen is left, and nobody is asked', async () => {
  const order = [];
  await openSettling(async () => { order.push('sent'); return true; });
  await act(() => leave(() => order.push('left')));
  assert.deepEqual(order, ['sent', 'left']);
  assert.equal(questions().length, 0);
});

test('Back waits for it too', async () => {
  const list = await mount(element(UnsavedGuardProvider, null, null));
  goTo('/list');
  goTo('/form');
  await list();
  const during = [];
  await openSettling(async () => { during.push(entries[index].url, ...routed); return true; });
  routed.length = 0;
  await travel(-1);
  await act(() => {});
  assert.equal(during[0], '/form', 'still on the form while it is sent');
  assert.deepEqual(routed, ['/list']);
});

test('when it cannot finish, the question is asked', async () => {
  for (const settle of [async () => false, async () => { throw new Error('offline'); }]) {
    await openSettling(settle);
    await act(() => leave(() => { left += 1; }));
    assert.equal(questions().length, 1);
    assert.equal(left, 0);
    await unmount();
  }
  await openSettling(async () => true);
});
