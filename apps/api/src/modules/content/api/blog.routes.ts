/**
 * Content · api/blog.routes.ts
 * The blog and blog post endpoints.
 *
 * Kept apart from the pages controller because this module owns the whole
 * surface here, lists included: a post on the wire is its row plus its tags,
 * its image and its listing, which the generic reader cannot assemble.
 *
 * One permission is checked in the service rather than declared on a route. A
 * save may or may not change what readers see, and only when it does is it
 * `content.publish` — so the caller's right to do that travels with the call.
 * Layer: api.
 */

import { parseListQuery, RICH_TEXT_REQUEST_BYTES, type ListQuery } from '@deservefirst/contracts';

import {
  pagedResult,
  type RouteDefinition,
  type RouteRequest,
} from '../../../core/http/controller';
import type { ListRefinement } from '../../../core/list-engine';
import { publishRight } from '../../../core/entity-toolkit';
import { seoRoutes } from '../../../core/http/seo-routes';
import { translationRoutes } from '../../../core/http/translation-routes';
import {
  BULK_ACTIONS,
  type Actor,
  type BlogInput,
  type BlogPostInput,
  type BlogPostRecord,
  type BlogPostService,
  type BlogService,
  type BulkAction,
} from '../application';
import {
  commentPolicyFrom,
  ContentInvariantError,
  type ContentRefusal,
  publishMoment,
  type Blog,
} from '../domain';
import type { IndexScope } from '../application/content-type-ports';
import type { IndexedField } from '../domain/field-index';
import { acceptOnly, fieldReader, fieldValuesFrom } from './accept';

export interface FieldListPort {
  refine(scope: IndexScope, query: ListQuery): Promise<ListRefinement>;
  state(scope: IndexScope): Promise<{
    readonly fields: readonly IndexedField[];
    readonly ready: boolean;
    readonly done: number;
    readonly total: number;
    readonly repeated: number;
  }>;
}

export interface BlogServices {
  readonly blogPosts: BlogPostService;
  /** Lists narrowed and sorted by the store's own fields. */
  readonly fieldLists: FieldListPort;
  readonly blogs: BlogService;
  readonly storefrontUrlFor?: (storeId: string, path: string) => Promise<string | null>;
  /** A signed, short-lived link to one record as it was last saved. */
  readonly previewLinkFor?: (
    storeId: string,
    record: { readonly kind: 'page' | 'article' | 'entry'; readonly id: string; readonly path: string },
  ) => Promise<{ readonly url: string; readonly expiresAt: string } | null>;
  /** The store's own zone, which a date sent without an offset is read in. */
  readonly timeZoneFor?: (storeId: string) => Promise<string>;
}

/** A link, or a refusal that says why: a null here would be a button that does nothing. */
export async function previewLink(
  services: BlogServices,
  request: RouteRequest,
  record: { readonly kind: 'page' | 'article' | 'entry'; readonly id: string; readonly path: string },
) {
  const link = await services.previewLinkFor?.(request.storeId as string, record);
  if (!link) throw new ContentInvariantError('preview', 'this store has no storefront address yet', 'content.error.noAddress');
  return link;
}

const iso = (date: Date | null | undefined): string | null => date?.toISOString() ?? null;

const toPostDto = (post: BlogPostRecord) => ({
  id: post.id,
  title: post.title,
  handle: post.handle,
  body: post.body,
  excerpt: post.excerpt,
  blogId: post.blogId,
  authorName: post.author,
  authorUserId: post.authorUserId ?? null,
  /** The older name for `authorName`; the current list screen reads it. */
  author: post.author,
  tags: post.tags,
  image: post.image
    ? { fileId: post.image.fileId, url: post.image.url, alt: post.image.alt }
    : null,
  status: post.status,
  publishedAt: iso(post.publishedAt),
  templateSuffix: post.templateSuffix ?? null,
  ...(post.fields === undefined ? {} : { fields: post.fields }),
  seo: { title: post.seo.title, description: post.seo.description },
  ...(post.commentsCount === undefined ? {} : { commentsCount: post.commentsCount }),
  version: post.version,
  createdAt: iso(post.createdAt),
  updatedAt: iso(post.updatedAt),
});

