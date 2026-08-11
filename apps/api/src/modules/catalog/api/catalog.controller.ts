/**
 * Catalog · api/catalog.controller.ts
 * The module's HTTP surface: products, their options and variants, and
 * collections.
 *
 * Reads come from the platform's generic surface, built from the resource
 * declarations. What lives here is everything that WRITES, because a write goes
 * through the service where the invariants and events are — a generic writer
 * would be a way around the domain (§13.1).
 * Layer: api.
 */

import { moneyFromDecimalString } from '@deservefirst/contracts';

import { controller, type ModuleController, type RouteRequest } from '../../../core/http/controller';
import { parseResourceBody } from '../../../core/http/resource-body';
import { seoRoutes } from '../../../core/http/seo-routes';
import type { CollectionService, CreateProductInput, ProductService } from '../application';
import { productResource } from '../contracts';
import { ProductInvariantError, type Collection, type Condition } from '../domain';
import { toProductDto } from './product.controller';
import { buildSeoPreview } from '../../../core/entity-toolkit';

export interface CatalogServices {
  productServiceFor(storeId: string): ProductService;
  collectionServiceFor(storeId: string): CollectionService;
}

/**
 * Rules are set as a whole set rather than one condition at a time: a
 * per-condition endpoint would let a screen leave a collection in a state the
 * engine cannot evaluate between two calls.
 */
const toCollectionDto = (collection: Collection) => ({
  id: collection.id,
  handle: collection.handle,
  title: collection.title,
  description: collection.description,
  type: collection.type,
  match: collection.match,
  conditions: collection.conditions,
  exclusions: collection.exclusions,
  productIds: collection.productIds,
  sortOrder: collection.sortOrder,
  version: collection.version,
});

/** The version the client read. Omitting it is not "no opinion" — it is a lost update. */
const expectedVersion = (request: RouteRequest): number => Number(request.body.version ?? -1);

