/**
 * Content · application/blog-post-service.ts
 * Everything a merchant does to a blog post.
 *
 * A post is one record to the person writing it and four tables underneath:
 * the row, its tags, its search listing and its saved versions. This service is
 * where they are one thing. The row is always written first, because its
 * version predicate is the lock — a save that lost the race must not have
 * changed the tags on its way to being refused.
 *
 * Every change that a reader could see is announced, with the address before
 * and after, so the storefront clears its cached pages and a moved post can
 * leave a redirect without this module knowing either of them exists.
 * Layer: application.
 */

import type { ListRefinement } from '../../../core/list-engine';
import { cleanTranslatedBody, cleanTranslatedHandle } from './body';
import { eachOf, type BulkResult } from './bulk';
import { NO_INDEX, type FieldIndex } from './content-type-ports';
import { rememberHandle, type EarlierHandlesPort } from './earlier-handles';
import { randomUUID } from 'node:crypto';

import {
  containsEmail,
  publicName,
  freeHandle,
  handleFrom,
  sanitiseRichText,
  type Connection,
  type ContentToShow,
  type ListQuery,
} from '@deservefirst/contracts';

import {
  assertMayChangeLive,
  assertSeoValid,
  EMPTY_SEO,
  markTranslationsOutdated,
  readSeo,
  readTranslations,
  writeNamed,
  type WantedHandle,
  writeSeo,
  writeTranslations,
  type EntityTranslations,
  mayPublish,
  type PublishRight,
  type Reach,
  type TranslationRevisions,
  type SeoFields,
  type SeoPort,
  type StoreLocalesPort,
  type ToolkitPorts,
  type TranslationPort,
  type TranslationSubject,
} from '../../../core/entity-toolkit';
import { blogPostResource } from '../contracts';
import {
  assertBlogValid,
  assertHasContentToShow,
  assertPostValid,
  cleanTags,
  cleanTemplateSuffix,
  ContentInvariantError,
  isVisible,
  tagKey,
  type Blog,
  type BlogPost,
  type PostImage,
} from '../domain';
import { CONTENT_EVENTS, type BlogPostUpdatedPayload } from '../events';
import { ContentNotFoundError, PageRevisionNotFoundError } from './index';
import {
  fieldsMove,
  withFieldValues,
  type FieldSnapshot,
  type FieldValues,
  type RecordFields,
  type WithFields,
} from './custom-field-values';
import { defined, mergeListing, type Store } from './menu-blog-service';

/** One saved version of a post's wording. */
export interface BlogPostRevision {
  readonly id: string;
  readonly postId: string;
  readonly postVersion: number;
  readonly title: string;
  readonly body: string;
  readonly excerpt: string | null;
  readonly customFields: FieldSnapshot | null;
  readonly authorName: string | null;
  readonly reason: 'saved' | 'restored';
  readonly restoredFromVersion: number | null;
  readonly createdAt: string;
}

export interface BlogPostRevisionPort {
  append(revision: Omit<BlogPostRevision, 'id' | 'createdAt'>): Promise<void>;
  list(postId: string, limit?: number): Promise<readonly BlogPostRevision[]>;
  find(postId: string, revisionId: string): Promise<BlogPostRevision | null>;
}

/** The tags satellite the entity toolkit provisions for every tagged entity. */
export interface PostTagPort {
  forOwners(postIds: readonly string[]): Promise<ReadonlyMap<string, readonly string[]>>;
  replace(postId: string, tags: readonly string[]): Promise<void>;
  /** Every tag in use on this store's posts, for a picker. */
  /** By name, or the tags on the most posts first. */
  all(options: { blogId?: string; search?: string; mostUsed?: boolean }): Promise<readonly string[]>;
}

/** A byline a merchant may choose: a person on staff, or a name already used. */
export interface PostAuthor {
  readonly authorName: string;
  readonly authorUserId: string | null;
}

/** People who work on this store. Injected: accounts are the auth module's. */
export interface StaffPort {
  /** Null when they do not work here; an empty string when they have no name yet. */
  nameOf(userId: string): Promise<string | null>;
  list(): Promise<readonly PostAuthor[]>;
}

/** An image in this store's library, or null if there is not one by that id. */
export type LibraryImagePort = (
  fileId: string,
) => Promise<{ url: string; alt: string; width: number | null; height: number | null } | null>;

/** How many comments readers can see, for every post of one blog at once. */
export interface CommentCountPort {
  publishedCounts(blogId: string): Promise<ReadonlyMap<string, number>>;
}

/** What the post store answers beyond the four verbs every store has. */
export interface PostStore extends Store<BlogPost> {
  softDelete?(id: string): Promise<void>;
  authorsInUse?(): Promise<readonly PostAuthor[]>;
  countIn?(blogId: string): Promise<number>;
  idsIn?(blogId: string): Promise<readonly string[]>;
  /** Marks posts whose date has passed, and answers with the ones it marked. */
  claimNewlyVisible?(now: Date): Promise<readonly BlogPost[]>;
}

/**
 * Everything beyond the row. Optional so a test about one rule does not have to
 * stand up six stores — and a capability that is missing REFUSES a write that
 * needs it rather than reporting a save that did not happen.
 */
