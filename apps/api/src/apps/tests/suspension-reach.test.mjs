/**
 * Apps · tests/suspension-reach.test.mjs
 * How far a suspension actually reaches.
 *
 * "Suspended" was enforced in one place: `tokenIsUsable`, which is the gate an
 * app passes when it ARRIVES. Everything an app leaves behind kept running —
 * a Function the platform itself invokes inside a merchant's request, and a
 * build server's token that exists to push the next one. A suspension that
 * stops the conversation and not the code is not a suspension, and nothing in
 * a green test run said so.
 *
 * Each test here fails if the corresponding check is removed; that is the only
 * reason to write them, because none of this is visible from outside.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { appCodeMayRun, capabilityFor, can } from '../../../dist/apps/domain/index.js';
import { AppService } from '../../../dist/apps/application/app-service.js';
import { AutomationService } from '../../../dist/apps/application/automation-service.js';

// --- whose code may run ------------------------------------------------------

test('a suspended app may not run code, however installed it still is', () => {
  assert.equal(appCodeMayRun('published', 'installed'), true);
  // A custom app lives in draft and is installable; draft is not a stop.
  assert.equal(appCodeMayRun('draft', 'installed'), true);

  assert.equal(appCodeMayRun('suspended', 'installed'), false);
  assert.equal(appCodeMayRun('published', 'uninstalled'), false);
  assert.equal(appCodeMayRun('suspended', 'uninstalled'), false);
});

test('the function registry is told about installs, so the service answers both halves', async () => {
  const entries = [
    { installation: { appId: 'live', status: 'installed' }, appStatus: 'published' },
    { installation: { appId: 'stopped', status: 'installed' }, appStatus: 'suspended' },
    { installation: { appId: 'gone', status: 'uninstalled' }, appStatus: 'published' },
    { installation: { appId: 'custom', status: 'installed' }, appStatus: 'draft' },
  ];

  const service = new AppService({
    apps: { installationsForStore: async () => entries },
    scopeCatalog: () => [],
    publish: async () => {},
    approvedScopesFor: async () => [],
    currentVersion: async () => null,
    cancelBillingFor: async () => 0,
    ensureAppSubscription: async () => {},
  });

  // The suspended app is absent. It was present for as long as this list was
  // built from installation rows, which know nothing about the app.
  assert.deepEqual([...(await service.liveAppIdsOn('sto-1'))], ['live', 'custom']);
});

// --- what a build server's token may touch -----------------------------------

test('every automatable path names the capability it needs', () => {
  assert.equal(capabilityFor('/2026-01/partners/p1/apps/a1/functions'), 'functions.write');
  assert.equal(capabilityFor('/2026-01/partners/p1/apps/a1/functions/f1/disable'), 'functions.write');
  assert.equal(capabilityFor('/2026-01/partners/p1/apps/a1/versions'), 'versions.write');
  assert.equal(capabilityFor('/2026-01/partners/p1/versions/v1/release'), 'versions.write');

  // Null is the path gate: a route nobody mapped is refused rather than
  // reachable by a token holding anything at all.
  assert.equal(capabilityFor('/2026-01/catalog/products'), null);
  assert.equal(capabilityFor('/2026-01/partners/p1/stores'), null);
});

test('a token issued to push versions cannot deploy a function', () => {
  const deployOnly = { capabilities: ['versions.write'] };
  assert.equal(can(deployOnly, capabilityFor('/2026-01/partners/p1/apps/a1/versions')), true);
  // The case that was reachable: `capabilities` was stored, shown and
  // validated, and no route ever asked.
  assert.equal(can(deployOnly, capabilityFor('/2026-01/partners/p1/apps/a1/functions')), false);
});

// --- resolving a build server's token ----------------------------------------

const automationFor = (token, app) =>
  new AutomationService({
    findAutomationTokenByHash: async () => token,
    findApp: async () => app,
    touchAutomationToken: async () => {},
  });

const liveToken = (over = {}) => ({
  id: 't-1',
  appId: 'app-1',
  partnerId: 'prt-1',
  name: 'GitHub Actions',
  tokenHash: 'hash',
  capabilities: ['versions.write', 'functions.write'],
  lastUsedAt: null,
  expiresAt: null,
  revokedAt: null,
  ...over,
});

const appRow = (over = {}) => ({ id: 'app-1', status: 'published', suspendedReason: null, ...over });

test('a suspended app cannot deploy, and its author is told why', async () => {
  const resolved = await automationFor(
    liveToken(),
    appRow({ status: 'suspended', suspendedReason: 'Exfiltrating the customer list.' }),
  ).resolve('dfa_whatever');

  assert.equal(resolved.ok, false);
  // The reason, not "not valid": a pipeline failing because the app was
  // stopped and one failing because the secret rotated are different days.
  assert.equal(resolved.reason, 'This app has been suspended: Exfiltrating the customer list.');
});

test('an unsuspended app resolves, and a revoked token says so', async () => {
  const ok = await automationFor(liveToken(), appRow()).resolve('dfa_whatever');
  assert.equal(ok.ok, true);
  assert.equal(ok.token.appId, 'app-1');

  const revoked = await automationFor(
    liveToken({ revokedAt: new Date('2026-01-01') }),
    appRow(),
  ).resolve('dfa_whatever');
  assert.equal(revoked.ok, false);
  assert.equal(revoked.reason, 'This token was revoked.');
});

test('a token nobody has ever seen gets no reason at all', async () => {
  const unknown = await automationFor(null, null).resolve('dfa_guess');
  assert.equal(unknown.ok, false);
  // Saying anything here tells a stranger which tokens exist.
  assert.equal(unknown.reason, null);
});