export function catalogController(services: CatalogServices): ModuleController {
  const products = (request: RouteRequest) => services.productServiceFor(request.storeId);
  const collections = (request: RouteRequest) => services.collectionServiceFor(request.storeId);

  return controller('catalog', [
    // --- products ------------------------------------------------------------
    {
      method: 'POST',
      path: '/products',
      permission: 'catalog.write',
      status: 201,
      handle: async (request) => {
        const fields = parseResourceBody(productResource, request.body, {
          mode: 'create',
          parseMoney: (value) => parseMoney(value),
        }) as unknown as CreateProductInput;
        return toProductDto(await products(request).create(fields));
      },
    },
    {
      // The full aggregate, variants included. The generic surface cannot serve
      // this: it projects declared fields, and variants live in their own table.
      method: 'GET',
      path: '/products/:id/detail',
      permission: 'catalog.read',
      handle: async (request) => toProductDto(await products(request).get(request.params.id!)),
    },
    /**
     * The product's search listing, read and written separately from the
     * product itself — the detail screen's SEO panel saves without touching the
     * title or the price, and a product save must not silently rewrite a meta
     * description somebody tuned.
     *
     * Through `seoRoutes` rather than written out here (**B42-003**): this was
     * a hand-written copy of the pages pair, and collections below plus blog
     * posts in the content module would have made four. Two surfaces that
     * behave differently for the same job is how a merchant learns not to trust
     * either.
     */
    ...seoRoutes({
      path: '/products/:id/seo',
      readPermission: 'catalog.read',
      writePermission: 'catalog.write',
      load: async (request, id) => {
        const product = await products(request).get(id);
        return {
          title: product.title,
          description: product.description ?? '',
          url: `/products/${product.handle}`,
        };
      },
      read: (request, id) => products(request).seoFor(id),
      write: (request, id, fields) => products(request).saveSeo(id, fields),
    }),
    {
      method: 'PATCH',
      path: '/products/:id',
      permission: 'catalog.write',
      handle: async (request) => {
        const fields = parseResourceBody(productResource, request.body, {
          mode: 'patch',
          parseMoney: (value) => parseMoney(value),
        }) as unknown as Omit<CreateProductInput, 'title' | 'price'> &
          Partial<Pick<CreateProductInput, 'title' | 'price'>>;
        return toProductDto(
          await products(request).update({
            id: request.params.id!,
            expectedVersion: expectedVersion(request),
            ...fields,
          }),
        );
      },
    },
    {
      method: 'POST',
      path: '/products/:id/publish',
      permission: 'catalog.publish',
      handle: async (request) => {
        const channels = Array.isArray(request.body.channels)
          ? (request.body.channels as unknown[]).map(String)
          : ['online-store'];
        return toProductDto(
          await products(request).publish(request.params.id!, channels, expectedVersion(request)),
        );
      },
    },
    {
      method: 'DELETE',
      path: '/products/:id',
      permission: 'catalog.write',
      handle: async (request) => {
        // Soft delete: hidden and restorable, never destroyed (§12.1).
        await products(request).delete(request.params.id!);
        return { id: request.params.id, deleted: true };
      },
    },

    // --- options and variants -------------------------------------------------
    {
      method: 'PUT',
      path: '/products/:id/options',
      permission: 'catalog.write',
      handle: async (request) =>
        toProductDto(
          await products(request).setOptions(
            request.params.id!,
            expectedVersion(request),
            (request.body.options ?? []) as never,
          ),
        ),
    },
    {
      // Which variants EXIST follows from the options; this only prices them.
      method: 'PATCH',
      path: '/products/:id/variants',
      permission: 'catalog.write',
      handle: async (request) => {
        const patches = ((request.body.variants ?? []) as Record<string, unknown>[]).map((entry) => ({
          id: String(entry.id ?? ''),
          sku: entry.sku === undefined ? undefined : ((entry.sku ?? null) as string | null),
          price: entry.price === undefined ? undefined : parseMoney(entry.price),
          inventoryQuantity:
            entry.inventoryQuantity === undefined ? undefined : Number(entry.inventoryQuantity),
        }));

        return toProductDto(
          await products(request).updateVariants(
            request.params.id!,
            expectedVersion(request),
            patches,
          ),
        );
      },
    },

    // --- collections ----------------------------------------------------------
    {
      method: 'POST',
      path: '/collections',
      permission: 'catalog.write',
      status: 201,
      handle: async (request) => {
        const { body } = request;
        return toCollectionDto(
          await collections(request).create({
            title: String(body.title ?? ''),
            description: body.description === undefined ? undefined : String(body.description),
            handle: body.handle === undefined ? undefined : String(body.handle),
            // A collection with no rules is manual; the first condition makes it
            // automated.
            type: body.type === 'automated' ? 'automated' : 'manual',
          }),
        );
      },
    },
    {
      method: 'GET',
      path: '/collections/:id/detail',
      permission: 'catalog.read',
      handle: async (request) => toCollectionDto(await collections(request).get(request.params.id!)),
    },
    /**
     * The collection's search listing (**B42-003**).
     *
     * `collections_seo` has existed since `Collection` declared `seo: true`,
     * and the storefront has read it since Batch 41 — there was simply no way
     * to put a row in it. A collection page is a landing page for a category
     * term, so the description a merchant writes for it is often the one that
     * matters most to them.
     */
    ...seoRoutes({
      path: '/collections/:id/seo',
      readPermission: 'catalog.read',
      writePermission: 'catalog.write',
      load: async (request, id) => {
        const collection = await collections(request).get(id);
        return {
          title: collection.title,
          description: collection.description,
          url: `/collections/${collection.handle}`,
        };
      },
      read: (request, id) => collections(request).seoFor(id),
      write: (request, id, fields) => collections(request).saveSeo(id, fields),
    }),
    {
      method: 'PATCH',
      path: '/collections/:id',
      permission: 'catalog.write',
      handle: async (request) => {
        const { body } = request;
        return toCollectionDto(
          await collections(request).updateDetails({
            id: request.params.id!,
            expectedVersion: expectedVersion(request),
            ...(body.title === undefined ? {} : { title: String(body.title) }),
            ...(body.description === undefined ? {} : { description: String(body.description) }),
            ...(body.sortOrder === undefined
              ? {}
              : { sortOrder: body.sortOrder as Collection['sortOrder'] }),
          }),
        );
      },
    },
    {
      method: 'PUT',
      path: '/collections/:id/rules',
      permission: 'catalog.write',
      handle: async (request) =>
        toCollectionDto(
          await collections(request).setRules({
            id: request.params.id!,
            expectedVersion: expectedVersion(request),
            match: (request.body.match as 'all' | 'any') ?? 'all',
            conditions: (request.body.conditions ?? []) as Condition[],
            exclusions: (request.body.exclusions ?? []) as Condition[],
          }),
        ),
    },
  ]);
}

/** Accepts `{ amount: "19.99", currency: "USD" }` and refuses anything else. */
function parseMoney(value: unknown) {
  const candidate = value as { amount?: unknown; currency?: unknown } | undefined;
  if (!candidate || typeof candidate.amount !== 'string' || typeof candidate.currency !== 'string') {
    throw new ProductInvariantError('price', 'must be { amount: "19.99", currency: "USD" }');
  }
  return moneyFromDecimalString(candidate.amount, candidate.currency);
}
