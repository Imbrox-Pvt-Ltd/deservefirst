/**
 * apps/api · tests/people.mjs
 * Real accounts for a suite with its own API: signed up, or invited and hired.
 *
 * Through the endpoints a person uses, letter included, so what a suite proves
 * about an author is true of an author and not of a row it wrote itself.
 * Not a `*.test.mjs` file, so the runner does not collect it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';

export const PASSWORD = 'a-perfectly-fine-passphrase';

/** `run` keeps addresses apart from an earlier run's: the schema outlives it. */
export function people(url, run = Date.now().toString(36)) {
  const address = (name) => `${name}-${run}@builder.test`;

  const ask = async (cookie, method, path, body) => {
    const response = await fetch(`${url}/2026-01${path}`, {
      method,
      headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (response.status === 429) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return ask(cookie, method, path, body);
    }
    const { data, errors } = await response.json();
    return {
      status: response.status,
      data,
      reason: errors?.[0]?.reason,
      detail: errors?.[0]?.message ?? errors?.[0]?.detail,
      cookie: /df_session=[^;]*/.exec(response.headers.get('set-cookie') ?? '')?.[0],
    };
  };
  const as = (cookie) => (method, path, body) => ask(cookie, method, path, body);

  const signIn = async (email) => {
    const answer = await ask(null, 'POST', '/auth/login', { email, password: PASSWORD });
    assert.ok(answer.cookie, JSON.stringify(answer));
    return as(answer.cookie);
  };

  const signUp = async (name) => {
    const { data } = await ask(null, 'POST', '/auth/login', { email: address(name), intent: 'signup' });
    const made = await ask(null, 'POST', '/auth/login', {
      rid: data.rid, newPassword: PASSWORD, firstName: name, lastName: 'Builder',
    });
    assert.ok(made.cookie, JSON.stringify(made));
    return as(made.cookie);
  };

  /** A colleague of `owner`, in the given stores or `everywhere`, through the invitation they would get. */
  const hire = async (owner, name, roleId, storeIds) => {
    const email = address(name);
    const invited = await owner('POST', '/auth/organization/invitations', { email, roleId, ...(storeIds === 'everywhere' ? { wholeOrganization: true } : { storeIds }) });
    assert.equal(invited.status, 201, JSON.stringify(invited));
    const { data } = await owner('GET', '/dev/mail?limit=100');
    const letter = data.messages.find((message) => JSON.stringify(message.to).includes(email));
    const token = /token=([A-Za-z0-9_-]+)/.exec(JSON.stringify(letter))[1];
    const accepted = await ask(null, 'POST', '/auth/invitations/accept', {
      token, password: PASSWORD, firstName: name, lastName: 'Builder',
    });
    assert.equal(accepted.status, 200, JSON.stringify(accepted));
    return signIn(email);
  };

  /** The id of a ready-made role, whether or not anybody holds it yet. */
  const readyMade = async (owner, preset) => {
    const { data } = await owner('GET', '/auth/organization/users');
    const role = data.roles.find((entry) => entry.preset === preset);
    assert.ok(role, `${preset} is not offered`);
    return role.id;
  };

  return { address, ask, signIn, signUp, hire, readyMade };
}
