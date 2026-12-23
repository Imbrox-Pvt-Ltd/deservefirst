/**
 * Catalog · events/index.ts
 * The typed, versioned events this module emits. A breaking change means a new
 * version plus an upcaster, so existing consumers keep working (§14.4).
 * Layer: events.
 */

export const CATALOG_EVENTS = {
  productCreated: 'catalog.product.created',
  productUpdated: 'catalog.product.updated',
  productPublished: 'catalog.product.published',
  productArchived: 'catalog.product.archived',
  /**
   * A collection's members, rules, listing or address changed.
   *
   * The storefront caches collection pages. Product writes already retire that
   * cache; a merchant replacing Staff picks' members did not, so the shop
   * kept serving yesterday's grid until the TTL ran out.
   */
  collectionUpdated: 'catalog.collection.updated',
} as const;

export type CatalogEventType = (typeof CATALOG_EVENTS)[keyof typeof CATALOG_EVENTS];
