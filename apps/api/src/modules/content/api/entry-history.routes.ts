/**
 * Content · api/entry-history.routes.ts
 * An entry's saved versions, and its copy.
 *
 * The same addresses under an entry as a post has under a post, so the editor
 * asks both the same way.
 * Layer: api.
 */

import { RICH_TEXT_REQUEST_BYTES } from '@deservefirst/contracts';

import type { RouteDefinition, RouteRequest } from '../../../core/http/controller';
import type { MetaobjectDefinition, MetaobjectEntry } from '../domain';
import { fieldValuesFrom } from './accept';
import { entryActorOf, listingFrom } from './blog.routes';
import type { ContentServices } from './content.controller';

export function entryHistoryRoutes(
  services: ContentServices,
  toDto: (definition: MetaobjectDefinition, entry: MetaobjectEntry) => object,
  templateIn: (request: RouteRequest) => Promise<string | null | undefined>,
): readonly RouteDefinition[] {
  const { metaobjects } = services;
  return [
    {
      method: 'GET',
      path: '/metaobjects/:id/revisions',
      permission: 'content.entries.read',
      handle: async (request) => metaobjects.revisionsFor(request.params.id!),
    },
    {
      /** Never publishes, so writing is enough. */
      method: 'POST',
      path: '/metaobjects/:id/revisions/:revisionId/restore',
      permission: 'content.entries.manage',
      handle: async (request) => {
        const { definition, entry, fieldsKept } = await metaobjects.restoreRevision(
          request.params.id!,
          request.params.revisionId!,
          entryActorOf(request),
        );
        return { ...toDto(definition, entry), fieldsKept };
      },
    },
    {
      method: 'POST',
      path: '/metaobjects/:id/duplicate',
      bodyLimit: RICH_TEXT_REQUEST_BYTES,
      permission: 'content.entries.manage',
      status: 201,
      handle: async (request) => {
        const { name, values, seo } = request.body;
        const copy = await metaobjects.duplicateEntry(
          request.params.id!,
          entryActorOf(request),
          typeof name === 'string' ? name : undefined,
          { values: fieldValuesFrom(values, 'values'), seo: listingFrom(seo), templateSuffix: await templateIn(request) },
        );
        return toDto(await metaobjects.getDefinition(copy.definitionId), copy);
      },
    },
  ];
}