export interface BlogPostExtras {
  readonly tags?: PostTagPort;
  readonly revisions?: BlogPostRevisionPort;
  readonly staff?: StaffPort;
  readonly imageOf?: LibraryImagePort;
  readonly comments?: CommentCountPort;
  readonly fields?: RecordFields;
  readonly index?: FieldIndex;
  readonly toolkit?: Pick<ToolkitPorts, 'emit' | 'recordTimeline'>;
  readonly now?: () => Date;
  readonly earlier?: EarlierHandlesPort;
}

/** A post with the parts that live beside its row. */
export interface BlogPostRecord extends BlogPost {
  readonly tags: readonly string[];
  readonly seo: SeoFields;
  /** Absent, rather than 0, where this store has nothing that counts comments. */
  readonly commentsCount?: number;
  /** The store's own fields. On one post read by itself, not on a list. */
  readonly fields?: FieldValues;
}

/** What a create or a save may carry. Absent means "leave it alone". */
export interface BlogPostInput {
  readonly blogId?: string;
  readonly title?: string;
  readonly handle?: string;
  readonly body?: string;
  readonly excerpt?: string | null;
  readonly author?: string | null;
  readonly authorUserId?: string | null;
  readonly tags?: readonly unknown[];
  readonly image?: { readonly fileId: string; readonly alt?: string | null } | null;
  readonly status?: BlogPost['status'];
  readonly publishedAt?: Date | null;
  readonly templateSuffix?: string | null;
  readonly seo?: { readonly title?: string | null; readonly description?: string | null };
  /** Only the fields that changed, by `namespace.key`. Null clears one. */
  readonly fields?: FieldValues;
  /** `false` leaves no redirect behind a moved address. Absent leaves one. */
  readonly createRedirect?: boolean;
}

/** Who is asking, and whether they may change what readers see. Both always said. */
export interface Actor extends PublishRight {
  readonly userId: string | null;
  /** Whether they may look in the file library. Absent means yes. */
  readonly canSeeFiles?: boolean;
  /** Whether they may see pages, posts and blogs. Only an app may not. */
  readonly canSeeContent?: boolean;
}

/**
 * Somebody else saved first.
 *
 * Named, and carrying both versions, so an editor can offer "reload" or
 * "compare" instead of a banner that says something went wrong.
 */
export class BlogPostConflictError extends Error {
  readonly status = 409;
  readonly code = 'conflict';
  readonly reason = 'blogPost.conflict';
  readonly pointer = 'version';
  readonly params: Readonly<Record<string, string | number>>;
  constructor(id: string, expected: number, current: number) {
    super(`Post ${id} was changed by someone else since version ${expected}; it is now ${current}.`);
    this.name = 'BlogPostConflictError';
    this.params = { expected, current };
  }
}

export const BULK_ACTIONS = ['publish', 'unpublish', 'delete', 'add_tags', 'remove_tags'] as const;
export type BulkAction = (typeof BULK_ACTIONS)[number];

/**
 * The fields a BlogPost may be translated in (**B53-005**), from the resource.
 *
 * **`handle` is offered again from Batch 62** (**B61-004**). It was withheld
 * from Batch 57 to Batch 61 because a merchant could otherwise type an address
 * the storefront never served. It comes back only now that a translated
 * article address has all four parts §37.6 asks for AND the dual-handle
 * question is answered: an article lives at `/blogs/{blog}/{post}`, and only
 * the POST segment translates. The blog segment stays on the blog's source
 * handle in every language, because a blog offers only `title` for
 * translation — see `BLOG_TRANSLATABLE_FIELDS` — so a translated blog handle
 * cannot exist to move to. Blogs and policies still withhold `handle`.
 */
export const BLOG_POST_TRANSLATABLE_FIELDS: readonly string[] = blogPostResource.fields
  .filter((field) => field.translatable)
  .map((field) => field.name);

export class BlogPostService {
  constructor(
    private readonly posts: PostStore,
    private readonly blogs: Store<Blog>,
    /** `blog_posts_seo`: this post's search listing (**B42-003**). */
    private readonly seo?: SeoPort,
    /** This post's other languages, and the store's list (**B53-005**). */
    private readonly translations?: TranslationPort,
    private readonly storeLocales?: StoreLocalesPort,
    /**
     * Where a moved TRANSLATED address is recorded (**B61-004**). A moved
     * SOURCE address is announced instead; see `content.blog_post.updated`.
     */
    private readonly recordRedirect?: (from: string, to: string) => Promise<void>,
    private readonly extras: BlogPostExtras = {},
  ) {}

  /**
   * This post in one of the store's other languages (**B53-005**).
   *
   * An article is the entity a merchant is most likely to want translated —
   * it is the only one that is ALL copy — and `blog_posts_translations` has
   * been provisioned since the entity declared its translatable fields with
   * nothing able to write a row.
   */
  async translationsFor(id: string, locale?: string | null): Promise<EntityTranslations> {
    const post = await this.get(id);
    return readTranslations(this.translationSubject(post), id, locale);
  }

