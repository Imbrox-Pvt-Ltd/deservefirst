/**
 * Content · api/entry-import.routes.ts
 * Entries in and out of a file.
 *
 * Reading the file and saving its rows go on after the answer; a screen asks
 * for the import again until it is no longer busy.
 * Layer: api.
 */

import { MAX_PAGE_SIZE, parseListQuery, RICH_TEXT_REQUEST_BYTES } from '@deservefirst/contracts';

import type { RouteDefinition } from '../../../core/http/controller';
import { acceptOnly, assertAppMay, fieldReader } from './accept';
import { entryActorOf } from './blog.routes';
import type { ContentServices } from './content.controller';

export function entryImportRoutes({ entryImports: imports, fieldLists, metaobjects }: ContentServices): readonly RouteDefinition[] {
  return [
    {
      /** A piece at a time: again with `after` until there is none. The list's own search and filters narrow it. */
      method: 'GET',
      path: '/metaobject-definitions/:id/entries/export',
      permission: 'content.entries.read',
      handle: async (request) => {
        // The first row names the type's fields.
        assertAppMay(request, 'content.types.read');
        const typeId = request.params.id!;
        const asked = { ...parseListQuery(request.query), limit: MAX_PAGE_SIZE };
        const { query, ...narrowed } = await fieldLists.refine({ kind: 'entry', typeId }, asked);
        const page = await metaobjects.listEntries(typeId, query, narrowed);
        return imports.export(page, query.cursor === null, fieldReader(request));
      },
    },
    {
      /** The first row only, for somebody who starts a file from nothing. */
      method: 'GET',
      path: '/metaobject-definitions/:id/entries/columns',
      permission: 'content.types.read',
      handle: async (request) => ({ csv: await imports.columns(request.params.id!), after: null }),
    },
    {
      method: 'GET',
      path: '/metaobject-definitions/:id/imports',
      permission: 'content.entries.read',
      handle: async (request) => imports.recent(request.params.id!),
    },
    {
      /** Reads the file and says what it would do. Writes no entry. */
      method: 'POST',
      path: '/metaobject-definitions/:id/imports',
      permission: 'content.entries.manage',
      bodyLimit: RICH_TEXT_REQUEST_BYTES,
      status: 201,
      handle: async (request) => {
        acceptOnly(request.body, ['csv', 'fileName']);
        const { csv, fileName } = request.body;
        return imports.start(request.params.id!, { csv: String(csv ?? ''), fileName: String(fileName ?? '') }, entryActorOf(request));
      },
    },
    {
      method: 'GET',
      path: '/entry-imports/:id/detail',
      permission: 'content.entries.read',
      handle: async (request) => imports.get(request.params.id!),
    },
    {
      /** The version is the preview that was seen. */
      method: 'POST',
      path: '/entry-imports/:id/confirm',
      permission: 'content.entries.manage',
      handle: async (request) => {
        acceptOnly(request.body, ['version']);
        return imports.confirm(request.params.id!, Number(request.body.version), entryActorOf(request));
      },
    },
    {
      method: 'POST',
      path: '/entry-imports/:id/cancel',
      permission: 'content.entries.manage',
      handle: async (request) => imports.cancel(request.params.id!),
    },
    {
      method: 'POST',
      path: '/entry-imports/:id/undo',
      permission: 'content.entries.manage',
      handle: async (request) => imports.undo(request.params.id!, entryActorOf(request)),
    },
  ];
}
