/**
 * Web · tests/module-off-screens.test.mjs
 * A partner or developer screen says its module is off, and never pretends.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { all, api, mount, refuse, source, text } from './mount.mjs';

const modules = ['apps', 'catalogs', 'developer', 'distribution', 'orders'];
const off = () => refuse(403, { reason: 'access.denied.moduleDisabledPlatform', params: { module: 'apps' } });
const isOff = () => text().includes('access.off.title');

let leave = async () => {};
afterEach(() => leave());
const open = async (path, props) => {
  const page = source(`app/${path}.tsx`).default;
  leave = await mount(await page({ params: Promise.resolve({ partnerId: 'p1', orgId: 'p1' }), ...props }));
};

for (const [path, moduleId] of [
  ['partners/[partnerId]/payouts/page', 'distribution'],
  ['partners/[partnerId]/themes/page', 'distribution'],
  ['partners/[partnerId]/partner_leads/page', 'distribution'],
  ['dashboard/[orgId]/catalogs/new/page', 'catalogs'],
  ['dashboard/[orgId]/apps/layout', 'developer'],
  ['dashboard/[orgId]/apps/layout', 'apps'],
]) {
  test(`${path} goes with ${moduleId}, and only with it`, async () => {
    const answer = (without) => ({ path: asked }) => {
      assert.equal(asked, '/partners/p1/module-access');
      return modules.map((id) => ({ id, available: id !== without }));
    };
    api(answer(moduleId));
    await open(path, { children: 'the screens' });
    assert.ok(isOff(), text());
    await leave();

    api(answer('orders'));
    await open(path, { children: 'the screens' });
    assert.ok(!isOff());
    await leave();

    // Not known is not "off".
    api(() => { throw refuse(500); });
    await open(path, { children: 'the screens' });
    assert.ok(!isOff());
  });
}

test('the app list is not empty when Apps is off, and offers no form', async () => {
  api(() => { throw off(); });
  await open('dashboard/[orgId]/apps/page');
  assert.ok(isOff(), text());
  assert.equal(all('TextField').length, 0);
});

test('an app list that cannot be read is an error, not an empty list', async () => {
  api(() => { throw refuse(500, { detail: 'x' }); });
  await open('dashboard/[orgId]/apps/page');
  assert.equal(all('Banner')[0].title, 'error.load {"resource":"error.resource.apps"}');
  assert.equal(all('TextField').length, 0);
});
