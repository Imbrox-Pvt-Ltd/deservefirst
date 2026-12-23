/**
 * Storefront · api/preferences.controller.ts
 * The online store's preferences: home page search listing and sharing image.
 * Layer: api.
 */

import { controller, type ModuleController, type RouteRequest } from '../../core/http/controller';
import type { PreferencesService } from '../application/preferences-service';

export interface PreferencesServices {
  preferencesFor(storeId: string): PreferencesService;
}

export function preferencesController(services: PreferencesServices): ModuleController {
  return controller('storefront', [
    {
      method: 'GET',
      path: '/preferences',
      permission: 'store.preferences.manage',
      handle: async (request: RouteRequest) => services.preferencesFor(request.storeId).get(),
    },
    {
      method: 'PUT',
      path: '/preferences',
      permission: 'store.preferences.manage',
      handle: async (request: RouteRequest) =>
        services.preferencesFor(request.storeId).save({
          homeTitle: request.body.homeTitle,
          homeDescription: request.body.homeDescription,
          socialImageFileId: request.body.socialImageFileId,
          expectedVersion: request.body.expectedVersion,
        }),
    },
  ]);
}
