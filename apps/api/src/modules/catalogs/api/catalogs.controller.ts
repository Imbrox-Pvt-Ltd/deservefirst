/**
 * Catalogs · api/catalogs.controller.ts
 * The catalogs endpoints, owned by the module rather than the transport.
 *
 * Partner-scoped: these routes mount under `/partners/{partnerId}/catalogs`,
 * and the platform proves the caller works at that organisation and holds the
 * permission before any handler runs. Nothing here resolves an organisation or
 * checks a seat — that preamble is written once, in the transport, for the same
 * reason the store-scoped controller contract exists.
 * Layer: api.
 */

import {
  partnerController,
  type PartnerModuleController,
  type PartnerRouteRequest,
} from '../../../core/http/controller';
import type { CatalogService } from '../application';
import type { CatalogStatus } from '../domain';

export interface CatalogsServices {
  /** Per organisation: one built outside a scope would edit whichever made it. */
  catalogServiceFor(organizationId: string): CatalogService;
}

const isStatus = (value: unknown): value is CatalogStatus =>
  value === 'draft' || value === 'published' || value === 'archived';

function badRequest(message: string): Error {
  return Object.assign(new Error(message), { status: 422, code: 'validation_failed' });
}

export function catalogsController(services: CatalogsServices): PartnerModuleController {
  return partnerController('catalogs', [
    {
      method: 'GET',
      path: '',
      permission: 'catalogs.read',
      handle: async (request: PartnerRouteRequest) => {
        const requested = request.query.get('status');
        return services.catalogServiceFor(request.organizationId).list({
          // An unknown status lists everything rather than nothing: a stale
          // link should show the catalogs, not an empty screen that reads as
          // loss.
          status: isStatus(requested) ? requested : undefined,
        });
      },
    },

    {
      method: 'POST',
      path: '',
      permission: 'catalogs.manage',
      status: 201,
      handle: async (request: PartnerRouteRequest) =>
        services.catalogServiceFor(request.organizationId).create({
          name: String(request.body.name ?? ''),
          description:
            request.body.description === undefined ? undefined : String(request.body.description),
        }),
    },

    {
      method: 'PATCH',
      path: '/:id',
      permission: 'catalogs.manage',
      handle: async (request: PartnerRouteRequest) => {
        const service = services.catalogServiceFor(request.organizationId);
        const id = String(request.params.id);

        /**
         * Status is its own move, not a field on the save.
         *
         * Publishing is a promise to the merchants a catalog was built for, and
         * a generic form save must not be able to make it by accident — the
         * same rule content publishing follows.
         */
        if (request.body.status !== undefined) {
          if (!isStatus(request.body.status)) {
            throw badRequest('A catalog is draft, published or archived.');
          }
          return service.setStatus(id, request.body.status);
        }

        return service.rename(id, {
          name: String(request.body.name ?? ''),
          description:
            request.body.description === undefined ? undefined : String(request.body.description),
        });
      },
    },

    {
      method: 'DELETE',
      path: '/:id',
      permission: 'catalogs.manage',
      handle: async (request: PartnerRouteRequest) => {
        await services.catalogServiceFor(request.organizationId).remove(String(request.params.id));
        return { deleted: true };
      },
    },
  ]);
}
