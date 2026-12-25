/**
 * UI · tests/partner-navigation.test.mjs
 * How the partner rail is built, and by whom.
 *
 * The rail is the whole map of the partner surface — a destination that is not
 * here cannot be discovered. What these pin is not the list, though; it is that
 * there ISN'T one. A module declaring `surface: 'partner'` navigation must be
 * able to put an entry on that rail without a line changing in this package or
 * in `PartnerShell`, because the moment it cannot, installing a module stops
 * meaning anything (§31.2, §4.6 / R13).
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { PARTNER_LEAD_KINDS, developerPaths, partnerPaths } from '@deservefirst/contracts';
import { composePartnerNavigation, corePartnerNavigation } from '../dist/navigation.js';

const ID = 'prt-1';

/** Everything the skeleton and the given contributions ask for. */
const grantsFor = (contributed) =>
  new Set([
    ...corePartnerNavigation(ID).flatMap((section) =>
      section.items.map((item) => item.permission),
    ),
    ...contributed.map((entry) => entry.item.permission),
  ]);

/** A contribution in the shape the shell hands over, from a manifest declaration. */
const contribution = (id, label, path, permission, position, section = 'primary') => ({
  section,
  position,
  item: { id, label, path, permission },
});

/** What this install's distribution module actually declares. */
const DISTRIBUTION = [
  contribution('sales', 'Sales', partnerPaths.leads(':partnerId'), 'referrals.read', 30),
  contribution('themes', 'Themes', partnerPaths.themes(':partnerId'), 'partner.read', 50),
  // Admin, beside Team and Settings — where the reference groups getting paid.
  contribution('payouts', 'Payouts', partnerPaths.payouts(':partnerId'), 'finance.read', 10, 'admin'),
];

const itemsOf = (sections) => sections.flatMap((section) => section.items);
const idsOf = (sections) => itemsOf(sections).map((item) => item.id);

test('the skeleton carries the account and nothing a module provides', () => {
  /**
   * Overview, Stores, Apps, Team and Settings exist in every install because
   * core auth serves them. Selling, listing and getting paid do not — a rail
   * listing them with no module installed is a promise core cannot keep.
   */
  assert.deepEqual(idsOf(corePartnerNavigation(ID)), [
    'overview',
    'stores',
    'apps',
    'team',
    'settings',
  ]);
  for (const id of ['sales', 'themes', 'payouts']) {
    assert.ok(!idsOf(corePartnerNavigation(ID)).includes(id), `${id} is hardcoded into core`);
  }
});

test('the rail is grouped the way the reference groups it', () => {
  /**
   * An unlabelled primary group and an "Admin" group. The grouping is not
   * decoration: what you do to the ORGANISATION — get paid, hire, configure —
   * is a different kind of thing from the work, and one flat list of seven
   * makes the operator read all seven every time.
   */
  const composed = composePartnerNavigation(ID, DISTRIBUTION, grantsFor(DISTRIBUTION));
  assert.deepEqual(
    composed.map((section) => [section.id, section.label]),
    [
      ['primary', null],
      ['admin', 'Admin'],
    ],
  );
  assert.deepEqual(composed[1].items.map((item) => item.id), ['payouts', 'team', 'settings']);
});

test('a module chooses which group it lands in', () => {
  // Payouts is contributed into Admin. If the shell forced every contribution
  // into `primary` the module's opinion would be silently discarded.
  const composed = composePartnerNavigation(ID, DISTRIBUTION, grantsFor(DISTRIBUTION));
  const admin = composed.find((section) => section.id === 'admin');
  assert.ok(admin.items.some((item) => item.id === 'payouts'));
  const primary = composed.find((section) => section.id === 'primary');
  assert.ok(!primary.items.some((item) => item.id === 'payouts'));
});

test('a module puts a destination on the rail without core knowing its name', () => {
  /**
   * The point of the whole exercise. This entry is invented here and appears in
   * the composed rail; nothing in `packages/ui` has ever heard of it.
   */
  const invented = contribution(
    'ad-credits',
    'Ad credits',
    `${partnerPaths.root(':partnerId')}/ad_credits`,
    'referrals.read',
    70,
  );
  const composed = composePartnerNavigation(ID, [invented], grantsFor([invented]));
  const entry = itemsOf(composed).find((item) => item.id === 'ad-credits');

  assert.ok(entry, 'a contributed entry never reached the rail');
  assert.equal(entry.label, 'Ad credits');
  assert.equal(entry.path, `${partnerPaths.root(ID)}/ad_credits`);
});

