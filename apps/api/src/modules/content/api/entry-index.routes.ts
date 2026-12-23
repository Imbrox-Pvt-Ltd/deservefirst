/**
 * Content · api/entry-index.routes.ts
 * Finding entries and posts by what their fields hold, changing many at once, and what uses a record.
 *
 * Empty until that part is built. It has a file of its own so that parts built
 * at the same time do not meet in one.
 * Layer: api.
 */

import type { RouteDefinition } from '../../../core/http/controller';
import type { ContentServices } from './content.controller';

export function entryIndexRoutes(_services: ContentServices): readonly RouteDefinition[] {
  return [];
}
