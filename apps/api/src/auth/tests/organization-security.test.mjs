/**
 * Auth · tests/organization-security.test.mjs
 * Who an organization lets in, and who may change that, with no database.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { activityOf, isPersonal } from '../../../dist/auth/api/organization-security.controller.js';
import { OrganizationSecurityService } from '../../../dist/auth/application/organization-security-service.js';
import {
  addressAllowed, admits, policyFrom, readAddress, refusalFor,
} from '../../../dist/auth/domain/organization-security.js';

const policy = (addresses, appliesTo = 'everyone', enabled = true) => ({ addresses, appliesTo, enabled });
const rules = (requireSecureSignIn, ...policies) => ({ requireSecureSignIn, policies });
const person = (secondStep, address = '10.0.0.1') => ({ as: 'person', address, secondStep, signedOutOf: [] });
const reason = (...input) => refusalFor(...input)?.reason ?? null;

describe('an address', () => {
  test('is stored in one spelling, and what is none is refused', () => {
    assert.equal(readAddress(' 203.0.113.7 '), '203.0.113.7');
    assert.equal(readAddress('::FFFF:203.0.113.7'), '203.0.113.7');
    assert.equal(readAddress('2001:DB8::/32'), '2001:db8::/32');
    for (const wrong of ['', 'office', '1.2.3', '1.2.3.4/33', '1.2.3.4/0', '::/0', '1.2.3.4/', '1.2.3.4/8/8', 'fe80::1%en0', '::ffff:1.2.3.4/96', '1.2.3.4/-1', '010.0.0.1']) {
      assert.equal(readAddress(wrong), null, wrong);
    }
  });

  test('is matched alone and in a range, in both families', () => {
    assert.ok(admits(['203.0.113.0/24'], '203.0.113.200'));
    assert.ok(admits(['203.0.113.7'], '::ffff:203.0.113.7'));
    assert.ok(admits(['2001:db8::/32'], '2001:db8:1::9'));
    assert.ok(!admits(['203.0.113.0/24'], '203.0.114.1'));
    assert.ok(!admits(['203.0.113.0/24'], '2001:db8::1'));
  });

  test('nobody could tell is let in by no policy', () => {
    for (const unknown of [null, '', 'unknown', '203.0.113.7, 10.0.0.1']) {
      assert.ok(!addressAllowed([policy(['203.0.113.0/24'])], 'people', unknown));
    }
    assert.ok(addressAllowed([], 'people', null), 'with no policy nothing is checked');
  });
});

describe('whoever arrives', () => {
  test('several policies add up; one that is off or for others does not count', () => {
    const two = [policy(['10.0.0.1']), policy(['10.0.0.2'], 'people')];
    assert.ok(addressAllowed(two, 'people', '10.0.0.2'));
    assert.ok(!addressAllowed(two, 'apps', '10.0.0.2'));
    assert.ok(addressAllowed([policy(['10.0.0.9'], 'apps')], 'people', '10.0.0.1'));
    assert.ok(addressAllowed([policy(['10.0.0.9'], 'everyone', false)], 'people', '10.0.0.1'));
  });

  test('a second step has to be given in the session itself', () => {
    assert.equal(reason(rules(true), person('off')), 'access.denied.secureSignIn');
    assert.equal(reason(rules(true), person('on')), 'access.denied.secureSignInAgain');
    assert.equal(reason(rules(true), person('proved')), null);
    assert.equal(reason(rules(false), person('off')), null);
  });

  test('a token acting for a person needs that person to have one', () => {
    const app = (actsFor) => ({ as: 'app', address: '10.0.0.1', actsFor });
    assert.equal(reason(rules(true), app('off')), 'access.denied.secureSignIn');
    assert.equal(reason(rules(true), app('on')), null);
    assert.equal(reason(rules(true), app(null)), null);
    assert.equal(reason(rules(false, policy(['10.0.0.9'], 'apps')), app(null)), 'access.denied.networkAddress');
  });
});

describe('a policy as it was sent', () => {
  const sent = { name: ' Office ', addresses: ['10.0.0.1', '10.0.0.1', ''], appliesTo: 'people', enabled: true };
  const field = (change) => {
    try { policyFrom({ ...sent, ...change }); } catch (error) { return error.field; }
    return null;
  };

  test('is cleaned, and a mistake names its field', () => {
    assert.deepEqual(policyFrom(sent), { name: 'Office', addresses: ['10.0.0.1'], appliesTo: 'people', enabled: true });
    assert.equal(field({ name: ' ' }), 'name');
    assert.equal(field({ appliesTo: 'nobody' }), 'appliesTo');
    assert.equal(field({ enabled: 'yes' }), 'enabled');
    assert.equal(field({ addresses: [] }), 'addresses');
    assert.equal(field({ addresses: ['office'] }), 'addresses');
    assert.equal(field({ addresses: Array.from({ length: 101 }, (_, n) => `10.0.0.${n}`) }), 'addresses');
  });
});

/** One organization in memory. A change that throws leaves nothing behind, as the transaction does. */
function setUp({ holds = true, addressesKnown = true, policies = [] } = {}) {
  const state = { required: false, policies: policies.map((entry, n) => ({ id: `p${n}`, name: `P${n}`, version: 1, ...entry })), lifts: [] };
  const records = {
    organizationOf: async ({ storeId }) => (storeId === 'gone' ? null : 'org'),
    rules: async () => ({ requireSecureSignIn: state.required, policies: state.policies }),
    policies: async () => state.policies,
    holdsEverywhere: async () => {
      assert.ok(!state.held, 'asked beside the transaction that holds the organization');
      return holds;
    },
    withSecondStep: async () => false,
    record: async () => {},
    change: async (_, body) => {
      const before = structuredClone({ required: state.required, policies: state.policies });
      state.held = true;
      try {
        return await body({
          holdsEverywhere: async () => holds,
          rules: () => records.rules(),
          policies: () => records.policies(),
          requireSecureSignIn: async (required) => void (state.required = required),
          add: async (draft) => { state.policies.push({ id: 'new', version: 1, ...draft }); return 'new'; },
          update: async (id, draft, version) => {
            const at = state.policies.findIndex((entry) => entry.id === id && entry.version === version);
            if (at >= 0) state.policies[at] = { id, ...draft, version: version + 1 };
            return at >= 0;
          },
          remove: async (id) => {
            state.policies = state.policies.filter((entry) => entry.id !== id);
            return true;
          },
        });
      } catch (error) {
        Object.assign(state, before);
        throw error;
      } finally {
        state.held = false;
      }
    },
    lift: async (_, write) => {
      if (!state.required && !state.policies.some((entry) => entry.enabled)) return false;
      state.required = false;
      state.policies = state.policies.map((entry) => ({ ...entry, enabled: false }));
      await write({});
      return true;
    },
  };
  const service = new OrganizationSecurityService({
    records, addressesKnown, now: () => new Date(0), audit: async () => {},
    recordLift: async (_, lift) => void state.lifts.push(lift),
  });
  return { state, service };
}
const actor = (over = {}) => ({ organizationId: 'org', userId: 'ada', address: '10.0.0.1', secondStep: 'proved', ...over });
const draft = (addresses, over = {}) => ({ name: 'Office', addresses, appliesTo: 'people', enabled: true, ...over });
const refused = (promise, key) => assert.rejects(promise, (error) => (assert.equal(error.reason, key), true));

