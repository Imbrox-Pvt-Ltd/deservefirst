/**
 * Distribution · tests/manifest.test.mjs
 * Proves the manifest satisfies its declared capability contracts. Every module
 * ships this test — a manifest that cannot load is a module that silently does
 * nothing (§31.7).
 *
 * The checks go further than validation: they pin that the partner destinations are marked as such and are spelled by the contract,
 * because if either slips this module contributes to the wrong rail or points
 * at nothing.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { isPlatformPermission, partnerPaths, validateManifest } from '@deservefirst/contracts';

// Tests run against built output, so this reaches into dist/ rather than src/.
import { distributionManifest } from '../../../../dist/modules/distribution/distribution.manifest.js';

test('distribution manifest satisfies its capability contracts', () => {
  const result = validateManifest(distributionManifest);
  assert.deepEqual(result.errors, [], result.errors.join('\n'));
});

test('every navigation entry names the partner surface', () => {
  /**
   * Without this the entries default to the store admin, and an agency's
   * payouts would appear in a merchant's menu — a leak nothing else would
   * catch, because both rails render a section called `primary`.
   */
  for (const item of distributionManifest.navigation) {
    assert.equal(item.surface, 'partner', `${item.id} is not marked partner-surface`);
  }
});

test('navigation paths are contract-built templates', () => {
  const declared = new Map([
    ['sales', partnerPaths.leads(':partnerId')],
    ['leads', partnerPaths.leads(':partnerId')],
    ['referrals', partnerPaths.referralHistory(':partnerId')],
    ['themes', partnerPaths.themes(':partnerId')],
    ['payouts', partnerPaths.payouts(':partnerId')],
  ]);

  for (const item of distributionManifest.navigation) {
    assert.equal(item.path, declared.get(item.id), `${item.id} spells its own URL`);
    // The shell substitutes this; a manifest that hardcoded an id would render
    // one organisation's rail inside every other organisation.
    assert.ok(item.path.includes(':partnerId'));
  }
});

test('nothing here is grantable to a store', () => {
  /**
   * These are a partner's permissions. The old prefix test would have handed
   * `referrals.read` and `finance.read` to every store owner, because neither
   * is named after the partner — the categories are what actually decide.
   */
  for (const permission of distributionManifest.permissions) {
    // Leads are answered by the platform, and only by it.
    const holder = isPlatformPermission(permission.key) ? 'platform' : 'partner';
    assert.deepEqual([...permission.categories], [holder], permission.key);
  }
});