  /**
   * Saves this post's text in one language (**B53-005**, **B61-004**).
   *
   * A translated handle is an ADDRESS, so moving it leaves a redirect — the
   * rule products, collections and pages already follow. The old address is
   * built from the SAME blog segment as the new one, because the blog segment
   * does not translate: `/fr-ca/blogs/news/ancien` → `/fr-ca/blogs/news/nouveau`.
   *
   * Only when a handle that already existed MOVES. A first translation creates
   * an address rather than moving one, and clearing one records nothing
   * either: the source handle keeps resolving under the prefix by the router's
   * own rule.
   *
   * A post whose blog has been deleted records nothing at all — there is no
   * address to keep alive when the container is gone, and `storefrontPath`
   * already treats that case as an orphan rather than a URL.
   */
  async saveTranslations(
    id: string,
    locale: string,
    values: Readonly<Record<string, string>>,
    actor: Actor,
    revisions?: TranslationRevisions,
  ): Promise<EntityTranslations> {
    const post = await this.get(id);
    assertMayChangeLive(actor, this.reach(post));

    const before = this.translations ? await this.translations.forOwner(id, locale) : {};

    const saved = await writeTranslations(this.translationSubject(post), id, locale, {
      ...values,
      ...cleanTranslatedBody(values),
      ...cleanTranslatedHandle(values),
      ...(values.excerpt === undefined ? {} : { excerpt: cleanExcerpt(values.excerpt) ?? '' }),
    }, revisions);
    await this.emit(CONTENT_EVENTS.blogPostUpdated, updated(post, post, this.isLive(post)));

    const was = before.handle?.value?.trim() ?? '';
    const now = saved.entries.find((entry) => entry.field === 'handle')?.value.trim() ?? '';
    // A redirect is public, whoever's draft it is for.
    if (this.recordRedirect && mayPublish(actor) && was !== '' && now !== '' && was !== now) {
      const blog = await this.blogs.findById(post.blogId);
      if (blog) {
        const prefix = locale.trim().toLowerCase();
        await this.recordRedirect(
          `/${prefix}/blogs/${blog.handle}/${was}`,
          `/${prefix}/blogs/${blog.handle}/${now}`,
        );
      }
    }

    return saved;
  }

  private translationSubject(post: BlogPost): TranslationSubject {
    return {
      port: this.translations,
      storeLocales: this.storeLocales,
      fields: BLOG_POST_TRANSLATABLE_FIELDS,
      source: (field) => {
        const value = (post as unknown as Record<string, unknown>)[field];
        return typeof value === 'string' ? value : '';
      },
      entity: 'blog posts',
    };
  }

  /**
   * Where this post lives on the storefront: `/blogs/{blog}/{post}`.
   *
   * Here rather than in the controller because a post's path needs its BLOG's
   * handle, and the blog store is this service's. A controller assembling it
   * would either need the blog repository — which is reaching past the service
   * for data it owns — or would guess a prefix, and a preview showing a URL the
   * storefront does not serve is worse than showing none.
   *
   * A post whose blog has been deleted falls back to the blog segment alone
   * rather than throwing: the preview is advisory, and a merchant editing the
   * description of an orphaned post should still see their words.
   */
  async storefrontPath(post: BlogPost): Promise<string> {
    const blog = await this.blogs.findById(post.blogId);
    return blog ? `/blogs/${blog.handle}/${post.handle}` : `/blogs/${post.handle}`;
  }

  /** The search listing a merchant typed for this post; empty when never set. */
  async seoFor(id: string): Promise<SeoFields> {
    await this.get(id);
    return readSeo(this.seo, id);
  }

  /**
   * Saves the search listing.
   *
   * Separate from `save` because the editor's SEO panel saves on its own: a
   * merchant tuning a snippet is not editing the body, and posting both would
   * make an autosave of the body overwrite a description they are still
   * working on.
   */
  async saveSeo(id: string, fields: SeoFields, actor: Actor): Promise<SeoFields> {
    const post = await this.get(id);
    assertMayChangeLive(actor, this.reach(post));
    const saved = await writeSeo(this.seo, id, fields, 'blog posts');
    // The listing is printed in the page's head, so a cached page is now wrong.
    await this.emit(CONTENT_EVENTS.blogPostUpdated, updated(post, post, this.isLive(post)));
    return saved;
  }

  /**
   * The blog a post goes in when nobody said.
   *
   * The captured admin has no blogs screen — a merchant writes posts, and the
   * blog is scaffolding. A new store is given "News" so its menu can link to
   * it; a store from before that gets one with its first post, instead of
   * needing a backfill.
   */
  async defaultBlog(): Promise<Blog> {
    // A complete ListQuery, not a partial cast: the list engine iterates
    // `filters` and `columns`, so a convincing-looking `{ first: 1 }` fails at
    // runtime rather than at the type boundary.
    const existing = await this.blogs.list({
      savedViewId: null,
      text: '',
      filters: [],
      // The first blog the store had, so adding another does not quietly move
      // where new posts go.
      sort: { field: 'createdAt', direction: 'asc' },
      columns: [],
      cursor: null,
      before: null,
      limit: 1,
      selectedId: null,
      dialog: null,
    });
    const first = existing.nodes[0];
    if (first) return first;

    const blog: Blog = {
      id: randomUUID(),
      title: 'News',
      handle: 'news',
      // Comments stay off until a merchant turns them on.
      commentPolicy: 'closed',
      version: 1,
    };
    assertBlogValid(blog);
    const created = await this.blogs.insert(blog);
    await this.emit(CONTENT_EVENTS.blogCreated, { blogId: created.id, handle: created.handle });
    return created;
  }

