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
import { translationRoutes } from '../../../core/http/translation-routes';
import type {
  BlogPostService,
  BlogService,
  MenuService,
  MetaobjectService,
  PageService,
  PolicyService,
} from '../application';
import {
  ContentInvariantError,
  isPolicyKind,
  entryDisplayName,
  type MetaobjectDefinition,
  type MetaobjectEntry,
  type Page,
} from '../domain';
import { parseListQuery } from '@deservefirst/contracts';

export interface ContentServices {
  readonly pages: PageService;
  readonly policies: PolicyService;
  readonly metaobjects: MetaobjectService;
  readonly menus: MenuService;
  readonly blogPosts: BlogPostService;
  /**
   * Blogs, as a merchant manages them (**B55-005**).
   *
   * The resource has always had a read surface and no writer, so a blog could
   * be created implicitly by writing the first post and never renamed or
   * translated afterwards.
   */
  readonly blogs: BlogService;
  /**
   * The public address of a storefront path, when the platform knows one.
   *
   * A port rather than a value the module builds, because the host a storefront
   * answers on is decided by configuration and by the store's connected domain
   * — neither of which the content module has any business knowing. Optional
   * so every existing construction of these services kept working, and so a
   * test does not need a store host to edit a page.
   */
  readonly storefrontUrlFor?: (storeId: string, path: string) => Promise<string | null>;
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
  values: entry.values,
  status: entry.status,
  displayName: entryDisplayName(definition, entry),
  version: entry.version,
});

const expectedVersion = (request: RouteRequest): number => Number(request.body.version ?? -1);

