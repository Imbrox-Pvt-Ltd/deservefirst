/**
 * apps/api · tests/organization-security.e2e.test.mjs
 * An organization's security rules, and the ways around them, on a running API.
 *
 * The API trusts this machine as its proxy, so each request says which address
 * it comes from the way a proxy would.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { generateTotp } from '../dist/auth/domain/mfa.js';
import { OWN_API_NEEDS, OWN_API_WANTED, PREPARING_MS, startOwnApi } from './own-api.mjs';
import { PASSWORD } from './people.mjs';

const SKIP = OWN_API_WANTED ? false : `needs ${OWN_API_NEEDS}`;
const run = Date.now().toString(36);
const OFFICE = '203.0.113.7';
const CAFE = '198.51.100.20';
const V = '/2026-01';
let api;

const ask = async (who, method, path, body, from = who.from ?? OFFICE) => {
  const response = await fetch(`${api.url}${V}${path}`, {
    method,
    headers: {
      ...(from ? { 'x-forwarded-for': from } : {}),
      ...(who.cookie ? { cookie: who.cookie } : {}),
      ...(who.token ? { authorization: `Bearer ${who.token}` } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (response.status === 429) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return ask(who, method, path, body, from);
  }
  const json = await response.json();
  return {
    status: response.status, data: json.data, json, reason: json.errors?.[0]?.reason,
    cookie: /df_session=[^;]*/.exec(response.headers.get('set-cookie') ?? '')?.[0],
  };
};
const ok = (answer) => {
  assert.ok(answer.status < 300, JSON.stringify([answer.status, answer.json]));
  return answer;
};
const refused = (answer, reason, status = 403) =>
  assert.deepEqual([answer.status, answer.reason], [status, reason], JSON.stringify(answer.json));

const address = (name) => `${name}-${run}@rules.test`;
const signUp = async (name) => {
  const { data } = await ask({}, 'POST', '/auth/login', { email: address(name) });
  const made = ok(await ask({}, 'POST', '/auth/login', { rid: data.rid, newPassword: PASSWORD, firstName: name, lastName: 'Rules' }));
  return { cookie: made.cookie, email: address(name) };
};
const signIn = async (email) => ({ cookie: ok(await ask({}, 'POST', '/auth/login', { email, password: PASSWORD })).cookie, email });
const openStore = async (who, name) => {
  const { data } = ok(await ask(who, 'POST', '/stores', { name, handle: `${name.toLowerCase()}-${run}` }));
  ok(await ask(who, 'POST', '/auth/switch-store', { storeId: data.id }));
  return data.id;
};
/** With the code of a moment ago, so the present one can still be used to sign in. */
const enrol = async (who) => {
  const { data } = ok(await ask(who, 'POST', '/auth/mfa/begin', {}));
  const on = ok(await ask(who, 'POST', '/auth/mfa/confirm', { code: generateTotp(data.secret, Date.now() - 30_000) }));
  who.recovery = on.data.recoveryCodes;
  return data.secret;
};
const turnOff = (who) =>
  ask(who, 'POST', '/auth/mfa/disable', { password: PASSWORD, code: who.recovery[0], useRecoveryCode: true });
const SECURITY = '/auth/organization/security';
const POLICIES = '/auth/organization/network-policies';
const require2 = (who, on) => ask(who, 'PATCH', SECURITY, { requireSecureSignIn: on });
const office = (over = {}) => ({ name: 'Office', addresses: [`${OFFICE}/32`], appliesTo: 'people', enabled: true, ...over });
const READS = '/content/pages?limit=1';

const hire = async (owner, name, storeIds, roleName) => {
  const { data: { roles } } = ok(await ask(owner, 'GET', '/auth/organization/users'));
  const role = roles.find((entry) => (roleName ? entry.name === roleName : entry.preset));
  ok(await ask(owner, 'POST', '/auth/organization/invitations', { email: address(name), roleId: role.id, storeIds }));
  const { data } = ok(await ask(owner, 'GET', '/dev/mail?limit=100', undefined, null));
  const letter = data.messages.find((message) => JSON.stringify(message.to).includes(address(name)));
  const token = /token=([A-Za-z0-9_-]+)/.exec(JSON.stringify(letter))[1];
  ok(await ask({}, 'POST', '/auth/invitations/accept', { token, password: PASSWORD, firstName: name, lastName: 'Rules' }));
  return signIn(address(name));
};

