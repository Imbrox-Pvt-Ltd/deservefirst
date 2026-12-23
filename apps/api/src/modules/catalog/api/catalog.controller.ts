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
import { translationRoutes } from '../../../core/http/translation-routes';
import type {
  CollectionService,
  CreateProductInput,
  ProductImportService,
  ProductService,
} from '../application';
import { productResource } from '../contracts';
import { ProductInvariantError, type Collection, type Condition } from '../domain';
import { toProductDto } from './product.controller';
import { buildSeoPreview } from '../../../core/entity-toolkit';

export interface CatalogServices {
  productServiceFor(storeId: string): ProductService;
  collectionServiceFor(storeId: string): CollectionService;
  /**
   * Importing a catalogue (**B17-009**).
   *
   * Its own factory rather than a method on the product service: an import
   * needs the store's currency and a way to write redirects, and neither
   * belongs to a single product. It still creates through `ProductService`, so
   * an imported product and a typed one are the same product.
   */
  productImportFor(storeId: string): ProductImportService;
  /**
   * What has happened to a product (**B51-001**).
   *
   * A reader rather than a service: a timeline is written by the toolkit on
   * every write and only ever read back here, so there is no use case to put
   * behind an application service that would not just forward the call.
   */
  productHistoryFor(storeId: string, productId: string): Promise<unknown>;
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
      /**
       * What has happened to this product (**B51-001**).
       *
       * The toolkit has recorded every create, option change and field edit
       * since the module was built and nothing read them back — the panel
       * showed one invented entry. Its own endpoint rather than a field on the
       * detail read, because a history is bounded and paged by nature and the
       * product screen should not pay for twenty-five rows it may not show.
       */
      method: 'GET',
      path: '/products/:id/history',
      permission: 'catalog.read',
      handle: async (request) => {
        // The product first: a history is not a way around a 404.
        await products(request).get(request.params.id!);
        return services.productHistoryFor(request.storeId, request.params.id!);
      },
    },
    {
      /**
       * A note a person leaves on a product (**B51-001**).
       *
       * The panel's Post button called `() => {}`: a merchant could type,
       * press it, and watch the box empty with nothing kept.
       */
      method: 'POST',
      path: '/products/:id/comments',
      permission: 'catalog.write',
      status: 201,
      handle: async (request) => {
        await products(request).comment(request.params.id!, String(request.body.message ?? ''));
        return services.productHistoryFor(request.storeId, request.params.id!);
      },
    },
    /**
     * This product in one of the store's other languages (**B51-004**).
     *
     * Through `translationRoutes` since **B53-005**: collections have the same
     * pair below, and pages and blog posts have it in the content module. Four
     * hand-written copies of the same twelve lines is four places for them to
     * disagree about what a blank means — and this is the capability where a
     * blank that is stored rather than cleared publishes an empty title to
     * every customer reading in that language.
     */
    ...translationRoutes({
      path: '/products/:id/translations',
      readPermission: 'catalog.read',
      writePermission: 'catalog.write',
      read: (request, id, locale) => products(request).translationsFor(id, locale),
      write: (request, id, locale, values) =>
        products(request).saveTranslations(id, locale, values),
    }),
    {
      /**
       * The store's custom fields and this product's values (**B49-003**).
       *
       * Definitions and values in one answer, because the screen needs both to
       * render a single field and asking twice would let it draw a form for
       * definitions that no longer exist. Read separately from the product for
       * the reason the SEO pair is: the panel saves on its own button, and a
       * price edit must not carry a half-typed custom field with it.
       */
      method: 'GET',
      path: '/products/:id/metafields',
      permission: 'catalog.read',
      handle: async (request) => products(request).metafieldsFor(request.params.id!),
    },
    {
      method: 'PATCH',
      path: '/products/:id/metafields',
      permission: 'catalog.write',
      handle: async (request) => {
        const body = request.body.values;
        const values =
          body && typeof body === 'object' && !Array.isArray(body)
            ? Object.fromEntries(
                Object.entries(body as Record<string, unknown>).map(([name, value]) => [
                  name,
                  value === null || value === undefined ? '' : String(value),
                ]),
              )
            : {};

        await products(request).saveMetafields(request.params.id!, values);
        // The stored state, not the posted one: a value the platform normalised
        // — `12.50` becoming `12.5` — is what the panel should show next.
        return products(request).metafieldsFor(request.params.id!);
      },
    },
    /**
     * A product's tags, read and replaced as a set.
     *
     * The table, the storefront reader, the import writer and the admin panel
     * have all existed; the merchant HTTP surface had not. Tagging a product
     * from anywhere except a CSV therefore wrote nothing, the Sale collection
     * stayed empty, and a PATCH of the product itself answered 200 while
     * ignoring a `tags` field it does not own. PUT replaces the set, matching
     * `setTags`: a second save is the merchant's current list, not an append.
     */
    {
      method: 'GET',
      path: '/products/:id/tags',
      permission: 'catalog.read',
      handle: async (request) => ({ tags: await products(request).tagsFor(request.params.id!) }),
    },
    {
      method: 'PUT',
      path: '/products/:id/tags',
      permission: 'catalog.write',
      handle: async (request) => {
        if (!Array.isArray(request.body.tags)) {
          throw Object.assign(new Error('Tags must be a list of strings.'), {
            status: 422,
            code: 'validation_failed',
            pointer: 'tags',
          });
        }
        const tags = request.body.tags.map((tag) => String(tag));
        await products(request).setTags(request.params.id!, tags);
        return { tags: await products(request).tagsFor(request.params.id!) };
      },
    },
    {
      /**
       * Importing a catalogue from a file (**B17-009 / B43-005**).
       *
       * The CSV arrives as a string in a JSON body rather than as a multipart
       * upload or a `text/csv` body. Two reasons, and neither is convenience:
       * this platform parses JSON and form bodies and nothing else, and the
       * files controller already says why a parser per endpoint is a second
       * thing to get wrong. The admin reads the file the merchant picked and
       * posts its text — from their side it is still choosing a file.
       *
       * `catalog.write` rather than a permission of its own. An import creates
       * products; someone who may create products may create five hundred of
       * them, and inventing `catalog.import` would leave every existing store
       * role unable to do a thing they can already do one product at a time.
       */
      method: 'POST',
      path: '/products/import',
      permission: 'catalog.write',
      /**
       * Room for `IMPORT_MAX_ROWS` of real product rows plus JSON escaping,
       * and no more. The limit above this one is the row count, which reports
       * a number the merchant can act on; this is the blunt guard that stops
       * somebody sending a gigabyte before the row count is ever read.
       *
       * Measured against the raised cap (**B44-002**): 5,000 rows of a real
       * file with tags is about 220KB, so 1MB leaves room for wide columns
       * rather than being the thing a merchant hits first.
       */
      bodyLimit: 1024 * 1024,
      handle: async (request) => {
        const csv = typeof request.body.csv === 'string' ? request.body.csv : '';
        if (csv.trim() === '') {
          throw Object.assign(new Error('There was no file content to import.'), {
            status: 422,
            code: 'validation_failed',
            pointer: 'csv',
          });
        }
        return services.productImportFor(request.storeId).importCsv(csv);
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
    /**
     * This collection in the store's other languages (**B53-005**).
     *
     * The gap Batch 53 left visible: a French collection page showed French
     * product cards under an English collection title, because products were
     * the only entity anything could translate.
     */
    ...translationRoutes({
      path: '/collections/:id/translations',
      readPermission: 'catalog.read',
      writePermission: 'catalog.write',
      read: (request, id, locale) => collections(request).translationsFor(id, locale),
      write: (request, id, locale, values) =>
        collections(request).saveTranslations(id, locale, values),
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
    /**
     * A manual collection's members, replaced as a set.
     *
     * `setProducts` has existed since collections were built, and the import
     * has called it since Batch 44. Nothing a merchant could call over HTTP
     * did, so Staff picks stayed empty unless somebody imported a CSV, and
     * `PUT /collections/:id/products` answered 404. PUT replaces the set,
     * matching `setProducts`: a second save is the merchant's current list,
     * not an append. Automated collections refuse the write — their members
     * come from conditions, and two sources of truth is a collection that
     * disagrees with itself. Product ids that are not live in this store
     * are refused — another store's id, a deleted product and a typo are
     * the same answer.
     */
    {
      method: 'PUT',
      path: '/collections/:id/products',
      permission: 'catalog.write',
      handle: async (request) => {
        if (!Array.isArray(request.body.productIds)) {
          throw Object.assign(new Error('Product ids must be a list of strings.'), {
            status: 422,
            code: 'validation_failed',
            pointer: 'productIds',
          });
        }
        const productIds = request.body.productIds.map((id) => String(id));
        return toCollectionDto(
          await collections(request).setProducts({
            id: request.params.id!,
            expectedVersion: expectedVersion(request),
            productIds,
          }),
        );
      },
    },
    {
      method: 'DELETE',
      path: '/collections/:id',
      permission: 'catalog.write',
      handle: async (request) => {
        // Soft delete: hidden and restorable, never destroyed (§12.1).
        await collections(request).delete(request.params.id!);
        return { id: request.params.id, deleted: true };
      },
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