const toBlogDto = (blog: Blog, seo: { title: string | null; description: string | null }) => ({
  id: blog.id,
  title: blog.title,
  handle: blog.handle,
  // Stored as `closed`; the word a merchant and the API use is `disabled`.
  commentPolicy: blog.commentPolicy === 'closed' ? 'disabled' : blog.commentPolicy,
  templateSuffix: blog.templateSuffix ?? null,
  seo: { title: seo.title, description: seo.description },
  version: blog.version,
  createdAt: iso(blog.createdAt),
  updatedAt: iso(blog.updatedAt),
});

export const actorOf = (request: RouteRequest): Actor => ({
  userId: request.context.userId,
  ...publishRight(request.context),
  ...fieldReader(request),
});

/** The same for an entry, which an app may be allowed to publish without the rest of the content. */
export const entryActorOf = (request: RouteRequest): Actor => {
  const actor = actorOf(request);
  return { ...actor, canPublish: actor.canPublish || request.context.permissions.includes('content.entries.publish') };
};

/** Undefined stays undefined (leave alone); null stays null (clear). */
const textOr = (value: unknown): string | null | undefined =>
  value === undefined ? undefined : value === null ? null : String(value);
const text = (value: unknown): string | undefined =>
  value === undefined || value === null ? undefined : String(value);

const POST_FIELDS = [
  'blogId', 'title', 'handle', 'body', 'excerpt', 'author', 'authorName', 'authorUserId', 'tags',
  'image', 'status', 'publishedAt', 'templateSuffix', 'seo', 'fields',
];
const BLOG_FIELDS = ['title', 'handle', 'commentPolicy', 'templateSuffix', 'seo', 'fields'];

export function listingFrom(value: unknown): BlogInput['seo'] {
  if (value === undefined) return undefined;
  if (typeof value !== 'object' || value === null) {
    throw new ContentInvariantError('seo', 'must hold a title and a description', 'content.field.unknown', { field: 'seo' });
  }
  const seo = value as Record<string, unknown>;
  // The canonical address and indexing are saved at `/seo`, which reads them.
  acceptOnly(seo, ['title', 'description'], 'seo.');
  return { title: textOr(seo.title), description: textOr(seo.description) };
}

/** No version is version -1: a save that did not say what it read is refused. */
const versionOf = (request: RouteRequest): number => {
  const version = Number(request.body.version ?? -1);
  return Number.isInteger(version) ? version : -1;
};

const invalid = (field: string, detail: string, reason: ContentRefusal) =>
  new ContentInvariantError(field, detail, reason);

/** A choice, or nothing said. `"false"` is a string, and would read as yes. */
export function yesNo(body: Record<string, unknown>, field: string): boolean | undefined {
  const value = body[field];
  if (value === undefined) return undefined;
  if (typeof value !== 'boolean') {
    throw new ContentInvariantError(field, 'must be true or false', 'content.choice.invalid');
  }
  return value;
}

