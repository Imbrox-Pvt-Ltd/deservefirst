/**
 * Files · api/files.controller.ts
 * The media library's endpoints.
 *
 * Two ways in for bytes. The library's own screen streams a file as the
 * request body, which is what gives it progress and lets an oversized one be
 * refused while it is still arriving. Base64 inside JSON stays for callers that
 * already speak it.
 *
 * Nothing here checks a permission or resolves a store: the transport did both
 * before this ran, and `request.storeId` is guaranteed. That is the whole point
 * of the controller contract — five lines of preamble that were easy to write
 * wrong are now written once.
 * Layer: api.
 */

import { publishRight } from '../../../core/entity-toolkit';
import { controller, type ModuleController, type RouteRequest } from '../../../core/http/controller';
import { inTurn } from '../../../core/http/in-turn';
import { listViewRoutes, viewListOf, type SqlListViews } from '../../../core/list-views';
import {
  USAGE_KINDS,
  receiveUpload,
  type FilePageQuery,
  type FileRight,
  type FileService,
  type FolderService,
  type SpooledFile,
  type UploadSpool,
  type UsageKind,
} from '../application';
import {
  ALLOWED_MIME_TYPES,
  MAX_FILE_BYTES,
  type FileFilter,
  type FileSort,
  type FileStatus,
  type FocalPoint,
  type UploadLimits,
} from '../domain';

/**
 * No limit of the transport's own. Its refusal closes the connection under
 * whatever is sent on it next, and cannot say which limit was passed;
 * `receiveUpload` counts the bytes and can.
 */
const COUNTED_ON_ARRIVAL = Number.MAX_SAFE_INTEGER;

export interface FilesServices {
  /** Per store, like every service here — one built outside a scope edits whichever store made it. */
  fileServiceFor(storeId: string): FileService;
  folderServiceFor(storeId: string): FolderService;
  readonly listViews: SqlListViews;
  /** Whether this install can make sized copies, so a screen offers only what works. */
  readonly resizesImages?: boolean;
  readonly limits: UploadLimits;
  /**
   * The one thing about the store the library says: a private store does not
   * hide its files. Reading the store's access takes another permission.
   */
  readonly storeIsPrivate?: (storeId: string) => Promise<boolean>;
  readonly spool: UploadSpool;
}

/** The places with a permission of their own, whose holder may change what they show. */
const RUN_BY: Partial<Record<UsageKind, string>> = {
  product: 'catalog.write',
  collection: 'catalog.write',
  theme: 'store.themes.manage',
  preferences: 'store.preferences.manage',
  shop: 'store.settings.manage',
};

/** What reading each kind of place takes, as its own module asks it. */
const READ_BY: Record<UsageKind, string> = {
  post: 'content.read',
  blog: 'content.read',
  page: 'content.read',
  policy: 'content.read',
  other: 'content.read',
  metaobject: 'content.entries.read',
  product: 'catalog.read',
  collection: 'catalog.read',
  theme: 'store.themes.read',
  preferences: 'store.preferences.manage',
  shop: 'store.settings.read',
};

const rightOf = ({ context }: RouteRequest): FileRight => ({
  ...publishRight(context),
  runs: (kind) => {
    const permission = RUN_BY[kind];
    return permission !== undefined && context.permissions.includes(permission);
  },
  reads: (kind) => context.permissions.includes(READ_BY[kind]),
});

/** With the catalogue key, for the refusals a person can cause from a screen. */
function badRequest(message: string, reason?: string): Error {
  return Object.assign(new Error(message), { status: 422, code: 'validation_failed', reason });
}

const isStatus = (value: unknown): value is FileStatus =>
  value === 'ready' || value === 'archived';

/** The orders the library may be read in, as the domain declares them. */
const SORTS: readonly string[] = ['newest', 'oldest', 'name', 'name-desc', 'largest', 'smallest'] satisfies FileSort[];
const KINDS: readonly string[] = ['image', 'video', 'document'];
const USED_IN: readonly string[] = ['any', 'none', ...USAGE_KINDS];

/** What a saved view of the library may hold. The folder is not kept: a view is of the whole library. */
const VIEWED = viewListOf(
  'files',
  { fields: [{ name: 'name', type: 'string', sortable: true }, { name: 'sizeBytes', type: 'integer', sortable: true }] },
  {
    filters: {
      kind: KINDS, usedIn: USED_IN, status: ['ready', 'archived'], alt: ['present', 'missing'],
      // The ranges the screen offers, by the names it writes in its address.
      size: ['small', 'medium', 'large'],
    },
  },
);

