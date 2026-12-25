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
      section.items.flatMap((item) => [item, ...(item.children ?? [])]).map((item) => item.permission),
    ),
    ...contributed.map((entry) => entry.item.permission),
  ]);

/** A contribution in the shape the shell hands over, from a manifest declaration. */
const contribution = (id, label, path, permission, position, section = 'primary', parentId) => ({
  section,
  position,
  ...(parentId ? { parentId } : {}),
  item: { id, label, path, permission },
});

/** What this install's distribution module declares, and its developer module. */
const DISTRIBUTION = [
  contribution('sales', 'Sales', partnerPaths.leads(':partnerId'), 'referrals.read', 30),
  contribution('leads', 'Leads', partnerPaths.leads(':partnerId'), 'referrals.read', 10, 'primary', 'sales'),
  contribution('themes', 'Themes', partnerPaths.themes(':partnerId'), 'partner.read', 50),
  // Getting paid is the organization's, so it stands under it.
  contribution('payouts', 'Payouts', partnerPaths.payouts(':partnerId'), 'finance.read', 20, 'admin', 'organization'),
];
const APPS = contribution('apps', 'App distribution', developerPaths.apps(':orgId'), 'partner.read', 40);

const itemsOf = (sections) => sections.flatMap((section) => section.items);
const idsOf = (sections) => itemsOf(sections).map((item) => item.id);
const under = (sections, id) =>
  (itemsOf(sections).find((item) => item.id === id)?.children ?? []).map((item) => item.id);

test('the skeleton carries the account and nothing a module provides', () => {
  assert.deepEqual(idsOf(corePartnerNavigation(ID)), ['overview', 'organization', 'dev-dashboard']);
  assert.deepEqual(under(corePartnerNavigation(ID), 'organization'), ['team']);
});

test('with every module off the rail shows nothing of any of them', () => {
  assert.deepEqual(idsOf(composePartnerNavigation(ID, [], grantsFor(DISTRIBUTION))), [
    'overview',
    'organization',
    'dev-dashboard',
  ]);
});

test('the organization stands apart at the foot, without a heading', () => {
  const composed = composePartnerNavigation(ID, DISTRIBUTION, grantsFor(DISTRIBUTION));
  assert.deepEqual(composed.map((section) => [section.id, section.label]), [['primary', null], ['admin', null]]);
  assert.deepEqual(composed[1].items.map((item) => item.id), ['organization', 'dev-dashboard']);
});

test('a module chooses the row it stands under', () => {
  const composed = composePartnerNavigation(ID, DISTRIBUTION, grantsFor(DISTRIBUTION));
  assert.deepEqual(under(composed, 'organization'), ['team', 'payouts']);
  assert.deepEqual(under(composed, 'sales'), ['leads']);
});

test('a row whose parent is not installed stands on its own', () => {
  const orphan = contribution('ads', 'App ads', partnerPaths.ads(':partnerId'), 'partner.read', 10, 'primary', 'apps');
  assert.ok(idsOf(composePartnerNavigation(ID, [orphan], grantsFor([orphan]))).includes('ads'));
  const composed = composePartnerNavigation(ID, [APPS, orphan], grantsFor([orphan]));
  assert.ok(!idsOf(composed).includes('ads'));
  assert.deepEqual(under(composed, 'apps'), ['ads']);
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

test('this install composes its rows in the operator order', () => {
  assert.deepEqual(idsOf(composePartnerNavigation(ID, [...DISTRIBUTION, APPS], grantsFor(DISTRIBUTION))), [
    'overview',
    'sales',
    'apps',
    'themes',
    'organization',
    'dev-dashboard',
  ]);
});

test('paths arrive as templates and are resolved for the partner being rendered', () => {
  // A manifest is authored once and rendered for every organisation, so it
  // cannot know an id. A `:partnerId` reaching the browser is a broken link.
  const composed = composePartnerNavigation(ID, [...DISTRIBUTION, APPS], grantsFor(DISTRIBUTION));
  const all = itemsOf(composed).flatMap((item) => [item, ...(item.children ?? [])]);
  for (const item of all) {
    assert.ok(!item.path.includes(':'), `${item.id} still carries the template`);
  }

  const paths = new Map(all.map((item) => [item.id, item.path]));
  assert.equal(paths.get('sales'), partnerPaths.leads(ID));
  assert.equal(paths.get('themes'), partnerPaths.themes(ID));
  assert.equal(paths.get('payouts'), partnerPaths.payouts(ID));
});

test('a contribution claiming a skeleton entry takes it over rather than duplicating it', () => {
  /**
   * The same rule the store rail applies. Without it, a module that wants to own
   * a row adds a second one beside the first and the operator has to guess.
   */
  const claim = contribution('overview', 'Start', partnerPaths.root(':partnerId'), 'partner.read', 10);
  const composed = composePartnerNavigation(ID, [claim], grantsFor([claim]));
  const rows = itemsOf(composed).filter((item) => item.id === 'overview');

  assert.equal(rows.length, 1, 'the rail grew a duplicate');
  assert.equal(rows[0].label, 'Start');
});

test('what is built on the Dev Dashboard is linked there, not to the redirect', () => {
  // Pointing at the redirect would leave the entry never selected: you land on
  // a URL the rail does not know about.
  const composed = composePartnerNavigation(ID, [APPS], grantsFor([APPS]));
  const paths = new Map(itemsOf(composed).map((item) => [item.id, item.path]));
  assert.equal(paths.get('dev-dashboard'), developerPaths.root(ID));
  assert.equal(paths.get('apps'), developerPaths.apps(ID));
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
  assert.deepEqual(under(composed, 'organization'), ['payouts']);

  const readOnly = new Set(['partner.read']);
  const seen = composePartnerNavigation(ID, DISTRIBUTION, readOnly);
  assert.deepEqual(idsOf(seen), ['overview', 'themes', 'organization', 'dev-dashboard']);
  // And a row with nothing under it that can be opened has no list at all.
  assert.equal(itemsOf(seen).find((item) => item.id === 'organization').children, undefined);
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
    partnerPaths.themes(ID),
    partnerPaths.payouts(ID),
    partnerPaths.team(ID),
    partnerPaths.settings(ID),
    developerPaths.root(ID),
    developerPaths.apps(ID),
  ]);

  const composed = composePartnerNavigation(ID, [...DISTRIBUTION, APPS], grantsFor(DISTRIBUTION));
  for (const item of itemsOf(composed).flatMap((row) => [row, ...(row.children ?? [])])) {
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