export function contentController(services: ContentServices): ModuleController {
  const { pages, metaobjects } = services;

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

        return { ...toPageDto(page), previewUrl };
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
      handle: async (request) => toPageDto(await pages.duplicate(request.params.id!)),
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
      write: (_request, id, fields) => pages.saveSeo(id, fields),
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
      write: (_request, id, locale, values) => pages.saveTranslations(id, locale, values),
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
       */
      method: 'POST',
      path: '/pages/:id/schedule',
      permission: 'content.manage',
      handle: async (request) => {
        const { body } = request;
        const raw = body.scheduledAt;
        const at = raw === null || raw === undefined || raw === '' ? null : new Date(String(raw));
        if (at !== null && Number.isNaN(at.getTime())) {
          throw new ContentInvariantError('scheduledAt', 'is not a date this platform can read');
        }
        return toPageDto(await pages.schedule(request.params.id!, expectedVersion(request), at));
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
      handle: async (request) =>
        pages.restoreRevision(
          request.params.id!,
          request.params.revisionId!,
          request.context.userId,
        ),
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
          title: body.title === undefined ? undefined : String(body.title),
          body: body.body === undefined ? undefined : String(body.body),
        });
      },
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
      write: (_request, kind, locale, values) =>
        services.policies.saveTranslations(kind, locale, values),
    }),

    // --- menus ---------------------------------------------------------------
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
      handle: async (request) => services.menus.searchTargets(request.query.get('q') ?? ''),
    },
    {
      method: 'DELETE',
      path: '/menus/:id',
      permission: 'content.manage',
      handle: async (request) => {
        await services.menus.remove(request.params.id!);
        return { id: request.params.id! };
      },
    },
    {
      method: 'GET',
      path: '/blog_posts/:id/detail',
      permission: 'content.read',
      handle: async (request) => {
        const post = await services.blogPosts.get(request.params.id!);
        return { ...post, publishedAt: post.publishedAt?.toISOString() ?? null };
      },
    },
    {
      method: 'POST',
      path: '/menus',
      permission: 'content.manage',
      status: 201,
      handle: async (request) => {
        const { body } = request;
        return services.menus.create({
          title: String(body.title ?? ''),
          handle: String(body.handle ?? ''),
          items: Array.isArray(body.items) ? (body.items as never) : [],
        });
      },
    },
    {
      method: 'PATCH',
      path: '/menus/:id',
      permission: 'content.manage',
      handle: async (request) => {
        const { body } = request;
        return services.menus.save(request.params.id!, Number(body.version ?? 0), {
          title: body.title === undefined ? undefined : String(body.title),
          handle: body.handle === undefined ? undefined : String(body.handle),
          items: Array.isArray(body.items) ? (body.items as never) : undefined,
        });
      },
    },

    // --- blog posts ----------------------------------------------------------
    /**
     * The post's search listing (**B42-003**).
     *
     * An article is the entity a merchant is most likely to write a meta
     * description for on purpose — it is the one whose title is a headline
     * rather than a name — and `blog_posts_seo` has been provisioned and read by
     * the storefront with nothing able to write it since Batch 41.
     *
     * The fallback description is the post's EXCERPT before its body, because
     * an excerpt is already a summary written by a person and a body's first
     * 160 characters are usually a first sentence with the end cut off.
     */
    ...seoRoutes({
      path: '/blog_posts/:id/seo',
      readPermission: 'content.read',
      writePermission: 'content.manage',
      load: async (_request, id) => {
        const post = await services.blogPosts.get(id);
        return {
          title: post.title,
          description: post.excerpt ?? post.body,
          url: await services.blogPosts.storefrontPath(post),
        };
      },
      read: (_request, id) => services.blogPosts.seoFor(id),
      write: (_request, id, fields) => services.blogPosts.saveSeo(id, fields),
    }),
    /** This post in the store's other languages (**B53-005**). */
    ...translationRoutes({
      path: '/blog_posts/:id/translations',
      readPermission: 'content.read',
      writePermission: 'content.manage',
      read: (_request, id, locale) => services.blogPosts.translationsFor(id, locale),
      write: (_request, id, locale, values) =>
        services.blogPosts.saveTranslations(id, locale, values),
    }),
    {
      /**
       * Renaming a blog (**B55-005**).
       *
       * The blog resource has had a read surface since it was written and no
       * writer at all, so the only blog most stores have is the "News" the
       * platform creates when the first post is saved — with no way to call it
       * anything else. The TITLE only: a handle is the blog's URL, and moving
       * it is the §37.6 decision this batch deliberately does not take.
       */
      method: 'PATCH',
      path: '/blogs/:id',
      permission: 'content.manage',
      handle: async (request) =>
        services.blogs.rename(
          request.params.id!,
          Number(request.body.version ?? -1),
          String(request.body.title ?? ''),
        ),
    },
    /**
     * This blog in the store's other languages (**B55-005**).
     *
     * The last translatable entity with no route to it. Landed WITH its screen
     * rather than alone, because B55-001 is the batch that established what
     * shipping the endpoint by itself amounts to.
     */
    ...translationRoutes({
      path: '/blogs/:id/translations',
      readPermission: 'content.read',
      writePermission: 'content.manage',
      read: (_request, id, locale) => services.blogs.translationsFor(id, locale),
      write: (_request, id, locale, values) => services.blogs.saveTranslations(id, locale, values),
    }),
    {
      method: 'POST',
      path: '/blog_posts',
      permission: 'content.manage',
      status: 201,
      handle: async (request) => {
        const { body } = request;
        return services.blogPosts.create({
          // Optional: with no blog named, the service puts it in the store's
          // default one and creates that if it does not exist yet.
          blogId: body.blogId === undefined ? undefined : String(body.blogId),
          title: String(body.title ?? ''),
          body: body.body === undefined ? undefined : String(body.body),
          handle: body.handle === undefined ? undefined : String(body.handle),
        });
      },
    },
    {
      method: 'PATCH',
      path: '/blog_posts/:id',
      permission: 'content.manage',
      handle: async (request) => {
        const { body } = request;
        return services.blogPosts.save(request.params.id!, Number(body.version ?? 0), {
          title: body.title === undefined ? undefined : String(body.title),
          body: body.body === undefined ? undefined : String(body.body),
          status: body.status as 'draft' | 'published' | undefined,
          publishedAt:
            body.publishedAt === undefined
              ? undefined
              : body.publishedAt === null
                ? null
                : new Date(String(body.publishedAt)),
        });
      },
    },

    {
      method: 'POST',
      path: '/pages',
      permission: 'content.manage',
      status: 201,
      handle: async (request) => {
        const { body } = request;
        return toPageDto(
          await pages.create(
            {
              title: String(body.title ?? ''),
              body: body.body === undefined ? undefined : String(body.body),
              handle: body.handle === undefined ? undefined : String(body.handle),
            },
            request.context.userId,
          ),
        );
      },
    },
    {
      method: 'PATCH',
      path: '/pages/:id',
      permission: 'content.manage',
      handle: async (request) => {
        const { body } = request;
        const saved = await pages.update(
          request.params.id!,
          expectedVersion(request),
          {
            title: body.title === undefined ? undefined : String(body.title),
            body: body.body === undefined ? undefined : String(body.body),
            handle: body.handle === undefined ? undefined : String(body.handle),
            templateSuffix: body.templateSuffix as string | null | undefined,
          },
          request.context.userId,
        );

        /**
         * What the sanitiser took out of the body, if anything.
         *
         * Carried on the response rather than raised as an error: the save
         * succeeded and the page is safe. What the merchant needs is to know
         * their embed is gone, not to have the edit refused.
         */
        return { ...toPageDto(saved), removedFromBody: saved.removedFromBody ?? [] };
      },
    },
    {
      method: 'POST',
      path: '/pages/:id/status',
      permission: 'content.publish',
      handle: async (request) =>
        toPageDto(
          await pages.setStatus(
            request.params.id!,
            expectedVersion(request),
            request.body.status === 'published' ? 'published' : 'draft',
          ),
        ),
    },

    // --- content types ---------------------------------------------------------
    {
      method: 'GET',
      path: '/metaobject-definitions/:id/detail',
      permission: 'content.read',
      handle: async (request) =>
        toDefinitionDto(await metaobjects.getDefinition(request.params.id!)),
    },
    {
      method: 'POST',
      path: '/metaobject-definitions',
      permission: 'content.definitions.manage',
      status: 201,
      handle: async (request) => {
        const { body } = request;
        return toDefinitionDto(
          await metaobjects.createDefinition({
            type: String(body.type ?? ''),
            name: String(body.name ?? ''),
            description: (body.description ?? null) as string | null,
            fields: (body.fields ?? []) as never,
            displayNameKey: (body.displayNameKey ?? null) as string | null,
          }),
        );
      },
    },
    {
      method: 'PATCH',
      path: '/metaobject-definitions/:id',
      permission: 'content.definitions.manage',
      handle: async (request) => {
        const { body } = request;
        return toDefinitionDto(
          await metaobjects.updateDefinition(request.params.id!, expectedVersion(request), {
            name: body.name === undefined ? undefined : String(body.name),
            description: body.description as string | null | undefined,
            fields: body.fields as never,
            displayNameKey: body.displayNameKey as string | null | undefined,
          }),
        );
      },
    },
    {
      // The entries carry their definition, because rendering values without it
      // would mean guessing which field names each row.
      method: 'GET',
      path: '/metaobject-definitions/:id/entries',
      permission: 'content.read',
      handle: async (request) => {
        const { definition, entries } = await metaobjects.listEntries(
          request.params.id!,
          parseListQuery(request.query),
        );
        return {
          definition: toDefinitionDto(definition),
          entries: entries.nodes.map((entry) => toEntryDto(definition, entry)),
        };
      },
    },

    // --- entries ---------------------------------------------------------------
    {
      method: 'GET',
      path: '/metaobjects/:id/detail',
      permission: 'content.read',
      handle: async (request) => {
        const { definition, entry } = await metaobjects.getEntry(request.params.id!);
        return { definition: toDefinitionDto(definition), entry: toEntryDto(definition, entry) };
      },
    },
    {
      method: 'POST',
      path: '/metaobjects',
      permission: 'content.manage',
      status: 201,
      handle: async (request) => {
        const { body } = request;
        const entry = await metaobjects.createEntry({
          definitionId: String(body.definitionId ?? ''),
          handle: body.handle === undefined ? undefined : String(body.handle),
          values: (body.values ?? {}) as Record<string, unknown>,
        });
        return toEntryDto(await metaobjects.getDefinition(entry.definitionId), entry);
      },
    },
    {
      method: 'PATCH',
      path: '/metaobjects/:id',
      permission: 'content.manage',
      handle: async (request) => {
        const { body } = request;
        const entry = await metaobjects.updateEntry(request.params.id!, expectedVersion(request), {
          values: body.values as Record<string, unknown> | undefined,
          status:
            body.status === 'published' ? 'published' : body.status === 'draft' ? 'draft' : undefined,
        });
        return toEntryDto(await metaobjects.getDefinition(entry.definitionId), entry);
      },
    },
  ]);
}
