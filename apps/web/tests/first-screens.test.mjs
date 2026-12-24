/**
 * Web · tests/first-screens.test.mjs
 * The screens before there is a store: each says what it is, and has a way out.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { element, mount, one, source } from './mount.mjs';
import { EN as en } from '../../../packages/ui/src/i18n/en.ts';
import { FR as fr } from '../../../packages/ui/src/i18n/fr.ts';

const { EmailStep } = source('components/auth/EmailStep.tsx');
const { InvitedOnly } = source('components/auth/InvitedOnly.tsx');
const { NoStores } = source('components/stores/NoStores.tsx');
const { CreateStore } = source('components/stores/CreateStore.tsx');

let leave = async () => {};
afterEach(() => leave());

const show = async (view) => {
  leave = await mount(view);
  const { title, showName, pageNote } = one('AuthShell');
  return { title, showName: Boolean(showName), note: pageNote?.type?.name ?? pageNote };
};
const email = { returnPath: '/', intent: {}, methods: [], initialEmail: '' };

/** The components under the form, in order. */
const under = (node) => [node?.props?.children ?? node].flat(3).filter(Boolean).map((part) => part?.type?.name).filter(Boolean);

test('signing up is not called logging in, and each points to the other', async () => {
  assert.equal((await show(element(EmailStep, { ...email, signingUp: true }))).title, 'auth.signup.email.title');
  assert.ok(under(one('AuthShell').footer).includes('HaveAccountNote'), String(under(one('AuthShell').footer)));
  await leave();
  assert.deepEqual(await show(element(EmailStep, email)), {
    title: 'auth.login', showName: false, note: 'auth.needHelp.store',
  });
  assert.ok(under(one('AuthShell').footer).includes('NewHereNote'), String(under(one('AuthShell').footer)));
});

test('closed sign-up names who can invite, not the owner of a store nobody has yet', async () => {
  const { note } = await show(element(InvitedOnly, {}));
  assert.match(note, /^auth\.invitedOnly\.who /);
  assert.match(en['auth.invitedOnly.who'], /to invite you/);
  assert.match(fr['auth.invitedOnly.who'], /invitation/);
});

test('the first-store screens carry the platform’s name and a way to log out', async () => {
  for (const [view, title] of [
    [element(NoStores, {}), 'stores.none.title'],
    [element(CreateStore, { modules: ['content'] }), 'store.create.title'],
  ]) {
    assert.deepEqual(await show(view), { title, showName: true, note: 'LogOutNote' });
    await leave();
  }
  leave = async () => {};
});

test('an invitation says to log in after choosing a password', () => {
  assert.match(en['invitation.sub.choosePassword'], /log in/i);
  assert.match(fr['invitation.sub.choosePassword'], /connect/i);
});
