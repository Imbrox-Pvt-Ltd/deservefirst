/**
 * Catalog · infrastructure/product.repository.ts
 * Implements the ProductRepository port declared in application/. Every query
 * here is store-scoped — the store comes from the ambient request context, never
 * from a caller argument, and the fitness suite fails the build on any query
 * that omits the boundary (§14.2, §20.1).
 *
 * Column names are NOT chosen here: they come from the schema builder, which
 * derives them from the entity declaration. Hand-writing them is how a
 * repository and its table drift apart.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import { type Connection, type ListQuery, money, type StoreId } from '@deservefirst/contracts';

import { StaleWriteError } from '../../../core/entity-toolkit';
import { ListEngine, type QueryExecutor } from '../../../core/list-engine';
import { type SqlDialect, postgresDialect } from '../../../core/list-engine/dialect';
import { Query, col, escapeLikeTerm, like, now } from '../../../core/query';
import { requireStoreContext } from '../../../core/tenant-context';
import { productResource } from '../contracts';
import type {
  ProductMetafieldPort,
  ProductRepository,
  ProductTranslationPort,
} from '../application';
import type { Product, ProductVariant } from '../domain';

const TABLE = 'products';
const VARIANT_TABLE = 'product_variants';
const TAG_TABLE = 'products_tags';

interface VariantRow extends Record<string, unknown> {
  id: string;
  sku: string | null;
  option_values: unknown;
  price_amount_minor: string | null;
  price_currency: string | null;
  inventory_quantity: number | null;
  position: number;
}

interface ProductRow extends Record<string, unknown> {
  id: string;
  store_id: string;
  handle: string;
  title: string;
  description: string | null;
  status: string;
  vendor: string | null;
  product_type: string | null;
  price_amount_minor: string | null;
  price_currency: string | null;
  compare_at_price_amount_minor: string | null;
  compare_at_price_currency: string | null;
  cost_per_item_amount_minor: string | null;
  cost_per_item_currency: string | null;
  published_channels: unknown;
  version: number;
}

export class ProductRepositoryImpl implements ProductRepository {
  private readonly listEngine: ListEngine;

  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
    /**
     * Every table this repository touches, declared.
     *
     * The aggregate spans the product and its variants — a variant row written
     * without a tenant belongs to no store, and variants are only ever reached
     * through their product (§14.3) so nothing else would notice. `products_tags`
     * joined them in Batch 46 (**B44-001**), and the guard is why it is listed
     * rather than assumed: the first tag write was **refused at runtime** with a
     * message naming both fixes, which is exactly what B31-002 bought.
     *
     * Written out rather than derived here. The registry now derives the same
     * satellites from `toolkitTablesFor` for the adapter it builds, and this
     * repository constructs its own — one day those should be one list, and
     * until then the honest thing is that both are explicit.
     */
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: [TABLE, VARIANT_TABLE, TAG_TABLE],
    }),
  ) {
    this.listEngine = new ListEngine(executor);
  }

  /**
   * Where this product's custom fields live (**B49-003**).
   *
   * Set by the composition root rather than constructed here: the writer needs
   * the metafield DEFINITIONS table too, which is not this repository's, and
   * one writer shared with the import is what keeps the conversion and the
   * validation single-implementation.
   */
  metafields?: ProductMetafieldPort;

  /**
   * Where this product's other languages live (**B51-004**).
   *
   * Set by the composition root beside the metafield writer, and for the same
   * reason: both are storage the product owns, and hanging them here rather
   * than on the service keeps `ProductService` constructed in ONE place —
   * which is the thing B42-002 taught this module to protect.
   */
  translations?: ProductTranslationPort;

  /** Reads the boundary from context so no caller can widen it. */
  private storeId(): StoreId {
    return requireStoreContext('catalog.products').storeId;
  }

  private products() {
    this.storeId();
    return this.query.table<ProductRow>(TABLE);
  }

  private variants() {
    this.storeId();
    return this.query.table<VariantRow>(VARIANT_TABLE);
  }

  async findById(id: string): Promise<Product | null> {
    const row = await this.products().where('id', id).whereNull('deleted_at').first();
    return row ? this.withVariants(toDomain(row)) : null;
  }

  /**
   * Live products in this store, from a list of ids.
   *
   * Store-scoped by the adapter, and deleted rows stay out: a membership
   * write that named another store's product, a deleted one, or a typo used
   * to succeed, and the storefront then listed a member it could not load.
   */
  async existingIds(ids: readonly string[]): Promise<ReadonlySet<string>> {
    if (ids.length === 0) return new Set();
    const rows = await this.products()
      .select('id')
      .whereIn('id', ids)
      .whereNull('deleted_at')
      .get();
    return new Set(rows.map((row) => String(row.id)));
  }

  async findByHandle(handle: string): Promise<Product | null> {
    const row = await this.products().where('handle', handle).whereNull('deleted_at').first();
    return row ? this.withVariants(toDomain(row)) : null;
  }

  /**
   * Who owns an address, including a product that was deleted (**B44-005**).
   *
   * `findByHandle` above answers "what is live here", which is right for every
   * caller that means "show me the product". This answers "is this address
   * spoken for", which is a different question with a different answer, and
   * conflating them is the defect: `takenHandles` deliberately counts
   * soft-deleted rows — so a restored product does not find its handle stolen
   * while it was away — while `findByHandle` deliberately does not. The import
   * asked the second and acted on the first, so a deleted `cedar-desk` was
   * invisible to the collision check and `create` quietly disambiguated to
   * `cedar-desk-2`.
   *
   * Only the fields the caller needs to explain itself. Variants are not
   * loaded: this is a question about an address, and hydrating a deleted
   * aggregate to answer it would be work nobody asked for.
   */
  async ownerOfHandle(
    handle: string,
  ): Promise<{ id: string; title: string; deleted: boolean } | null> {
    const row = await this.products()
      .select('id', 'title', 'deleted_at')
      .where('handle', handle)
      .first();

    return row
      ? { id: String(row.id), title: String(row.title), deleted: row.deleted_at !== null }
      : null;
  }

  /**
   * Handles that would collide with a new one. Soft-deleted rows are included:
   * a restored product must not find its handle stolen while it was away.
   */
  /**
   * Loads the variants belonging to a product.
   *
   * Variants are part of the Product aggregate (§14.3): nothing outside reaches
   * into them, and a product is never handed out without them — a caller that
   * received `variants: []` for a product that has three would happily save that
   * back and delete them.
   */
  private async withVariants(product: Product): Promise<Product> {
    const rows = await this.variants()
      .where('product_id', product.id)
      .whereNull('deleted_at')
      .orderBy('position', 'ASC')
      .get();

    return { ...product, variants: rows.map(toVariant) };
  }

  /**
   * Replaces a product's variants wholesale.
   *
   * Deleted rather than soft-deleted: a variant that no longer exists in the
   * matrix is not a record someone might want back, it is a combination the
   * merchant removed, and leaving tombstones would make the unique index on
   * (product, option values) refuse the combination if it were ever re-added.
   */
  async replaceVariants(productId: string, variants: readonly ProductVariant[]): Promise<void> {
    await this.variants().where('product_id', productId).delete();
    if (variants.length === 0) return;

    /**
     * One INSERT for the whole matrix rather than one per row.
     *
     * A product with three options of four values each is 64 variants, which
     * was 64 round trips — and 64 chances to be interrupted half-written, since
     * the delete above has already happened. A single statement is one trip and
     * one atomic write.
     */
    await this.variants().insert(
      variants.map((variant, position) => ({
        id: variant.id,
        // Variants are addressed through their product, so the handle only has
        // to be unique — it is never typed by anyone or shown in a URL.
        handle: `${productId}-${position + 1}`,
        product_id: productId,
        sku: variant.sku,
        option_values: JSON.stringify(variant.optionValues),
        price_amount_minor: variant.price.amountMinor.toString(),
        price_currency: variant.price.currency,
        inventory_quantity: variant.inventoryQuantity,
        position,
        version: 1,
      })),
    );
  }

  async takenHandles(prefix: string): Promise<ReadonlySet<string>> {
    // Escaped before the wildcard — an unescaped `_` in a handle reads as "any
    // character" and reports handles as taken that are not. Same fix as the
    // collection repository next door.
    const rows = await this.products()
      .select('handle')
      .whereCondition(like(col('handle'), `${escapeLikeTerm(prefix)}%`))
      .get();
    return new Set(rows.map((row) => String(row.handle)));
  }

  async list(query: ListQuery): Promise<Connection<Product>> {
    const connection = await this.listEngine.list<ProductRow>({
      resource: productResource,
      tableName: TABLE,
      query,
      dialect: this.dialect,
    });
    return { ...connection, nodes: connection.nodes.map(toDomain) };
  }

  /**
   * Replaces a product's tags (**B44-001**).
   *
   * The storefront has read `products_tags` since it was built — tag facets on
   * a collection page, `current_tags` in a theme — and the demo store has two
   * rows in it that no code in this repository put there. Nothing in the API
   * wrote a tag, so an imported catalogue arrived with its tags dropped and the
   * tag filter on a collection page had nothing to offer.
   *
   * Replace rather than append: a set of tags is what the caller says it is,
   * and appending would make a second import of a corrected file leave the old
   * spelling behind next to the new one.
   */
  async setTags(productId: string, tags: readonly string[]): Promise<void> {
    const storeId = this.storeId();
    await this.query.table(TAG_TABLE).where('owner_id', productId).delete();

    const unique = [...new Set(tags.map((tag) => tag.trim()).filter((tag) => tag !== ''))];
    if (unique.length === 0) return;

    await this.query.table(TAG_TABLE).insert(
      unique.map((tag) => ({
        id: randomUUID(),
        store_id: storeId,
        owner_id: productId,
        tag,
      })),
    );
  }

  /**
   * The tags currently on a product, in the order they were stored.
   *
   * The storefront has read this table for collection rules and tag facets
   * since those drops were written. Until this reader existed, the only way
   * to put a row in it was an import — a merchant tagging a product from the
   * admin had nowhere to send the write, and nowhere to read it back.
   */
  async tagsFor(productId: string): Promise<readonly string[]> {
    this.storeId();
    const rows = await this.query
      .table<{ tag: string }>(TAG_TABLE)
      .select('tag')
      .where('owner_id', productId)
      .get();
    return rows.map((row) => String(row.tag));
  }

  async insert(product: Product): Promise<Product> {
    await this.products().insert([{ ...this.columnsOf(product), id: product.id }]);
    return product;
  }

  /**
   * The version predicate is the optimistic lock: a concurrent write bumps the
   * version, this UPDATE matches zero rows, and we surface a conflict rather
   * than silently discarding the other person's edit.
   */
  async update(product: Product, expectedVersion: number): Promise<Product> {
    /**
     * `executeUpdate` used to live here: a dialect branch choosing between
     * `RETURNING` and the driver's affected count, plus a refusal for an
     * executor that could do neither. Its warning is the part worth keeping,
     * because it is about correctness rather than plumbing — re-reading the row
     * to decide whether the update landed is NOT equivalent. By the time the
     * loser re-reads, the winner has already written the very version the loser
     * expected, the check passes, and a lost update goes unnoticed. The adapter
     * reports what the write touched, which is the only answer that means
     * anything here.
     */
    const affected = await this.products()
      .where('id', product.id)
      .where('version', expectedVersion)
      .whereNull('deleted_at')
      .update({ ...this.columnsOf(product), updated_at: now() });

    if (affected === 0) {
      throw new StaleWriteError('Product', product.id, expectedVersion, product.version);
    }
    return product;
  }

  /**
   * The columns an insert and an update both write, in one place.
   *
   * They were two lists — a `columns` array and a `parameters` array, paired by
   * position — in two methods. Four lists that had to agree, and the way they
   * stop agreeing is a column added to one of them.
   */
  private columnsOf(product: Product): Record<string, string | number | null> {
    return {
      handle: product.handle,
      title: product.title,
      description: product.description,
      status: product.status,
      vendor: product.vendor,
      product_type: product.productType,
      price_amount_minor: product.price.amountMinor.toString(),
      price_currency: product.price.currency,
      compare_at_price_amount_minor: product.compareAtPrice?.amountMinor.toString() ?? null,
      compare_at_price_currency: product.compareAtPrice?.currency ?? null,
      cost_per_item_amount_minor: product.costPerItem?.amountMinor.toString() ?? null,
      cost_per_item_currency: product.costPerItem?.currency ?? null,
      published_channels: JSON.stringify(product.publishedChannels),
      option_names: JSON.stringify(product.optionNames),
      version: product.version,
    };
  }

  async softDelete(id: string): Promise<void> {
    await this.products().where('id', id).update({ deleted_at: now() });
  }
}

