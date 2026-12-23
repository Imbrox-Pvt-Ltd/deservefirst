/**
 * Web · tests/save-bar.test.mjs
 * Discard asks before it throws typed text away.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { act, all, element, mount, one, source } from './mount.mjs';

const { ContextualSaveBar } = source('../../packages/ui/src/kit/ContextualSaveBar.tsx', { alone: true });

test('Discard does nothing until it is confirmed', async () => {
  let discarded = 0;
  const leave = await mount(element(ContextualSaveBar, {
    saveAction: { onAction() {} },
    discardAction: { onAction: () => void (discarded += 1) },
  }));
  const press = () => act(() => one('Button', (props) => props.children === 'kit.discard').onClick());
  const open = () => all('Modal', (props) => props.open).length;

  await press();
  assert.deepEqual([discarded, open()], [0, 1]);
  await act(() => one('Modal').secondaryAction.onAction());
  assert.deepEqual([discarded, open()], [0, 0]);
  await press();
  await act(() => one('Modal').primaryAction.onAction());
  assert.deepEqual([discarded, open()], [1, 0]);
  await leave();
});
