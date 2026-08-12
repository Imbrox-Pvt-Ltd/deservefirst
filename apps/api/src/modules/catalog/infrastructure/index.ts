/**
 * Catalog · infrastructure/index.ts
 * Repositories and adapter implementations for the ports declared in domain/ and
 * application/. Every query here is store-scoped (§14.2).
 * Layer: infrastructure.
 */

export * from './product.repository';
export * from './collection.repository';
export * from './product-image.writer';
export * from './product-metafield.writer';
export * from './product-history.repository';
export * from './product-translation.repository';
