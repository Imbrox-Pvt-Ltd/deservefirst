/**
 * Web · tests/auth-forms.test.mjs
 * What the signed-out forms and links do when the API is down, busy or broken:
 * keep what was typed, say so, and offer to try again.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { act, all, api, asked, element, mount, navigations, one, refuse, source, text, tooMany } from './mount.mjs';

const down = () => { throw new TypeError('fetch failed'); };
const FAILURES = [
  ['down', down, 'error.unreachable'],
  ['429', () => { throw tooMany(); }, 'error.rateLimited {"seconds":1}'],
  ['500', () => { throw refuse(500, { code: 'internal_error', detail: 'An unexpected error occurred.' }); }, 'error.serverFailed'],
];

/** Each form, what is typed into it, and what must still be there afterwards. */
const FORMS = [
  ['components/auth/EmailStep.tsx', 'EmailStep', { returnPath: '/', intent: 'store', methods: [], initialEmail: '' },
    { 'auth.field.email': 'a@shop.test' }, []],
  ['components/auth/PasswordStep.tsx', 'PasswordStep', { rid: 'r', email: 'a@shop.test', returnPath: '/' },
    {}, ['auth.field.password']],
  ['components/auth/MfaStep.tsx', 'MfaStep', { rid: 'r', returnPath: '/' }, { 'auth.field.verification': '123456' }, []],
  ['components/auth/SignupStep.tsx', 'SignupStep',
    { rid: 'r', email: 'a@shop.test', intent: 'partner', returnPath: '/', countries: [] },
    { 'auth.field.firstName': 'Ada', 'auth.field.lastName': 'L' }, ['auth.field.password.create']],
  ['components/auth/ForgotPassword.tsx', 'ForgotPassword', {}, { 'auth.field.email': 'a@shop.test' }, []],
  ['components/auth/ResetPassword.tsx', 'ResetPassword', { token: 't' }, {}, ['auth.field.password.new']],
  ['components/AcceptInvitation.tsx', 'AcceptInvitation',
    { token: 't', organizationName: 'Co', email: 'a@shop.test', needsPassword: true, brandName: 'B' },
    {}, ['auth.field.password', 'auth.field.password.confirm']],
];

const field = (label) => one('TextField', (props) => props.label === label);
// The submit where there is one: the recovery code beside it is a button too.
const button = () => all('Button', (props) => props.submit)[0] ?? one('Button', (props) => props.onClick);

/** Presses the button the way the form is wired: a submit, or its own click. */
async function send() {
  const pressed = button();
  if (pressed.onClick) return act(() => pressed.onClick());
  const form = document.body.querySelectorAll?.('form')?.[0] ?? find(document.body, 'form');
  return act(() => submit(form));
}

function find(node, tag) {
  if (node.nodeName?.toLowerCase() === tag) return node;
  for (const child of node.childNodes ?? []) {
    const found = find(child, tag);
    if (found) return found;
  }
  return null;
}

/** React keeps an element's props on the node; the submit handler is one. */
function submit(form) {
  const key = Object.keys(form).find((name) => name.startsWith('__reactProps'));
  return form[key].onSubmit({ preventDefault() {} });
}

for (const [path, name, props, kept, passwords] of FORMS) {
  for (const [what, answer, message] of FAILURES) {
    test(`${name}, API ${what}: typed values stay, passwords go, the button says try again`, async (t) => {
      t.mock.method(console, 'error', () => {});
      api(answer);
      const leave = await mount(element(source(path)[name], props));
      for (const [label, value] of Object.entries(kept)) await act(() => field(label).onChange(value));
      for (const label of passwords) await act(() => field(label).onChange('a long passphrase'));

      await send();
      assert.equal(asked.length, 1);
      assert.equal(one('Banner').children, message);
      assert.equal(button().children, 'platform.retry');
      for (const [label, value] of Object.entries(kept)) assert.equal(field(label).value, value);
      for (const label of passwords) assert.equal(field(label).value, '');
      assert.deepEqual(navigations, [], 'nobody is moved on');

      // The same press works once the API is back, and sends what was typed.
      api(() => ({ step: 'password', rid: 'r2' }));
      for (const label of passwords) await act(() => field(label).onChange('a long passphrase'));
      await send();
      // A new account is also told the language it was signed up in.
      const paths = asked.map((request) => request.path);
      assert.deepEqual(paths.slice(1), name === 'SignupStep' ? ['/auth/me'] : []);
      if (name === 'SignupStep') assert.equal(asked[1].body.locale, 'fr');
      assert.equal(all('Banner').length, 0);
      await leave();
    });
  }
}

