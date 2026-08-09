/**
 * Catalogs · application/index.ts
 * Use cases: orchestration between the domain's rules and the outside world.
 * No business rules here — those live in `domain/` (§14.1).
 * Layer: application.
 */

export * from './catalog-service';
export * from './adoption-service';
