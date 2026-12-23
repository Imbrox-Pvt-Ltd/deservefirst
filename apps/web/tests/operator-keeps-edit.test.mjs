/**
 * Web · tests/operator-keeps-edit.test.mjs
 * A release that cannot be saved stays on the screen, and says why in words.
 *
 * The screen must not be drawn again after a failure: with no network the
 * router falls back to loading the address, and the edit goes with the page.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, element, mount, navigations, one, refuse, source } from './mount.mjs';

const { UnsavedGuardProvider } = source('components/platform/UnsavedGuard.tsx');
const { PlatformModuleDetail } = source('components/platform/PlatformModuleDetail.tsx');
// Its radios are plain inputs, which this document has no events for.
let choose;
source('components/platform/ReleaseStateChooser.tsx').ReleaseStateChooser = ({ onChange }) => {
  choose = onChange;
  return null;
};
const { SuspensionDialog } = source('components/platform/SuspensionDialog.tsx');
const actions = source('app/actions/platform-modules.ts');
const tenancy = source('app/actions/platform-tenancy.ts');

const module = {
  moduleId: 'orders', label: 'Requests', description: 'Requests.', releaseState: 'selected', reason: null,
  storeCount: 1, switchable: true, decided: true, version: 4, dependsOn: [], requiredBy: [], enabled: true,
  disabledReason: null,
};
const screen = () => element(UnsavedGuardProvider, null, element(PlatformModuleDetail, {
  module, modules: [module], stores: { stores: [{ storeId: 's1', name: 'One', handle: 'one' }], after: null },
  storesError: null, history: { ok: true, entries: [], after: null }, locale: 'en',
}));

const chooser = () => all('Banner', (props) => props.title === 'platform.impact.title');
const said = () => all('Text').map((entry) => entry.children).join(' | ');
const release = async () => {
  await act(() => one('ContextualSaveBar').saveAction.onAction());
  await act(() => one('Modal', (props) => props.open && props.primaryAction.content.startsWith('platform.confirm.')).primaryAction.onAction());
};
const choosePublic = () => act(() => choose('public'));

let leave = async () => {};
afterEach(() => leave());

const failures = {
  'the browser has no network': ['cms.save.unreachable', null],
  'the API gives no answer': ['cms.save.unreachable', () => { throw new TypeError('fetch failed'); }],
  'the session has ended': ['cms.save.signedOut', () => { throw refuse(401, { code: 'unauthenticated' }); }],
  'the server fails': ['cms.save.serverError', () => { throw refuse(500, { detail: 'English' }); }],
};

for (const [name, [sentence, answer]] of Object.entries(failures)) {
  test(`${name}: the edit stays and the reason is a catalogue sentence`, async (t) => {
    api(answer ?? (() => []));
    if (!answer) {
      const real = actions.saveModuleRelease;
      actions.saveModuleRelease = async () => { throw new TypeError('Failed to fetch'); };
      t.after(() => { actions.saveModuleRelease = real; });
    }
    leave = await mount(screen());
    await choosePublic();
    assert.equal(chooser().length, 1);
    await release();

    assert.ok(said().includes(sentence), said());
    assert.equal(chooser().length, 1, 'the choice is still pending');
    assert.equal(all('ContextualSaveBar').length, 1, 'and still unsaved');
    assert.deepEqual(navigations, [], 'nothing was drawn again');
  });
}

test('a save that lands is read again', async () => {
  api((call) => (call.method === 'PUT' ? [{ ...module, releaseState: 'public', version: 5 }] : []));
  leave = await mount(screen());
  await choosePublic();
  await release();
  assert.equal(asked[0].body.expectedVersion, 4);
  assert.deepEqual(navigations, ['revalidate /platform', 'refresh']);
  assert.equal(all('ContextualSaveBar').length, 0);
});

test('a suspension with no network keeps the reason and the dialog', async (t) => {
  const real = tenancy.setTenancySuspension;
  tenancy.setTenancySuspension = async () => { throw new TypeError('Failed to fetch'); };
  t.after(() => { tenancy.setTenancySuspension = real; });
  let closed = 0;
  leave = await mount(element(SuspensionDialog, {
    target: { subject: 'stores', id: 's1', name: 'One', suspend: true }, onClose: () => { closed += 1; },
  }));
  await act(() => one('TextField').onChange('Fraud report'));
  await act(() => one('Modal').primaryAction.onAction());
  assert.equal(one('TextField').value, 'Fraud report');
  assert.ok(said().includes('cms.save.unreachable'), said());
  assert.equal(closed, 0);
});
