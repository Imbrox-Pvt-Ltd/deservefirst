/**
 * Content · api/entry-history.routes.ts
 * An entry's saved versions, its copy, its preview link, its search listing and
 * its translations.
 *
 * The same addresses under an entry as a post has under a post, so the editor
 * asks both the same way.
 * Layer: api.
 */

import { entryPath, publishesPages } from '@deservefirst/contracts';

import type { RouteDefinition } from '../../../core/http/controller';
import { seoRoutes } from '../../../core/http/seo-routes';
import { translationRoutes } from '../../../core/http/translation-routes';
import { entryListingWords } from '../application';
import { ContentInvariantError, type MetaobjectDefinition, type MetaobjectEntry } from '../domain';
import { actorOf, previewLink } from './blog.routes';
import type { ContentServices } from './content.controller';

export function entryHistoryRoutes(
  services: ContentServices,
  toDto: (definition: MetaobjectDefinition, entry: MetaobjectEntry) => object,
): readonly RouteDefinition[] {
  const { metaobjects, entryTranslations } = services;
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
    {
      /** Reading is enough: it shows what the reader can already read here. */
      method: 'POST',
      path: '/metaobjects/:id/preview-link',
      permission: 'content.read',
      handle: async (request) => {
        const { definition, entry } = await metaobjects.getEntry(request.params.id!);
        const { settings } = definition;
        if (!publishesPages(settings)) {
          throw new ContentInvariantError('preview', 'entries of this type have no page', 'content.error.entryNoPage');
        }
        return previewLink(services, request, { kind: 'entry', id: entry.id, path: entryPath(settings.address, entry.handle) });
      },
    },
    ...seoRoutes({
      path: '/metaobjects/:id/seo',
      readPermission: 'content.read',
      writePermission: 'content.manage',
      load: async (_request, id) => {
        const { definition, entry } = await metaobjects.getEntry(id);
        const { settings } = definition;
        return {
          ...entryListingWords(definition, entry),
          url: publishesPages(settings) ? entryPath(settings.address, entry.handle) : '',
        };
      },
      read: (_request, id) => metaobjects.seoFor(id),
      write: (_request, id, fields) => metaobjects.saveSeo(id, fields),
    }),
    ...(entryTranslations
      ? translationRoutes({
          path: '/metaobjects/:id/translations',
          readPermission: 'content.read',
          writePermission: 'content.manage',
          read: (_request, id, locale) => entryTranslations.read(id, locale),
          write: (_request, id, locale, values) => entryTranslations.write(id, locale, values),
        })
      : []),
  ];
}
