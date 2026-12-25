/**
 * Content · api/content.controller.ts
 * Pages and merchant-defined content types.
 *
 * Publishing is its own endpoint rather than a status field on the generic
 * patch: it is the one change with an effect beyond the record (§13.1), and a
 * form save must not be able to make a half-written page live.
 * Layer: api.
 */

import { controller, type ModuleController, type RouteRequest } from '../../../core/http/controller';
import { seoRoutes } from '../../../core/http/seo-routes';
import type { SqlListViews } from '../../../core/list-views';
import { translationRoutes } from '../../../core/http/translation-routes';
import { publishRight } from '../../../core/entity-toolkit';
import type {
  CustomFieldService,
  EntryImportService,
  EntryPageService,
  MenuService,
  MetaobjectService,
  PageService,
  PolicyService,
  RecordFields,
  ShopFields,
  FileLabel,
} from '../application';
import { entryReferences, referenceLabels } from '../application';
import { acceptOnly, assertAppMay, fieldReader, fieldValuesFrom, listOf, mayAlso, refusePageStatus } from './accept';
import { contentListViewRoutes } from './list-views.routes';
import { actorOf, blogRoutes, entryActorOf, listingFrom, previewLink, yesNo, type BlogServices } from './blog.routes';
import { customFieldRoutes, type RecordLookup } from './custom-field.routes';
import { entryHistoryRoutes } from './entry-history.routes';
import { entryImportRoutes } from './entry-import.routes';
import { entryIndexRoutes } from './entry-index.routes';
import { entryPageRoutes } from './entry-pages.routes';
import { PAGE_BULK_ACTIONS, publishNotAllowed, type PageBulkAction } from '../application';
import {
  cleanTemplateSuffix,
  ContentInvariantError,
  publishMoment,
  isPolicyKind,
  entryDisplayName,
  entryFieldsFrom,
  readMenuItems,
  settingsFrom,
  shownValues,
  type EntryVisibility,
  type MetaobjectDefinition,
  type MetaobjectEntry,
  type Page,
} from '../domain';
import { entryPath, type FieldOwner, parseListQuery, publishesPages, storefrontPaths, RICH_TEXT_REQUEST_BYTES } from '@deservefirst/contracts';

export interface EntryUse {
  readonly kind: string;
  readonly id: string;
  readonly parentId: string | null;
  readonly title: string;
}

export interface ContentServices extends BlogServices {
  readonly listViews: SqlListViews;
  readonly pages: PageService;
  readonly policies: PolicyService;
  readonly metaobjects: MetaobjectService;
  readonly entryPages: EntryPageService;
  readonly entryImports: EntryImportService;
  readonly menus: MenuService;
  readonly customFields: CustomFieldService;
  readonly recordFields: Readonly<Record<FieldOwner, RecordFields>>;
  readonly shopFields: ShopFields;
  /** Which posts, pages, blogs and entries point at this entry. */
  readonly entryUsage: (entryId: string) => Promise<readonly EntryUse[]>;
  /** What a file is called and looks like. Null when this store has none such. */
  readonly fileLabel: (id: string) => Promise<FileLabel | null>;
  /** What this store's pages, posts and blogs are called. */
  readonly recordLabels: RecordLookup;
  /** A page's recorded edits. Optional so existing constructions kept working. */
  readonly pageHistory?: (
    pageId: string,
  ) => Promise<readonly { id: string; message: string; at: string; changes: readonly { field: string }[] }[]>;
}

const toPageDto = (page: Page) => ({
  id: page.id,
  handle: page.handle,
  title: page.title,
  body: page.body,
  status: page.status,
  templateSuffix: page.templateSuffix,
  publishedAt: page.publishedAt?.toISOString() ?? null,
  /** When it will publish itself. Null once honoured, or never promised. */
  scheduledAt: page.scheduledAt?.toISOString() ?? null,
  version: page.version,
});

const toDefinitionDto = (definition: MetaobjectDefinition) => ({
  id: definition.id,
  type: definition.type,
  name: definition.name,
  description: definition.description,
  fields: definition.fields,
  displayNameKey: definition.displayNameKey,
  hiddenFields: definition.hiddenFields,
  settings: definition.settings,
  version: definition.version,
});

/**
 * The display name is resolved here rather than in the browser: which field
 * names an entry belongs with the definition, not with each screen showing one.
 */
