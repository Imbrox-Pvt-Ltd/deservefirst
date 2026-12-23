/**
 * Content · api/entry-import.routes.ts
 * Entries in and out of a file
 *
 * Empty until that part is built. It has a file of its own so that parts built
 * at the same time do not meet in one.
 * Layer: api.
 */

import type { RouteDefinition } from '../../../core/http/controller';
import type { ContentServices } from './content.controller';

export function entryImportRoutes(_services: ContentServices): readonly RouteDefinition[] {
  return [];
}