/**
 * The narrowing an address asks for.
 *
 * An unrecognised value narrows nothing and sorts the default way, rather than
 * returning an empty library because somebody edited the URL: an empty screen
 * reads as loss.
 */
function filterFrom(query: URLSearchParams): FileFilter {
  const one = (name: string, allowed: readonly string[]) => {
    const value = query.get(name);
    return value !== null && allowed.includes(value) ? value : undefined;
  };
  return {
    status: one('status', ['ready', 'archived']) as FileStatus | undefined,
    search: query.get('query')?.slice(0, 200) ?? undefined,
    kind: one('kind', KINDS) as FileFilter['kind'],
    sort: one('sort', SORTS) as FileSort | undefined,
    alt: one('alt', ['present', 'missing']) as FileFilter['alt'],
    minBytes: whole(query, 'minBytes'),
    maxBytes: whole(query, 'maxBytes'),
  };
}

function whole(query: URLSearchParams, name: string): number | undefined {
  const value = query.get(name) ?? '';
  return /^\d{1,9}$/.test(value) ? Number(value) : undefined;
}

function pageFrom(query: URLSearchParams): FilePageQuery {
  const usedIn = query.get('usedIn');
  return {
    ...filterFrom(query),
    usedIn: usedIn !== null && USED_IN.includes(usedIn) ? (usedIn as UsageKind | 'any' | 'none') : undefined,
    page: whole(query, 'page'),
    pageSize: whole(query, 'pageSize'),
  };
}

/** An absent or empty folder is the top. */
const folderFrom = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' && value !== 'root' ? value : null;

const idList = (value: unknown): readonly string[] =>
  Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];

function idsFrom(value: unknown): readonly string[] {
  if (!Array.isArray(value) || value.length === 0 || !value.every((id) => typeof id === 'string')) {
    throw badRequest('Choose at least one file.', 'files.error.none');
  }
  return value as string[];
}

function focalPointFrom(value: unknown): FocalPoint | null {
  if (value === null) return null;
  const point = value as { x?: unknown; y?: unknown } | undefined;
  // Out-of-range and fractional values are the domain's to refuse.
  return { x: Number(point?.x), y: Number(point?.y) };
}

