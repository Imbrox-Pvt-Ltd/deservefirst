/**
 * Ads · api/ads.controller.ts
 * The campaign-request endpoints, owned by the module rather than the transport.
 *
 * Partner-scoped: these mount under `/partners/{partnerId}/ads`, and the
 * platform proves the caller works at that organisation before any handler
 * runs. Nothing here resolves an organisation — that preamble is written once,
 * in the transport.
 *
 * The operator's side is NOT here. Deciding a request is a platform act behind
 * a platform permission, and putting it on a partner-scoped controller would
 * mount it under the very organisation whose request is being judged.
 * Layer: api.
 */

import {
  partnerController,
  type PartnerModuleController,
  type PartnerRouteRequest,
} from '../../../core/http/controller';
import type { AdCampaignService } from '../application';
import { awaiting, PLACEMENTS, type AdCampaign } from '../domain';

export interface AdsServices {
  campaigns: AdCampaignService;
}

/** A date the browser sent, or null. Rejected loudly rather than silently dropped. */
function dateOf(value: unknown, field: string): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const at = new Date(String(value));
  if (Number.isNaN(at.getTime())) {
    throw Object.assign(new Error(`${field} is not a date this platform can read`), {
      status: 422,
      code: 'validation_failed',
      pointer: field,
    });
  }
  return at;
}

const toDto = (campaign: AdCampaign) => ({
  id: campaign.id,
  name: campaign.name,
  appId: campaign.appId,
  placement: campaign.placement,
  status: campaign.status,
  startsOn: campaign.startsOn?.toISOString() ?? null,
  endsOn: campaign.endsOn?.toISOString() ?? null,
  note: campaign.note,
  decisionReason: campaign.decisionReason,
  decidedAt: campaign.decidedAt?.toISOString() ?? null,
  /** Whose turn it is, computed once here rather than in every screen. */
  awaiting: awaiting(campaign.status),
  version: campaign.version,
});

export function adsController(services: AdsServices): PartnerModuleController {
  return partnerController('ads', [
    {
      method: 'GET',
      path: '',
      permission: 'ads.read',
      handle: async (request: PartnerRouteRequest) => ({
        campaigns: (await services.campaigns.list(request.organizationId)).map(toDto),
        /**
         * The apps this partner may promote and the placements that exist,
         * served with the list because the create form is useless without both
         * — and because the server decides what may be chosen, not the screen.
         */
        apps: await services.campaigns.apps(request.organizationId),
        placements: PLACEMENTS,
      }),
    },
    {
      /**
       * One request, at its own address.
       *
       * The list already holds every field, so this is not about data — it is
       * about a request being a THING a partner can link to, reload and send to
       * a colleague while an operator is deciding it. `get` refuses another
       * organisation's id, so the URL is safe to hand out.
       */
      method: 'GET',
      path: '/:id',
      permission: 'ads.read',
      handle: async (request: PartnerRouteRequest) =>
        toDto(await services.campaigns.get(request.organizationId, request.params.id!)),
    },
    {
      method: 'POST',
      path: '',
      permission: 'ads.manage',
      status: 201,
      handle: async (request: PartnerRouteRequest) => {
        const { body } = request;
        return toDto(
          await services.campaigns.create({
            organizationId: request.organizationId,
            name: String(body.name ?? ''),
            appId: String(body.appId ?? ''),
            placement: String(body.placement ?? ''),
            startsOn: dateOf(body.startsOn, 'startsOn'),
            endsOn: dateOf(body.endsOn, 'endsOn'),
            note: body.note === undefined || body.note === null ? null : String(body.note),
          }),
        );
      },
    },
    {
      method: 'POST',
      path: '/:id/submit',
      permission: 'ads.manage',
      handle: async (request: PartnerRouteRequest) =>
        toDto(await services.campaigns.submit(request.organizationId, request.params.id!)),
    },
    {
      method: 'POST',
      path: '/:id/withdraw',
      permission: 'ads.manage',
      handle: async (request: PartnerRouteRequest) =>
        toDto(await services.campaigns.withdraw(request.organizationId, request.params.id!)),
    },
  ]);
}
