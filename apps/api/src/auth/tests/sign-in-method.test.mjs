/**
 * Auth · tests/sign-in-method.test.mjs
 * The sign-in method contract, which apps register against.
 *
 * These are the rules that would otherwise fail in front of a person mid
 * sign-in — a provider offered and then refusing — so they are checked at
 * registration and pinned here.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PASSWORD_METHOD,
  SignInMethodError,
  SignInMethodRegistry,
  assertSignInMethodValid,
} from '../../../dist/auth/domain/sign-in-method.js';
import { createSignInMethodRegistry } from '../../../dist/auth/config/sign-in-methods.js';

const federated = (overrides = {}) => ({
  id: 'example',
  kind: 'federated',
  label: 'Example',
  surfaces: ['login'],
  intents: [],
  startUrl: 'https://example.test/start',
  available: true,
  ...overrides,
});

test('an empty intents list means every intent, never none', () => {
  const registry = new SignInMethodRegistry([PASSWORD_METHOD]);

  // The convention that is easy to get backwards. Backwards, it silently hides
  // every method that did not restrict itself — i.e. all of them.
  assert.equal(registry.forSurface('login', 'store').length, 1);
  assert.equal(registry.forSurface('login', 'partner').length, 1);
});

test('a method restricted to one intent is hidden from the other', () => {
  const registry = new SignInMethodRegistry([PASSWORD_METHOD]);
  registry.register(federated({ id: 'partners-sso', intents: ['partner'] }));

  assert.deepEqual(
    registry.forSurface('login', 'partner').map((m) => m.id),
    ['password', 'partners-sso'],
  );
  assert.deepEqual(
    registry.forSurface('login', 'store').map((m) => m.id),
    ['password'],
  );
});

test('password is listed first however late it registers', () => {
  const registry = new SignInMethodRegistry([]);
  registry.register(federated({ id: 'first-in' }));
  registry.register(PASSWORD_METHOD);

  // It is the method that works when a third party is down, so it does not get
  // buried under providers a given person may not even have.
  assert.equal(registry.forSurface('login', 'store')[0].id, 'password');
});

test('a surface a method did not declare does not show it', () => {
  const registry = new SignInMethodRegistry([]);
  registry.register(federated({ id: 'login-only', surfaces: ['login'] }));

  assert.equal(registry.forSurface('signup', 'store').length, 0);
});

test('password cannot be unregistered', () => {
  const registry = new SignInMethodRegistry();
  assert.throws(() => registry.unregister('password'), SignInMethodError);
  assert.equal(registry.forSurface('login', 'store').length >= 1, true);
});

test('registering the same id twice is refused rather than silently replacing', () => {
  const registry = new SignInMethodRegistry([]);
  registry.register(federated());
  // Silent replacement would let a second app take over the first one's button.
  assert.throws(() => registry.register(federated()), SignInMethodError);
});

test('a federated method must say where to send the browser', () => {
  assert.throws(
    () => assertSignInMethodValid(federated({ startUrl: undefined })),
    SignInMethodError,
  );
});

test('a start URL must be https, with no localhost exception', () => {
  assert.throws(
    () => assertSignInMethodValid(federated({ startUrl: 'http://localhost:9999/start' })),
    SignInMethodError,
  );
});

test('password is handled here and may not redirect elsewhere', () => {
  assert.throws(
    () =>
      assertSignInMethodValid({
        ...PASSWORD_METHOD,
        startUrl: 'https://elsewhere.test/login',
      }),
    SignInMethodError,
  );
});

test('an unavailable method must say why', () => {
  assert.throws(
    () => assertSignInMethodValid(federated({ available: false })),
    SignInMethodError,
  );
  assert.doesNotThrow(() =>
    assertSignInMethodValid(federated({ available: false, unavailableReason: 'Not configured.' })),
  );
});

test('ids are url-safe, because they travel in signup_strategy', () => {
  for (const id of ['Google', 'sign in', 'a', '9lives', 'x'.repeat(40)]) {
    assert.throws(() => assertSignInMethodValid(federated({ id })), SignInMethodError, id);
  }
});

test('the shipped registry offers the captured surfaces', () => {
  const registry = createSignInMethodRegistry();

  const login = registry.forSurface('login', 'store').map((m) => m.id);
  const signup = registry.forSurface('signup', 'store').map((m) => m.id);

  // Matches the captured screens: four federated providers plus passkey on
  // login, two federated on signup.
  assert.deepEqual(login, ['password', 'passkey', 'google', 'apple', 'facebook', 'whatsapp']);
  assert.deepEqual(signup, ['password', 'google', 'apple']);
});

test('everything except password ships unavailable, and says so', () => {
  const registry = createSignInMethodRegistry();

  for (const method of registry.all()) {
    if (method.id === 'password') {
      assert.equal(method.available, true);
      continue;
    }
    assert.equal(method.available, false, method.id);
    assert.equal(typeof method.unavailableReason, 'string', method.id);
  }
});