  // --- reading ---------------------------------------------------------------

  list(query: ListQuery): Promise<Connection<BlogPost>> {
    return this.posts.list(query);
  }

  /** A page of posts with their tags and listings, in one read of each. */
  async listRecords(query: ListQuery, narrowed?: Omit<ListRefinement, 'query'>): Promise<Connection<BlogPostRecord>> {
    const page = await this.posts.list(query, narrowed?.conditions, narrowed);
    return { ...page, nodes: await this.complete(page.nodes) };
  }

  async get(id: string): Promise<BlogPost> {
    const post = await this.posts.findById(id);
    if (!post) throw new ContentNotFoundError('BlogPost', id);
    return post;
  }

  async record(id: string): Promise<BlogPostRecord> {
    const [record] = await this.complete([await this.get(id)]);
    return this.extras.fields ? { ...record!, fields: await this.extras.fields.read(id) } : record!;
  }

  private async complete(posts: readonly BlogPost[]): Promise<readonly BlogPostRecord[]> {
    if (posts.length === 0) return [];
    const ids = posts.map((post) => post.id);
    const tags = await this.extras.tags?.forOwners(ids);
    const many = this.seo as (SeoPort & {
      forOwners?(ids: readonly string[]): Promise<ReadonlyMap<string, SeoFields>>;
    }) | undefined;
    const listings = await many?.forOwners?.(ids);
    const counts = new Map<string, number>();
    if (this.extras.comments) {
      for (const blogId of new Set(posts.map((post) => post.blogId))) {
        for (const [id, total] of await this.extras.comments.publishedCounts(blogId)) {
          counts.set(id, total);
        }
      }
    }

    return Promise.all(
      posts.map(async (post) => ({
        ...post,
        tags: tags?.get(post.id) ?? [],
        ...(this.extras.comments ? { commentsCount: counts.get(post.id) ?? 0 } : {}),
        seo: listings ? (listings.get(post.id) ?? EMPTY_SEO) : await readSeo(this.seo, post.id),
      })),
    );
  }

  /** Whether readers can see this post now. */
  isLive(post: BlogPost): boolean {
    return isVisible(post, this.now());
  }

  /** Whether readers have it, or will without anybody deciding again. */
  private reach(post: BlogPost): Reach {
    if (this.isLive(post)) return 'live';
    return post.status === 'published' ? 'scheduled' : 'draft';
  }

  /** Staff first, then every other byline this store has already used. */
  async authors(): Promise<readonly PostAuthor[]> {
    const staff = (await this.extras.staff?.list()) ?? [];
    const used = (await this.posts.authorsInUse?.()) ?? [];
    const seen = new Set(staff.map((author) => tagKey(author.authorName)));
    return [
      ...staff,
      ...used.filter((author) => {
        const key = tagKey(author.authorName);
        if (publicName(author.authorName) === null || seen.has(key)) return false;
        seen.add(key);
        return true;
      }),
    ];
  }

  async tagsInUse(options: { blogId?: string; search?: string; mostUsed?: boolean } = {}): Promise<readonly string[]> {
    return this.extras.tags ? this.extras.tags.all(options) : [];
  }

  // --- writing ---------------------------------------------------------------

  async create(
    input: BlogPostInput & { title: string },
    actor: Actor,
    /** A post whose field values this one starts with, as they are. */
    copyFieldsFrom: string | null = null,
  ): Promise<BlogPostRecord> {
    const blogId = input.blogId?.trim() || (await this.defaultBlog()).id;
    if (input.blogId?.trim()) await this.requireBlog(blogId);

    /**
     * Two posts named the same thing is normal, not a merchant error.
     *
     * `blog_posts` is unique on `(store_id, handle)`. Suffix rather than fail,
     * as pages do: a second "Live probe CMS" is a second post, not a fight over
     * an address the merchant has to invent.
     */
    const wanted = await this.wantedHandle(input.handle?.trim() || input.title);
    const handle = freeHandle(wanted.base, wanted.taken);

    // Everything that can be refused is, before anything is written.
    const tags = input.tags === undefined ? [] : cleanTags(input.tags);
    if (tags.length > 0) this.requireTags();
    const byline = await this.byline(input, actor);

    const draft: BlogPost = {
      id: randomUUID(),
      blogId,
      title: input.title.trim(),
      handle,
      // Sanitised on the way in: a theme renders both of these unescaped.
      body: sanitiseRichText(input.body ?? '', 'staffContent').html,
      excerpt: cleanExcerpt(input.excerpt),
      author: byline.author,
      authorUserId: byline.authorUserId,
      image: input.image ? await this.libraryImage(input.image) : null,
      templateSuffix: cleanTemplateSuffix(input.templateSuffix),
      // A draft unless the caller asked otherwise. Nothing goes live by default.
      status: 'draft',
      publishedAt: null,
      version: 1,
    };
    const post = this.withVisibility(draft, input, null);
    const listing = input.seo ? await this.listing(null, input.seo) : null;
    const fields = await this.extras.fields?.prepare(null, input.fields, actor);
    this.assertMayPublish(draft, post, actor);
    assertPostValid(post);
    assertHasContentToShow(this.shown(post), null);

    const saved = await writeNamed(wanted, (address) =>
      this.index.saving({ kind: 'article' }, post.id, async () => {
        const inserted = await this.posts.insert({ ...post, handle: address });
        if (tags.length > 0) await this.extras.tags!.replace(post.id, tags);
        if (listing) await writeSeo(this.seo, post.id, listing, 'blog posts');
        if (fields) await this.extras.fields!.write(post.id, fields);
        if (copyFieldsFrom) await this.extras.fields?.copy(copyFieldsFrom, post.id);
        return inserted;
      }),
    );
    await this.snapshot(saved, 'saved', null, actor);
    await this.note(saved.id, `post "${saved.title}" created`);
    await this.emit(CONTENT_EVENTS.blogPostCreated, identity(saved));
    if (this.isLive(saved)) await this.emit(CONTENT_EVENTS.blogPostPublished, identity(saved));

    return this.record(saved.id);
  }

