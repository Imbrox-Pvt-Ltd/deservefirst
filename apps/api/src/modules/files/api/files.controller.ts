/**
 * Files · api/files.controller.ts
 * The media library's endpoints.
 *
 * Base64 inside JSON rather than multipart, which is what the platform already
 * does for the one other route that receives a file (the theme installer). The
 * third that base64 adds is not what makes an upload slow, and a second body
 * parser for one endpoint is a second thing to get wrong. `bodyLimit` is what
 * actually bounds it, declared per route because the default is a defence.
 *
 * Nothing here checks a permission or resolves a store: the transport did both
 * before this ran, and `request.storeId` is guaranteed. That is the whole point
 * of the controller contract — five lines of preamble that were easy to write
 * wrong are now written once.
 * Layer: api.
 */

import { controller, type ModuleController, type RouteRequest } from '../../../core/http/controller';
import type { FileService } from '../application';
import { MAX_FILE_BYTES, type FileSort, type FileStatus } from '../domain';

export interface FilesServices {
  /** Per store, like every service here — one built outside a scope edits whichever store made it. */
  fileServiceFor(storeId: string): FileService;
}

function badRequest(message: string): Error {
  return Object.assign(new Error(message), { status: 422, code: 'validation_failed' });
}

const isStatus = (value: unknown): value is FileStatus =>
  value === 'ready' || value === 'archived';

/** The orders the library may be read in, as the domain declares them. */
const SORTS: readonly FileSort[] = ['newest', 'oldest', 'name', 'largest'];

export function filesController(services: FilesServices): ModuleController {
  return controller('files', [
    {
      method: 'GET',
      path: '/files',
      permission: 'files.read',
      handle: async (request: RouteRequest) => {
        const requested = request.query.get('status');
        const kind = request.query.get('kind');
        const sort = request.query.get('sort');

        return services.fileServiceFor(request.storeId).list({
          // An unknown status lists everything rather than nothing: a stale
          // link should show a library, not an empty screen that reads as loss.
          status: isStatus(requested) ? requested : undefined,
          search: request.query.get('query') ?? undefined,
          // Same rule for both: an unrecognised value narrows nothing and
          // sorts the default way, rather than returning an empty library
          // because somebody edited the URL.
          kind: kind === 'image' || kind === 'document' ? kind : undefined,
          sort: SORTS.includes(sort as FileSort) ? (sort as FileSort) : undefined,
        });
      },
    },

    {
      method: 'POST',
      path: '/files',
      permission: 'files.write',
      status: 201,
      /**
       * 28 MB of JSON, which is a little over the domain's 20 MB once base64
       * has taken its third. Bounded twice on purpose: this stops an oversized
       * body arriving at all, and `assertUploadAllowed` refuses one that got
       * through by lying about its length.
       */
      bodyLimit: Math.ceil(MAX_FILE_BYTES * 1.4),
      handle: async (request: RouteRequest) => {
        const name = String(request.body.name ?? '').trim();
        const mimeType = String(request.body.mimeType ?? '').trim();
        const encoded = String(request.body.contentBase64 ?? '');

        if (encoded === '') throw badRequest('Attach a file to upload.');

        const body = Buffer.from(encoded, 'base64');
        // `Buffer.from` never throws on bad base64, it truncates — so an empty
        // result from a non-empty string is corruption, not an empty file.
        if (body.byteLength === 0) throw badRequest('That file could not be read.');

        return services.fileServiceFor(request.storeId).upload({
          name,
          mimeType,
          body,
          alt: request.body.alt === undefined ? undefined : String(request.body.alt),
        });
      },
    },

    {
      method: 'PATCH',
      path: '/files/:id',
      permission: 'files.write',
      handle: async (request: RouteRequest) => {
        const service = services.fileServiceFor(request.storeId);
        const id = String(request.params.id);

        // Two different edits through one route, because they are one screen:
        // the panel that shows a file lets you describe it and archive it.
        if (request.body.status !== undefined) {
          if (!isStatus(request.body.status)) {
            throw badRequest('A file is either ready or archived.');
          }
          return service.setStatus(id, request.body.status);
        }

        if (request.body.alt !== undefined) {
          return service.setAlt(id, String(request.body.alt));
        }

        throw badRequest('Nothing to change.');
      },
    },

    {
      method: 'DELETE',
      path: '/files/:id',
      permission: 'files.write',
      handle: async (request: RouteRequest) => {
        await services.fileServiceFor(request.storeId).remove(String(request.params.id));
        return { deleted: true };
      },
    },
  ]);
}
