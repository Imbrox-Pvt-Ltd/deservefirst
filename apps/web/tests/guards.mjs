/**
 * Web · tests/guards.mjs
 * What every answer of the admin has to carry, for the tests that ask.
 * Layer: web/tests.
 */

export const GUARDS = {
  'content-security-policy': /^frame-ancestors 'none'$/,
  'x-content-type-options': /^nosniff$/,
  'referrer-policy': /^strict-origin-when-cross-origin$/,
  'permissions-policy': /camera=\(\).*microphone=\(\).*geolocation=\(\).*payment=\(\)/,
};

/** The guards an answer lacks. */
export const missingFrom = (headers) =>
  Object.entries(GUARDS).filter(([name, value]) => !value.test(headers.get(name) ?? '')).map(([name]) => name);
