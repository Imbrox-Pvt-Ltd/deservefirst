/**
 * Storefront · api/editor.controller.ts
 * The endpoints the theme editor calls.
 *
 * A real module controller, unlike the storefront handler beside it: these ARE
 * admin API routes, they carry permissions, and they belong in the reference
 * like every other endpoint a partner might automate against.
 *
 * The permission split is the interesting part. Reading a theme needs
 * `store.themes.read`, editing needs `store.themes.manage`, and publishing
 * needs it too — but publishing is the only one that changes what customers
 * see, so it is worth noticing that "edit" and "publish" being the same
 * permission is a decision rather than an oversight. A separate publish
 * permission would let a store give a designer the editor without the ability
 * to ship; that is a real need and a later change, and it is recorded here so it
 * is chosen rather than drifted into.
 * Layer: api.
 */

import { controller, type ModuleController, type RouteRequest } from '../../core/http/controller';
import { leftOpen } from '../../core/http/streamed-body';
import {
  isSearchableType,
  THEME_SETTINGS_PATH,
  documentKindOf,
  parseHandles,
  templateNameOf,
  CONTENT_PICK_TYPES,
  contentPickFrom,
  isContentPickType,
  SEARCHABLE_TYPES,
  type ContentPick,
  type ContentPickType,
  type EditRequest,
  type ResourceMatch,
  type SearchableType,
} from '../domain';
import { installThemeArchive, type ThemeInstaller } from './theme-archive';
import { themeFailure } from './theme-library.controller';
import type { EditorService, EditorSession, ThemeSchemas } from '../application';

export interface EditorServices {
  readonly editor: EditorService;
  /** The theme a store is editing, and its parsed schemas. */
  sessionFor(storeId: string, themeId?: string, locale?: string): Promise<{
    session: EditorSession;
    schemas: ThemeSchemas;
    theme: { readonly name: string; readonly role: string };
    templates: readonly string[];
    /** Header and footer files, with the names the theme gives them. */
    groups: readonly { readonly path: string; readonly name: string; readonly type: string }[];
    /**
     * Where the preview frame points, or why there is nowhere to point it.
     *
     * Async because a template that names a record needs one — see
     * `domain/preview`.
     */
    previewUrl: (templatePath: string, resource?: string) => Promise<{
      url: string | null;
      needs: string | null;
      previewable: boolean;
      /** The record shown is one visitors cannot open yet. */
      hidden?: boolean;
      /** The content type of the entry shown, by its key. */
      contentType?: string;
    }>;
  }>;
  /** Refused with `has_errors` for a theme with a broken file, until that was accepted. */
  publish(storeId: string, themeId: string, acceptErrors: boolean): Promise<void>;
  /** Records a setting can point at, for the picker. */
  searchResources(type: SearchableType, term: string): Promise<readonly ResourceMatch[]>;
  /** The records a list setting already names, in the order it names them. */
  resolveResources(type: SearchableType, handles: readonly string[]): Promise<readonly ResourceMatch[]>;
  /** Content types, entries and fields, for the same pickers. `names` are those a setting holds already. */
  pickContent(
    type: ContentPickType,
    pick: ContentPick,
    asked: { readonly words: string } | { readonly names: readonly string[] },
  ): Promise<readonly ResourceMatch[]>;
  /** Installs a theme from an archive. Never publishes it. */
  installTheme: ThemeInstaller['installTheme'];
  /** Every theme on this store, live one first. */
  listThemes(storeId: string): Promise<readonly unknown[]>;
  /** Where visitors find the store. */
  storefrontUrl(storeId: string): Promise<string | null>;
}

