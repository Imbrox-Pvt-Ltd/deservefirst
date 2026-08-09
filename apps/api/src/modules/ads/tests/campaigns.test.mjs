/**
 * Ads · tests/campaigns.test.mjs
 * A campaign request, and the four rules that keep it honest.
 *
 * The one to read first is ownership: a partner may only promote an app they
 * publish. Without it a campaign is a free-text app id, and anybody with a
 * partner seat could request — and plausibly be granted — a placement for
 * somebody else's product, because the operator sees only the request. That is
 * the same class as B17-006's role chooser and B20-001's permission ceiling,
 * arriving through a form field instead.
 *
 * Then the state machine, which is what makes this a feature rather than a form
 * that writes a row: each actor has exactly one move, a decision is final, and
 * a decline carries a reason because the partner has to act on it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { AdCampaignService } from '../../../../dist/modules/ads/application/index.js';
import { AdRuleError } from '../../../../dist/modules/ads/domain/index.js';

const build = (over = {}) => {
  const state = { campaigns: [], events: [] };
  let ids = 0;

  const service = new AdCampaignService({
    newId: () => `campaign-${(ids += 1)}`,
    now: () => new Date('2026-08-09T12:00:00Z'),
    list: async (organizationId) =>
      state.campaigns.filter((entry) => entry.organizationId === organizationId),
    find: async (organizationId, id) =>
      state.campaigns.find(
        (entry) => entry.organizationId === organizationId && entry.id === id,
      ) ?? null,
    insert: async (campaign) => {
      state.campaigns.push({ ...campaign });
    },
    update: async (campaign) => {
      const index = state.campaigns.findIndex((entry) => entry.id === campaign.id);
      state.campaigns[index] = { ...campaign };
    },
    appsFor: async () => over.apps ?? [{ id: 'app-1', name: 'Burst' }],
    emit: async (event, payload) => {
      state.events.push({ event, payload });
    },
  });

  return { service, state };
};

const draft = async (service, over = {}) =>
  service.create({
    organizationId: 'org-1',
    name: 'Autumn push',
    appId: 'app-1',
    placement: 'app-directory',
    startsOn: null,
    endsOn: null,
    note: null,
    ...over,
  });

test('a campaign starts as a draft — saving does not ask anybody for anything', async () => {
  const { service } = build();
  const campaign = await draft(service);

  assert.equal(campaign.status, 'draft');
  assert.equal(campaign.decidedAt, null);
});

test('a partner cannot promote an app they do not publish', async () => {
  /**
   * The rule this file exists for. An app id that exists SOMEWHERE is exactly
   * what would be pasted in, and an operator reading the request could not tell.
   */
  const { service, state } = build();

  await assert.rejects(
    () => draft(service, { appId: 'somebody-elses-app' }),
    (error) => error instanceof AdRuleError && error.field === 'appId',
  );
  assert.equal(state.campaigns.length, 0, 'a refused request must not be half-written');
});

test('a placement the platform does not offer is refused', async () => {
  const { service } = build();
  await assert.rejects(
    () => draft(service, { placement: 'billboard' }),
    (error) => error instanceof AdRuleError && error.field === 'placement',
  );
});

test('a window that ends before it starts is refused', async () => {
  const { service } = build();
  await assert.rejects(
    () =>
      draft(service, {
        startsOn: new Date('2026-09-30T00:00:00Z'),
        endsOn: new Date('2026-09-01T00:00:00Z'),
      }),
    (error) => error instanceof AdRuleError && error.field === 'endsOn',
  );
});

test('submitting hands it to the platform and says so', async () => {
  const { service, state } = build();
  const campaign = await draft(service);

  const submitted = await service.submit('org-1', campaign.id);
  assert.equal(submitted.status, 'submitted');
  assert.equal(state.events.at(-1).event, 'ads.campaign.submitted');
});

test('a decision is final — an accepted request cannot be declined later', async () => {
  /**
   * Reopening would mean an operator's "no" could become "yes" without a second
   * decision, and nobody reading the row could tell which they were looking at.
   */
  const { service } = build();
  const campaign = await draft(service);
  await service.submit('org-1', campaign.id);
  await service.decide({ organizationId: 'org-1', id: campaign.id, accept: true, reason: null });

  await assert.rejects(
    () =>
      service.decide({
        organizationId: 'org-1',
        id: campaign.id,
        accept: false,
        reason: 'changed my mind',
      }),
    (error) => error instanceof AdRuleError && /already been accepted/.test(error.message),
  );
});

test('a decline has to say why', async () => {
  const { service } = build();
  const campaign = await draft(service);
  await service.submit('org-1', campaign.id);

  await assert.rejects(
    () =>
      service.decide({ organizationId: 'org-1', id: campaign.id, accept: false, reason: '  ' }),
    (error) => error instanceof AdRuleError && error.field === 'reason',
  );

  const declined = await service.decide({
    organizationId: 'org-1',
    id: campaign.id,
    accept: false,
    reason: 'The directory is full for September.',
  });
  assert.equal(declined.status, 'declined');
  assert.equal(declined.decisionReason, 'The directory is full for September.');
});

test('a draft cannot be decided — nobody has asked yet', async () => {
  const { service } = build();
  const campaign = await draft(service);

  await assert.rejects(
    () => service.decide({ organizationId: 'org-1', id: campaign.id, accept: true, reason: null }),
    (error) => error instanceof AdRuleError,
  );
});

test('a request can be withdrawn before an answer and not after', async () => {
  const { service } = build();
  const first = await draft(service);
  await service.submit('org-1', first.id);
  const withdrawn = await service.withdraw('org-1', first.id);
  assert.equal(withdrawn.status, 'withdrawn');

  const second = await draft(service);
  await service.submit('org-1', second.id);
  await service.decide({ organizationId: 'org-1', id: second.id, accept: true, reason: null });

  await assert.rejects(
    () => service.withdraw('org-1', second.id),
    (error) => error instanceof AdRuleError,
  );
});

test('one organisation cannot read or move another’s request', async () => {
  const { service } = build();
  const campaign = await draft(service);

  await assert.rejects(
    () => service.submit('org-2', campaign.id),
    (error) => error instanceof AdRuleError && /not one of yours/.test(error.message),
  );
});
