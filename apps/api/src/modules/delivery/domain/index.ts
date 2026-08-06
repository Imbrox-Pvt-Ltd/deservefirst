/**
 * Delivery · domain/index.ts
 * Pure business rules, entities and value objects. No I/O, no framework imports,
 * no transport concerns — this layer is where the rules live and it must stay
 * testable without a database (§14.1).
 * Layer: domain (pure).
 */

export * from './rate-provider';
export * from './offline-rate';
