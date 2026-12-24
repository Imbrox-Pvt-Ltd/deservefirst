/**
 * apps/api · tests/colleagues.mjs
 * A second person in a store, invited as one is: by email, with a role.
 * Not a `*.test.mjs` file, so the runner does not collect it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';

const PASSWORD = 'a-perfectly-fine-passphrase';

/** `ask(method, path, body, call)` answers the data or throws. */
export async function inviteAuthor(owner, { ask, storeId, run }) {
  const { roles } = await ask('GET', '/auth/organization/users', undefined, owner);
  const role = roles.find(({ preset }) => preset === 'blog-author');
  assert.ok(role, `no author among ${roles.map(({ name }) => name).join(', ')}`);
  return inviteWith(owner, role.id, { ask, storeId, run, as: 'author' });
}

/** Somebody with exactly the role of that id. One that manages content types reaches the whole organisation. */
export async function inviteWith(owner, roleId, { ask, storeId, run, as, everywhere = false }) {
  const email = `${as}-${run}@staff.test`;
  await ask('POST', '/auth/organization/invitations', { email, roleId, ...(everywhere ? { wholeOrganization: true } : { storeIds: [storeId] }) }, owner);
  const { messages } = await ask('GET', '/dev/mail?limit=100', undefined, owner);
  const mail = messages.find(({ to }) => JSON.stringify(to).includes(email));
  const token = /token=([A-Za-z0-9_-]+)/.exec(JSON.stringify(mail))[1];
  await ask('POST', '/auth/invitations/accept', { token, password: PASSWORD, firstName: 'Ada', lastName: 'Writer', locale: 'en' }, owner);
  return { email, password: PASSWORD };
}