test('a refusal that is the person’s to fix is not offered again', async () => {
  api(() => { throw refuse(401, { reason: 'auth.error.credentials', detail: 'Incorrect email or password.' }); });
  const { PasswordStep } = source('components/auth/PasswordStep.tsx');
  const leave = await mount(element(PasswordStep, { rid: 'r', email: 'a@shop.test', returnPath: '/' }));
  await act(() => field('auth.field.password').onChange('wrong'));
  await send();
  assert.equal(one('Banner').children, 'auth.error.credentials');
  assert.equal(button().children, 'auth.login');
  await leave();
});

test('a link that could not be checked is not called a bad link, and is not lost', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { AuthNoAnswer } = source('components/auth/AuthNoAnswer.tsx');
  for (const [route, params] of [
    ['app/lookup/page.tsx', { rid: 'r' }],
    ['app/signup/page.tsx', { rid: 'r' }],
    ['app/invitation/page.tsx', { token: 't' }],
    ['app/verify-email/page.tsx', { token: 't' }],
  ]) {
    for (const [what, answer] of FAILURES) {
      api(answer);
      const drawn = await source(route).default({ searchParams: Promise.resolve(params) });
      assert.equal(drawn.type, AuthNoAnswer, `${route} ${what}`);
    }
  }
  const leave = await mount(element(AuthNoAnswer, { refusal: { ok: false, error: 'error.unreachable', retry: true } }));
  navigations.length = 0;
  await act(() => button().onClick());
  assert.deepEqual(navigations, ['refresh']);
  await leave();
});

test('a sign-up letter opened elsewhere asks for the password, and tells the wrong person what to do', async () => {
  const page = source('app/verify-email/page.tsx').default;
  const { ConfirmWithPassword } = source('components/auth/ConfirmWithPassword.tsx');
  api(() => { throw refuse(403, { reason: 'auth.confirm.password', detail: 'x' }); });
  const drawn = await page({ searchParams: Promise.resolve({ token: 't' }) });
  assert.equal(drawn.type, ConfirmWithPassword);

  const leave = await mount(drawn);
  assert.ok(text().includes('auth.confirm.notYou'));
  assert.equal(one('Link').url, '/forgot-password');
  await act(() => field('auth.field.password').onChange('a guess'));
  api(() => { throw refuse(403, { reason: 'auth.confirm.wrongPassword', detail: 'x' }); });
  await send();
  assert.equal(one('Banner').children, 'auth.confirm.wrongPassword');
  api(() => ({ verified: true }));
  await send();
  assert.ok(text().includes('auth.emailConfirmed.done'));
  await leave();
});

test('a new password is explained only where somebody had signed up before', async () => {
  const pages = [
    ['app/invitation/page.tsx', { organizationName: 'Co', email: 'a@shop.test', needsPassword: true }],
    ['app/reset-password/page.tsx', {}],
  ];
  for (const [route, data] of pages) {
    for (const startsAfresh of [true, false]) {
      api(() => ({ ...data, startsAfresh }));
      const leave = await mount(await source(route).default({ searchParams: Promise.resolve({ token: 't' }) }));
      assert.equal(text().includes('auth.startsAfresh.why'), startsAfresh, `${route} ${startsAfresh}`);
      await leave();
    }
  }
});

test('signing out forgets the session here even when the API is down', async (t) => {
  t.mock.method(console, 'error', () => {});
  api(down);
  await source('app/actions/auth.ts').signOut();
  assert.deepEqual(navigations, ['forget df_session']);
});