export function editorController(services: EditorServices): ModuleController {
  const run = async <T>(work: () => Promise<T>): Promise<T> => {
    try {
      return await work();
    } catch (error) {
      throw themeFailure(error);
    }
  };

  return controller('storefront', [
    {
      method: 'GET',
      path: '/editor',
      permission: 'store.themes.read',
      handle: async (request: RouteRequest) => {
        const themeId = request.query.get('theme') ?? undefined;
        const { session, schemas, theme, templates, groups, previewUrl } = await run(() =>
          services.sessionFor(request.storeId, themeId, request.query.get('locale') ?? undefined),
        );

        /**
         * The homepage by default, not whatever sorts first.
         *
         * Alphabetical order opens the editor on `templates/404.json`, which is
         * the one page a merchant is least likely to want and the worst first
         * impression of the editor.
         */
        const templatePath =
          request.query.get('template') ??
          templates.find((path) => /^templates\/index\.(json|liquid)$/.test(path)) ??
          templates[0] ??
          'templates/index.json';

        const pending = await services.editor.pendingFiles(session);
        /**
         * A Liquid template is the page itself, with no sections to arrange. It
         * is listed and previewed like any other, and says it is code.
         */
        const editable = documentKindOf(templatePath) !== null;
        const document = editable
          ? await run(() => services.editor.open(session, templatePath))
          : { sections: [], version: 0 };
        const group = groups.find((entry) => entry.path === templatePath);

        return {
          themeId: session.themeId,
          themeName: theme.name,
          live: theme.role === 'main',
          editable,
          groups,
          themeSettingsPath: THEME_SETTINGS_PATH,
          templatePath,
          templates,
          sections: document.sections,
          version: document.version,
          /**
           * Every schema, not only the ones in use.
           *
           * The panel needs the schema of a section the moment it is added, and
           * fetching one per click would make the picker feel broken on a slow
           * connection. A theme's schemas are a few hundred kilobytes at most.
           */
          schemas: Object.fromEntries(
            document.sections.map((section) => [section.type, schemas.schemaFor(section.type)]),
          ),
          addable: group
            ? schemas.addableToGroup(group.type)
            : editable && templatePath !== THEME_SETTINGS_PATH
              ? schemas.addable(templateNameOf(templatePath))
              : [],
          unusable: schemas.unusable(),
          preview: await previewUrl(templatePath, request.query.get('resource') ?? undefined),
          hasUnsavedChanges: pending.length > 0,
          unsaved: pending.map((file) => file.path),
        };
      },
    },

    {
      /**
       * What a `product` or `collection` setting can point at.
       *
       * A GET because it reads and changes nothing, so a merchant typing gets
       * the browser's own request handling — and because a type-ahead firing on
       * every keystroke should be something a proxy may cache and cancel.
       */
      method: 'GET',
      path: '/editor/resources',
      permission: 'store.themes.manage',
      handle: async (request: RouteRequest) => {
        const type = request.query.get('type');

        /**
         * Checked against the allow-list before anything else.
         *
         * The value arrives in a query string and decides which table is read.
         * Refusing an unknown one here, by name, is what stops a settings panel
         * from becoming a way to read any table in the database.
         */
        if (isContentPickType(type)) {
          const pick = contentPickFrom(request.query);
          const names = request.query.get('handles');
          return {
            matches: await services.pickContent(
              type,
              pick,
              names === null ? { words: request.query.get('q') ?? '' } : { names: parseHandles(names) },
            ),
          };
        }
        if (!isSearchableType(type)) {
          throw Object.assign(
            new Error(
              `"${String(type)}" is not a resource a setting can point at. ` +
                `Use one of: ${[...SEARCHABLE_TYPES, ...CONTENT_PICK_TYPES].join(', ')}.`,
            ),
            { status: 422, code: 'validation_failed' },
          );
        }

        /**
         * Resolving named handles and searching are the same endpoint.
         *
         * They answer the same question — "which records are these" — and a
         * separate route would duplicate the allow-list check above, which is
         * the one thing here that must not be duplicated.
         */
        const named = request.query.get('handles');
        if (named !== null) {
          return { matches: await services.resolveResources(type, parseHandles(named)) };
        }

        return { matches: await services.searchResources(type, request.query.get('q') ?? '') };
      },
    },

    {
      method: 'POST',
      path: '/editor/edit',
      permission: 'store.themes.manage',
      handle: async (request: RouteRequest) => {
        const { session, schemas } = await run(() =>
          services.sessionFor(
            request.storeId,
            String(request.body.themeId ?? ''),
            request.body.locale ? String(request.body.locale) : undefined,
          ),
        );

        const templatePath = String(request.body.templatePath ?? '');
        const edit: EditRequest = {
          action: request.body.action as EditRequest['action'],
          expectedVersion: Number(request.body.expectedVersion ?? 0),
        };

        const document = await run(() =>
          services.editor.edit(session, templatePath, edit, schemas),
        );

        return {
          sections: document.sections,
          version: document.version,
          // A section just added is one the browser has no form for yet.
          schemas: Object.fromEntries(
            document.sections.map((section) => [section.type, schemas.schemaFor(section.type)]),
          ),
        };
      },
    },

    {
      method: 'DELETE',
      path: '/editor/draft',
      permission: 'store.themes.manage',
      handle: async (request: RouteRequest) => {
        const { session } = await run(() =>
          services.sessionFor(request.storeId, request.query.get('theme') ?? undefined),
        );
        await services.editor.discard(session, request.query.get('template') ?? '');
        return { discarded: true };
      },
    },

    {
      /**
       * The themes this store has.
       *
       * Its own endpoint rather than the generic resource surface, for the same
       * reason the domains list is: what a merchant needs beside each theme is
       * which one is live and whether it can be edited, and a generic list of
       * rows answers neither without the caller knowing the role vocabulary.
       */
      method: 'GET',
      path: '/editor/themes',
      permission: 'store.themes.read',
      handle: async (request: RouteRequest) => {
        const [themes, storeUrl] = await Promise.all([
          services.listThemes(request.storeId),
          services.storefrontUrl(request.storeId),
        ]);
        return { themes, storeUrl };
      },
    },

    {
      /**
       * Installing a theme from an archive.
       *
       * On the editor controller because it is the same surface and the same
       * permission — `store.themes.manage` already means "decide what this
       * store's storefront is made of", and installing is the first step of it.
       *
       * The archive is the request body and its name travels in the address, as
       * an upload to the file library does. It was base64 inside JSON, which
       * needed a third more on the wire and three copies of it in memory.
       */
      method: 'POST',
      path: '/editor/themes',
      permission: 'store.themes.manage',
      streams: true,
      // Counted as it arrives, so the refusal is ours and names the limit.
      bodyLimit: Number.MAX_SAFE_INTEGER,
      handle: async (request: RouteRequest) =>
        installThemeArchive(
          services,
          request.storeId,
          leftOpen(request.stream),
          request.query.get('name') ?? undefined,
        ),
    },

    {
      method: 'POST',
      path: '/editor/publish',
      permission: 'store.themes.manage',
      handle: async (request: RouteRequest) => {
        /**
         * The only endpoint here that changes what customers see.
         *
         * Everything else edits a draft; this writes it to the theme and makes
         * it live. Kept as its own call rather than a flag on save, so a
         * merchant cannot publish by accident while tidying up.
         */
        await run(() =>
          services.publish(request.storeId, String(request.body.themeId ?? ''), request.body.acceptErrors === true),
        );
        return { published: true };
      },
    },
  ]);
}
