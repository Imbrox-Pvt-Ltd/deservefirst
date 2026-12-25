/**
 * UI · tests/developer-navigation.test.mjs
 * How the Dev Dashboard rail is built, and by whom.
 *
 * This shell was the last one holding a hardcoded list, which §4.6.2 names
 * outright: "closed developer rail grown per feature in shell". Adding Apps
 * meant editing `DeveloperShell`, and so would the next one. What these pin is
 * that it no longer does.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { developerPaths, partnerPaths } from '@deservefirst/contracts';
import { composeDeveloperNavigation, coreDeveloperNavigation, developerAppNavigation } from '../dist/navigation.js';

const ID = 'org-1';

const contribution = (id, label, path, position) => ({
  section: 'primary',
  position,
  item: { id, label, path, permission: 'partner.read' },
});

/** What this install's developer module declares. */
const DEVELOPER = [
  contribution('apps', 'Apps', developerPaths.apps(':orgId'), 10),
  contribution('catalogs', 'Catalogs', developerPaths.catalogs(':orgId'), 30),
];

const grants = new Set(['partner.read']);
const itemsOf = (sections) => sections.flatMap((section) => section.items);
const idsOf = (sections) => itemsOf(sections).map((item) => item.id);

test('the skeleton is chrome only — where you are, and the way back', () => {
  assert.deepEqual(idsOf(coreDeveloperNavigation(ID)), ['stores', 'organization-settings', 'partner-organization']);
  for (const id of ['apps', 'catalogs']) {
    assert.ok(!idsOf(coreDeveloperNavigation(ID)).includes(id), `${id} is hardcoded into core`);
  }
});

test('a module puts a build surface on the rail without core knowing its name', () => {
  const invented = contribution(
    'webhooks',
    'Webhook deliveries',
    `${developerPaths.root(':orgId')}/webhooks`,
    40,
  );
  const entry = itemsOf(composeDeveloperNavigation(ID, [invented], grants)).find(
    (item) => item.id === 'webhooks',
  );
  assert.ok(entry, 'a contributed entry never reached the rail');
  assert.equal(entry.path, `${developerPaths.root(ID)}/webhooks`);
});

test('this install composes the build surfaces in the builder order', () => {
  assert.deepEqual(idsOf(composeDeveloperNavigation(ID, DEVELOPER, grants)), [
    'apps',
    'stores',
    'catalogs',
    'organization-settings',
    'partner-organization',
  ]);
});

test('paths arrive as templates and are resolved for the organisation', () => {
  // A manifest is authored once and rendered for every organisation, so a
  // `:orgId` reaching the browser is a broken link.
  for (const item of itemsOf(composeDeveloperNavigation(ID, DEVELOPER, grants))) {
    assert.ok(!item.path.includes(':orgId'), `${item.id} still carries the template`);
  }
  const paths = new Map(itemsOf(composeDeveloperNavigation(ID, DEVELOPER, grants)).map((i) => [i.id, i.path]));
  assert.equal(paths.get('apps'), developerPaths.apps(ID));
  assert.equal(paths.get('catalogs'), developerPaths.catalogs(ID));
});

test('the way back to the partner organisation survives', () => {
  /**
   * The split is the point, and somebody who lands here needs to know the other
   * half exists — a Dev Dashboard with no route back reads as the whole product.
   */
  const back = itemsOf(coreDeveloperNavigation(ID)).find((item) => item.id === 'partner-organization');
  assert.equal(back.path, partnerPaths.root(ID));
});

test('an entry nobody may open is never drawn', () => {
  assert.deepEqual(idsOf(composeDeveloperNavigation(ID, DEVELOPER, new Set())), []);
});

test('an open app shows its own screens, and functions only while they are on', () => {
  const off = developerAppNavigation(ID, 'app-1', new Set());
  assert.equal(off[0].path, developerPaths.app(ID, 'app-1'));
  assert.ok(off.every((item) => item.path.startsWith(developerPaths.app(ID, 'app-1')) && item.labelKey));
  assert.ok(!off.some((item) => item.id === 'app-functions'));

  const on = developerAppNavigation(ID, 'app-1', new Set(['functions']));
  assert.equal(on.find((item) => item.id === 'app-functions')?.path, developerPaths.appFunctionMonitoring(ID, 'app-1'));
  assert.equal(on.at(-1).path, developerPaths.appSettings(ID, 'app-1'), 'settings come last');
});
