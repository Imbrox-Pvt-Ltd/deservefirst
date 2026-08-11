/**
 * Catalog · application/index.ts
 * Use-cases: orchestration over the domain. Takes typed input, returns typed
 * DTOs, and knows nothing about HTTP, GraphQL or the queue — so every transport
 * calls the same code and they cannot diverge (§13.1).
 * Layer: application.
 */

export * from './product-service';
export * from './collection-service';
export * from './product-import-service';
