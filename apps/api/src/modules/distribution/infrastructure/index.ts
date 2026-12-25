/**
 * Distribution · infrastructure/index.ts
 * The leads partners submit.
 *
 * Scope: organization. The organization is handed in and stands in the WHERE of
 * every statement a partner reaches: a lead names somebody who is not here, and
 * one agency must never read another's. The two that cross say so.
 * Layer: infrastructure.
 */

import type { PartnerLeadKind, PartnerLeadStatus } from '@deservefirst/contracts';

import { keysetPage, type KeysetRequest } from '../../../core/list-engine/keyset-page';
import { inWindow, type MergeWindow } from '../../../core/list-engine/merged-page';
import { as, col, compare, contains, escapeLikeTerm, or, star, type Query, type TableQuery } from '../../../core/query';
import type { PartnerLeadRecords } from '../application';
import type { PartnerLead } from '../domain';

type Row = Record<string, unknown>;

const text = (value: unknown): string | null =>
  value === null || value === undefined ? null : String(value);

const toLead = (row: Row): PartnerLead => ({
  id: String(row.id),
  organizationId: String(row.organization_id),
  kind: String(row.kind) as PartnerLeadKind,
  status: String(row.status) as PartnerLeadStatus,
  onPlatform: text(row.on_platform),
  firstName: text(row.first_name),
  lastName: text(row.last_name),
  email: text(row.email),
  phone: text(row.phone),
  businessName: text(row.business_name),
  website: text(row.website),
  countryCode: text(row.country_code),
  region: text(row.region),
  opportunity: text(row.opportunity),
  note: text(row.note),
  submittedBy: String(row.submitted_by ?? ''),
  answer: text(row.answer),
  createdAt: new Date(row.created_at as Date),
  decidedAt: row.decided_at ? new Date(row.decided_at as Date) : null,
});

export class SqlPartnerLeadRepository implements PartnerLeadRecords {
  constructor(private readonly query: Query) {}

  private leads(alias?: string, query: Query = this.query): TableQuery<Row> {
    return query.table<Row>('partner_leads', { scope: 'none', ...(alias ? { alias } : {}) });
  }

  async insert(lead: PartnerLead, room: (waiting: number) => void): Promise<boolean> {
    return this.query.transaction(async (tx) => {
      // The organization's row is the lock: two clicks are answered in turn.
      await tx.table('partners', { scope: 'none' }).select('id').where('id', lead.organizationId).forUpdate().first();
      const waiting = () =>
        this.leads(undefined, tx).where('organization_id', lead.organizationId).where('status', 'submitted');
      if (await waiting().where('kind', lead.kind).where('email', lead.email).first()) return false;
      room(await waiting().count());
      await this.leads(undefined, tx).insert([{
        id: lead.id,
        organization_id: lead.organizationId,
        handle: lead.id,
        kind: lead.kind,
        status: lead.status,
        on_platform: lead.onPlatform,
        first_name: lead.firstName,
        last_name: lead.lastName,
        email: lead.email,
        phone: lead.phone,
        business_name: lead.businessName,
        website: lead.website,
        country_code: lead.countryCode,
        region: lead.region,
        opportunity: lead.opportunity,
        note: lead.note,
        submitted_by: lead.submittedBy,
        created_at: lead.createdAt,
        updated_at: lead.createdAt,
      }]);
      return true;
    });
  }

  async list(organizationId: string, request: KeysetRequest) {
    const page = await keysetPage(
      this.leads('l').select(star('l')).where('l.organization_id', organizationId), 'l', 'created_at', request,
    );
    return { ...page, nodes: page.nodes.map(toLead) };
  }

  async counts(organizationId: string, since: Date) {
    const own = () => this.leads().where('organization_id', organizationId);
    const [total, recent] = await Promise.all([own().count(), own().where('created_at', '>=', since).count()]);
    return { total, since: recent };
  }

  /** The answered ones, for the organization's notifications. */
  async answersFor(organizationId: string, window: MergeWindow) {
    const rows = await inWindow(
      this.leads('l').select(star('l')).where('l.organization_id', organizationId).whereNotNull('l.decided_at'),
      'l.decided_at', 'l.id', window,
    ).get();
    return rows.map((row) => ({
      id: String(row.id),
      at: new Date(row.decided_at as Date),
      accepted: row.status === 'accepted',
      businessName: String(row.business_name),
      answer: text(row.answer),
    }));
  }

  // --- across organizations: behind `platform.leads.manage` ------------------

  async forOperator(request: KeysetRequest & { readonly text: string; readonly status: PartnerLeadStatus | null }) {
    const statement = this.leads('l')
      .select(star('l'), as(col('p.name'), 'partner_name'))
      .leftJoin('partners', compare(col('p.id'), '=', col('l.organization_id')), 'p');
    if (request.status) statement.where('l.status', request.status);
    if (request.text) {
      const term = escapeLikeTerm(request.text);
      statement.whereCondition(or(
        ...['l.business_name', 'l.first_name', 'l.last_name', 'l.email', 'p.name'].map((column) => contains(column, term)),
      ));
    }
    const page = await keysetPage(statement, 'l', 'created_at', request);
    return { ...page, nodes: page.nodes.map((row) => ({ ...toLead(row), partnerName: text(row.partner_name) })) };
  }

  async decide(id: string, decision: { status: PartnerLeadStatus; answer: string | null; by: string; at: Date }): Promise<boolean> {
    const changed = await this.leads()
      .where('id', id)
      // Two operators may answer at once, and the first one did.
      .where('status', 'submitted')
      .update({
        status: decision.status, answer: decision.answer, decided_by: decision.by,
        decided_at: decision.at, updated_at: decision.at,
      });
    return changed > 0;
  }

  async exists(id: string): Promise<boolean> {
    return (await this.leads().select('id').where('id', id).first()) !== null;
  }
}
