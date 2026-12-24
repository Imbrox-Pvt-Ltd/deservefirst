/**
 * Content · api/entry-pages.routes.ts
 * An entry and the list of its type as pages: their search listings, their
 * translations, and a link to an entry nobody can see yet.
 * Layer: api.
 */

import type { RouteDefinition } from '../../../core/http/controller';
import { seoRoutes } from '../../../core/http/seo-routes';
import { translationRoutes } from '../../../core/http/translation-routes';
import { entryActorOf, previewLink } from './blog.routes';
import type { ContentServices } from './content.controller';

export function entryPageRoutes(services: ContentServices): readonly RouteDefinition[] {
  const { entryPages } = services;
  const typePermissions = { readPermission: 'content.types.read', writePermission: 'content.types.manage' };
  const entryPermissions = { readPermission: 'content.entries.read', writePermission: 'content.entries.manage' };
  return [
    {
      method: 'POST',
      path: '/metaobjects/:id/preview-link',
      permission: 'content.read',
      handle: async (request) => {
        const id = request.params.id!;
        return previewLink(services, request, { kind: 'entry', id, path: await entryPages.pathOf(id) });
      },
    },
    ...seoRoutes({
      path: '/metaobjects/:id/seo',
      ...entryPermissions,
      load: (_request, id) => entryPages.entryListing(id),
      read: (_request, id) => entryPages.entrySeo(id),
      write: (request, id, fields) => entryPages.saveEntrySeo(id, fields, entryActorOf(request)),
    }),
    ...translationRoutes({
      path: '/metaobjects/:id/translations',
      ...entryPermissions,
      read: (_request, id, locale) => entryPages.entryTranslations(id, locale),
      write: (request, id, locale, values, revisions) => entryPages.saveEntryTranslations(id, locale, values, entryActorOf(request), revisions),
    }),
    ...seoRoutes({
      path: '/metaobject-definitions/:id/seo',
      ...typePermissions,
      load: (_request, id) => entryPages.typeListing(id),
      read: (_request, id) => entryPages.typeSeo(id),
      write: (request, id, fields) => entryPages.saveTypeSeo(id, fields, entryActorOf(request)),
    }),
    ...translationRoutes({
      path: '/metaobject-definitions/:id/translations',
      ...typePermissions,
      read: (_request, id, locale) => entryPages.typeTranslations(id, locale),
      write: (request, id, locale, values, revisions) => entryPages.saveTypeTranslations(id, locale, values, entryActorOf(request), revisions),
    }),
  ];
}
