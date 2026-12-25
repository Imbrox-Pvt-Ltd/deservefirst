/**
 * Developer · tests/store-add-app.test.mjs
 * The store rail must not offer an Add app this install cannot start (**B82-006**).
 *
 * A merchant installs an app when THAT APP sends them to
 * `/store/{handle}/oauth/authorize` with a `client_id` and a `redirect_uri`.
 * There is no marketplace, no in-admin picker, and no create-install page a
 * rail row could open. The original control papered over that by navigating
 * to `/`, which is the store picker — a real route, so nothing 404'd, and
 * the merchant left their store.
 *
 * This module owns the developer surface, not the rail. What it can pin is
 * that it never contributes a store-admin Add app, never declares `/` as a
 * destination, and never declares a merchant install route that has no page.
 * Wiring a fake path would replace one dead affordance with another (R5).
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { coreNavigation } from '@deservefirst/contracts';

// Tests run against built output, so this reaches into dist/ rather than src/.
import { developerManifest } from '../../../../dist/modules/developer/developer.manifest.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../../../..');
const STORE = join(ROOT, 'apps/web/app/store/[handle]');

/** Source with comments removed, so a note that NAMES the dead row cannot fail the pin. */
function code(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

test('developer navigation stays out of the store’s surface', () => {
  /**
   * A store-admin contribution from this module would land in the merchant
   * rail. The Apps heading there is empty on purpose until a real install
   * surface exists; filling it with a developer destination would send a
   * merchant into a dashboard they do not sit in.
   */
  assert.ok(developerManifest.navigation.length > 0, 'the module still contributes its own rail');
  for (const item of developerManifest.navigation) {
    // The partner's rail has a row for the same apps.
    assert.ok(['developer', 'partner'].includes(item.surface), `${item.id} is on ${item.surface}`);
    assert.notEqual(item.path, '/', `${item.id} navigates to the store picker`);
    assert.notEqual(item.section, 'apps', `${item.id} contributes into the store Apps section`);
  }
});

test('developer routes declare no merchant install destination', () => {
  for (const route of developerManifest.routes) {
    assert.ok(
      !route.path.includes('/store/'),
      `${route.path} is a store-admin path declared by the developer module`,
    );
    assert.ok(
      !/\/(apps\/new|apps\/install|marketplace|app-store)(\/|$)/.test(route.path),
      `${route.path} invents an install route this module does not serve`,
    );
    assert.notEqual(route.path, '/', 'a declared route is the store picker');
  }
});

test('the core store rail declares an Apps section with nothing a merchant can add from', () => {
  const apps = coreNavigation('acme-us').find((section) => section.id === 'apps');
  assert.ok(apps, 'the reference IA still declares an Apps section');
  assert.equal(apps.items.length, 0, 'core offers an Apps row this install cannot open');
  for (const section of coreNavigation('acme-us')) {
    for (const item of section.items) {
      assert.notEqual(item.path, '/', `${item.id} navigates to the store picker`);
      assert.ok(
        !/add.?app/i.test(item.id) && !/add.?app/i.test(item.label),
        `${item.id} is an Add app row in the core rail`,
      );
    }
  }
});

test('no merchant-started install page exists on disk', () => {
  /**
   * The consent screen is real, and it is started by the app. A page at
   * `/store/{handle}/apps/new` would be the route a rail row could honestly
   * open; inventing the row before that page exists is the defect.
   */
  assert.equal(
    existsSync(join(STORE, 'apps')),
    false,
    'a store /apps tree appeared — if it is a real install flow, the rail may offer it',
  );
  assert.equal(existsSync(join(STORE, 'apps/new/page.tsx')), false);
  assert.equal(existsSync(join(STORE, 'apps/install/page.tsx')), false);
  assert.ok(
    existsSync(join(STORE, 'oauth/authorize/page.tsx')),
    'the app-started consent screen is missing',
  );
  const consent = readFileSync(join(STORE, 'oauth/authorize/page.tsx'), 'utf8');
  assert.ok(
    consent.includes("one('client_id')") && consent.includes("one('redirect_uri')"),
    'consent no longer requires the app to name itself',
  );
  assert.ok(
    consent.includes('error.install.incomplete'),
    'opening consent with no client_id no longer refuses',
  );
});

test('the store rail draws no Add app control', () => {
  /**
   * Read-only: this lane does not edit the frame. The pin is here because
   * B82-006 was assigned to the install flow, and a row that comes back
   * pointing at `/` is the same dead affordance whoever redraws it.
   */
  const frame = code(
    readFileSync(join(ROOT, 'packages/ui/src/components/AdminFrame.tsx'), 'utf8'),
  );
  assert.ok(!frame.includes('nav.store.addApp'), 'the Add app row is back');
  const railStart = frame.indexOf('id="df-rail"');
  const railEnd = frame.indexOf('<main className="df-main"');
  assert.ok(railStart >= 0 && railEnd > railStart, 'found the rail markup to read');
  const rail = frame.slice(railStart, railEnd);
  const invented = [...rail.matchAll(/onNavigate\(\s*(['"`])([^'"`]*)\1\s*\)/g)].map((m) => m[2]);
  assert.deepEqual(invented, [], 'the rail spells a destination in its own markup');
});
