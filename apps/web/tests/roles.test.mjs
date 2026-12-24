/**
 * Web · tests/roles.test.mjs
 * The permission tree of a role, and saving, copying and deleting one.
 * Layer: web (tests).
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, element, mount, one, source, toasts } from './mount.mjs';

const { permissionGroups, withItsView } = source('lib/permission-groups.ts');
const { roleAt } = source('lib/roles.ts');
const { RoleEditor } = source('components/staff/RoleEditor.tsx');

const grantable = ['content.manage', 'content.read', 'files.write', 'files.read', 'brand.new'].map((key) => ({ key, label: key, description: '' }));
const role = {
  id: 'r1', name: 'Writers', description: 'They write', permissions: ['content.read', 'sleeping.read'],
  system: false, memberCount: 2, preset: null,
};
const overview = { roles: [role], grantable, holding: ['content.manage', 'content.read', 'files.read'] };

let leave = async () => {};
afterEach(async () => { await leave(); leave = async () => {}; });
const open = async (view, more = {}) => {
  asked.length = 0;
  leave = await mount(element(RoleEditor, { handle: 'shop', overview, view, canManage: true, ...more }));
};
const box = (label) => all('Checkbox', (props) => props.label === label)[0];
const save = () => act(() => one('ContextualSaveBar').saveAction.onAction());

test('permissions stand under their area, looking before changing, and none is lost', () => {
  assert.deepEqual(permissionGroups(grantable).map(({ id, permissions }) => [id, permissions.map(({ key }) => key)]), [
    ['content', ['content.read', 'content.manage']], ['files', ['files.read', 'files.write']], ['other', ['brand.new']],
  ]);
  assert.deepEqual(withItsView('content.manage', ['content.read']), ['content.manage', 'content.read']);
  assert.deepEqual(withItsView('content.manage', []), ['content.manage']);
});

test('a save sends the description too, and what has no box stays in the role', async () => {
  await open({ role, copyOf: null });
  api(() => ({ updated: true }));
  await act(() => box('content.manage').onChange(true));
  await save();
  const sent = asked.find(({ path }) => path === '/auth/organization/roles/r1');
  assert.deepEqual(sent.body, {
    name: 'Writers', description: 'They write', permissions: ['content.read', 'sleeping.read', 'content.manage'],
  });
  assert.equal(all('ContextualSaveBar').length, 0, 'nothing is left to save');
});

test('a right its writer does not hold is closed, and the area box leaves it alone', async () => {
  await open({ role, copyOf: null });
  assert.equal(box('files.write').disabled, true);
  await act(() => box('roles.group.all {"group":"roles.group.files"}').onChange(true));
  assert.equal(box('files.read').checked, true);
  assert.equal(box('files.write').checked, false);
});

test('a built-in role is read and not changed; a copy holds what may be given', async () => {
  const system = { ...role, id: 's', system: true, permissions: ['content.read', 'files.write', 'sleeping.read'] };
  await open({ role: system, copyOf: null });
  assert.ok(all('Checkbox').every(({ disabled }) => disabled));
  assert.equal(all('Button', ({ children }) => children === 'roles.delete').length, 0);
  await leave();
  await open({ role: null, copyOf: system });
  api(() => ({ id: 'r2' }));
  await save();
  assert.deepEqual(asked.at(-1).body.permissions, ['content.read']);
});

test('deleting asks first, and a refusal is said on the screen that is still there', async () => {
  await open({ role, copyOf: null });
  api(() => { throw { status: 422, refused: { code: 'invalid', detail: 'x', reason: 'organization.roles.error.inUse', params: { count: 2 } } }; });
  await act(() => one('Button', ({ children }) => children === 'roles.delete').onClick());
  assert.equal(asked.length, 0);
  await act(() => one('Modal').primaryAction.onAction());
  assert.equal(asked.at(-1).path, '/auth/organization/roles/r1/delete');
  assert.equal(one('Banner').children, 'organization.roles.error.inUse {"count":2}');
});

test('a made role is said once it is made, and not when it was refused', async () => {
  toasts.length = 0;
  await open({ role: null, copyOf: role });
  api(() => { throw { status: 422, refused: { code: 'invalid', detail: 'x', reason: 'organization.roles.error.gone' } }; });
  await save();
  assert.deepEqual(toasts, []);
  api(() => ({ id: 'r2' }));
  await save();
  assert.deepEqual(toasts, ['state.saved']);
});

test('an address names a role, a new one or a copy; an unknown one is none', () => {
  assert.equal(roleAt(['r1'], [role]).role, role);
  assert.deepEqual(roleAt(['new'], [role]), { role: null, copyOf: null });
  assert.equal(roleAt(['new', 'r1'], [role]).copyOf, role);
  assert.equal(roleAt(['gone'], [role]), undefined);
});

test('the box of an area stands beside what opens the area, not inside it', () => {
  const written = readFileSync(new URL('../components/staff/PermissionTree.tsx', import.meta.url), 'utf8');
  const summary = written.slice(written.indexOf('<summary>'), written.indexOf('</summary>'));
  assert.ok(summary.includes('df-permissions__title'));
  assert.ok(!summary.includes('<Checkbox'), 'a screen reader takes a summary as one button');
});

test('what a built-in role is for is said in the reader’s language, and what somebody wrote stays', () => {
  const { roleHelp } = source('lib/declared-words.ts');
  const { FR } = source('../../packages/ui/src/i18n/fr.ts');
  const t = (key) => FR[key] ?? key;
  const ours = { name: 'Organization owner', system: true, description: 'Created with the organization, for whoever created it.' };
  assert.match(roleHelp(t, ours), /Créé avec l’organisation/);
  assert.equal(roleHelp(t, { ...ours, system: false }), ours.description);
});
