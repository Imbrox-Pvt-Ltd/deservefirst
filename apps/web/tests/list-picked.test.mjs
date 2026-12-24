/**
 * Web · tests/list-picked.test.mjs
 * A bulk action reaches only rows that are on the screen.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { act, element, mount, source } from './mount.mjs';

const { useIndexResourceState } = source('../../packages/ui/src/kit/use-index-resource-state');

test('a picked row that is no longer shown is not picked', async () => {
  let state;
  let show;
  const React = await import('react');
  const List = () => {
    const [rows, setRows] = React.default.useState([{ id: 'a' }, { id: 'b' }]);
    show = setRows;
    state = useIndexResourceState(rows);
    return null;
  };
  const leave = await mount(element(List));
  await act(() => state.handleSelectionChange('page', true));
  assert.deepEqual(state.selectedResources, ['a', 'b']);
  await act(() => show([{ id: 'b' }, { id: 'c' }]));
  assert.deepEqual(state.selectedResources, ['b']);
  await leave();
});