describe('changing the rules', () => {
  test('nobody can shut themselves out, by adding, changing or removing', async () => {
    const { state, service } = setUp({ policies: [policy(['10.0.0.1'], 'people'), policy(['10.0.0.2'], 'people')] });
    await refused(service.removePolicy(actor(), 'p0'), 'network.error.shutsYouOut');
    await refused(service.changePolicy(actor(), 'p0', { ...draft(['10.0.0.3']), version: 1 }), 'network.error.shutsYouOut');
    await refused(service.changePolicy(actor(), 'p0', { ...draft(['10.0.0.1'], { enabled: false }), version: 1 }), 'network.error.shutsYouOut');
    assert.equal(state.policies.length, 2);
    const empty = setUp();
    await refused(empty.service.addPolicy(actor(), draft(['10.0.0.2'])), 'network.error.shutsYouOut');
    await refused(empty.service.addPolicy(actor({ address: null }), draft(['10.0.0.2'])), 'network.error.shutsYouOut');
    assert.equal(empty.state.policies.length, 0);
    // The apps' addresses are not the author's.
    await empty.service.addPolicy(actor(), draft(['10.0.0.2'], { appliesTo: 'apps' }));
  });

  test('a second step is asked only by somebody who gave one', async () => {
    const { state, service } = setUp();
    await refused(service.setSecureSignIn(actor({ secondStep: 'off' }), true), 'orgSecurity.error.turnOnFirst');
    await refused(service.setSecureSignIn(actor({ secondStep: 'on' }), true), 'orgSecurity.error.signInAgain');
    assert.equal(state.required, false);
    await service.setSecureSignIn(actor(), true);
    assert.equal(state.required, true);
  });

  test('a role in one store changes and reads nothing', async () => {
    const { state, service } = setUp({ holds: false });
    const missing = 'access.denied.permissionMissing';
    await refused(service.setSecureSignIn(actor(), true), missing);
    await refused(service.addPolicy(actor(), draft(['10.0.0.1'])), missing);
    await refused(service.networkPolicies(actor()), missing);
    await refused(service.activity(actor(), null), missing);
    assert.deepEqual([state.required, state.policies], [false, []]);
  });

  test('no address rule is switched on where addresses are not known', async () => {
    const { service } = setUp({ addressesKnown: false });
    await refused(service.addPolicy(actor(), draft(['10.0.0.1'])), 'network.error.addressesUnknown');
    await service.addPolicy(actor(), draft(['10.0.0.1'], { enabled: false }));
  });

  test('what somebody else changed meanwhile is not written over', async () => {
    const { service } = setUp({ policies: [policy(['10.0.0.1'])] });
    await refused(service.changePolicy(actor(), 'p0', { ...draft(['10.0.0.1']), version: 0 }), 'network.error.changed');
    for (const version of [undefined, null, 'x', '1', {}, 1.5, -1, NaN]) {
      await refused(service.changePolicy(actor(), 'p0', { ...draft(['10.0.0.1']), version }), 'network.error.version');
    }
    await refused(service.changePolicy(actor(), 'nope', { ...draft(['10.0.0.1']), version: 1 }), 'network.error.gone');
  });

  test('an operator lifts them with a reason, and the policies stay, switched off', async () => {
    const { state, service } = setUp({ policies: [policy(['10.0.0.9'])] });
    state.required = true;
    await assert.rejects(service.lift({ storeId: 's', actorId: 'op', reason: ' ' }));
    assert.equal(state.required, true);
    await service.lift({ storeId: 's', actorId: 'op', reason: 'The office moved.' });
    assert.deepEqual([state.required, state.policies.map((entry) => entry.enabled), state.lifts.length], [false, [false], 1]);
    await refused(service.lift({ storeId: 's', actorId: 'op', reason: 'Again, to be sure.' }), 'platform.refusal.noRules');
  });
});

describe('what stays open to somebody refused', () => {
  test('is their own, and no store, organization or unknown address', () => {
    for (const own of ['/auth/session', '/auth/mfa/begin', '/auth/logout', '/auth/switch-store']) {
      assert.ok(isPersonal(`/2026-01${own}`, '2026-01'), own);
    }
    for (const closed of ['/auth/organization', '/auth/organization/security', '/catalog/products', '/stores', '/oauth/authorize']) {
      assert.ok(!isPersonal(`/2026-01${closed}`, '2026-01'), closed);
    }
    assert.ok(!isPersonal(null, '2026-01'));
  });

  test('only what changes access goes into the activity', () => {
    const ask = (method, route, body = {}) => activityOf({ method, route: `/2026-01${route}`, body, params: { userId: 'u' } }, '2026-01');
    assert.equal(ask('PATCH', '/auth/organization/security', { requireSecureSignIn: false }).action, 'secureSignInOff');
    assert.deepEqual(ask('POST', '/auth/organization/members/:userId/remove'), { action: 'removed', subject: { userId: 'u' } });
    assert.equal(ask('GET', '/auth/organization/security'), null);
  });
});
