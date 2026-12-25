/**
 * Distribution · api/platform-leads.routes.ts
 * The leads of every partner, for an operator to answer.
 *
 * Mounted by the transport behind its platform guard, with the permission each
 * route names. It is the only place that reads leads across organizations.
 * Layer: api.
 */

import { parseListQuery, PARTNER_LEAD_STATUSES, type PartnerLeadStatus } from '@deservefirst/contracts';

import type { PartnerLeadService } from '../application';
import { PartnerLeadError } from '../domain';

interface OperatorRequest {
  readonly params: Readonly<Record<string, string>>;
  readonly body: Readonly<Record<string, unknown>>;
  readonly query: URLSearchParams;
  readonly context: { readonly userId?: unknown };
}

/** A filter nobody knows is refused by name: ignored, it would show every lead under a heading that says otherwise. */
function statusOf(query: URLSearchParams): PartnerLeadStatus | null {
  const { filters } = parseListQuery(query);
  const other = filters.find((filter) => filter.field !== 'status' || filter.operator !== ':');
  const status = filters.find((filter) => filter.field === 'status')?.value ?? null;
  if (other || (status !== null && !(PARTNER_LEAD_STATUSES as readonly string[]).includes(status))) {
    throw new PartnerLeadError('There is no such filter.', 'platform.refusal.unknownFilter', {
      filter: other?.field ?? `status:${status}`,
    }, 'query');
  }
  return status as PartnerLeadStatus | null;
}

export function platformLeadRoutes(leads: PartnerLeadService) {
  return [
    {
      method: 'GET' as const,
      path: '/partner-leads',
      permission: 'platform.leads.manage',
      async handle({ query }: OperatorRequest) {
        const { text, sort, cursor, before, limit } = parseListQuery(query);
        const page = await leads.forOperator({
          text, status: statusOf(query), direction: sort?.direction ?? 'desc', after: cursor, before, limit,
        });
        const nodes = page.nodes.map(({ submittedBy: _, ...lead }) => ({
          ...lead,
          createdAt: lead.createdAt.toISOString(),
          decidedAt: lead.decidedAt?.toISOString() ?? null,
        }));
        return { page: { ...page, nodes } };
      },
    },
    {
      method: 'POST' as const,
      path: '/partner-leads/:id/answer',
      permission: 'platform.leads.manage',
      async handle({ params, body, context }: OperatorRequest) {
        return {
          data: await leads.decide({
            id: String(params.id), accept: body.accept, answer: body.answer, actorId: String(context.userId),
          }),
        };
      },
    },
  ];
}
