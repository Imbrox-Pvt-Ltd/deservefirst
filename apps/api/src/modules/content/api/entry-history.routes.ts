/**
 * Content · api/entry-history.routes.ts
 * An entry's saved versions, and its copy.
 *
 * The same addresses under an entry as a post has under a post, so the editor
 * asks both the same way.
 * Layer: api.
 */

import type { RouteDefinition } from '../../../core/http/controller';
import type { MetaobjectDefinition, MetaobjectEntry } from '../domain';
import { actorOf } from './blog.routes';
import type { ContentServices } from './content.controller';

export function entryHistoryRoutes(
  services: ContentServices,
  toDto: (definition: MetaobjectDefinition, entry: MetaobjectEntry) => object,
): readonly RouteDefinition[] {
  const { metaobjects } = services;
  return [
    {
      method: 'GET',
      path: '/metaobjects/:id/revisions',
      permission: 'content.read',
      handle: async (request) => metaobjects.revisionsFor(request.params.id!),
    },
    {
      /** Never publishes, so writing is enough. */
      method: 'POST',
      path: '/metaobjects/:id/revisions/:revisionId/restore',
      permission: 'content.manage',
      handle: async (request) => {
        const { definition, entry, fieldsKept } = await metaobjects.restoreRevision(
          request.params.id!,
          request.params.revisionId!,
          actorOf(request),
        );
        return { ...toDto(definition, entry), fieldsKept };
      },
    },
    {
      method: 'POST',
      path: '/metaobjects/:id/duplicate',
      permission: 'content.manage',
      status: 201,
      handle: async (request) => {
        const { name } = request.body;
        const copy = await metaobjects.duplicateEntry(
          request.params.id!,
          actorOf(request),
          typeof name === 'string' ? name : undefined,
        );
        return toDto(await metaobjects.getDefinition(copy.definitionId), copy);
      },
    },
  ];
}
