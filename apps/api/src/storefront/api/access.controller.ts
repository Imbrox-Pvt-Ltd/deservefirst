/**
 * Storefront · api/access.controller.ts
 * Whether a store is open to everybody, and what a private one asks for.
 *
 * Reading is for anybody who may see the themes, because Home and Themes say
 * when a store is private. Changing it is a preference.
 * Layer: api.
 */

import { controller, type ModuleController, type RouteRequest } from '../../core/http/controller';
import type { AccessService } from '../application/access-service';

export interface AccessServices {
  accessFor(storeId: string): AccessService;
}

export function accessController(services: AccessServices): ModuleController {
  return controller('storefront', [
    {
      method: 'GET',
      path: '/access',
      permission: 'store.themes.read',
      handle: async (request: RouteRequest) => services.accessFor(request.storeId).get(),
    },
    {
      method: 'PUT',
      path: '/access',
      permission: 'store.preferences.manage',
      handle: async (request: RouteRequest) =>
        services.accessFor(request.storeId).save({
          state: request.body.state,
          password: request.body.password,
          message: request.body.message,
          expectedVersion: request.body.expectedVersion,
        }),
    },
  ]);
}