export function filesController(services: FilesServices): ModuleController {
  /** Received, used, and gone from the waiting place whatever became of it. */
  const withUpload = async <T>(request: RouteRequest, use: (body: Buffer | SpooledFile) => Promise<T>): Promise<T> => {
    const body = await receiveUpload(request.stream, services.limits, services.spool);
    try {
      return await use(body);
    } finally {
      if (!Buffer.isBuffer(body)) await body.discard();
    }
  };

  return controller('files', [
    {
      method: 'GET',
      path: '/files',
      permission: 'files.read',
      handle: async (request: RouteRequest) =>
        services.fileServiceFor(request.storeId).list(filterFrom(request.query)),
    },

    {
      /** One page, with the total. `/files` stays the plain list others read. */
      method: 'GET',
      path: '/library',
      permission: 'files.read',
      handle: async (request: RouteRequest) =>
        request.query.has('folder')
          ? services.folderServiceFor(request.storeId).open(folderFrom(request.query.get('folder')), {
              ...pageFrom(request.query),
              only: filterFrom(new URLSearchParams({ kind: request.query.get('only') ?? '' })).kind,
            })
          : services.fileServiceFor(request.storeId).page(pageFrom(request.query)),
    },

    ...listViewRoutes({ path: 'files', permission: 'files.read', entity: 'File', views: services.listViews, list: () => VIEWED }),

    // --- folders ---------------------------------------------------------------
    {
      method: 'GET',
      path: '/folders',
      permission: 'files.read',
      handle: async (request: RouteRequest) => services.folderServiceFor(request.storeId).all(),
    },
    {
      method: 'POST',
      path: '/folders',
      permission: 'files.write',
      status: 201,
      handle: async (request: RouteRequest) =>
        services.folderServiceFor(request.storeId).create(request.body.name, folderFrom(request.body.parentId)),
    },
    {
      method: 'PATCH',
      path: '/folders/:id',
      permission: 'files.write',
      handle: async (request: RouteRequest) =>
        services.folderServiceFor(request.storeId).rename(
          String(request.params.id),
          request.body.name,
          request.body.version === undefined ? undefined : Number(request.body.version),
        ),
    },
    {
      /** What deleting it would delete, for the question that comes first. */
      method: 'GET',
      path: '/folders/:id/contents',
      permission: 'files.read',
      handle: async (request: RouteRequest) =>
        services.folderServiceFor(request.storeId).contents(String(request.params.id), rightOf(request)),
    },
    {
      /** `files` and `folders` are the numbers the person was told of. */
      method: 'DELETE',
      path: '/folders/:id',
      permission: 'files.write',
      handle: async (request: RouteRequest) =>
        services.folderServiceFor(request.storeId).remove(
          String(request.params.id),
          { files: whole(request.query, 'files') ?? 0, folders: whole(request.query, 'folders') ?? 0 },
          rightOf(request),
        ),
    },
    {
      method: 'POST',
      path: '/move',
      permission: 'files.write',
      handle: async (request: RouteRequest) =>
        services.folderServiceFor(request.storeId).move({
          fileIds: idList(request.body.fileIds),
          folderIds: idList(request.body.folderIds),
          to: folderFrom(request.body.to),
          newFolder: request.body.newFolder,
        }),
    },

    {
      method: 'GET',
      path: '/limits',
      permission: 'files.read',
      handle: async (request: RouteRequest) => ({
        ...services.limits,
        types: ALLOWED_MIME_TYPES,
        resizesImages: services.resizesImages === true,
        ...(await services.fileServiceFor(request.storeId).storageUsed()),
        storeIsPrivate: (await services.storeIsPrivate?.(request.storeId)) ?? false,
      }),
    },

    {
      method: 'GET',
      path: '/files/:id',
      permission: 'files.read',
      handle: async (request: RouteRequest) =>
        services.fileServiceFor(request.storeId).detail(String(request.params.id), rightOf(request)),
    },

    {
      /** The file is the body; what to call it travels in the address. */
      method: 'POST',
      path: '/uploads',
      permission: 'files.write',
      status: 201,
      streams: true,
      bodyLimit: COUNTED_ON_ARRIVAL,
      handle: async (request: RouteRequest) =>
        withUpload(request, (body) => {
          const command = { name: request.query.get('name') ?? '', alt: request.query.get('alt') ?? undefined, body };
          const folder = folderFrom(request.query.get('folder'));
          return folder === null
            ? services.fileServiceFor(request.storeId).upload(command)
            : services.folderServiceFor(request.storeId).upload(command, folder);
        }),
    },

    {
      method: 'PUT',
      path: '/files/:id/content',
      permission: 'files.write',
      streams: true,
      bodyLimit: COUNTED_ON_ARRIVAL,
      handle: async (request: RouteRequest) =>
        withUpload(request, (body) =>
          services
            .fileServiceFor(request.storeId)
            .replace(String(request.params.id), body, whole(request.query, 'version'), rightOf(request)),
        ),
    },

    {
      /** A question with a body, because a page of ids does not fit an address. */
      method: 'POST',
      path: '/usage',
      permission: 'files.read',
      handle: async (request: RouteRequest) =>
        services.fileServiceFor(request.storeId).usage(idsFrom(request.body.ids), rightOf(request)),
    },

    {
      method: 'POST',
      path: '/bulk-delete',
      permission: 'files.write',
      handle: async (request: RouteRequest) =>
        services.fileServiceFor(request.storeId).removeMany(idsFrom(request.body.ids), rightOf(request)),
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

        if (encoded === '') throw badRequest('Attach a file to upload.', 'files.error.none');

        const body = await inTurn(() => Buffer.from(encoded, 'base64'));
        // `Buffer.from` never throws on bad base64, it truncates — so an empty
        // result from a non-empty string is corruption, not an empty file.
        if (body.byteLength === 0) throw badRequest('That file could not be read.', 'files.error.unreadable');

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

        const { name, alt, focalPoint, version } = request.body;
        if (name !== undefined || alt !== undefined || focalPoint !== undefined) {
          return service.describe(
            id,
            {
              ...(name === undefined ? {} : { name: String(name) }),
              ...(alt === undefined ? {} : { alt: String(alt) }),
              ...(focalPoint === undefined ? {} : { focalPoint: focalPointFrom(focalPoint) }),
            },
            version === undefined ? undefined : Number(version),
            rightOf(request),
          );
        }

        throw badRequest('Nothing to change.');
      },
    },

    {
      method: 'DELETE',
      path: '/files/:id',
      permission: 'files.write',
      handle: async (request: RouteRequest) => {
        await services.fileServiceFor(request.storeId).remove(String(request.params.id), rightOf(request));
        return { deleted: true };
      },
    },
  ]);
}
