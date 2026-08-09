/**
 * Catalogs · application/adoption-service.ts
 * A merchant taking a partner's catalog into their own store.
 *
 * The direction is the whole design. A partner cannot write into a merchant's
 * store — nothing on this platform turns a partner seat into store access, and
 * building that to make an import work would be a far larger change to auth
 * than an import deserves. So the merchant adopts, in their own store, with
 * their own permissions, and every product created belongs to them from the
 * first moment.
 *
 * What makes a catalog available is two signals that already exist rather than
 * a new "offer" relationship:
 *
 *   The partner has an ACTIVE link to this store. That is the merchant having
 *   said yes to this agency, through the screen where they say it.
 *
 *   The catalog is PUBLISHED. That is the partner saying the offer is ready,
 *   which `CatalogStatus` already means everywhere else.
 *
 * Targeting a catalog at particular stores is a finer question than either
 * signal answers, and it wants its own model — see the gap register.
 * Layer: application.
 */

import type { Catalog, CatalogItem } from '../domain';

export interface AdoptionPorts {
  /** Partners with an ACTIVE link to this store, from the merchant's own grant. */
  linkedPartners(storeId: string): Promise<readonly { partnerId: string; partnerName: string }[]>;
  /** One partner's published catalogs. */
  publishedCatalogs(partnerId: string): Promise<readonly Catalog[]>;
  itemsFor(partnerId: string, catalogId: string): Promise<readonly CatalogItem[]>;
  /**
   * Creates a product in the merchant's store. The catalog module does not know
   * how — that belongs to the store's own catalogue, and reaching into its
   * tables from here would be two writers for one entity.
   */
  createProduct(input: {
    storeId: string;
    title: string;
    sku: string | null;
    priceAmount: string | null;
    priceCurrency: string | null;
    description: string | null;
  }): Promise<{ id: string; handle: string }>;
}

export interface AvailableCatalog {
  readonly partnerId: string;
  readonly partnerName: string;
  readonly catalogId: string;
  readonly name: string;
  readonly description: string;
  readonly lineCount: number;
}

export class CatalogAdoptionError extends Error {
  readonly status = 422;
  readonly code = 'validation_failed';
  constructor(message: string) {
    super(message);
    this.name = 'CatalogAdoptionError';
  }
}

export class CatalogAdoptionService {
  constructor(private readonly ports: AdoptionPorts) {}

  /** Catalogs this store may take, and how much is in each. */
  async available(storeId: string): Promise<readonly AvailableCatalog[]> {
    const partners = await this.ports.linkedPartners(storeId);
    const available: AvailableCatalog[] = [];

    for (const partner of partners) {
      const catalogs = await this.ports.publishedCatalogs(partner.partnerId);
      for (const catalog of catalogs) {
        const items = await this.ports.itemsFor(partner.partnerId, catalog.id);
        available.push({
          partnerId: partner.partnerId,
          partnerName: partner.partnerName,
          catalogId: catalog.id,
          name: catalog.name,
          description: catalog.description,
          lineCount: items.length,
        });
      }
    }

    return available;
  }

  /**
   * Copies a catalog's lines into the store as products.
   *
   * A copy, not a link. The merchant owns what lands — they can price it,
   * rename it and delete it — and the partner changing their catalog later does
   * not silently change a shop's products. Anything else would mean an agency
   * could reprice somebody's storefront without them knowing.
   *
   * Every product arrives as a DRAFT. An import that put twenty unseen items on
   * a live storefront would be the merchant's problem to undo in public.
   */
  async adopt(input: {
    storeId: string;
    partnerId: string;
    catalogId: string;
  }): Promise<{ created: number; skipped: number; products: readonly { id: string; handle: string }[] }> {
    const offered = await this.available(input.storeId);
    const match = offered.find(
      (entry) => entry.catalogId === input.catalogId && entry.partnerId === input.partnerId,
    );

    /**
     * Re-checked here rather than trusted from the request.
     *
     * The screen only lists what is available, but the endpoint is reachable
     * without it — and "which catalogs may this store take" is exactly the
     * question an attacker would like answered by guessing ids.
     */
    if (!match) {
      throw new CatalogAdoptionError(
        'That catalog is not available to this store. It must be published by a partner you have given access.',
      );
    }

    const items = await this.ports.itemsFor(input.partnerId, input.catalogId);
    if (items.length === 0) {
      throw new CatalogAdoptionError('That catalog has no lines to import yet.');
    }

    const products: { id: string; handle: string }[] = [];
    let skipped = 0;

    for (const item of items) {
      // A line with no title cannot become a product; the domain refuses one,
      // so this is belt and braces for rows written before that rule existed.
      if (item.title.trim() === '') {
        skipped += 1;
        continue;
      }

      products.push(
        await this.ports.createProduct({
          storeId: input.storeId,
          title: item.title,
          sku: item.sku,
          priceAmount: item.priceAmount,
          priceCurrency: item.priceCurrency,
          // Where it came from, kept on the product: six months later "why do we
          // sell this" is a real question and the answer is otherwise lost.
          description: `From ${match.partnerName}’s catalog “${match.name}”.${
            item.note ? ` ${item.note}` : ''
          }`,
        }),
      );
    }

    return { created: products.length, skipped, products };
  }
}