describe('an organization’s security rules', { skip: SKIP }, () => {
  let owner, shop, second, other, otherShop, clerk;

  before(async () => {
    api = await startOwnApi('_orgsec', { TRUSTED_PROXIES: '127.0.0.1' });
    owner = await signUp('owner');
    shop = await openStore(owner, 'Shop');
    second = await openStore(owner, 'Second');
    other = await signUp('other');
    otherShop = await openStore(other, 'Other');
    clerk = await hire(owner, 'clerk', [shop], 'Store administrator');
  }, { timeout: PREPARING_MS });
  after(() => api?.stop());

  test('somebody who runs one store reads and changes no rule', async () => {
    refused(await require2(clerk, true), 'access.denied.permissionMissing');
    refused(await ask(clerk, 'GET', POLICIES), 'access.denied.permissionMissing');
    refused(await ask(clerk, 'POST', POLICIES, office()), 'access.denied.permissionMissing');
    refused(await ask(clerk, 'GET', '/auth/organization/activity'), 'access.denied.permissionMissing');
    assert.equal((await ask({}, 'GET', SECURITY)).status, 401);
  });

  describe('an address list', () => {
    let id;

    test('cannot shut out whoever saves it, and says which address they have', async () => {
      const answer = await ask(owner, 'POST', POLICIES, office({ addresses: [CAFE] }));
      refused(answer, 'network.error.shutsYouOut', 422);
      assert.deepEqual(ok(await ask(owner, 'GET', POLICIES)).data.policies, []);
      // What the visitor wrote before the proxy added the address it saw.
      refused(await ask(owner, 'POST', POLICIES, office({ addresses: [CAFE] }), `${CAFE}, ${OFFICE}`), 'network.error.shutsYouOut', 422);
    });

    test('refuses other addresses at once, for sessions that were open already', async () => {
      ok(await ask(clerk, 'GET', READS, undefined, CAFE));
      ({ data: { id } } = ok(await ask(owner, 'POST', POLICIES, office())));
      ok(await ask(clerk, 'GET', READS));
      refused(await ask(clerk, 'GET', READS, undefined, CAFE), 'access.denied.networkAddress');
      refused(await ask(owner, 'GET', READS, undefined, CAFE), 'access.denied.networkAddress');
      refused(await ask(owner, 'DELETE', `${POLICIES}/${id}`, undefined, CAFE), 'access.denied.networkAddress');
    });

    test('believes the proxy and not what the visitor wrote', async () => {
      refused(await ask(clerk, 'GET', READS, undefined, `${OFFICE}, ${CAFE}`), 'access.denied.networkAddress');
    });

    test('is not passed by signing in again, nor by another store of the organization', async () => {
      const again = ok(await ask({}, 'POST', '/auth/login', { email: owner.email, password: PASSWORD, storeId: shop }, CAFE));
      const seat = { cookie: again.cookie, from: CAFE };
      for (const storeId of [second, shop]) {
        ok(await ask(seat, 'POST', '/auth/switch-store', { storeId }));
        refused(await ask(seat, 'GET', READS), 'access.denied.networkAddress');
        refused(await ask(seat, 'POST', '/stores', { name: 'More', handle: `more-${run}` }), 'access.denied.networkAddress');
      }
      const { data } = ok(await ask(seat, 'GET', '/auth/session'));
      assert.deepEqual([data.storeId, data.organizationId, data.permissions], [null, null, []]);
      assert.deepEqual([data.refused.storeId, data.refused.reason], [shop, 'access.denied.networkAddress']);
    });

    test('is nothing to another organization, which cannot see or change it', async () => {
      ok(await ask(other, 'GET', READS, undefined, CAFE));
      assert.deepEqual(ok(await ask(other, 'GET', POLICIES)).data.policies, []);
      refused(await ask(other, 'PATCH', `${POLICIES}/${id}`, { ...office(), version: 1 }), 'network.error.gone', 404);
      refused(await ask(other, 'DELETE', `${POLICIES}/${id}`), 'network.error.gone', 404);
      assert.equal(ok(await ask(owner, 'GET', POLICIES)).data.policies.length, 1);
      const { entries } = ok(await ask(other, 'GET', '/auth/organization/activity')).data;
      assert.ok(entries.every((entry) => entry.actor?.email !== owner.email));
    });

    test('is removed again', async () => {
      ok(await ask(owner, 'DELETE', `${POLICIES}/${id}`));
      ok(await ask(clerk, 'GET', READS, undefined, CAFE));
    });
  });

  describe('for apps', () => {
    let offline, online, ci, partnerId, app;

    before(async () => {
      partnerId = ok(await ask(owner, 'POST', '/partners', { name: 'Rules Partner', payoutCurrency: 'USD', agreed: true })).data.id;
      const redirectUri = 'https://rules.example/callback';
      app = ok(await ask(owner, 'POST', `/partners/${partnerId}/apps`, {
        name: 'Rules', handle: `rules-${run}`, appUrl: 'https://rules.example', redirectUris: [redirectUri],
        requestedScopes: ['read_products'], distribution: 'public',
      })).data;
      ok(await ask(owner, 'PATCH', `/partners/${partnerId}/apps/${app.id}`, { status: 'published', version: app.version }));
      ok(await ask(owner, 'POST', '/auth/switch-store', { storeId: shop }));
      const install = async (tokenType) => {
        const { data } = ok(await ask(owner, 'POST', '/oauth/authorize', {
          clientId: app.clientId, redirectUri, scopes: ['read_products'], tokenType,
        }));
        const { json, status } = await ask({}, 'POST', '/oauth/token', {
          client_id: app.clientId, client_secret: app.clientSecret, code: data.code, redirect_uri: data.redirectUri,
        });
        assert.equal(status, 200, JSON.stringify(json));
        return { token: json.access_token };
      };
      offline = await install('offline');
      online = await install('online');
      ci = { token: ok(await ask(owner, 'POST', `/partners/${partnerId}/apps/${app.id}/automation-tokens`, {
        name: 'CI', capabilities: ['versions.write'],
      })).data.secret };
    });
    const products = (who, from) => ask(who, 'GET', '/catalog/products?limit=1', undefined, from);

    test('an app’s token is held to the list, and a policy for people is not about it', async () => {
      const people = ok(await ask(owner, 'POST', POLICIES, office())).data.id;
      ok(await products(offline, CAFE));
      ok(await ask(owner, 'DELETE', `${POLICIES}/${people}`));

      const apps = ok(await ask(owner, 'POST', POLICIES, office({ appliesTo: 'apps' }))).data.id;
      for (const token of [offline, online]) {
        ok(await products(token));
        refused(await products(token, CAFE), 'access.denied.networkAddress');
      }
      ok(await ask(clerk, 'GET', READS, undefined, CAFE));
      ok(await ask(owner, 'DELETE', `${POLICIES}/${apps}`));
    });

    test('a token in somebody’s name does not get past a required second step', async () => {
      await enrol(owner);
      ok(await require2(owner, true));
      ok(await products(online));
      ok(await products(offline));
      ok(await require2(owner, false));
      ok(await turnOff(owner));
    });

    test('a build server is held to the rules of its partner’s organization', async () => {
      const root = `/partners/${partnerId}`;
      const version = (from, name) => ask(ci, 'POST', `${root}/apps/${app.id}/versions`, { name, message: name }, from);
      ok(await version(CAFE, 'v1'));
      // Its first store brings the partner's organization, whose rules these are.
      const home = ok(await ask(owner, 'POST', '/stores', { name: 'Workshop', handle: `workshop-${run}`, partnerId })).data.id;
      ok(await ask(owner, 'POST', '/auth/switch-store', { storeId: home }));
      ok(await ask(owner, 'POST', POLICIES, office({ appliesTo: 'everyone' })));
      ok(await ask(owner, 'POST', '/auth/switch-store', { storeId: shop }));

      refused(await version(CAFE, 'v2'), 'access.denied.networkAddress');
      ok(await version(OFFICE, 'v3'));
      // The person's session is in another company's store, and the partner is still behind its rule.
      ok(await ask(owner, 'GET', READS, undefined, CAFE));
      refused(await ask(owner, 'GET', root, undefined, CAFE), 'access.denied.networkAddress');
      refused(await ask(owner, 'POST', '/stores', { name: 'More', handle: `more-${run}`, partnerId }, CAFE), 'access.denied.networkAddress');
      ok(await ask(owner, 'GET', root));
    });
  });

  describe('a required second step', () => {
    let secret, old;

    test('is asked for only by somebody who gave one themselves', async () => {
      refused(await require2(owner, true), 'orgSecurity.error.turnOnFirst', 422);
      old = await signIn(owner.email);
      ok(await ask(old, 'POST', '/auth/switch-store', { storeId: shop }));
      secret = await enrol(owner);
      refused(await require2(old, true), 'orgSecurity.error.signInAgain', 422);
      const { data } = ok(await require2(owner, true));
      assert.deepEqual([data.requireSecureSignIn, data.you], [true, 'proved']);
    });

    test('holds for every session, whatever it did before', async () => {
      ok(await ask(owner, 'GET', READS));
      // Signed in with a password alone, before the account had a second step.
      refused(await ask(old, 'GET', READS), 'access.denied.secureSignInAgain');
      refused(await require2(old, false), 'access.denied.secureSignInAgain');
      refused(await ask(clerk, 'GET', READS), 'access.denied.secureSignIn');
      const session = ok(await ask(clerk, 'GET', '/auth/session')).data;
      assert.deepEqual([session.storeId, session.permissions, session.refused.reason], [null, [], 'access.denied.secureSignIn']);
    });

    test('lets in whoever sets one up, and shuts out whoever turns it off', async () => {
      await enrol(clerk);
      ok(await ask(clerk, 'GET', READS));
      ok(await turnOff(clerk));
      refused(await ask(clerk, 'GET', READS), 'access.denied.secureSignIn');
      await enrol(clerk);
      ok(await ask(clerk, 'GET', READS));
    });

    test('is met by signing in with a code', async () => {
      const { data } = ok(await ask({}, 'POST', '/auth/login', { email: owner.email, password: PASSWORD }));
      assert.equal(data.step, 'mfa');
      const done = ok(await ask({}, 'POST', '/auth/login', { rid: data.rid, code: generateTotp(secret), storeId: shop }));
      ok(await ask({ cookie: done.cookie }, 'GET', READS));
    });

    test('is nothing to another organization', async () => {
      ok(await ask(other, 'GET', READS));
      assert.equal(ok(await ask(other, 'GET', SECURITY)).data.requireSecureSignIn, false);
    });
  });

  describe('the operator', () => {
    test('lets an organization back in, with a reason, and nobody else can', async () => {
      ok(await ask(owner, 'POST', POLICIES, office({ appliesTo: 'everyone' })));
      const lift = `/platform/stores/${shop}/lift-organization-rules`;
      for (const who of [owner, clerk, other]) assert.equal((await ask(who, 'POST', lift, { reason: 'Let me in.' })).status, 403);
      const operator = { ...(await signIn('operator@deservefirst.test')), from: CAFE };
      assert.equal(ok(await ask(operator, 'GET', `/platform/stores/${shop}`)).data.organizationRules, true);
      assert.equal((await ask(operator, 'POST', lift, {})).status, 422);
      ok(await ask(operator, 'POST', lift, { reason: 'Their office has a new address.' }));

      ok(await ask(old(), 'GET', READS, undefined, CAFE));
      const { policies } = ok(await ask(owner, 'GET', POLICIES)).data;
      assert.deepEqual(policies.map((entry) => entry.enabled), [false]);
      assert.equal(ok(await ask(operator, 'GET', `/platform/stores/${shop}`)).data.organizationRules, false);
      refused(await ask(operator, 'POST', lift, { reason: 'Once more, please.' }), 'platform.refusal.noRules', 409);
      assert.equal(ok(await ask(other, 'GET', `${SECURITY}`)).data.requireSecureSignIn, false);
    });
    const old = () => clerk;
  });

  describe('one person', () => {
    test('is signed out of this organization’s stores by a manager, and by nobody else', async () => {
      const users = ok(await ask(owner, 'GET', '/auth/organization/users')).data;
      const id = (email) => users.people.find((person) => person.email === email).userId;
      const end = (who, email) => ask(who, 'POST', `/auth/organization/members/${id(email)}/end-sessions`, {});
      assert.equal(users.people.find((person) => person.email === clerk.email).secondStep, true);
      assert.ok((await end(clerk, owner.email)).status >= 400);
      refused(await end(owner, owner.email), 'staff.error.self', 422);
      assert.ok((await end(other, clerk.email)).status >= 400);
      ok(await ask(clerk, 'GET', READS));
      assert.ok(ok(await end(owner, clerk.email)).data.sessionsEnded >= 1);
      assert.equal((await ask(clerk, 'GET', READS)).status, 401);
    });

    test('gets a letter for a new password, which the manager does not see', async () => {
      const users = ok(await ask(owner, 'GET', '/auth/organization/users')).data;
      const { userId } = users.people.find((person) => person.email === clerk.email);
      const letter = `/auth/organization/members/${userId}/password-letter`;
      assert.ok((await ask(other, 'POST', letter, {})).status >= 400);
      assert.deepEqual(ok(await ask(owner, 'POST', letter, {})).data, { sent: true });
    });
  });

  test('somebody a partner sends into the store is held to the store’s rules too', async () => {
    const agency = await signUp('agency');
    const partner = ok(await ask(agency, 'POST', '/partners', { name: `Agency ${run}` })).data.id;
    const link = ok(await ask(agency, 'POST', `/partners/${partner}/stores`, {
      storeHandle: `shop-${run}`, permissions: ['content.read'],
    })).data.id;
    ok(await ask(owner, 'POST', '/auth/switch-store', { storeId: shop }));
    ok(await ask(owner, 'POST', `/auth/partner-access/${link}/decide`, { grant: true }));
    ok(await ask(agency, 'POST', '/auth/switch-store', { storeId: shop }));
    ok(await ask(agency, 'GET', READS, undefined, CAFE));

    const { data: { id } } = ok(await ask(owner, 'POST', POLICIES, office()));
    ok(await ask(agency, 'GET', READS));
    refused(await ask(agency, 'GET', READS, undefined, CAFE), 'access.denied.networkAddress');
    // Their own organization has no such rule, but a partner writes none for the client.
    refused(await ask(agency, 'POST', POLICIES, office()), 'access.denied.permissionMissing');
    const policy = ok(await ask(owner, 'GET', POLICIES)).data.policies.find((entry) => entry.id === id);
    ok(await ask(owner, 'DELETE', `${POLICIES}/${id}?version=${policy.version}`));
    ok(await ask(agency, 'GET', READS, undefined, CAFE));
  });

  test('the activity says who did what, from where', async () => {
    const { entries } = ok(await ask(owner, 'GET', '/auth/organization/activity')).data;
    const did = (action) => entries.find((entry) => entry.action === action);
    assert.equal(did('policyAdded').actor.email, owner.email);
    assert.equal(did('policyAdded').subject, 'Office');
    assert.equal(did('policyAdded').address, OFFICE);
    assert.equal(did('sessionsEnded').subject, clerk.email);
    assert.equal(did('refused').address, CAFE);
    assert.equal(did('rulesLifted').actor, null);
    assert.ok(did('signedIn') && did('secureSignInOn') && did('invited'));
    assert.ok(otherShop);
  });
});
