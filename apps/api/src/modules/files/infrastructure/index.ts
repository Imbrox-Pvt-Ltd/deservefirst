/**
 * Files · infrastructure/index.ts
 * Adapters: the database, the object store, anything with an address. Every one
 * of them implements a port the layers above declared (§0.8, §5.5).
 * Layer: infrastructure.
 */

export * from './local-storage.provider';
export * from './object-path';
export * from './sql-file.repository';
export * from './storage-registry';
