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
  /**
   * Who has taken this catalog. Optional so an install without the adoption
   * table still serves catalogs rather than failing to boot.
   */
  adoptionsFor?(
    organizationId: string,
    catalogId: string,
  ): Promise<
    readonly {
      storeId: string;
      storeName: string | null;
      createdCount: number;
      skippedCount: number;
      repricedCount: number;
      adoptedAt: string;
    }[]
  >;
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
      /**
       * Who has taken this catalog, per buyer.
       *
       * The question the whole feature is for, and until now unanswerable: a
       * partner could publish to a dozen clients and the only trace of an
       * acceptance was a sentence in each imported product's description, in a
       * store the partner cannot read.
       *
       * Counts, dates and names — no rate, no funnel, no "conversion". Those
       * would be invented from three rows.
       */
      method: 'GET',
      path: '/:id/adoptions',
      permission: 'catalogs.read',
      handle: async (request: PartnerRouteRequest) =>
        (await services.adoptionsFor?.(request.organizationId, request.params.id!)) ?? [],
    },

    {
      /**
       * The lines in a catalog.
       *
       * Separate from the catalog itself because a list of catalogs does not
       * need them, and loading every line to render a list of names is how a
       * screen gets slow for no reason.
       */
      method: 'GET',
      path: '/:id/items',
      permission: 'catalogs.read',
      handle: async (request: PartnerRouteRequest) =>
        services.catalogServiceFor(request.organizationId).itemsFor(String(request.params.id)),
    },

    {
      method: 'POST',
      path: '/:id/items',
      permission: 'catalogs.manage',
      status: 201,
      handle: async (request: PartnerRouteRequest) => {
        const { body } = request;
        return services.catalogServiceFor(request.organizationId).addItem(String(request.params.id), {
          title: String(body.title ?? ''),
          sku: body.sku === undefined ? null : String(body.sku),
          priceAmount: body.priceAmount === undefined ? null : String(body.priceAmount),
          priceCurrency: body.priceCurrency === undefined ? null : String(body.priceCurrency),
          note: body.note === undefined ? null : String(body.note),
        });
      },
    },

    {
      method: 'DELETE',
      path: '/:id/items/:itemId',
      permission: 'catalogs.manage',
      handle: async (request: PartnerRouteRequest) => {
        await services
          .catalogServiceFor(request.organizationId)
          .removeItem(String(request.params.id), String(request.params.itemId));
        return { id: request.params.itemId, removed: true };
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
