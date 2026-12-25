/**
 * Storefront · api/privacy.controller.ts
 * The cookie banner, the opt-out page, and the custom pixels.
 *
 * Reading needs what the settings need. A pixel is code that every visitor's
 * browser loads, so changing one needs the right that changes a theme.
 * Layer: api.
 */

import { controller, type ModuleController, type RouteRequest } from '../../core/http/controller';
import type { Pixel } from '../domain/pixels';
import { VISITOR_REGIONS } from '../domain/visitor-regions';
import type { PixelService } from '../application/pixel-service';
import type { PrivacyService } from '../application/privacy-service';

export interface PrivacyServices {
  privacyFor(storeId: string): PrivacyService;
  pixelsFor(storeId: string): PixelService;
}

/** Whose hands it went through is for whoever decides about partners. */
const shown = ({ partnerIds: _partners, ...pixel }: Pixel) => pixel;

export function privacyController(services: PrivacyServices): ModuleController {
  const pixels = (request: RouteRequest) => services.pixelsFor(request.storeId);
  const id = (request: RouteRequest) => String(request.params.id);
  return controller('storefront', [
    {
      method: 'GET',
      path: '/privacy',
      permission: 'store.settings.read',
      handle: async (request: RouteRequest) => ({
        ...(await services.privacyFor(request.storeId).get()),
        // Which regions there are to choose from.
        known: VISITOR_REGIONS,
      }),
    },
    {
      method: 'PUT',
      path: '/privacy',
      permission: 'store.settings.manage',
      handle: async (request: RouteRequest) =>
        services.privacyFor(request.storeId).save({
          banner: request.body.banner,
          optOut: request.body.optOut,
          expectedVersion: request.body.expectedVersion,
        }),
    },
    {
      method: 'GET',
      path: '/pixels',
      permission: 'store.settings.read',
      handle: async (request: RouteRequest) => (await pixels(request).list()).map(shown),
    },
    {
      method: 'POST',
      path: '/pixels',
      permission: 'store.themes.manage',
      handle: async (request: RouteRequest) => shown(await pixels(request).create({ name: request.body.name })),
    },
    {
      method: 'PUT',
      path: '/pixels/:id',
      permission: 'store.themes.manage',
      handle: async (request: RouteRequest) =>
        shown(await pixels(request).save(id(request), {
          name: request.body.name,
          code: request.body.code,
          connected: request.body.connected,
          purposes: request.body.purposes,
          sellsData: request.body.sellsData,
          expectedVersion: request.body.expectedVersion,
        })),
    },
    {
      method: 'DELETE',
      path: '/pixels/:id',
      permission: 'store.themes.manage',
      handle: async (request: RouteRequest) => {
        await pixels(request).remove(id(request));
        return { ok: true };
      },
    },
  ]);
}
