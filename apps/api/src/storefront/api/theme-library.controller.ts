/**
 * Storefront · api/theme-library.controller.ts
 * Keeping a store's themes, and creating templates in one.
 *
 * Beside `editor.controller.ts`, which edits a template and installs a theme.
 * Layer: api.
 */

import { controller, type ModuleController, type RouteRequest } from '../../core/http/controller';
import { ThemeLibraryError, baseVersionOf, type ThemeLibraryService } from '../application';
import {
  EditorError,
  PublishError,
  isAlternateTemplateType,
  type AlternateTemplateType,
  type RenderProblemReason,
  type TemplateDocument,
} from '../domain';

export interface ThemeRenderProblem {
  readonly themeId: string;
  readonly template: string;
  /** The file and line, when known: often a snippet the template uses. */
  readonly where: string | null;
  readonly reason: RenderProblemReason;
  readonly at: string;
}

export interface ThemeLibraryServices {
  library(storeId: string): {
    readonly [K in 'rename' | 'duplicate' | 'download' | 'remove']: ThemeLibraryService[K];
  };
  save(storeId: string, themeId: string): Promise<{ readonly versionRef: string }>;
  /** Templates that were stopped for using more than one page may. */
  renderProblems(storeId: string): Promise<readonly ThemeRenderProblem[]>;
  /** A link that shows this theme to whoever has it, for a limited time. */
  previewLink(storeId: string, themeId: string): Promise<string>;
  suffixes(storeId: string, type: AlternateTemplateType): Promise<readonly string[]>;
  /** The same for one content type: `of` is its key. */
  entrySuffixes(storeId: string, kind: 'metaobject' | 'metaobject-list', of: string): Promise<readonly string[]>;
  createTemplate(
    storeId: string,
    themeId: string,
    input: { type: AlternateTemplateType; name: string; basedOn?: string },
  ): Promise<TemplateDocument>;
}

/** What each code means, by catalogue key. */
const REASONS: Readonly<Record<string, string>> = {
  not_found: 'themes.error.notFound',
  name_required: 'themes.error.nameRequired',
  name_too_long: 'themes.error.nameTooLong',
  theme_is_live: 'themes.error.isLive',
  would_break: 'themes.error.wouldBreak',
  has_errors: 'themes.error.hasErrors',
  nothing_to_publish: 'themes.error.nothingToSave',
  no_rollback: 'themes.error.noRollback',
  exists: 'themes.error.templateExists',
  invalid: 'themes.error.invalid',
  limit_reached: 'themes.error.limit',
  not_allowed_here: 'themes.error.notHere',
  conflict: 'themes.editor.conflictBody',
};

/**
 * The answer each refusal deserves. The key travels as well as the code: only
 * the platform's own closed set of codes reaches a client, so most of these
 * arrived as a plain validation failure with an English sentence.
 */
export function themeFailure(error: unknown): unknown {
  const as = (status: number, code: string, extra: object = {}) =>
    Object.assign(new Error((error as Error).message), {
      status,
      code,
      reason: (error as { reason?: string }).reason ?? REASONS[code],
      params: (error as { params?: object }).params,
      ...extra,
    });

  if (error instanceof ThemeLibraryError) {
    if (error.code === 'not_found') return as(404, error.code);
    return as(error.code === 'theme_is_live' ? 409 : 422, error.code);
  }
  if (error instanceof EditorError) {
    if (error.code === 'not_found') return as(404, error.code);
    return as(error.code === 'conflict' || error.code === 'exists' ? 409 : 422, error.code);
  }
  if (error instanceof PublishError) {
    if (error.code === 'not_found') return as(404, error.code);
    return as(error.code === 'would_break' || error.code === 'has_errors' ? 422 : 409, error.code, {
      problems: error.failures.map((failure) => ({
        path: failure.template,
        reason: failure.reason,
        key: failure.key,
        params: failure.params,
      })),
    });
  }
  return error;
}

export function themeLibraryController(services: ThemeLibraryServices): ModuleController {
  const answer = async <T>(work: () => Promise<T>): Promise<T> => {
    try {
      return await work();
    } catch (error) {
      throw themeFailure(error);
    }
  };
  const themeId = (request: RouteRequest) => request.params.themeId ?? '';

  return controller('storefront', [
    {
      method: 'GET',
      path: '/editor/render-problems',
      permission: 'store.themes.read',
      handle: async (request) => ({ problems: await services.renderProblems(request.storeId) }),
    },
    {
      method: 'PATCH',
      path: '/editor/themes/:themeId',
      permission: 'store.themes.manage',
      handle: (request) =>
        answer(() =>
          services.library(request.storeId).rename(themeId(request), String(request.body.name ?? '')),
        ),
    },
    {
      method: 'DELETE',
      path: '/editor/themes/:themeId',
      permission: 'store.themes.manage',
      handle: (request) => answer(() => services.library(request.storeId).remove(themeId(request))),
    },
    {
      method: 'POST',
      path: '/editor/themes/:themeId/duplicate',
      permission: 'store.themes.manage',
      status: 201,
      handle: (request) =>
        answer(() =>
          services.library(request.storeId).duplicate(themeId(request), String(request.body.name ?? '')),
        ),
    },
    {
      /** Base64 in JSON, the shape an install arrives in. */
      method: 'GET',
      path: '/editor/themes/:themeId/archive',
      permission: 'store.themes.manage',
      handle: (request) =>
        answer(async () => {
          const { filename, archive } = await services.library(request.storeId).download(themeId(request));
          return { filename, archiveBase64: archive.toString('base64') };
        }),
    },
    {
      method: 'GET',
      path: '/editor/themes/:themeId/preview',
      permission: 'store.themes.read',
      handle: (request) =>
        answer(async () => ({ url: await services.previewLink(request.storeId, themeId(request)) })),
    },
    {
      method: 'POST',
      path: '/editor/save',
      permission: 'store.themes.manage',
      handle: (request) =>
        answer(async () => {
          const saved = await services.save(request.storeId, String(request.body.themeId ?? ''));
          // What an open editor now holds, so its next edit is not a conflict.
          return { saved: true, documentVersion: baseVersionOf(saved.versionRef) };
        }),
    },
    {
      /** What the "theme template" field of a page, post or blog may be set to. */
      method: 'GET',
      path: '/editor/templates',
      permission: 'store.themes.read',
      handle: async (request) => {
        const asked = request.query.get('type');
        if (asked === 'metaobject' || asked === 'metaobject-list') {
          return { type: asked, suffixes: await services.entrySuffixes(request.storeId, asked, request.query.get('of') ?? '') };
        }
        const type = kindFrom(asked);
        return { type, suffixes: await services.suffixes(request.storeId, type) };
      },
    },
    {
      method: 'POST',
      path: '/editor/templates',
      permission: 'store.themes.manage',
      status: 201,
      handle: (request) =>
        answer(async () => {
          const document = await services.createTemplate(
            request.storeId,
            String(request.body.themeId ?? ''),
            {
              type: kindFrom(request.body.type),
              name: String(request.body.name ?? ''),
              ...(request.body.basedOn ? { basedOn: String(request.body.basedOn) } : {}),
            },
          );
          return { templatePath: document.templatePath, version: document.version };
        }),
    },
  ]);
}

function kindFrom(value: unknown): AlternateTemplateType {
  if (isAlternateTemplateType(value)) return value;
  throw Object.assign(new Error(`"${String(value)}" has no alternate templates.`), {
    status: 422,
    code: 'validation_failed',
  });
}
