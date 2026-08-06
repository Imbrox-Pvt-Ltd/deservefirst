/**
 * Auth · config/sign-in-methods.ts
 * Which sign-in methods this install offers.
 *
 * THIS FILE IS THE ONLY PLACE A METHOD IS TURNED ON. Adding a real provider
 * later is a registration here (or from an app at boot) and nothing else — no
 * screen changes, because the screens render whatever the registry reports.
 *
 * The federated entries below are declared but NOT available. That is
 * deliberate and it is what keeps the reference's screen shape honest: the
 * buttons exist, in the right order, and say plainly that they are not ready.
 * When one becomes real, it gets a `startUrl` and `available: true`, and the
 * front end changes by zero lines.
 *
 * The surface split follows the captured flows: the reference offers four
 * providers on its login and two on its signup, so `surfaces` is per method
 * rather than a single global list.
 * Layer: config.
 */

import {
  PASSWORD_METHOD,
  SignInMethodRegistry,
  type SignInMethod,
} from '../domain/sign-in-method';

const NOT_BUILT = 'No provider app is installed for this method yet.';

/**
 * Placeholders. Each will be replaced by an app registration, which is why none
 * of them carries credentials or a client id — those belong to the app, not to
 * the platform's config.
 */
const PLANNED: readonly SignInMethod[] = [
  {
    id: 'passkey',
    kind: 'passkey',
    label: 'Sign in with passkey',
    // Login only. A passkey proves you are somebody we already know; it cannot
    // introduce a person we have never seen, which is what signup is for.
    surfaces: ['login'],
    intents: [],
    available: false,
    unavailableReason: NOT_BUILT,
    startUrl: 'https://passkeys.invalid/start',
  },
  {
    id: 'google',
    kind: 'federated',
    label: 'Google',
    surfaces: ['login', 'signup'],
    intents: [],
    available: false,
    unavailableReason: NOT_BUILT,
    startUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  },
  {
    id: 'apple',
    kind: 'federated',
    label: 'Apple',
    surfaces: ['login', 'signup'],
    intents: [],
    available: false,
    unavailableReason: NOT_BUILT,
    startUrl: 'https://appleid.apple.com/auth/authorize',
  },
  {
    id: 'facebook',
    kind: 'federated',
    label: 'Facebook',
    // Login only, matching the captured screens.
    surfaces: ['login'],
    intents: [],
    available: false,
    unavailableReason: NOT_BUILT,
    startUrl: 'https://www.facebook.com/v19.0/dialog/oauth',
  },
  {
    id: 'whatsapp',
    kind: 'federated',
    label: 'WhatsApp',
    surfaces: ['login'],
    intents: [],
    available: false,
    unavailableReason: NOT_BUILT,
    startUrl: 'https://api.whatsapp.com/oauth/authorize',
  },
];

export function createSignInMethodRegistry(): SignInMethodRegistry {
  return new SignInMethodRegistry([PASSWORD_METHOD, ...PLANNED]);
}
