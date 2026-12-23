/**
 * Web · tests/verify-email-notice.test.mjs
 * The "confirm your email" banner speaks from the catalogue in every state.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { act, api, element, mount, one, refuse, source, text } from './mount.mjs';

const { VerifyEmailNotice } = source('components/account/VerifyEmailNotice.tsx');

test('waiting, refused and sent are each a catalogue sentence', async () => {
  let answer = () => { throw refuse(503, { reason: 'mail.error.disabled', detail: 'An English sentence from the server' }); };
  api(() => answer());
  const unmount = await mount(element(VerifyEmailNotice, { email: 'a@b.test' }));
  const resend = () => act(() => one('Banner').action.onAction());

  assert.match(text(), /^banner\.email\.why .*a@b\.test/);
  assert.equal(one('Banner').action.content, 'banner.email.resend');

  await resend();
  assert.equal(text(), 'mail.error.disabled');

  answer = () => ({ sent: true });
  await resend();
  assert.match(text(), /^banner\.email\.sent\.body .*a@b\.test/);
  await unmount();
});
