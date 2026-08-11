/**
 * Catalog · domain/index.ts
 * Pure business rules, entities and value objects. No I/O, no framework imports,
 * no transport concerns — this layer is where the rules live and it must stay
 * testable without a database (§14.1).
 * Layer: domain (pure).
 */

export * from './product';
export * from './collection';
export * from './product-import';
export * from './product-import-variants';
export * from './product-import-metafields';