  async save(
    id: string,
    version: number,
    patch: BlogPostInput,
    actor: Actor,
  ): Promise<BlogPostRecord & { removedFromBody: readonly string[] }> {
    const current = await this.get(id);
    assertMayChangeLive(actor, this.reach(current));
    if (current.version !== version) throw new BlogPostConflictError(id, version, current.version);

    const tags = patch.tags === undefined ? null : cleanTags(patch.tags);
    if (tags) this.requireTags();
    if (patch.blogId !== undefined && patch.blogId !== current.blogId) {
      await this.requireBlog(patch.blogId);
    }

    let handle = current.handle;
    // An address that is not touched is never spelled again.
    const moved = patch.handle?.trim() && patch.handle.trim() !== current.handle ? await this.wantedHandle(patch.handle) : null;
    const wanted = moved && moved.base !== current.handle ? moved : null;
    if (wanted) handle = freeHandle(wanted.base, wanted.taken);

    const cleaned = patch.body === undefined ? null : sanitiseRichText(patch.body, 'staffContent');
    const byline =
      patch.author === undefined && patch.authorUserId === undefined
        ? {}
        : await this.byline(patch, { userId: null });

    const edited: BlogPost = {
      ...current,
      ...defined({
        blogId: patch.blogId,
        title: patch.title?.trim(),
        body: cleaned?.html,
        excerpt: patch.excerpt === undefined ? undefined : cleanExcerpt(patch.excerpt),
        templateSuffix:
          patch.templateSuffix === undefined
            ? undefined
            : cleanTemplateSuffix(patch.templateSuffix),
        image:
          patch.image === undefined
            ? undefined
            : patch.image === null
              ? null
              : await this.libraryImage(patch.image, current.image ?? null),
      }),
      ...byline,
      handle,
      // The NEXT version: the repository writes this and matches the expected.
      version: version + 1,
    };
    const next = this.withVisibility(edited, patch, current);
    const listing = patch.seo ? await this.listing(id, patch.seo) : null;
    const fields = await this.extras.fields?.prepare(id, patch.fields, actor);
    this.assertMayPublish(current, next, actor);
    assertPostValid(next);
    assertHasContentToShow(this.shown(next), this.shown(current));

    const write = (address: string) =>
      this.index.saving({ kind: 'article' }, id, async () => {
        const updated = await this.write({ ...next, handle: address }, version);
        if (tags) await this.extras.tags!.replace(id, tags);
        if (listing) await writeSeo(this.seo, id, listing, 'blog posts');
        if (fields) await this.extras.fields!.write(id, fields);
        return updated;
      });
    // Tried again from outside: a refused insert ends the transaction it was in.
    const saved = await (wanted ? writeNamed(wanted, write) : write(next.handle));
    await this.afterSave(current, saved, 'saved', null, actor, {
      createRedirect: patch.createRedirect !== false,
      fieldsMoved: fields !== undefined && fieldsMove(fields),
    });

    return { ...(await this.record(id)), removedFromBody: cleaned?.removed ?? [] };
  }

  /** From a title or a typed address, so a merchant need not invent one. */
  private async wantedHandle(text: string): Promise<WantedHandle> {
    const base = handleFrom(text) || 'post';
    return { base, taken: await this.posts.takenHandles(base) };
  }

  /**
   * A copy, always as a draft.
   *
   * The byline, image, tags and listing come too. The date does not: a copy of
   * a post from March was not written in March.
   */
  async duplicate(id: string, title: string | undefined, actor: Actor): Promise<BlogPostRecord> {
    const original = await this.record(id);
    const copy = await this.create(
      {
        blogId: original.blogId,
        title: title?.trim() || `${original.title} copy`,
        body: original.body,
        excerpt: original.excerpt,
        author: original.author,
        tags: original.tags,
        templateSuffix: original.templateSuffix,
      },
      actor,
      original.id,
    );

    // The image and account are carried as stored rather than looked up again,
    // so a copy does not fail because somebody has since left.
    if (original.image || original.authorUserId) {
      await this.write(
        {
          ...copy,
          image: original.image,
          authorUserId: original.authorUserId,
          version: copy.version + 1,
        },
        copy.version,
      );
    }
    if (this.seo && JSON.stringify(original.seo) !== JSON.stringify(EMPTY_SEO)) {
      await writeSeo(this.seo, copy.id, original.seo, 'blog posts');
    }
    await this.note(copy.id, `post "${copy.title}" duplicated from "${original.title}"`);
    return this.record(copy.id);
  }

