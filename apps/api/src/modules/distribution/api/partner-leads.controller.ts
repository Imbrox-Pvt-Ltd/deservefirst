/**
 * Distribution · api/partner-leads.controller.ts
 * Leads and referrals of one organization, under `/partners/{partnerId}/distribution`.
 *
 * The transport has proven the seat and its right before a handler runs, and
 * every read below is given that organization and no other.
 * Layer: api.
 */

import { parseListQuery } from '@deservefirst/contracts';

import { partnerController, type PartnerModuleController, type PartnerRouteRequest } from '../../../core/http/controller';
import type { KeysetPage, KeysetRequest } from '../../../core/list-engine/keyset-page';
import type { PartnerLeadService, PartnerReferral } from '../application';
import type { PartnerLead } from '../domain';

export interface DistributionServices {
  readonly leads: PartnerLeadService;
}

/** Newest first, from where the last page ended. */
const pageOf = (query: URLSearchParams): KeysetRequest => {
  const { cursor, before, limit } = parseListQuery(query);
  return { direction: 'desc', after: cursor, before, limit };
};

const leadDto = (lead: PartnerLead) => ({
  id: lead.id,
  kind: lead.kind,
  status: lead.status,
  onPlatform: lead.onPlatform,
  firstName: lead.firstName,
  lastName: lead.lastName,
  email: lead.email,
  phone: lead.phone,
  businessName: lead.businessName,
  website: lead.website,
  countryCode: lead.countryCode,
  region: lead.region,
  opportunity: lead.opportunity,
  note: lead.note,
  answer: lead.answer,
  createdAt: lead.createdAt.toISOString(),
  decidedAt: lead.decidedAt?.toISOString() ?? null,
});

const referralDto = (referral: PartnerReferral) => ({
  ...referral,
  referredAt: referral.referredAt.toISOString(),
  transferredAt: referral.transferredAt?.toISOString() ?? null,
});

const pageDto = <T, U>(page: KeysetPage<T>, dto: (node: T) => U) => ({ ...page, nodes: page.nodes.map(dto) });

export function distributionController(services: DistributionServices): PartnerModuleController {
  return partnerController('distribution', [
    {
      method: 'GET',
      path: '/figures',
      permission: 'referrals.read',
      handle: (request: PartnerRouteRequest) => services.leads.figures(request.organizationId),
    },
    {
      method: 'GET',
      path: '/leads',
      permission: 'referrals.read',
      handle: async (request: PartnerRouteRequest) =>
        pageDto(await services.leads.list(request.organizationId, pageOf(request.query)), leadDto),
    },
    {
      method: 'POST',
      path: '/leads',
      permission: 'referrals.manage',
      status: 201,
      handle: async (request: PartnerRouteRequest) => {
        const { kind, ...answers } = request.body;
        return leadDto(await services.leads.submit({
          organizationId: request.organizationId,
          userId: String(request.context.userId),
          kind,
          answers,
        }));
      },
    },
    {
      method: 'GET',
      path: '/referrals',
      permission: 'referrals.read',
      handle: async (request: PartnerRouteRequest) =>
        pageDto(await services.leads.referrals(request.organizationId, pageOf(request.query)), referralDto),
    },
  ]);
}
