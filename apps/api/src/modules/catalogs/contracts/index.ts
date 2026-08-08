/**
 * Catalogs · contracts/index.ts
 * What other modules may import from this one: the shape of a catalog and the
 * rules about its status, and nothing about how it is stored.
 * Layer: contracts.
 */

export {
  allowedTransitions,
  handleFrom,
  type Catalog,
  type CatalogStatus,
} from '../domain';