  async delete(id: string, actor: Actor): Promise<void> {
    const post = await this.get(id);
    assertMayChangeLive(actor, this.reach(post));
    if (!this.posts.softDelete) throw unavailable('delete posts');
    await this.index.removing({ kind: 'article' }, id, () => this.posts.softDelete!(id));
    await this.note(id, `post "${post.title}" deleted`);
    await this.emit(CONTENT_EVENTS.blogPostDeleted, {
      ...identity(post),
      wasVisible: this.isLive(post),
    });
  }

  /**
   * One action over many posts.
   *
   * Each post succeeds or fails alone and the answer names both, because "38
   * of 40 published" is a result and a rolled-back forty is not what anybody
   * selecting rows expects. It acts on the post as it stands: a list screen
   * says "publish these", not "publish version 7 of these".
   */
  async bulk(
    action: BulkAction,
    ids: readonly string[],
    tags: readonly unknown[],
    actor: Actor,
  ): Promise<BulkResult> {
    const words = cleanTags(tags);
    if (action === 'add_tags' || action === 'remove_tags') {
      this.requireTags();
      if (words.length === 0) {
        throw new ContentInvariantError('tags', 'name at least one tag', 'blogPost.bulk.action');
      }
    }

    return eachOf(ids, (id) => this.applyBulk(action, id, words, actor));
  }

  private async applyBulk(
    action: BulkAction,
    id: string,
    words: readonly string[],
    actor: Actor,
  ): Promise<void> {
    if (action === 'delete') return this.delete(id, actor);

    const post = await this.record(id);
    if (action === 'publish') {
      // Already visible is already done; a scheduled one is brought forward.
      if (this.isLive(post)) return;
      await this.save(id, post.version, { status: 'published', publishedAt: this.now() }, actor);
      return;
    }
    if (action === 'unpublish') {
      if (post.status === 'draft') return;
      await this.save(id, post.version, { status: 'draft' }, actor);
      return;
    }

    const named = new Set(words.map(tagKey));
    const tags =
      action === 'add_tags'
        ? cleanTags([...post.tags, ...words])
        : post.tags.filter((tag) => !named.has(tagKey(tag)));
    if (tags.length === post.tags.length) return;
    await this.save(id, post.version, { tags }, actor);
  }

  // --- a whole blog's posts, for the blog's own service -------------------------

  async countIn(blogId: string): Promise<number> {
    return (await this.posts.countIn?.(blogId)) ?? 0;
  }

  /** Each as an ordinary save, so every moved address is announced. */
  async moveTo(blogId: string, targetBlogId: string, right: PublishRight): Promise<void> {
    for (const id of (await this.posts.idsIn?.(blogId)) ?? []) {
      const post = await this.get(id);
      await this.save(id, post.version, { blogId: targetBlogId }, { ...right, userId: null });
    }
  }

  // --- versions --------------------------------------------------------------

  async revisionsFor(id: string, limit = 25): Promise<readonly WithFields<BlogPostRevision>[]> {
    await this.get(id);
    return withFieldValues((await this.extras.revisions?.list(id, limit)) ?? [], this.extras.fields);
  }

  /**
   * Puts an earlier version's wording back, as a new save.
   *
   * Title, body and excerpt only — the page's rule. A restore cannot move a
   * URL, change a byline or publish a post somebody has since hidden. The
   * store's own fields come back too, except what `prepareRestore` leaves out.
   */
  async restoreRevision(
    id: string,
    revisionId: string,
    actor: Actor,
  ): Promise<BlogPostRecord & { readonly fieldsKept: readonly string[] }> {
    const current = await this.get(id);
    assertMayChangeLive(actor, this.reach(current));
    const revision = await this.extras.revisions?.find(id, revisionId);
    if (!revision) throw new PageRevisionNotFoundError(revisionId, 'post');

    const next: BlogPost = {
      ...current,
      title: revision.title,
      // A version may be older than today's rules for what a body may hold.
      body: sanitiseRichText(revision.body, 'staffContent').html,
      excerpt: revision.excerpt,
      version: current.version + 1,
    };
    assertPostValid(next);
    assertHasContentToShow(this.shown(next), this.shown(current));
    const fields = await this.extras.fields?.prepareRestore(id, revision.customFields, actor);
    const saved = await this.index.saving({ kind: 'article' }, id, async () => {
      const updated = await this.write(next, current.version);
      if (fields) await this.extras.fields!.write(id, fields);
      return updated;
    });
    await this.afterSave(current, saved, 'restored', revision.postVersion, actor, {
      fieldsMoved: fields !== undefined && fieldsMove(fields),
    });
    return { ...(await this.record(id)), fieldsKept: fields?.kept ?? [] };
  }

  // --- schedule --------------------------------------------------------------

  /**
   * Announces posts whose date has arrived, for the store in context.
   *
   * Visibility needs no job — the storefront compares the date to now on every
   * read. What needs one is everything that was told about the post BEFORE its
   * date: a cached blog page that does not list it, and a subscriber waiting to
   * hear it is public. The store claims each row, so two schedulers announce it
   * once.
   */
  async announceDue(): Promise<number> {
    const due = (await this.posts.claimNewlyVisible?.(this.now())) ?? [];
    for (const post of due) await this.emit(CONTENT_EVENTS.blogPostPublished, identity(post));
    return due.length;
  }

