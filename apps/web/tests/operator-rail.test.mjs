/**
 * Web · tests/operator-rail.test.mjs
 * Every row of the operator's rail goes where its name says.
 *
 * Settings used to open Modules. There are no operator settings, so there is no
 * row; the merchant's rail keeps its own.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';

import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';

import { all, element, mount, source } from './mount.mjs';

const { AdminFrame } = source('../../packages/ui/src/components/AdminFrame.tsx');
const { OPERATOR_DESTINATIONS } = source('lib/operator-nav.ts');
const { OperatorShell } = source('components/OperatorShell.tsx');

const rail = (props) => renderToStaticMarkup(createElement(AdminFrame, {
  brandName: 'B', sections: [], pathname: '/platform', store: { handle: 'p', name: 'P' }, stores: [],
  onNavigate() {}, onSearch() {}, onSwitchStore() {}, onSignOut() {}, ...props,
}));

test('a shell that names no settings draws no Settings row', () => {
  assert.doesNotMatch(rail({}), />Settings</);
  assert.match(rail({ settingsPath: '/store/shop/settings/general' }), />Settings</);
});

test('the operator shell names none, and its own rows all exist', async () => {
  const leave = await mount(element(OperatorShell));
  const [frame] = all('AdminFrame');
  assert.equal(frame.settingsPath, undefined);
  await leave();
  for (const { path } of OPERATOR_DESTINATIONS) {
    assert.ok(existsSync(new URL(`../app${path}/page.tsx`, import.meta.url)), `${path} has no page`);
  }
});
