/**
 * Core · http/index.ts
 * Gateway conventions: the response envelope and the route composer. Transports
 * are thin adapters over the service layer (§13.1), so this package holds
 * shape and composition, never logic.
 * Layer: core/http.
 */

export * from './response-envelope';
export * from './route-composer';
export * from './generic-list';
export * from './controller';
export * from './resource-body';
export * from './seo-routes';
export * from './translation-routes';

export * from './store-header';
export * from './discard-rest';
export * from './error-status';
export * from './streamed-body';
export * from './entry-limits';
export * from './broken-off';
export * from './broken-request';
export * from './large-bodies';
export * from './in-turn';
