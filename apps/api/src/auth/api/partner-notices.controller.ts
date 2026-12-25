/**
 * Auth · api/partner-notices.controller.ts
 * A partner organization's notifications, under `/partners/{partnerId}/auth`.
 * Layer: api.
 */

import { parseListQuery } from '@deservefirst/contracts';

import { partnerController, type PartnerModuleController, type PartnerRouteRequest } from '../../core/http/controller';
import type { PartnerNoticeService } from '../application/partner-notices';

export function partnerNoticesController(notices: PartnerNoticeService): PartnerModuleController {
  return partnerController('auth', [
    {
      method: 'GET',
      path: '/notifications',
      permission: 'partner.read',
      handle: async (request: PartnerRouteRequest) => {
        const { cursor, before, limit } = parseListQuery(request.query);
        const page = await notices.list(request.organizationId, request.held, { after: cursor, before, limit });
        return { ...page, nodes: page.nodes.map((notice) => ({ ...notice, at: notice.at.toISOString() })) };
      },
    },
  ]);
}