export function blogRoutes(services: BlogServices): readonly RouteDefinition[] {
  const { blogPosts, blogs, fieldLists } = services;

  const postInput = async (request: RouteRequest, more: readonly string[] = []): Promise<BlogPostInput> => {
    const { body } = request;
    acceptOnly(body, [...POST_FIELDS, ...more]);
    if (body.status !== undefined && body.status !== 'draft' && body.status !== 'published') {
      throw invalid('status', 'must be draft or published', 'content.pageStatus.invalid');
    }
    if (body.tags !== undefined && !Array.isArray(body.tags)) {
      throw invalid('tags', 'must be a list', 'content.list.invalid');
    }
    const image = body.image as { fileId?: unknown; alt?: unknown } | null | undefined;
    if (image !== undefined && image !== null && typeof image !== 'object') {
      throw invalid('image', 'must be an image from the library, or null', 'blogPost.image.unknown');
    }
    // `url` is what a read answers with; the file decides it, so it may come back.
    if (image) acceptOnly(image, ['fileId', 'alt', 'url'], 'image.');

    return {
      blogId: text(body.blogId),
      title: text(body.title),
      handle: text(body.handle),
      body: text(body.body),
      excerpt: textOr(body.excerpt),
      author: textOr(body.authorName === undefined ? body.author : body.authorName),
      authorUserId: textOr(body.authorUserId),
      tags: body.tags as readonly unknown[] | undefined,
      image: image ? { fileId: String(image.fileId ?? ''), alt: textOr(image.alt) } : image,
      status: body.status as BlogPostInput['status'],
      publishedAt:
        body.publishedAt === undefined
          ? undefined
          : publishMoment(
              body.publishedAt,
              (await services.timeZoneFor?.(request.storeId as string)) ?? 'UTC',
            ),
      templateSuffix: textOr(body.templateSuffix),
      seo: listingFrom(body.seo),
      fields: fieldValuesFrom(body.fields),
      createRedirect: yesNo(body, 'createRedirect'),
    };
  };

  const blogInput = (request: RouteRequest, more: readonly string[] = []): BlogInput => {
    acceptOnly(request.body, [...BLOG_FIELDS, ...more]);
    return {
      title: text(request.body.title),
      handle: text(request.body.handle),
      commentPolicy:
        request.body.commentPolicy === undefined
          ? undefined
          : commentPolicyFrom(request.body.commentPolicy),
      templateSuffix: textOr(request.body.templateSuffix),
      seo: listingFrom(request.body.seo),
      fields: fieldValuesFrom(request.body.fields),
      createRedirect: yesNo(request.body, 'createRedirect'),
      createPostRedirects: yesNo(request.body, 'createPostRedirects'),
    };
  };

  const blogDto = async (blog: Blog) => toBlogDto(blog, await blogs.seoFor(blog.id));
  const oneBlog = async (blog: Blog) => ({ ...(await blogDto(blog)), fields: await blogs.fieldsOf(blog.id) });

  /** A post's screen also needs somewhere to look at it, when there is one. */
  const postDetail = async (request: RouteRequest) => {
    const post = await blogPosts.record(request.params.id!);
    const previewUrl =
      blogPosts.isLive(post) && services.storefrontUrlFor
        ? await services.storefrontUrlFor(
            request.storeId as string,
            await blogPosts.storefrontPath(post),
          )
        : null;
    return { ...toPostDto(post), previewUrl };
  };

  return [
    // --- posts: reading ------------------------------------------------------
    {
      /**
       * Filters: `blogId`, `author`, `tag`, `status`, and `visibility` as
       * visible, hidden or scheduled. Bare words search the title and body.
       */
      method: 'GET',
      path: '/blog_posts',
      permission: 'content.read',
      handle: async (request) => {
        const { query, ...narrowed } = await fieldLists.refine({ kind: 'article' }, parseListQuery(request.query));
        const page = await blogPosts.listRecords(query, narrowed);
        return pagedResult({ ...page, nodes: page.nodes.map(toPostDto) });
      },
    },
    {
      method: 'GET',
      path: '/blog_posts/facets',
      permission: 'content.read',
      handle: async () => ({
        status: ['draft', 'published'],
        visibility: ['visible', 'hidden', 'scheduled'],
        author: (await blogPosts.authors()).map((author) => author.authorName),
        tag: await blogPosts.tagsInUse(),
      }),
    },
    {
      method: 'GET',
      path: '/blog_posts/authors',
      permission: 'content.read',
      handle: async () => blogPosts.authors(),
    },
    {
      method: 'GET',
      path: '/blog_posts/tags',
      permission: 'content.read',
      handle: async (request) =>
        blogPosts.tagsInUse({
          blogId: request.query.get('blogId') ?? undefined,
          search: request.query.get('query') ?? undefined,
          mostUsed: request.query.get('order') === 'posts',
        }),
    },
    {
      method: 'GET',
      path: '/blog_posts/:id',
      permission: 'content.read',
      handle: postDetail,
    },
    {
      method: 'GET',
      path: '/blog_posts/:id/detail',
      permission: 'content.read',
      handle: postDetail,
    },

    // --- posts: writing ------------------------------------------------------
    {
      method: 'POST',
      path: '/blog_posts',
      bodyLimit: RICH_TEXT_REQUEST_BYTES,
      permission: 'content.manage',
      status: 201,
      handle: async (request) => {
        const input = await postInput(request);
        return toPostDto(
          await blogPosts.create({ ...input, title: input.title ?? '' }, actorOf(request)),
        );
      },
    },
    {
      method: 'POST',
      path: '/blog_posts/bulk',
      permission: 'content.manage',
      handle: async (request) => {
        const { action, ids, tags } = request.body;
        if (!BULK_ACTIONS.includes(action as BulkAction)) {
          throw new ContentInvariantError(
            'action',
            `must be one of ${BULK_ACTIONS.join(', ')}`,
            'blogPost.bulk.action',
          );
        }
        return blogPosts.bulk(
          action as BulkAction,
          Array.isArray(ids) ? ids.map(String) : [],
          Array.isArray(tags) ? tags : [],
          actorOf(request),
        );
      },
    },
    {
      method: 'PATCH',
      path: '/blog_posts/:id',
      bodyLimit: RICH_TEXT_REQUEST_BYTES,
      permission: 'content.manage',
      handle: async (request) => {
        const saved = await blogPosts.save(
          request.params.id!,
          versionOf(request),
          await postInput(request, ['version', 'createRedirect']),
          actorOf(request),
        );
        return { ...toPostDto(saved), removedFromBody: saved.removedFromBody };
      },
    },
    {
      method: 'DELETE',
      path: '/blog_posts/:id',
      permission: 'content.manage',
      handle: async (request) => {
        await blogPosts.delete(request.params.id!, actorOf(request));
        return { deleted: true };
      },
    },
    {
      method: 'POST',
      path: '/blog_posts/:id/duplicate',
      permission: 'content.manage',
      status: 201,
      handle: async (request) =>
        toPostDto(
          await blogPosts.duplicate(
            request.params.id!,
            text(request.body.title),
            actorOf(request),
          ),
        ),
    },
    {
      /** Reading is enough: it shows what the reader can already read here. */
      method: 'POST',
      path: '/blog_posts/:id/preview-link',
      permission: 'content.read',
      handle: async (request) => {
        const post = await blogPosts.get(request.params.id!);
        const path = await blogPosts.storefrontPath(post);
        return previewLink(services, request, { kind: 'article', id: post.id, path });
      },
    },
    {
      method: 'GET',
      path: '/blog_posts/:id/revisions',
      permission: 'content.read',
      handle: async (request) => blogPosts.revisionsFor(request.params.id!),
    },
    {
      method: 'POST',
      path: '/blog_posts/:id/revisions/:revisionId/restore',
      permission: 'content.manage',
      handle: async (request) => {
        const restored = await blogPosts.restoreRevision(
          request.params.id!,
          request.params.revisionId!,
          actorOf(request),
        );
        return { ...toPostDto(restored), fieldsKept: restored.fieldsKept };
      },
    },
    /**
     * The whole search listing (**B42-003**). The fallback description is the
     * EXCERPT before the body: it is already a summary somebody wrote.
     */
    ...seoRoutes({
      path: '/blog_posts/:id/seo',
      readPermission: 'content.read',
      writePermission: 'content.manage',
      load: async (_request, id) => {
        const post = await blogPosts.get(id);
        return {
          title: post.title,
          description: post.excerpt ?? post.body,
          url: await blogPosts.storefrontPath(post),
        };
      },
      read: (_request, id) => blogPosts.seoFor(id),
      write: (request, id, fields) => blogPosts.saveSeo(id, fields, actorOf(request)),
    }),
    /** This post in the store's other languages (**B53-005**). */
    ...translationRoutes({
      path: '/blog_posts/:id/translations',
      readPermission: 'content.read',
      writePermission: 'content.manage',
      read: (_request, id, locale) => blogPosts.translationsFor(id, locale),
      write: (request, id, locale, values, revisions) =>
        blogPosts.saveTranslations(id, locale, values, actorOf(request), revisions),
    }),

    // --- blogs ---------------------------------------------------------------
    {
      method: 'GET',
      path: '/blogs',
      permission: 'content.read',
      handle: async (request) => {
        const page = await blogs.list({ ...parseListQuery(request.query), columns: [] });
        return pagedResult({ ...page, nodes: await Promise.all(page.nodes.map(blogDto)) });
      },
    },
    {
      method: 'GET',
      path: '/blogs/facets',
      permission: 'content.read',
      handle: async () => ({ commentPolicy: ['disabled', 'moderated', 'open'] }),
    },
    {
      method: 'GET',
      path: '/blogs/:id',
      permission: 'content.read',
      handle: async (request) => {
        const blog = await blogs.get(request.params.id!);
        /** Where readers see it, or null on an install that cannot say. A blog has no draft. */
        const previewUrl = services.storefrontUrlFor
          ? await services.storefrontUrlFor(request.storeId as string, `/blogs/${blog.handle}`)
          : null;
        return { ...(await oneBlog(blog)), previewUrl };
      },
    },
    {
      method: 'POST',
      path: '/blogs',
      permission: 'content.manage',
      status: 201,
      handle: async (request) => {
        const input = blogInput(request);
        return oneBlog(await blogs.create({ ...input, title: input.title ?? '' }, actorOf(request)));
      },
    },
    {
      method: 'PATCH',
      path: '/blogs/:id',
      permission: 'content.manage',
      handle: async (request) => {
        return oneBlog(
          await blogs.update(
            request.params.id!,
            versionOf(request),
            blogInput(request, ['version', 'createRedirect', 'createPostRedirects']),
            actorOf(request),
          ),
        );
      },
    },
    {
      /**
       * A blog with posts is refused with their count. `?moveTo={blogId}` files
       * them under another blog first.
       */
      method: 'DELETE',
      path: '/blogs/:id',
      permission: 'content.manage',
      handle: async (request) => {
        await blogs.delete(
          request.params.id!,
          { moveTo: request.query.get('moveTo')?.trim() || undefined },
          publishRight(request.context),
        );
        return { deleted: true };
      },
    },
    ...seoRoutes({
      path: '/blogs/:id/seo',
      readPermission: 'content.read',
      writePermission: 'content.manage',
      load: async (_request, id) => {
        const blog = await blogs.get(id);
        return { title: blog.title, description: '', url: `/blogs/${blog.handle}` };
      },
      read: (_request, id) => blogs.seoFor(id),
      write: (request, id, fields) =>
        blogs.saveSeo(id, fields, publishRight(request.context)),
    }),
    /** This blog in the store's other languages (**B55-005**). */
    ...translationRoutes({
      path: '/blogs/:id/translations',
      readPermission: 'content.read',
      writePermission: 'content.manage',
      read: (_request, id, locale) => blogs.translationsFor(id, locale),
      write: (request, id, locale, values, revisions) =>
        blogs.saveTranslations(id, locale, values, publishRight(request.context), revisions),
    }),
  ];
}
