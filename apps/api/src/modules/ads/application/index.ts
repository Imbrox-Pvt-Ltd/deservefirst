/**
 * Ads · application/index.ts
 * Creating, submitting, withdrawing and deciding a campaign request.
 *
 * The guard that matters most is the ownership one: a partner may only promote
 * an app they publish. Without it, a campaign is a free-text app id and anybody
 * with a partner seat could request a placement for somebody else's product —
 * and, since an operator sees only the request, could plausibly be granted it.
 * That is the same class as B17-006 and B20-001's escalation rules, arriving
 * through a form field instead of a role.
 * Layer: application.
 */

import {
  assertCampaignValid,
  assertCanMove,
  AdRuleError,
  type AdCampaign,
  type CampaignStatus,
  type Placement,
} from '../domain';

export interface AdCampaignPorts {
  newId(): string;
  now(): Date;
  list(organizationId: string): Promise<readonly AdCampaign[]>;
  find(organizationId: string, id: string): Promise<AdCampaign | null>;
  insert(campaign: AdCampaign): Promise<void>;
  update(campaign: AdCampaign): Promise<void>;
  /** The apps this partner publishes — the closed set a campaign may name. */
  appsFor(organizationId: string): Promise<readonly { id: string; name: string }[]>;
  emit(event: string, payload: Record<string, unknown>): Promise<void>;
}

export class AdCampaignService {
  constructor(private readonly ports: AdCampaignPorts) {}

  async list(organizationId: string): Promise<readonly AdCampaign[]> {
    return this.ports.list(organizationId);
  }

  async apps(organizationId: string) {
    return this.ports.appsFor(organizationId);
  }

  async get(organizationId: string, id: string): Promise<AdCampaign> {
    const campaign = await this.ports.find(organizationId, id);
    if (!campaign) throw new AdRuleError('id', 'That campaign is not one of yours.');
    return campaign;
  }

  async create(input: {
    organizationId: string;
    name: string;
    appId: string;
    placement: string;
    startsOn: Date | null;
    endsOn: Date | null;
    note: string | null;
  }): Promise<AdCampaign> {
    assertCampaignValid(input);

    /**
     * The app must be one of this partner's.
     *
     * Checked against what they publish rather than against "does this id
     * exist": an id that exists somewhere is exactly what an attacker would
     * paste, and an operator reading the request would have no way to tell.
     */
    const apps = await this.ports.appsFor(input.organizationId);
    if (!apps.some((app) => app.id === input.appId)) {
      throw new AdRuleError('appId', 'That is not one of your apps.');
    }

    const campaign: AdCampaign = {
      id: this.ports.newId(),
      organizationId: input.organizationId,
      name: input.name.trim(),
      appId: input.appId,
      placement: input.placement as Placement,
      // Always a draft. Submitting is a separate act, so a half-filled request
      // never lands on an operator's desk because somebody pressed Save.
      status: 'draft',
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      note: input.note?.trim() || null,
      decisionReason: null,
      decidedAt: null,
      version: 1,
    };

    await this.ports.insert(campaign);
    return campaign;
  }

  /** The partner's move: draft → submitted. */
  async submit(organizationId: string, id: string): Promise<AdCampaign> {
    const campaign = await this.get(organizationId, id);
    assertCanMove(campaign.status, 'submitted');

    const next = { ...campaign, status: 'submitted' as const, version: campaign.version + 1 };
    await this.ports.update(next);
    await this.ports.emit('ads.campaign.submitted', {
      campaignId: next.id,
      organizationId,
      placement: next.placement,
    });
    return next;
  }

  /** The partner taking it back, which only makes sense before an answer. */
  async withdraw(organizationId: string, id: string): Promise<AdCampaign> {
    const campaign = await this.get(organizationId, id);
    assertCanMove(campaign.status, 'withdrawn');

    const next = { ...campaign, status: 'withdrawn' as const, version: campaign.version + 1 };
    await this.ports.update(next);
    return next;
  }

  /**
   * The operator's move, and the only one they have.
   *
   * A decline carries a reason because the partner has to act on it — without
   * one they cannot tell whether to change the dates, the app, or give up.
   */
  async decide(input: {
    organizationId: string;
    id: string;
    accept: boolean;
    reason: string | null;
  }): Promise<AdCampaign> {
    const campaign = await this.get(input.organizationId, input.id);
    const status: CampaignStatus = input.accept ? 'accepted' : 'declined';
    assertCanMove(campaign.status, status);

    const reason = input.reason?.trim() || null;
    if (!input.accept && !reason) {
      throw new AdRuleError('reason', 'Say why it was declined — the partner has to act on this.');
    }

    const next = {
      ...campaign,
      status,
      decisionReason: reason,
      decidedAt: this.ports.now(),
      version: campaign.version + 1,
    };
    await this.ports.update(next);
    await this.ports.emit('ads.campaign.decided', {
      campaignId: next.id,
      organizationId: input.organizationId,
      accepted: input.accept,
    });
    return next;
  }
}
