/**
 * Ads · infrastructure/index.ts
 * A partner organisation's campaign requests.
 *
 * Scoped by `organization_id` on every statement, like the catalogs beside it
 * and for the same reason: an unscoped read here would show one agency
 * another's requests — including which apps they are trying to promote and
 * when, which is commercially the most interesting thing on the row.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import { Binder, writerFor } from '../../../core/database/bind';
import type { QueryExecutor } from '../../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../../core/list-engine/dialect';
import type { AdCampaign, CampaignStatus, Placement } from '../domain';

export class SqlAdCampaignRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
    private readonly newId: () => string = () => randomUUID(),
  ) {}

  private q(name: string): string {
    return this.dialect.quoteIdentifier(name);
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
    const bind = new Binder(this.dialect);
    const sql = `SELECT * FROM ${this.q('ad_campaigns')}
        WHERE ${this.q('organization_id')} = ${bind.add(organizationId)}
          AND ${this.q('deleted_at')} IS NULL
        ORDER BY ${this.q('created_at')} DESC`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Record<string, unknown>>(statement.sql, statement.parameters);
    return rows.map((row) => this.toDomain(row));
  }

  async find(organizationId: string, id: string): Promise<AdCampaign | null> {
    const bind = new Binder(this.dialect);
    /**
     * The organisation is part of the WHERE, not checked afterwards. A campaign
     * id is a guessable string, and "find it then compare" is one early return
     * away from being a read of somebody else's row.
     */
    const sql = `SELECT * FROM ${this.q('ad_campaigns')}
        WHERE ${this.q('organization_id')} = ${bind.add(organizationId)}
          AND ${this.q('id')} = ${bind.add(id)}
          AND ${this.q('deleted_at')} IS NULL
        LIMIT 1`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Record<string, unknown>>(statement.sql, statement.parameters);
    return rows[0] ? this.toDomain(rows[0]) : null;
  }

  async insert(campaign: AdCampaign): Promise<void> {
    const bind = new Binder(this.dialect);
    const sql = `INSERT INTO ${this.q('ad_campaigns')} (
        ${this.q('id')}, ${this.q('organization_id')}, ${this.q('handle')}, ${this.q('name')},
        ${this.q('app_id')}, ${this.q('placement')}, ${this.q('status')},
        ${this.q('starts_on')}, ${this.q('ends_on')}, ${this.q('note')}
      ) VALUES (${bind.add(campaign.id)}, ${bind.add(campaign.organizationId)},
        ${bind.add(campaign.id)}, ${bind.add(campaign.name)}, ${bind.add(campaign.appId)},
        ${bind.add(campaign.placement)}, ${bind.add(campaign.status)},
        ${bind.add(campaign.startsOn)}, ${bind.add(campaign.endsOn)}, ${bind.add(campaign.note)})`;
    const statement = bind.finish(sql);
    await writerFor(this.executor, 'ads.campaigns.insert').execute(statement.sql, statement.parameters);
  }

  async update(campaign: AdCampaign): Promise<void> {
    const bind = new Binder(this.dialect);
    const sql = `UPDATE ${this.q('ad_campaigns')}
        SET ${this.q('name')} = ${bind.add(campaign.name)},
            ${this.q('placement')} = ${bind.add(campaign.placement)},
            ${this.q('status')} = ${bind.add(campaign.status)},
            ${this.q('starts_on')} = ${bind.add(campaign.startsOn)},
            ${this.q('ends_on')} = ${bind.add(campaign.endsOn)},
            ${this.q('note')} = ${bind.add(campaign.note)},
            ${this.q('decision_reason')} = ${bind.add(campaign.decisionReason)},
            ${this.q('decided_at')} = ${bind.add(campaign.decidedAt)},
            ${this.q('updated_at')} = CURRENT_TIMESTAMP(3),
            ${this.q('version')} = ${this.q('version')} + 1
        WHERE ${this.q('id')} = ${bind.add(campaign.id)}
          AND ${this.q('organization_id')} = ${bind.add(campaign.organizationId)}`;
    const statement = bind.finish(sql);
    await writerFor(this.executor, 'ads.campaigns.update').execute(statement.sql, statement.parameters);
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
    const bind = new Binder(this.dialect);
    /**
     * Joined to `partners`, not `organizations`.
     *
     * A partner agency IS the organisation this campaign is scoped by, and it
     * lives in its own table — the first cut joined `organizations` and the
     * operator's queue showed every request with a blank name, which is a
     * queue nobody can triage.
     */
    const sql = `SELECT c.*, p.${this.q('name')} AS ${this.q('organization_name')}
        FROM ${this.q('ad_campaigns')} c
        LEFT JOIN ${this.q('partners')} p ON p.${this.q('id')} = c.${this.q('organization_id')}
        WHERE c.${this.q('status')} = ${bind.add('submitted')}
          AND c.${this.q('deleted_at')} IS NULL
        ORDER BY c.${this.q('created_at')} ASC`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Record<string, unknown>>(statement.sql, statement.parameters);
    return rows.map((row) => ({
      ...this.toDomain(row),
      organizationName: String(row.organization_name ?? ''),
    }));
  }
}
