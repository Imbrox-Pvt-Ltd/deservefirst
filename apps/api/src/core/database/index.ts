/**
 * Core · database/index.ts
 * Database access: the dialect-aware schema builder and the executors. Postgres
 * is the target (ADR 0001 D7); MySQL is the supported interim (ADR 0002).
 * Layer: core/infrastructure.
 */

export * from './aggregate-repository';
export * from './database-unavailable';
export * from './failed-statement';
export * from './joined-work';
export * from './lost-lock';
export * from './mysql-address';
export * from './mysql-executor';
export * from './schema-builder';
export * from './second-connection';
export * from './write-watch';