test('this install composes the distribution slice in the operator order', () => {
  const composed = composePartnerNavigation(ID, DISTRIBUTION, grantsFor(DISTRIBUTION));
  assert.deepEqual(idsOf(composed), [
    'overview',
    'stores',
    'sales',
    'apps',
    'themes',
    'payouts',
    'team',
    'settings',
  ]);
});

test('paths arrive as templates and are resolved for the partner being rendered', () => {
  // A manifest is authored once and rendered for every organisation, so it
  // cannot know an id. A `:partnerId` reaching the browser is a broken link.
  const composed = composePartnerNavigation(ID, DISTRIBUTION, grantsFor(DISTRIBUTION));
  for (const item of itemsOf(composed)) {
    assert.ok(!item.path.includes(':partnerId'), `${item.id} still carries the template`);
  }

  const paths = new Map(itemsOf(composed).map((item) => [item.id, item.path]));
  assert.equal(paths.get('sales'), partnerPaths.leads(ID));
  assert.equal(paths.get('themes'), partnerPaths.themes(ID));
  assert.equal(paths.get('payouts'), partnerPaths.payouts(ID));
  assert.equal(paths.get('apps'), developerPaths.apps(ID));
});

test('a contribution claiming a skeleton entry takes it over rather than duplicating it', () => {
  /**
   * The same rule the store rail applies. Without it, a module that wants to own
   * Apps adds a second Apps beside the first and the operator has to guess.
   */
  const claim = contribution('apps', 'Applications', developerPaths.apps(':partnerId'), 'partner.read', 40);
  const composed = composePartnerNavigation(ID, [claim], grantsFor([claim]));
  const apps = itemsOf(composed).filter((item) => item.id === 'apps');

  assert.equal(apps.length, 1, 'the rail grew a duplicate');
  assert.equal(apps[0].label, 'Applications');
});

test('stores and apps point at the Dev Dashboard, not the partner redirect', () => {
  // Pointing at the redirect would leave the entry never selected: you land on
  // a URL the rail does not know about.
  const stores = itemsOf(corePartnerNavigation(ID)).find((item) => item.id === 'stores');
  assert.equal(stores.path, developerPaths.stores(ID));
  assert.ok(!stores.path.startsWith(`${partnerPaths.root(ID)}/`));
});

test('an entry nobody may open is never drawn', () => {
  /**
   * Team is the case that matters: `partner.staff.manage` belongs to an owner,
   * and the composer's filter is the single place that decision is made — not a
   * role check in the shell that would drift from the server's answer.
   */
  const withoutStaff = new Set(
    [...grantsFor(DISTRIBUTION)].filter((key) => key !== 'partner.staff.manage'),
  );
  const composed = composePartnerNavigation(ID, DISTRIBUTION, withoutStaff);
  assert.ok(!idsOf(composed).includes('team'));

  const readOnly = new Set(['partner.read']);
  assert.deepEqual(idsOf(composePartnerNavigation(ID, DISTRIBUTION, readOnly)), [
    'overview',
    'stores',
    'apps',
    'themes',
    'settings',
  ]);
});

test('every composed path comes from a URL builder', () => {
  /**
   * Apps was the one hand-written `` `${base}/apps` `` sitting between entries
   * that used the contract — correct that day, and the half nobody would have
   * updated on the day the contract moved (R10).
   */
  const declared = new Set([
    partnerPaths.root(ID),
    partnerPaths.leads(ID),
    developerPaths.apps(ID),
    partnerPaths.themes(ID),
    partnerPaths.payouts(ID),
    partnerPaths.team(ID),
    partnerPaths.settings(ID),
    developerPaths.stores(ID),
  ]);

  for (const item of itemsOf(composePartnerNavigation(ID, DISTRIBUTION, grantsFor(DISTRIBUTION)))) {
    assert.ok(declared.has(item.path), `${item.id} points at an unbuilt "${item.path}"`);
  }
});

test('lead kinds live in the contract, so the Sales screen reads rather than lists them', () => {
  /**
   * The kinds are a vocabulary a later referrals module extends. Held in
   * contracts, adding a fourth is one edit; held in the screen, it is an edit
   * in every place that renders or links one (§4.6 / R13).
   */
  assert.deepEqual([...PARTNER_LEAD_KINDS], ['plus', 'pos', 'b2b']);
  for (const kind of PARTNER_LEAD_KINDS) {
    assert.equal(partnerPaths.leadNew(ID, kind), `${partnerPaths.leads(ID)}/${kind}`);
  }
});
