/**
 * Ads · infrastructure/index.ts
 * A partner organisation's campaign requests.
 *
 * Scope: organization. Scoped by `organization_id` on every statement, like the catalogs beside it
 * and for the same reason: an unscoped read here would show one agency
 * another's requests — including which apps they are trying to promote and
 * when, which is commercially the most interesting thing on the row.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import { Query, add, as, col, compare, now, star } from '../../../core/query';
import type { QueryExecutor } from '../../../core/list-engine';
import { inWindow, type MergeWindow } from '../../../core/list-engine/merged-page';
import { postgresDialect, type SqlDialect } from '../../../core/list-engine/dialect';
import type { AdCampaign, CampaignStatus, Placement } from '../domain';

export class SqlAdCampaignRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
    private readonly newId: () => string = () => randomUUID(),
    /**
     * `ad_campaigns` is ORGANISATION-scoped, and every method here is handed
     * the organisation explicitly rather than reading one from context — a
     * partner's campaigns are asked for on their behalf. So the predicate is
     * written at each call, exactly as before, and the table is declared
     * `scope: 'none'` because the adapter would otherwise demand an ambient
     * organisation this path does not have.
     *
     * The one genuine crossing, `submittedForOperator`, says so where it
     * happens rather than by being the only method that forgot.
     */
    private readonly query: Query = new Query(executor, dialect, { storeScopedTables: [] }),
  ) {}

  private campaigns(alias?: string) {
    return this.query.table<Record<string, unknown>>('ad_campaigns', {
      scope: 'none',
      ...(alias ? { alias } : {}),
    });
  }

  private toDomain(row: Record<string, unknown>): AdCampaign {
    return {
      id: String(row.id),
      organizationId: String(row.organization_id),
      name: String(row.name ?? ''),
      appId: String(row.app_id ?? ''),
      placement: String(row.placement ?? 'app-directory') as Placement,
      status: String(row.status ?? 'draft') as CampaignStatus,
      startsOn: row.starts_on ? new Date(String(row.starts_on)) : null,
      endsOn: row.ends_on ? new Date(String(row.ends_on)) : null,
      note: row.note === null || row.note === undefined ? null : String(row.note),
      decisionReason:
        row.decision_reason === null || row.decision_reason === undefined
          ? null
          : String(row.decision_reason),
      decidedAt: row.decided_at ? new Date(String(row.decided_at)) : null,
      version: Number(row.version ?? 1),
    };
  }

  async list(organizationId: string): Promise<readonly AdCampaign[]> {
    const rows = await this.campaigns()
      .where('organization_id', organizationId)
      .whereNull('deleted_at')
      .orderBy('created_at', 'DESC')
      .get();
    return rows.map((row) => this.toDomain(row));
  }

  /** The answered ones, for the organisation's notifications. */
  async answersFor(organizationId: string, window: MergeWindow) {
    const rows = await inWindow(
      this.campaigns('c')
        .select(as(col('c.id'), 'id'), as(col('c.decided_at'), 'decided_at'), as(col('c.status'), 'status'), as(col('c.name'), 'name'), as(col('c.decision_reason'), 'decision_reason'))
        .where('c.organization_id', organizationId)
        .whereNull('c.deleted_at')
        .whereNotNull('c.decided_at')
        .whereIn('c.status', ['accepted', 'declined']),
      'c.decided_at', 'c.id', window,
    ).get();
    return rows.map((row) => ({
      id: String(row.id),
      at: new Date(row.decided_at as Date),
      accepted: row.status === 'accepted',
      name: String(row.name),
      reason: row.decision_reason === null ? null : String(row.decision_reason),
    }));
  }

  async find(organizationId: string, id: string): Promise<AdCampaign | null> {
    /**
     * The organisation is part of the WHERE, not checked afterwards. A campaign
     * id is a guessable string, and "find it then compare" is one early return
     * away from being a read of somebody else's row.
     */
    const row = await this.campaigns()
      .where('organization_id', organizationId)
      .where('id', id)
      .whereNull('deleted_at')
      .first();
    return row ? this.toDomain(row) : null;
  }

  async insert(campaign: AdCampaign): Promise<void> {
    await this.campaigns().insert([
      {
        id: campaign.id,
        organization_id: campaign.organizationId,
        handle: campaign.id,
        name: campaign.name,
        app_id: campaign.appId,
        placement: campaign.placement,
        status: campaign.status,
        starts_on: campaign.startsOn,
        ends_on: campaign.endsOn,
        note: campaign.note,
      },
    ]);
  }

  async update(campaign: AdCampaign): Promise<void> {
    await this.campaigns()
      .where('id', campaign.id)
      // The organisation stays in the WHERE for the same reason `find` keeps it.
      .where('organization_id', campaign.organizationId)
      .update({
        name: campaign.name,
        placement: campaign.placement,
        status: campaign.status,
        starts_on: campaign.startsOn,
        ends_on: campaign.endsOn,
        note: campaign.note,
        decision_reason: campaign.decisionReason,
        decided_at: campaign.decidedAt,
        updated_at: now(),
        version: add(col('version'), 1),
      });
  }

  /**
   * Everything waiting on an operator, across every partner.
   *
   * Deliberately NOT organisation-scoped: this is the operator console's queue,
   * and an operator's whole job here is to see requests from partners they do
   * not belong to. It is reachable only behind `ads.decide`, which is a
   * platform permission.
   */
  async submittedForOperator(): Promise<readonly (AdCampaign & { organizationName: string })[]> {
    /**
     * Joined to `partners`, not `organizations`.
     *
     * A partner agency IS the organisation this campaign is scoped by, and it
     * lives in its own table — the first cut joined `organizations` and the
     * operator's queue showed every request with a blank name, which is a
     * queue nobody can triage.
     */
    const rows = await this.campaigns('c')
      .select(star('c'), as(col('p.name'), 'organization_name'))
      .leftJoin('partners', compare(col('p.id'), '=', col('c.organization_id')), 'p')
      .where('c.status', 'submitted')
      .whereNull('c.deleted_at')
      .orderBy('c.created_at', 'ASC')
      .get();
    return rows.map((row) => ({
      ...this.toDomain(row),
      organizationName: String(row.organization_name ?? ''),
    }));
  }
}
