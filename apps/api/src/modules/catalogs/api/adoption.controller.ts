/**
 * Catalogs · api/adoption.controller.ts
 * The merchant's side of a partner catalog.
 *
 * STORE-scoped, unlike everything else in this module, and deliberately so: the
 * partner's own screens manage what they offer, and this is the shop deciding
 * to take one. Mounting it here means the merchant's own permissions and their
 * own store context apply, and every product created belongs to them from the
 * first moment.
 * Layer: api.
 */

import { controller, type ModuleController, type RouteRequest } from '../../../core/http/controller';
import type { CatalogAdoptionService } from '../application/adoption-service';

export interface AdoptionServices {
  adoption(): CatalogAdoptionService;
}

export function catalogAdoptionController(services: AdoptionServices): ModuleController {
  return controller('catalogs', [
    {
      /**
       * What this store may take.
       *
       * `catalog.read` — the merchant's own catalogue permission — because this
       * is a list of things that would become their products, not a window into
       * the partner's business.
       */
      method: 'GET',
      path: '/available',
      permission: 'catalog.read',
      handle: async (request: RouteRequest) =>
        services.adoption().available(request.storeId as string),
    },

    {
      method: 'POST',
      path: '/available/:partnerId/:catalogId/adopt',
      // Writing products into this store, so it takes the permission that
      // writes products into this store.
      permission: 'catalog.write',
      status: 201,
      handle: async (request: RouteRequest) =>
        services.adoption().adopt({
          storeId: request.storeId as string,
          partnerId: String(request.params.partnerId),
          catalogId: String(request.params.catalogId),
        }),
    },
  ]);
}
