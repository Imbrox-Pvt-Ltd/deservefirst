/**
 * Apps · api/partner-apps.controller.ts
 * One app as its partner sees it: what it is, what happened to it, its icon.
 *
 * The seat is proven by the platform. That the app belongs to that
 * organization is asked here every time, and an app of somebody else is
 * answered like one that does not exist.
 * Layer: api.
 */

import { APP_HISTORY_KINDS, parseListQuery, type AppHistoryKind } from '@deservefirst/contracts';

import { partnerController, type PartnerModuleController, type PartnerRouteRequest } from '../../core/http/controller';
import type { App } from '../domain/app';
import { iconOf } from '../domain/icon';
import type { SqlAppRepository } from '../infrastructure/app.repository';

export interface PartnerAppServices {
  readonly apps: Pick<SqlAppRepository, 'findApp' | 'historyOf' | 'iconOf' | 'saveIcon'>;
  readonly cleanSvg: Parameters<typeof iconOf>[1];
}

const notFound = () => Object.assign(new Error('No such app.'), { status: 404, code: 'not_found' });

export function partnerAppsController({ apps, cleanSvg }: PartnerAppServices): PartnerModuleController {
  const owned = async (request: PartnerRouteRequest): Promise<App> => {
    const app = await apps.findApp(String(request.params.appId ?? ''));
    if (!app || app.partnerId !== request.organizationId) throw notFound();
    return app;
  };

  return partnerController('apps', [
    {
      method: 'GET',
      path: '/:appId/about',
      permission: 'partner.read',
      handle: async (request: PartnerRouteRequest) => {
        const app = await owned(request);
        return {
          id: app.id,
          name: app.name,
          status: app.status,
          distribution: app.distribution,
          suspendedReason: app.suspendedReason,
          navigationIcon: await apps.iconOf(app.id),
        };
      },
    },
    {
      method: 'GET',
      path: '/:appId/history',
      permission: 'partner.read',
      handle: async (request: PartnerRouteRequest) => {
        const app = await owned(request);
        const { text, filters, cursor, before, limit } = parseListQuery(request.query);
        const kind = filters.find((filter) => filter.field === 'kind')?.value ?? null;
        if (kind !== null && !(APP_HISTORY_KINDS as readonly string[]).includes(kind)) {
          throw Object.assign(new Error('There is no such kind of event.'), {
            status: 422, code: 'validation_failed', pointer: 'query',
            reason: 'platform.refusal.unknownFilter', params: { filter: `kind:${kind}` },
          });
        }
        const page = await apps.historyOf(app.id, {
          text, kind: kind as AppHistoryKind | null, direction: 'desc', after: cursor, before, limit,
        });
        return { ...page, nodes: page.nodes.map((node) => ({ ...node, at: node.at.toISOString() })) };
      },
    },
    {
      method: 'POST',
      path: '/:appId/navigation-icon',
      permission: 'partner.apps.manage',
      handle: async (request: PartnerRouteRequest) => {
        const app = await owned(request);
        const { svg } = request.body;
        const icon = svg === null ? null : iconOf(typeof svg === 'string' ? svg : '', cleanSvg);
        if (!(await apps.saveIcon(app.id, request.organizationId, icon))) throw notFound();
        return { navigationIcon: icon };
      },
    },
  ]);
}