const toEntryDto = (definition: MetaobjectDefinition, entry: MetaobjectEntry) => ({
  id: entry.id,
  definitionId: entry.definitionId,
  handle: entry.handle,
  values: shownValues(definition, entry.values),
  status: entry.status,
  publishedAt: entry.publishedAt?.toISOString() ?? null,
  templateSuffix: entry.templateSuffix,
  displayName: entryDisplayName(definition, entry),
  version: entry.version,
});

const PAGE_FIELDS = ['title', 'body', 'handle', 'templateSuffix', 'fields'];
const MENU_FIELDS = ['title', 'handle', 'items'];

const expectedVersion = (request: RouteRequest): number => Number(request.body.version ?? -1);

export function contentController(services: ContentServices): ModuleController {
  const { pages, metaobjects, entryUsage, fileLabel } = services;
  /** One page read by itself, with what it holds in the store's own fields. */
  const onePage = async (page: Page) => ({ ...toPageDto(page), fields: await pages.fieldsOf(page.id) });

  /** When readers may see an entry, and the template it asks for. Only what was sent. */
  const visibilityOf = async ({ body, storeId }: RouteRequest): Promise<EntryVisibility & { templateSuffix?: string | null }> => {
    const { status, publishedAt, templateSuffix } = body;
    if (status !== undefined && status !== 'published' && status !== 'draft') {
      throw new ContentInvariantError('status', 'must be draft or published', 'content.pageStatus.invalid');
    }
    return {
      ...(status === undefined ? {} : { status }),
      ...(publishedAt === undefined ? {} : { publishedAt: publishMoment(publishedAt, (await services.timeZoneFor?.(storeId as string)) ?? 'UTC') }),
      ...(templateSuffix === undefined ? {} : { templateSuffix: cleanTemplateSuffix(templateSuffix) }),
    };
  };

  return controller('content', [
    // --- pages ----------------------------------------------------------------
    {
      method: 'GET',
      path: '/pages/:id/detail',
      permission: 'content.read',
      handle: async (request) => {
        const page = await pages.get(request.params.id!);

        /**
         * Where this page can be seen on the live storefront.
         *
         * Resolved by the platform rather than assembled in the browser: the
         * host depends on the store's connected domain and on how this install
         * is configured, and an admin that guessed would send merchants to a
         * URL that does not answer. Null when there is nothing to link to,
         * which the editor shows as an absence rather than a broken link.
         */
        const previewUrl =
          page.status === 'published' && services.storefrontUrlFor
            ? await services.storefrontUrlFor(request.storeId as string, `/pages/${page.handle}`)
            : null;

        return { ...(await onePage(page)), previewUrl };
      },
    },
    {
      method: 'POST',
      path: '/pages/:id/preview-link',
      permission: 'content.read',
      handle: async (request) => {
        const page = await pages.get(request.params.id!);
        return previewLink(services, request, {
          kind: 'page', id: page.id, path: storefrontPaths.page(page.handle),
        });
      },
    },
    {
      /**
       * A copy, as a draft. See `PageService.duplicate` for why it is never
       * published however the original stood.
       */
      method: 'POST',
      path: '/pages/:id/duplicate',
      permission: 'content.manage',
      status: 201,
      handle: async (request) => onePage(await pages.duplicate(request.params.id!)),
    },
    /**
     * The page's search listing, read and written separately from the page:
     * the editor's sidebar saves these without touching the body, and the body
     * save must not silently rewrite a meta description somebody tuned.
     *
     * This pair was written here first and copied twice since. It goes through
     * `seoRoutes` now (**B42-003**) so the blank-as-absent rule the storefront
     * merge depends on exists once rather than four times.
     */
    ...seoRoutes({
      path: '/pages/:id/seo',
      readPermission: 'content.read',
      writePermission: 'content.manage',
      load: async (_request, id) => {
        const page = await pages.get(id);
        return { title: page.title, description: page.body, url: `/pages/${page.handle}` };
      },
      read: (_request, id) => pages.seoFor(id),
      write: (request, id, fields) => pages.saveSeo(id, fields, publishRight(request.context)),
    }),
    /**
     * This page in the store's other languages (**B53-005**).
     *
     * `pages_translations` has been provisioned since the entity declared its
     * translatable fields and nothing could write a row. A page is the entity
     * where the copy IS the product — an About page in one language is a shop
     * that only half exists for everyone else.
     */
    ...translationRoutes({
      path: '/pages/:id/translations',
      readPermission: 'content.read',
      writePermission: 'content.manage',
      read: (_request, id, locale) => pages.translationsFor(id, locale),
      write: (request, id, locale, values, revisions) =>
        pages.saveTranslations(id, locale, values, publishRight(request.context), revisions),
    }),
    {
      /**
       * A page's history — what changed and when.
       *
       * Explicitly not revisions: the timeline records that a page was edited
       * and which fields moved, and does not keep the body as it was. There is
       * nothing to restore to, and the screen says so rather than implying a
       * capability the data cannot support.
       */
      method: 'GET',
      path: '/pages/:id/history',
      permission: 'content.read',
      handle: async (request) => {
        await pages.get(request.params.id!);
        return services.pageHistory ? services.pageHistory(request.params.id!) : [];
      },
    },

    {
      /**
       * Promising to publish at a moment, or withdrawing the promise.
       *
       * Its own route rather than a field on PATCH: scheduling is a decision
       * about visibility, like publishing, and folding it into the save that
       * carries the body would let a typo in an editor move a launch.
       *
       * And the same permission as publishing: a page promised for one minute
       * from now is a page published by whoever made the promise.
       */
      method: 'POST',
      path: '/pages/:id/schedule',
      permission: 'content.publish',
      handle: async (request) => {
        const { body } = request;
        // A date with no offset is the shop's own clock, as it is for a post.
        const at = publishMoment(
          body.scheduledAt ?? null,
          (await services.timeZoneFor?.(request.storeId as string)) ?? 'UTC',
          'scheduledAt',
        );
        return onePage(
          await pages.schedule(request.params.id!, expectedVersion(request), at, publishRight(request.context)),
        );
      },
    },
    {
      /**
       * A page's saved versions — the content as it stood at each save.
       *
       * Distinct from `/history`, which is the record of what changed. This is
       * what makes Restore possible, and it exists because History could not.
       */
      method: 'GET',
      path: '/pages/:id/revisions',
      permission: 'content.read',
      handle: async (request) => pages.revisionsFor(request.params.id!),
    },
    {
      /**
       * Puts an earlier version's content back — as a new save, not a rewrite
       * of the past, so the state being left remains restorable in its turn.
       */
      method: 'POST',
      path: '/pages/:id/revisions/:revisionId/restore',
      permission: 'content.manage',
      handle: async (request) => {
        const restored = await pages.restoreRevision(
          request.params.id!,
          request.params.revisionId!,
          request.context.userId,
          actorOf(request),
        );
        return { ...restored, fields: await pages.fieldsOf(restored.id) };
      },
    },

    // --- policies --------------------------------------------------------------
    {
      /**
       * All six kinds, written or not.
       *
       * The set is closed and a theme asks for each by name, so a store that
       * has written none still has six answers — which is what lets the screen
       * say "not written yet" instead of showing an empty list that reads like
       * a feature nobody built.
       */
      method: 'GET',
      path: '/policies',
      permission: 'content.read',
      handle: async () => services.policies.list(),
    },
    {
      method: 'PATCH',
      path: '/policies/:kind',
      bodyLimit: RICH_TEXT_REQUEST_BYTES,
      permission: 'content.manage',
      handle: async (request) => {
        const kind = request.params.kind!;
        if (!isPolicyKind(kind)) {
          throw Object.assign(new Error(`"${kind}" is not a policy this platform knows.`), {
            status: 404,
            code: 'not_found',
          });
        }
        const { body } = request;
        return services.policies.save(kind, {
          version: expectedVersion(request),
          title: body.title === undefined ? undefined : String(body.title),
          body: body.body === undefined ? undefined : String(body.body),
        }, publishRight(request.context), request.context.userId);
      },
    },
    {
      method: 'GET',
      path: '/policies/:kind/revisions',
      permission: 'content.read',
      handle: async (request) => services.policies.revisionsFor(request.params.kind!),
    },
    {
      /** An earlier version's words again, as a new save. */
      method: 'POST',
      path: '/policies/:kind/revisions/:revisionId/restore',
      permission: 'content.manage',
      handle: async (request) =>
        services.policies.restoreRevision(
          request.params.kind!, request.params.revisionId!, publishRight(request.context), request.context.userId,
        ),
    },

    /**
     * A policy in the store's other languages (**B56-004**).
     *
     * By KIND, like everything else about a policy — `:kind` rather than `:id`,
     * because a merchant thinks in "our refund policy" and the module's other
     * policy route already says so.
     */
    ...translationRoutes({
      path: '/policies/:kind/translations',
      param: 'kind',
      readPermission: 'content.read',
      writePermission: 'content.manage',
      read: (_request, kind, locale) => services.policies.translationsFor(kind, locale),
      write: (request, kind, locale, values, revisions) =>
        services.policies.saveTranslations(kind, locale, values, publishRight(request.context), revisions),
    }),

    // --- menus ---------------------------------------------------------------
    ...translationRoutes({
      path: '/menus/:id/translations',
      readPermission: 'content.read',
      writePermission: 'content.manage',
      read: (_request, id, locale) => services.menus.translationsFor(id, locale),
      write: (request, id, locale, values, revisions) =>
        services.menus.saveTranslations(id, locale, values, publishRight(request.context), revisions),
    }),
    {
      method: 'GET',
      path: '/menus/:id/detail',
      permission: 'content.read',
      handle: async (request) => services.menus.detail(request.params.id!),
    },
    {
      /** Records a menu item can point at, for the link picker. */
      method: 'GET',
      path: '/menu_link_targets',
      permission: 'content.read',
      handle: async (request) =>
        services.menus.searchTargets(request.query.get('q') ?? '', request.query.get('type') ?? undefined),
    },
    {
      method: 'GET',
      path: '/menu_link_kinds',
      permission: 'content.read',
      handle: async () => services.menus.linkKinds(),
    },
    {
      method: 'DELETE',
      path: '/menus/:id',
      permission: 'content.manage',
      handle: async (request) => {
        await services.menus.remove(request.params.id!, publishRight(request.context));
        return { id: request.params.id! };
      },
    },
    {
      method: 'POST',
      path: '/menus',
      permission: 'content.manage',
      status: 201,
      handle: async (request) => {
        const { body } = request;
        acceptOnly(body, MENU_FIELDS);
        return services.menus.create({
          title: String(body.title ?? ''),
          handle: String(body.handle ?? ''),
          items: menuItems(body.items),
        }, publishRight(request.context));
      },
    },
    {
      method: 'PATCH',
      path: '/menus/:id',
      permission: 'content.manage',
      handle: async (request) => {
        const { body } = request;
        acceptOnly(body, ['version', ...MENU_FIELDS]);
        return services.menus.save(request.params.id!, Number(body.version ?? 0), {
          title: body.title === undefined ? undefined : String(body.title),
          handle: body.handle === undefined ? undefined : String(body.handle),
          items: menuItems(body.items),
        }, publishRight(request.context));
      },
    },

    ...blogRoutes(services),
    ...contentListViewRoutes(services),

    {
      method: 'POST',
      path: '/pages',
      bodyLimit: RICH_TEXT_REQUEST_BYTES,
      permission: 'content.manage',
      status: 201,
      handle: async (request) => {
        const { body } = request;
        refusePageStatus(body);
        acceptOnly(body, PAGE_FIELDS);
        return onePage(
          await pages.create(
            {
              title: String(body.title ?? ''),
              body: body.body === undefined ? undefined : String(body.body),
              handle: body.handle === undefined ? undefined : String(body.handle),
              templateSuffix: cleanTemplateSuffix(body.templateSuffix),
              fields: fieldValuesFrom(body.fields),
            },
            request.context.userId,
            fieldReader(request),
          ),
        );
      },
    },
    {
      method: 'PATCH',
      path: '/pages/:id',
      bodyLimit: RICH_TEXT_REQUEST_BYTES,
      permission: 'content.manage',
      handle: async (request) => {
        const { body } = request;
        refusePageStatus(body);
        acceptOnly(body, ['version', ...PAGE_FIELDS, 'createRedirect']);
        const saved = await pages.update(
          request.params.id!,
          expectedVersion(request),
          {
            title: body.title === undefined ? undefined : String(body.title),
            body: body.body === undefined ? undefined : String(body.body),
            handle: body.handle === undefined ? undefined : String(body.handle),
            templateSuffix:
              body.templateSuffix === undefined
                ? undefined
                : cleanTemplateSuffix(body.templateSuffix),
            createRedirect: yesNo(body, 'createRedirect'),
            fields: fieldValuesFrom(body.fields),
          },
          request.context.userId,
          actorOf(request),
        );

        /**
         * What the sanitiser took out of the body, if anything.
         *
         * Carried on the response rather than raised as an error: the save
         * succeeded and the page is safe. What the merchant needs is to know
         * their embed is gone, not to have the edit refused.
         */
        return { ...(await onePage(saved)), removedFromBody: saved.removedFromBody ?? [] };
      },
    },
    {
      /** Publishing is its own permission for one page, so it is for many. */
      method: 'POST',
      path: '/pages/bulk',
      permission: 'content.manage',
      handle: async (request) => {
        const action = request.body.action as PageBulkAction;
        if (!PAGE_BULK_ACTIONS.includes(action)) {
          throw new ContentInvariantError(
            'action',
            `must be one of ${PAGE_BULK_ACTIONS.join(', ')}`,
            'blogPost.bulk.action',
          );
        }
        if (action !== 'delete' && !request.context.permissions.includes('content.publish')) {
          throw publishNotAllowed();
        }
        const { ids } = request.body;
        return pages.bulk(
          action,
          Array.isArray(ids) ? ids.map(String) : [],
          publishRight(request.context),
        );
      },
    },
    {
      method: 'DELETE',
      path: '/pages/:id',
      permission: 'content.manage',
      handle: async (request) => {
        await pages.delete(request.params.id!, publishRight(request.context));
        return { deleted: true };
      },
    },
    {
      method: 'POST',
      path: '/pages/:id/status',
      permission: 'content.publish',
      handle: async (request) => {
        const { status } = request.body;
        // Anything else used to mean hidden, so a typo took a live page down.
        if (status !== 'published' && status !== 'draft') {
          throw new ContentInvariantError(
            'status',
            'must be draft or published',
            'content.pageStatus.invalid',
          );
        }
        return onePage(
          await pages.setStatus(
            request.params.id!,
            expectedVersion(request),
            status,
            publishRight(request.context),
          ),
        );
      },
    },

    ...customFieldRoutes(services),

    // --- content types ---------------------------------------------------------
    {
      method: 'GET',
      path: '/metaobject-definitions/:id/detail',
      permission: 'content.types.read',
      handle: async (request) =>
        toDefinitionDto(await metaobjects.definitionAt(request.params.id!)),
    },
    {
      method: 'POST',
      path: '/metaobject-definitions',
      permission: 'content.types.manage',
      status: 201,
      handle: async (request) => {
        const { body } = request;
        return toDefinitionDto(
          await metaobjects.createDefinition({
            type: String(body.type ?? ''),
            name: String(body.name ?? ''),
            description: (body.description ?? null) as string | null,
            fields: entryFieldsFrom(body.fields ?? []),
            displayNameKey: (body.displayNameKey ?? null) as string | null,
            settings: settingsFrom(body.settings),
          }),
        );
      },
    },
    {
      method: 'PATCH',
      path: '/metaobject-definitions/:id',
      permission: 'content.types.manage',
      handle: async (request) => {
        const { body } = request;
        return toDefinitionDto(
          await metaobjects.updateDefinition(request.params.id!, expectedVersion(request), {
            name: body.name === undefined ? undefined : String(body.name),
            description: body.description as string | null | undefined,
            fields: body.fields === undefined ? undefined : entryFieldsFrom(body.fields),
            displayNameKey: body.displayNameKey as string | null | undefined,
            settings: settingsFrom(body.settings),
            createRedirects: yesNo(body, 'createRedirects'),
          }, entryActorOf(request)),
        );
      },
    },
    {
      /** `entries` is how many the person was told would go with it. */
      method: 'DELETE',
      path: '/metaobject-definitions/:id',
      permission: 'content.types.manage',
      handle: async (request) => {
        const seen = request.query.get('entries');
        const count = seen !== null && /^\d+$/.test(seen) ? Number(seen) : -1;
        // The entries go with it, and an app may have been given the types alone.
        if (count !== 0) assertAppMay(request, 'content.entries.manage');
        await metaobjects.deleteDefinition(request.params.id!, count, entryActorOf(request));
        return { deleted: true };
      },
    },
    {
      // The entries carry their definition, because rendering values without it
      // would mean guessing which field names each row.
      method: 'GET',
      path: '/metaobject-definitions/:id/entries',
      permission: 'content.entries.read',
      handle: async (request) => {
        const typeId = request.params.id!;
        // First, so that a type of another store is not found, whatever is asked of it.
        await metaobjects.getDefinition(typeId);
        const { query, ...narrowed } = await services.fieldLists.refine({ kind: 'entry', typeId }, parseListQuery(request.query));
        const [{ definition, entries, total }, reach] = await Promise.all([
          metaobjects.listEntries(typeId, query, narrowed),
          metaobjects.reachOfType(typeId),
        ]);
        return {
          definition: typeFor(request, definition),
          entries: entries.nodes.map((entry) => toEntryDto(definition, entry)),
          pageInfo: entries.pageInfo,
          /** How many the list was narrowed to, when that was asked. */
          ...(entries.totalCount === undefined ? {} : { matching: entries.totalCount }),
          /** Of the whole type, whatever the list was narrowed to. */
          total,
          /** `live` or `scheduled` when readers have entries of it, or will: some changes then take the right to publish. */
          reach,
        };
      },
    },

    // --- entries ---------------------------------------------------------------
    {
      method: 'GET',
      path: '/metaobjects/:id/detail',
      permission: 'content.entries.read',
      handle: async (request) => {
        const { definition, entry } = await metaobjects.getEntry(request.params.id!);
        const named = await referenceLabels(entryReferences(definition, entry.values), {
          entries: (ids) => metaobjects.labels(ids),
          file: fileLabel,
          records: (kind, ids) => services.recordLabels.named(kind, ids),
        }, fieldReader(request));
        const { settings } = definition;
        return {
          definition: typeFor(request, definition),
          entry: toEntryDto(definition, entry),
          /** Where readers see it now, or null when they do not. */
          previewUrl:
            publishesPages(settings) && metaobjects.isLive(entry) && services.storefrontUrlFor
              ? await services.storefrontUrlFor(request.storeId as string, entryPath(settings.address, entry.handle))
              : null,
          ...named,
        };
      },
    },
    {
      method: 'POST',
      path: '/metaobjects',
      bodyLimit: RICH_TEXT_REQUEST_BYTES,
      permission: 'content.entries.manage',
      status: 201,
      handle: async (request) => {
        const { body } = request;
        const entry = await metaobjects.createEntry({
          definitionId: String(body.definitionId ?? ''),
          handle: body.handle === undefined ? undefined : String(body.handle),
          values: fieldValuesFrom(body.values, 'values') ?? {},
          seo: listingFrom(body.seo),
          ...(await visibilityOf(request)),
        }, entryActorOf(request));
        return toEntryDto(await metaobjects.getDefinition(entry.definitionId), entry);
      },
    },
    {
      /** Asked before an entry is taken down, because everything here loses it. */
      method: 'GET',
      path: '/metaobjects/:id/usage',
      permission: 'content.read',
      handle: async (request) => {
        const { entry } = await metaobjects.getEntry(request.params.id!);
        return (await entryUsage(entry.id)).filter((use) => use.id !== entry.id);
      },
    },
    {
      method: 'PATCH',
      path: '/metaobjects/:id',
      bodyLimit: RICH_TEXT_REQUEST_BYTES,
      permission: 'content.entries.manage',
      handle: async (request) => {
        const { body } = request;
        const entry = await metaobjects.updateEntry(request.params.id!, expectedVersion(request), {
          values: fieldValuesFrom(body.values, 'values'),
          handle: body.handle === undefined ? undefined : String(body.handle),
          seo: listingFrom(body.seo),
          createRedirect: yesNo(body, 'createRedirect'),
          ...(await visibilityOf(request)),
        }, entryActorOf(request));
        return toEntryDto(await metaobjects.getDefinition(entry.definitionId), entry);
      },
    },
    {
      method: 'DELETE',
      path: '/metaobjects/:id',
      permission: 'content.entries.manage',
      handle: async (request) => {
        await metaobjects.deleteEntry(request.params.id!, entryActorOf(request));
        return { deleted: true };
      },
    },
    ...entryIndexRoutes(services),
    ...entryHistoryRoutes(services, toEntryDto, async (request) => (await visibilityOf(request)).templateSuffix),
    ...entryImportRoutes(services),
    ...entryPageRoutes(services),
  ]);
}

/** The type an entry is of, for a caller who may see types. An app may have been given the entries alone. */
const typeFor = (request: RouteRequest, definition: MetaobjectDefinition) =>
  mayAlso(request, 'content.types.read') ? toDefinitionDto(definition) : null;

function menuItems(value: unknown) {
  const items = listOf(value, 'items');
  return items && readMenuItems(items);
}
