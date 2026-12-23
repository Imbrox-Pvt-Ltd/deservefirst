/**
 * Content · api/entry-history.routes.ts
 * An entry's saved versions, its preview link and its translations.
 *
 * Empty until that part is built. It has a file of its own so that parts built
 * at the same time do not meet in one.
 * Layer: api.
 */

import type { RouteDefinition } from '../../../core/http/controller';
import type { ContentServices } from './content.controller';

export function entryHistoryRoutes(_services: ContentServices): readonly RouteDefinition[] {
  return [];
}
