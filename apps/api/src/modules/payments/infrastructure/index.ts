/**
 * Payments · infrastructure/index.ts
 * Repositories and adapter implementations for the interfaces declared in
 * domain/ and application/. Every query here is store-scoped — the fitness suite
 * fails the build on any that is not (§14.2).
 * Layer: infrastructure.
 */
export * from './sql-offline-method.repository';