  // --- parts -----------------------------------------------------------------

  private get index(): FieldIndex {
    return this.extras.index ?? NO_INDEX;
  }

  private now(): Date {
    return this.extras.now?.() ?? new Date();
  }

  private shown(post: BlogPost): ContentToShow {
    return {
      body: post.body,
      hasImage: Boolean(post.image),
      hasTemplate: Boolean(post.templateSuffix),
      visibility: this.isLive(post) ? 'visible' : post.status === 'published' ? 'scheduled' : 'hidden',
    };
  }

  /**
   * Settles visibility and date together.
   *
   * Publishing with no date means now. Hiding a post keeps the date it went
   * live, as a page does, but drops a date still to come: kept, it would turn
   * the next Publish into a silent schedule.
   *
   * A change that makes the post visible here and now announces itself, so it
   * is marked as announced; one that schedules it leaves that to the job.
   */
  private withVisibility(post: BlogPost, patch: BlogPostInput, before: BlogPost | null): BlogPost {
    const status = patch.status ?? post.status;
    let publishedAt = patch.publishedAt === undefined ? post.publishedAt : patch.publishedAt;
    if (status === 'published' && publishedAt === null) publishedAt = this.now();
    if (
      status === 'draft' &&
      patch.publishedAt === undefined &&
      publishedAt !== null &&
      publishedAt.getTime() > this.now().getTime()
    ) {
      publishedAt = null;
    }
    const settled: BlogPost = { ...post, status, publishedAt };
    if (!this.isLive(settled)) return { ...settled, announcedAt: null };
    if (before && this.isLive(before)) return settled;
    return { ...settled, announcedAt: this.now() };
  }

  /** Changing what readers see is `content.publish`, wherever it is done from. */
  private assertMayPublish(before: BlogPost, after: BlogPost, actor: Actor): void {
    if (mayPublish(actor)) return;
    const moved =
      before.status !== after.status ||
      (after.status === 'published' &&
        before.publishedAt?.getTime() !== after.publishedAt?.getTime());
    if (!moved) return;
    throw publishNotAllowed();
  }

  private async requireBlog(blogId: string): Promise<Blog> {
    const blog = await this.blogs.findById(blogId);
    if (!blog) {
      throw new ContentInvariantError(
        'blogId',
        'that blog does not exist in this store',
        'blogPost.blog.missing',
      );
    }
    return blog;
  }

  private requireTags(): void {
    if (!this.extras.tags) throw unavailable('store tags on posts');
  }

  /**
   * The byline, from a person, a name, or both.
   *
   * An account must belong to this store. Without that check a caller could
   * put any account's id here and read back a stranger's name.
   */
  private async byline(
    input: BlogPostInput,
    actor: Pick<Actor, 'userId'>,
  ): Promise<{ author: string | null; authorUserId: string | null }> {
    const typed = input.author?.trim() || null;
    if (typed && containsEmail(typed)) {
      throw new ContentInvariantError(
        'author',
        'is printed on the storefront, so it cannot be an email address',
        'blogPost.author.email',
      );
    }

    if (input.authorUserId) {
      const name = await this.extras.staff?.nameOf(input.authorUserId);
      if (name === null || name === undefined) {
        throw new ContentInvariantError(
          'authorUserId',
          'that person does not work on this store',
          'blogPost.author.unknown',
        );
      }
      return { author: typed ?? publicName(name), authorUserId: input.authorUserId };
    }
    if (typed || input.author !== undefined || input.authorUserId !== undefined) {
      return { author: typed, authorUserId: null };
    }

    // Nobody named: a new post is by whoever is writing it.
    const name = actor.userId ? await this.extras.staff?.nameOf(actor.userId) : null;
    return name === null || name === undefined
      ? { author: null, authorUserId: null }
      : { author: publicName(name), authorUserId: actor.userId };
  }

  private async libraryImage(
    input: { readonly fileId: string; readonly alt?: string | null },
    held: PostImage | null = null,
  ): Promise<PostImage> {
    const file = input.fileId ? await this.extras.imageOf?.(input.fileId) : null;
    // Asked for again even when it is the same file: what the post holds is a
    // copy of its address and size, and both may have moved on. Kept as it was
    // only when the library no longer has it, so the post can still be saved.
    if (held && held.fileId === input.fileId) {
      const alt = input.alt === undefined ? held.alt : (input.alt ?? '').trim();
      return file ? { fileId: held.fileId, url: file.url, alt, width: file.width, height: file.height } : { ...held, alt };
    }
    if (!file) {
      throw new ContentInvariantError(
        'image',
        'choose an image from this store’s files',
        'blogPost.image.unknown',
      );
    }
    return {
      fileId: input.fileId,
      url: file.url,
      alt: input.alt === undefined || input.alt === null ? file.alt : input.alt.trim(),
      width: file.width,
      height: file.height,
    };
  }

  /** The title and description only; canonical and indexing have their own panel. */
  private async listing(
    id: string | null,
    typed: { readonly title?: string | null; readonly description?: string | null },
  ): Promise<SeoFields> {
    const fields = mergeListing(id ? await readSeo(this.seo, id) : EMPTY_SEO, typed);
    // Refused here, before the row is written, so a save is whole or not at all.
    assertSeoValid(fields);
    return fields;
  }