function toVariant(row: VariantRow): ProductVariant {
  const values = row.option_values;
  const parsed = typeof values === 'string' ? safeJson(values) : values;

  return {
    id: row.id,
    sku: row.sku,
    optionValues: (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, string>,
    price: money(BigInt(row.price_amount_minor ?? '0'), row.price_currency ?? 'USD'),
    inventoryQuantity: Number(row.inventory_quantity ?? 0),
  };
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function toDomain(row: ProductRow): Product {
  return {
    id: row.id,
    handle: row.handle,
    title: row.title,
    description: row.description ?? '',
    status: row.status as Product['status'],
    vendor: row.vendor,
    productType: row.product_type,
    price: money(BigInt(row.price_amount_minor ?? '0'), row.price_currency ?? 'USD'),
    compareAtPrice:
      row.compare_at_price_amount_minor === null || row.compare_at_price_amount_minor === undefined
        ? null
        : money(
            BigInt(row.compare_at_price_amount_minor),
            row.compare_at_price_currency ?? row.price_currency ?? 'USD',
          ),
    costPerItem:
      row.cost_per_item_amount_minor === null || row.cost_per_item_amount_minor === undefined
        ? null
        : money(
            BigInt(row.cost_per_item_amount_minor),
            row.cost_per_item_currency ?? row.price_currency ?? 'USD',
          ),
    // Filled in by the repository: variants live in their own table, so the row
    // mapper cannot produce them and must not pretend the product has none.
    variants: [],
    optionNames: parseChannels(row.option_names),
    publishedChannels: parseChannels(row.published_channels),
    version: Number(row.version),
  };
}

function parseChannels(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}
