/**
 * Catalogs · application/catalog-service.ts
 * Creating, renaming, publishing and retiring a catalog.
 *
 * Thin on purpose: what a catalog may be and which status changes are allowed
 * are settled in the domain and run before anything reaches storage. What lives
 * here is the one thing the domain cannot know — which handles the organisation
 * has already used — and the ordering that keeps a rename from silently
 * repointing every link to this catalog.
 * Layer: application.
 */

import { randomUUID } from 'node:crypto';

import {
  assertCatalogItemValid,
  assertCatalogValid,
  assertTransitionAllowed,
  CatalogRuleError,
  uniqueHandle,
  type Catalog,
  type CatalogItem,
  type CatalogStatus,
} from '../domain';
import type {
  SqlCatalogItemRepository,
  SqlCatalogRepository,
} from '../infrastructure/sql-catalog.repository';

export class CatalogService {
  constructor(
    private readonly catalogs: SqlCatalogRepository,
    /**
     * Optional so every existing construction kept working, and because a
     * catalog list does not need the lines to render.
     */
    private readonly items?: SqlCatalogItemRepository,
  ) {}

  /** The lines in a catalog. Empty is the ordinary state of a new one. */
  async itemsFor(catalogId: string): Promise<readonly CatalogItem[]> {
    await this.get(catalogId);
    return this.items ? this.items.forCatalog(catalogId) : [];
  }

  /**
   * Adds a line to a catalog.
   *
   * Refused on an archived catalog: archiving is how a partner takes an offer
   * off the table, and a line added afterwards would be part of an offer nobody
   * is making.
   */
  async addItem(
    catalogId: string,
    input: { title: string; sku?: string | null; priceAmount?: string | null; priceCurrency?: string | null; note?: string | null },
  ): Promise<CatalogItem> {
    const catalog = await this.get(catalogId);
    if (catalog.status === 'archived') {
      throw new CatalogRuleError('status', 'This catalog is archived — restore it before adding lines.');
    }
    if (!this.items) throw notFound();

    const clean = (value: string | null | undefined) => {
      if (value === undefined || value === null) return null;
      const trimmed = value.trim();
      return trimmed === '' ? null : trimmed;
    };

    const item: CatalogItem = {
      id: randomUUID(),
      catalogId,
      title: input.title.trim(),
      sku: clean(input.sku),
      priceAmount: clean(input.priceAmount),
      priceCurrency: clean(input.priceCurrency)?.toUpperCase() ?? null,
      note: clean(input.note),
    };

    assertCatalogItemValid(item);
    return this.items.insert(item);
  }

  async removeItem(catalogId: string, itemId: string): Promise<void> {
    await this.get(catalogId);
    if (!this.items) throw notFound();
    const removed = await this.items.remove(catalogId, itemId);
    if (!removed) throw notFound();
  }

  list(options: { status?: CatalogStatus } = {}): Promise<readonly Catalog[]> {
    return this.catalogs.list(options);
  }

  async get(id: string): Promise<Catalog> {
    const catalog = await this.catalogs.get(id);
    if (!catalog) throw notFound();
    return catalog;
  }

  async create(draft: { name: string; description?: string }): Promise<Catalog> {
    assertCatalogValid(draft);

    // The handle is derived once, from the name it was created with. Everything
    // that refers to this catalog refers to it by handle, so deriving it again
    // on a later rename would repoint those references at nothing.
    const handle = uniqueHandle(draft.name, await this.catalogs.handles());

    return this.catalogs.insert({
      id: this.catalogs.nextId(),
      name: draft.name.trim(),
      handle,
      description: (draft.description ?? '').trim(),
      status: 'draft',
    });
  }

  /** Name and description only. The handle and the status are their own moves. */
  async rename(id: string, changes: { name: string; description?: string }): Promise<Catalog> {
    const existing = await this.get(id);
    assertCatalogValid(changes);

    await this.catalogs.update(id, {
      name: changes.name.trim(),
      ...(changes.description === undefined ? {} : { description: changes.description.trim() }),
    });

    return {
      ...existing,
      name: changes.name.trim(),
      description: (changes.description ?? existing.description).trim(),
    };
  }

  /**
   * A status change, refused when the product does not allow it.
   *
   * The refusal is a domain error rather than a silent success, because
   * "publish" quietly doing nothing to an archived catalog is exactly the class
   * of failure §4.7 calls rejectable — the screen says it worked and the offer
   * never reaches anybody.
   */
  async setStatus(id: string, status: CatalogStatus): Promise<Catalog> {
    const existing = await this.get(id);
    assertTransitionAllowed(existing.status, status);
    await this.catalogs.update(id, { status });
    return { ...existing, status };
  }

  async remove(id: string): Promise<void> {
    await this.get(id);
    await this.catalogs.softDelete(id);
  }
}

function notFound(): Error {
  return Object.assign(new Error('That catalog does not exist.'), {
    status: 404,
    code: 'not_found',
  });
}