  private async write(next: BlogPost, expected: number): Promise<BlogPost> {
    try {
      return await this.posts.update(next, expected);
    } catch (error) {
      if (!(error instanceof Error) || error.name !== 'StaleWriteError') throw error;
      const current = await this.posts.findById(next.id);
      throw new BlogPostConflictError(next.id, expected, current?.version ?? expected);
    }
  }

  /** What every accepted change owes: translations, a version, a note, an event. */
  private async afterSave(
    before: BlogPost,
    after: BlogPost,
    reason: 'saved' | 'restored',
    restoredFrom: number | null,
    actor: Actor,
    { createRedirect = true, fieldsMoved = false }: { createRedirect?: boolean; fieldsMoved?: boolean } = {},
  ): Promise<void> {
    const moved = (['title', 'body', 'excerpt', 'handle', 'blogId', 'status'] as const).filter(
      (field) => before[field] !== after[field],
    );

    /** A translation is only as current as its source (**B53-005**). */
    await markTranslationsOutdated(
      { port: this.translations, fields: BLOG_POST_TRANSLATABLE_FIELDS },
      after.id,
      moved.filter((field) => BLOG_POST_TRANSLATABLE_FIELDS.includes(field)),
    );

    // Written after the save, and only when the wording moved, as for a page.
    if (fieldsMoved || moved.some((field) => field === 'title' || field === 'body' || field === 'excerpt')) {
      await this.snapshot(after, reason, restoredFrom, actor);
    }
    await this.note(
      after.id,
      restoredFrom === null
        ? `post "${after.title}" edited`
        : `post "${after.title}" restored to version ${restoredFrom}`,
      moved
        .filter((field) => field !== 'body' && field !== 'excerpt')
        .map((field) => ({ field, from: before[field], to: after[field] })),
    );

    if (before.handle !== after.handle || before.blogId !== after.blogId) {
      await rememberHandle(this.extras.earlier, actor, {
        kind: 'article', scope: before.blogId, was: before.handle, subjectId: after.id,
      });
    }

    const wasVisible = this.isLive(before);
    await this.emit(
      CONTENT_EVENTS.blogPostUpdated,
      updated(before, after, wasVisible, createRedirect),
    );
    if (!wasVisible && this.isLive(after)) {
      await this.emit(CONTENT_EVENTS.blogPostPublished, identity(after));
    }
    if (wasVisible && !this.isLive(after)) {
      await this.emit(CONTENT_EVENTS.blogPostUnpublished, identity(after));
    }
  }

  /** Losing a history row must not lose the merchant's work; see the page's. */
  private async snapshot(
    post: BlogPost,
    reason: 'saved' | 'restored',
    restoredFromVersion: number | null,
    actor: Actor,
  ): Promise<void> {
    if (!this.extras.revisions) return;
    try {
      await this.extras.revisions.append({
        postId: post.id,
        postVersion: post.version,
        title: post.title,
        body: post.body,
        excerpt: post.excerpt,
        customFields: (await this.extras.fields?.snapshot(post.id)) ?? null,
        authorName: actor.userId ? publicName(await this.extras.staff?.nameOf(actor.userId)) : null,
        reason,
        restoredFromVersion,
      });
    } catch (error) {
      console.warn(`[content] could not save a version of post ${post.id}:`, error);
    }
  }

  private async note(
    ownerId: string,
    message: string,
    changes: readonly { field: string; from: unknown; to: unknown }[] = [],
  ): Promise<void> {
    await this.extras.toolkit?.recordTimeline({ ownerId, message, changes });
  }

  private async emit(type: string, payload: Record<string, unknown>): Promise<void> {
    await this.extras.toolkit?.emit(type, payload);
  }
}

/** The facts every post event carries. */
function identity(post: BlogPost): Record<string, unknown> {
  return { postId: post.id, handle: post.handle, blogId: post.blogId, title: post.title };
}

/** An excerpt is rich text a theme prints unescaped, so it is cleaned like one. */
function cleanExcerpt(raw: string | null | undefined): string | null {
  const html = sanitiseRichText(raw ?? '', 'staffContent').html.trim();
  return html === '' ? null : html;
}

function unavailable(what: string): Error {
  return Object.assign(new Error(`This store cannot ${what}.`), {
    status: 500,
    code: 'internal_error',
  });
}


/** The one shape every change is announced in; see `BlogPostUpdatedPayload`. */
const updated = (
  before: BlogPost,
  after: BlogPost,
  wasVisible: boolean,
  createRedirect = true,
): BlogPostUpdatedPayload => ({
  postId: after.id,
  handle: after.handle,
  previousHandle: before.handle,
  blogId: after.blogId,
  previousBlogId: before.blogId,
  status: after.status,
  wasVisible,
  createRedirect,
});

/** The refusal the platform's own permission check gives, for a check made here. */
export const permissionMissing = (permission: string): Error =>
  Object.assign(new Error(`This action needs "${permission}".`), {
    status: 403,
    code: 'forbidden',
    reason: 'access.denied.permissionMissing',
    params: { permission },
  });

export const publishNotAllowed = (): Error => permissionMissing('content.publish');
