/**
 * Content · application/menu-blog-service.ts
 * Creating and editing menus and blog posts.
 *
 * Thin on purpose. The rules that matter — tree depth, cycles, `javascript:`
 * links, what "published" means when the date is in the future — are in the
 * domain, and these two services do ordering and identity around them.
 * Layer: application.
 */

import { randomUUID } from 'node:crypto';

import { sanitiseRichText, type Connection, type ListQuery } from '@deservefirst/contracts';

import { blogPostResource, blogResource } from '../contracts';

import {
  disambiguateHandle,
  readSeo,
  writeSeo,
  type SeoFields,
  type SeoPort,
  markTranslationsOutdated,
  readTranslations,
  writeTranslations,
  type EntityTranslations,
  type StoreLocalesPort,
  type TranslationPort,
  type TranslationSubject,
} from '../../../core/entity-toolkit';
import {
  assertBlogValid,
  assertHandleMayChange,
  assertMenuDeletable,
  assertMenuValid,
  assertPostValid,
  ContentInvariantError,
  DEFAULT_MENUS,
  isDefaultMenu,
  linkReports,
  subjectsOf,
  withResolvedLinks,
  type Blog,
  type BlogPost,
  type Menu,
  type MenuLinkReport,
  type MenuLinkTarget,
  type MenuLinkTargets,
  type MenuSubjectTarget,
} from '../domain';
// The module's existing not-found error, so both halves of content answer the
// same way and the transport keeps one mapping.
import { ContentNotFoundError } from './index';

/**
 * What both services need from storage — matching the aggregate repository
 * exactly, rather than a shape it happens to satisfy. `update` takes the
 * expected version and throws on a mismatch; it does not return a boolean.
 */
interface Store<T> {
  list(query: ListQuery): Promise<Connection<T>>;
  findById(id: string): Promise<T | null>;
  insert(entity: T): Promise<T>;
  update(entity: T, expectedVersion: number): Promise<T>;
  takenHandles(prefix: string): Promise<ReadonlySet<string>>;
}

export class HandleTakenError extends Error {
  readonly status = 409;
  readonly params: Readonly<Record<string, string | number>>;
  constructor(what: string, handle: string, readonly reason?: 'menu.error.handleTaken') {
    super(`A ${what} with the handle "${handle}" already exists.`);
    this.name = 'HandleTakenError';
    this.params = { handle };
  }
}

/** What a menu needs beyond its own row. */
export interface MenuPorts {
  readonly targets: MenuLinkTargets;
  /** Told after every write, so a cached storefront page stops showing the old menu. */
  readonly changed: () => Promise<void>;
  readonly remove: (menu: Menu) => Promise<void>;
}

/** A menu for the editor: what each item leads to now, and what may change. */
export interface MenuDetail extends Menu {
  readonly isDefault: boolean;
  readonly links: readonly MenuLinkReport[];
  readonly linkTypes: readonly MenuSubjectTarget[];
}

export class MenuService {
  constructor(
    private readonly menus: Store<Menu>,
    /** Absent in a test of the row alone; then links are kept as sent. */
    private readonly ports?: MenuPorts,
  ) {}

  list(query: ListQuery): Promise<Connection<Menu>> {
    return this.menus.list(query);
  }

  async get(id: string): Promise<Menu> {
    const menu = await this.menus.findById(id);
    if (!menu) throw new ContentNotFoundError('Menu', id);
    return menu;
  }

  async detail(id: string): Promise<MenuDetail> {
    const menu = await this.get(id);
    const [offered, targets] = this.ports
      ? await Promise.all([
          this.ports.targets.offered(),
          this.ports.targets.resolve(subjectsOf(menu.items)),
        ])
      : [[], new Map<string, MenuLinkTarget>()];
    return {
      ...menu,
      isDefault: isDefaultMenu(menu.handle),
      links: this.ports ? linkReports(menu.items, targets, offered) : [],
      linkTypes: offered,
    };
  }

  /** Everything this store can link to whose name matches, kind by kind. */
  async searchTargets(term: string): Promise<readonly MenuLinkTarget[]> {
    if (!this.ports) return [];
    const { targets } = this.ports;
    const offered = await targets.offered();
    return (await Promise.all(offered.map((type) => targets.search(type, term)))).flat();
  }

  /** Gives the store in context the two menus every theme names. Safe to repeat. */
  async ensureDefaults(): Promise<void> {
    for (const menu of DEFAULT_MENUS) {
      if ((await this.menus.takenHandles(menu.handle)).has(menu.handle)) continue;
      await this.create({
        ...menu,
        items: [
          menu.handle === 'main-menu'
            ? { id: 'mi-home', title: 'Home', target: 'home', url: '/', subjectId: null, children: [] }
            : { id: 'mi-search', title: 'Search', target: 'search', url: '/search', subjectId: null, children: [] },
        ],
      });
    }
  }

  async remove(id: string): Promise<void> {
    const menu = await this.get(id);
    assertMenuDeletable(menu);
    await this.ports?.remove(menu);
    await this.ports?.changed();
  }

  private async resolved(items: Menu['items'], before: Menu['items']): Promise<Menu['items']> {
    if (!this.ports) return items;
    return withResolvedLinks(items, before, await this.ports.targets.resolve(subjectsOf(items)));
  }

  async create(input: { title: string; handle: string; items?: Menu['items'] }): Promise<Menu> {
    const menu: Menu = {
      id: randomUUID(),
      title: input.title.trim(),
      handle: input.handle.trim().toLowerCase(),
      items: await this.resolved(input.items ?? [], []),
      version: 1,
    };
    assertMenuValid(menu);

    // Checked before the insert so the merchant gets "that handle is taken"
    // rather than a unique-constraint error naming a column.
    const taken = await this.menus.takenHandles(menu.handle);
    if (taken.has(menu.handle)) {
      throw new HandleTakenError('menu', menu.handle, 'menu.error.handleTaken');
    }

    const created = await this.menus.insert(menu);
    await this.ports?.changed();
    return created;
  }

  async save(id: string, version: number, patch: Partial<Pick<Menu, 'title' | 'handle' | 'items'>>): Promise<Menu> {
    const current = await this.get(id);
    const handle = patch.handle?.trim().toLowerCase() ?? current.handle;
    assertHandleMayChange(current, handle);
    const next: Menu = {
      ...current,
      ...defined(patch),
      title: patch.title?.trim() ?? current.title,
      handle,
      items: patch.items ? await this.resolved(patch.items, current.items) : current.items,
      /**
       * The NEXT version, not the one the caller sent.
       *
       * The repository writes `entity.version` and matches on the expected one.
       * Passing the caller's version for both wrote the same number back, so the
       * row never advanced and a stale save kept succeeding forever — silently
       * overwriting whoever saved first, which is the exact failure the version
       * column exists to prevent.
       */
      version: version + 1,
    };
    assertMenuValid(next);
    if (handle !== current.handle && (await this.menus.takenHandles(handle)).has(handle)) {
      throw new HandleTakenError('menu', handle, 'menu.error.handleTaken');
    }
    // The repository decides the outcome from affected rows and throws its own
    // stale-write error, which the transport already maps to a 409.
    const saved = await this.menus.update(next, version);
    await this.ports?.changed();
    return saved;
  }
}

/**
 * The fields a Blog may be translated in (**B55-005**), from the resource.
 *
 * **`handle` is offered from Batch 63** (**B62-004**), and it was the last one
 * withheld. It is different from every other translated address on this
 * platform because a blog's handle is a SEGMENT OF ITS POSTS' ADDRESSES:
 * moving it moves `/fr-ca/blogs/{blog}/{post}` for every post underneath, so a
 * rename fans out into one redirect per live post plus one for the index. See
 * the fan-out decision, and `saveTranslations` below, which will not enable
 * the field's effects without performing it.
 *
 * Derived rather than listed, now that `blogResource` declares both fields
 * translatable — the manifest already said `['title', 'handle']`, and two
 * hand-kept lists is one more than the number that can be right.
 */
export const BLOG_TRANSLATABLE_FIELDS: readonly string[] = blogResource.fields
  .filter((field) => field.translatable)
  .map((field) => field.name);

/**
 * Blogs, as a merchant manages them.
 *
 * A service rather than a second use of `BlogPostService`'s private store: a
 * blog now has a rename, a translation panel and a screen, and reaching into
 * another service's field for those would be exactly the coupling the
 * application layer exists to prevent.
 *
 * **Why there is a screen at all.** `blogResource` declares `screens: []` with
 * a comment worth keeping: the captured nav says "Blog posts", not "Blogs", and
 * inventing a top-level Blogs section would be drift. Nothing about that
 * changes here — the management surface is reached FROM Blog posts, the way the
 * reference product reaches it, and the nav is untouched. What changed is that
 * **B55-001** established the rule this closes: an API a merchant cannot reach
 * is the same defect as a control that does nothing, and blog titles were the
 * last translatable thing with no route to them.
 */
/**
 * What a blog rename did to the addresses underneath it (**B62-004**).
 *
 * Reported rather than swallowed. A blog with two hundred posts writes two
 * hundred and one rules, and `RedirectService.create` refuses a source that
 * already redirects — deliberately, so a rule a merchant fixed by hand is never
 * repointed. That refusal is correct and it is also information: the merchant's
 * own rule wins, their old link still goes somewhere they chose, and they are
 * told how many addresses that happened for rather than left to discover it.
 *
 * A swallowed catch would be a half-success — some links kept alive, some not,
 * and nothing said. That is what this shape exists to prevent.
 */
export interface BlogAddressFanOut {
  /** Rules written, including the blog index itself. */
  readonly written: number;
  /** Addresses whose rule could not be written, because one already existed. */
  readonly skipped: readonly string[];
}

/** The panel's answer, plus what a blog rename did to its posts' addresses. */
export interface BlogTranslations extends EntityTranslations {
  readonly addressFanOut?: BlogAddressFanOut;
}

export class BlogService {
  constructor(
    private readonly blogs: Store<Blog>,
    /** This blog's other languages, and which ones the store publishes in. */
    private readonly translations?: TranslationPort,
    private readonly storeLocales?: StoreLocalesPort,
    /**
     * Where a moved address is recorded (**B62-004**).
     *
     * The writer four entities already share. It is NOT wrapped in the
     * swallow-everything arrow the composition root uses for a single rule:
     * that swallow is right for one colliding merchant rule and wrong for two
     * hundred posts, where silence turns a partial fan-out into a shop whose
     * links half work. This port throws, and `saveTranslations` counts.
     */
    private readonly recordRedirect?: (from: string, to: string) => Promise<void>,
    /**
     * Every live post address under this blog, in one language (**B62-004**).
     *
     * The fan-out's input. Optional like the rest: a service built without it
     * still saves translations and simply records the index's own rule, which
     * is the honest behaviour for a construction that cannot see the posts.
     */
    private readonly postAddresses?: (blogId: string, locale: string) => Promise<readonly string[]>,
  ) {}

  list(query: ListQuery): Promise<Connection<Blog>> {
    return this.blogs.list(query);
  }

  async get(id: string): Promise<Blog> {
    const blog = await this.blogs.findById(id);
    if (!blog) throw new ContentNotFoundError('Blog', id);
    return blog;
  }

  /**
   * Renames a blog.
   *
   * The TITLE only. A blog's handle is its URL — `/blogs/news` — and changing
   * it means a redirect, every menu entry that names it, and the same
   * translated-address question §37.6 owns. Offering it here without that
   * decision would be the half-measure the brief forbids, so the screen shows
   * the handle and does not pretend it is editable.
   */
  async rename(id: string, version: number, title: string): Promise<Blog> {
    const current = await this.get(id);
    const trimmed = title.trim();

    if (trimmed.length === 0) {
      throw new ContentInvariantError('title', 'is required', 'blog.title.required');
    }
    if (trimmed.length > BLOG_TITLE_MAX) {
      throw new ContentInvariantError(
        'title',
        `must be ${BLOG_TITLE_MAX} characters or fewer`,
        'blog.title.tooLong',
        { max: BLOG_TITLE_MAX },
      );
    }

    const next: Blog = { ...current, title: trimmed, version: version + 1 };
    assertBlogValid(next);
    const saved = await this.blogs.update(next, version);

    /**
     * A translation is only as current as its source (**B53-005**), which for
     * a blog is one field — so the rule is one line rather than a diff.
     */
    await markTranslationsOutdated(
      { port: this.translations, fields: BLOG_TRANSLATABLE_FIELDS },
      saved.id,
      current.title !== saved.title ? ['title'] : [],
    );

    return saved;
  }

  async translationsFor(id: string, locale?: string | null): Promise<EntityTranslations> {
    const blog = await this.get(id);
    return readTranslations(this.translationSubject(blog), id, locale);
  }

  /**
   * Saves this blog's text in one language, and moves its posts with it.
   *
   * **The fan-out** (**B62-004**). A blog's handle is a segment of every post
   * URL underneath it, so `/fr-ca/blogs/ancien` → `/fr-ca/blogs/nouveau` is
   * not one address moving, it is `1 + N`:
   *
   *   · the index itself, and
   *   · `/fr-ca/blogs/ancien/{post}` for every LIVE post, at the address that
   *     post answers at IN THIS LANGUAGE — its translated handle where it has
   *     a published one, its source handle otherwise. A draft or scheduled
   *     post is skipped because it has never been served, so no link to it can
   *     exist.
   *
   * Every rule goes through the same `RedirectService` the import and the
   * other four entities use, so a rule the merchant fixed by hand still wins.
   * When one is refused the fan-out **continues and counts** rather than
   * stopping or staying silent: stopping would leave the first half of a
   * catalogue redirected and the second half broken, and silence is the
   * half-success this batch's brief forbids. The count comes back on the
   * answer, and the panel says it in the merchant's own language.
   */
  async saveTranslations(
    id: string,
    locale: string,
    values: Readonly<Record<string, string>>,
  ): Promise<BlogTranslations> {
    const blog = await this.get(id);

    const before = this.translations ? await this.translations.forOwner(id, locale) : {};

    const saved = await writeTranslations(this.translationSubject(blog), id, locale, values);

    const was = before.handle?.value?.trim() ?? '';
    const now = saved.entries.find((entry) => entry.field === 'handle')?.value.trim() ?? '';
    if (!this.recordRedirect || was === '' || now === '' || was === now) return saved;

    const prefix = locale.trim().toLowerCase();
    const addresses = this.postAddresses ? await this.postAddresses(id, locale) : [];

    const moves: readonly (readonly [string, string])[] = [
      [`/${prefix}/blogs/${was}`, `/${prefix}/blogs/${now}`],
      ...addresses.map(
        (post) =>
          [`/${prefix}/blogs/${was}/${post}`, `/${prefix}/blogs/${now}/${post}`] as const,
      ),
    ];

    let written = 0;
    const skipped: string[] = [];
    for (const [from, to] of moves) {
      try {
        await this.recordRedirect(from, to);
        written += 1;
      } catch {
        /**
         * One address, one line. The loop does not stop: the remaining posts
         * still need their links kept alive, and a merchant with one hand-made
         * rule must not lose the other hundred and ninety-nine.
         */
        skipped.push(from);
      }
    }

    return { ...saved, addressFanOut: { written, skipped } };
  }

  private translationSubject(blog: Blog): TranslationSubject {
    return {
      port: this.translations,
      storeLocales: this.storeLocales,
      fields: BLOG_TRANSLATABLE_FIELDS,
      /**
       * Off the record, like every other entity's (**B62-004**).
       *
       * It was `field === 'title' ? blog.title : ''` while `title` was the
       * only field, and that line would have shown the merchant an EMPTY
       * source column beside the handle they were being asked to translate —
       * a form asking "what is the French for nothing".
       */
      source: (field) => {
        const value = (blog as unknown as Record<string, unknown>)[field];
        return typeof value === 'string' ? value : '';
      },
      entity: 'blogs',
    };
  }
}

/** A title long enough for any blog and short enough for the column. */
export const BLOG_TITLE_MAX = 255;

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
    private readonly posts: Store<BlogPost>,
    private readonly blogs: Store<Blog>,
    /**
     * Where this post's search listing lives (**B42-003**).
     *
     * `BlogPost` declares `seo: true`, so `blog_posts_seo` has existed and the
     * storefront has read it since Batch 41 — with nothing on either side able
     * to put a row in it. An article is the entity a merchant is most likely to
     * write a meta description FOR, which is what made the absence worth
     * closing before another list screen.
     */
    private readonly seo?: SeoPort,
    /** This post's other languages, and the store's list (**B53-005**). */
    private readonly translations?: TranslationPort,
    private readonly storeLocales?: StoreLocalesPort,
    /**
     * Where a moved TRANSLATED address is recorded (**B61-004**).
     *
     * The writer products, collections and pages already share —
     * `recordSystemRedirect` in the composition root — so the rule lands
     * marked `bySystem` and the redirects screen says **Automatic**
     * (**B58-007**), and the swallowed-refusal path exists once rather than
     * four times (**B60-003**).
     */
    private readonly recordRedirect?: (from: string, to: string) => Promise<void>,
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
  ): Promise<EntityTranslations> {
    const post = await this.get(id);

    const before = this.translations ? await this.translations.forOwner(id, locale) : {};

    const saved = await writeTranslations(this.translationSubject(post), id, locale, values);

    const was = before.handle?.value?.trim() ?? '';
    const now = saved.entries.find((entry) => entry.field === 'handle')?.value.trim() ?? '';
    if (this.recordRedirect && was !== '' && now !== '' && was !== now) {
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
  async saveSeo(id: string, fields: SeoFields): Promise<SeoFields> {
    await this.get(id);
    return writeSeo(this.seo, id, fields, 'blog posts');
  }

  /**
   * The blog a post goes in when nobody said.
   *
   * The captured admin has no blogs screen — a merchant writes posts, and the
   * blog is scaffolding. So the first post creates "News" rather than making
   * somebody set up a container first, and it is resolved lazily rather than
   * seeded at store creation, which means stores that already exist get one the
   * moment they need it instead of needing a backfill.
   */
  private async defaultBlog(): Promise<Blog> {
    // A complete ListQuery, not a partial cast: the list engine iterates
    // `filters` and `columns`, so a convincing-looking `{ first: 1 }` fails at
    // runtime rather than at the type boundary.
    const existing = await this.blogs.list({
      savedViewId: null,
      text: '',
      filters: [],
      sort: null,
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
      commentPolicy: 'moderated',
      version: 1,
    };
    assertBlogValid(blog);
    return this.blogs.insert(blog);
  }

  list(query: ListQuery): Promise<Connection<BlogPost>> {
    return this.posts.list(query);
  }

  async get(id: string): Promise<BlogPost> {
    const post = await this.posts.findById(id);
    if (!post) throw new ContentNotFoundError('BlogPost', id);
    return post;
  }

  async create(input: {
    blogId?: string;
    title: string;
    body?: string;
    handle?: string;
  }): Promise<BlogPost> {
    const blogId = input.blogId?.trim() || (await this.defaultBlog()).id;

    /**
     * Two posts named the same thing is normal, not a merchant error.
     *
     * `blog_posts` is unique on `(store_id, handle)`. Inserting the slug as-is
     * hit that index and the transport answered 500 — an unexpected error for
     * a collision pages already suffix. Same rule as pages: suffix rather than
     * fail, because a second "Live probe CMS" is a second post, not a fight
     * over an address the merchant has to invent.
     */
    const base = (input.handle ?? slug(input.title)).trim().toLowerCase();
    const handle = disambiguateHandle(base, await this.posts.takenHandles(base));

    const post: BlogPost = {
      id: randomUUID(),
      blogId,
      title: input.title.trim(),
      handle,
      // Sanitised on the way in: a post body is rendered by the theme the same
      // way a page body is — unescaped. See `core/entity-toolkit/rich-text`.
      body: sanitiseRichText(input.body ?? '').html,
      excerpt: null,
      author: null,
      // Always a draft. A post that went live the moment it was created is the
      // wrong default in every case, and publishing is one click away.
      status: 'draft',
      publishedAt: null,
      version: 1,
    };
    assertPostValid(post);
    return this.posts.insert(post);
  }

  async save(
    id: string,
    version: number,
    patch: Partial<Pick<BlogPost, 'title' | 'body' | 'excerpt' | 'author' | 'status' | 'publishedAt'>>,
  ): Promise<BlogPost> {
    const current = await this.get(id);
    // `version + 1` for the same reason as the menu above: the repository
    // writes what it is given and matches on what it is told to expect.
    const supplied = defined(patch);
    const cleaned =
      typeof supplied.body === 'string'
        ? { ...supplied, body: sanitiseRichText(supplied.body).html }
        : supplied;
    const next: BlogPost = { ...current, ...cleaned, version: version + 1 };

    // Publishing with no date means "now". Leaving it null would make the post
    // published and permanently invisible, since `isVisible` needs a date.
    if (next.status === 'published' && next.publishedAt === null) {
      Object.assign(next, { publishedAt: new Date() });
    }
    assertPostValid(next);
    const saved = await this.posts.update(next, version);

    /**
     * A translation is only as current as its source (**B53-005**).
     *
     * `excerpt` counts as much as the body here: it is the line a reader sees
     * in a list, and a French excerpt describing an article that has been
     * rewritten is exactly what "needs review" is for.
     */
    await markTranslationsOutdated(
      { port: this.translations, fields: BLOG_POST_TRANSLATABLE_FIELDS },
      saved.id,
      [
        ...(current.title !== saved.title ? ['title'] : []),
        ...(current.body !== saved.body ? ['body'] : []),
        ...(current.excerpt !== saved.excerpt ? ['excerpt'] : []),
        ...(current.handle !== saved.handle ? ['handle'] : []),
      ],
    );

    return saved;
  }
}

/**
 * Drops keys whose value is `undefined`.
 *
 * `{...current, ...patch}` looks like "apply what changed" and is not: a patch
 * carrying `title: undefined` — which is what a controller produces for a field
 * the caller omitted — overwrites the real title with nothing, and the next
 * validation fails on `undefined.trim()` a long way from the cause. The nav DTO
 * had exactly this bug with icons; it is the spread that is wrong, not the
 * caller.
 */
function defined<T extends object>(patch: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(patch).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
}

/** A handle from a title, so a merchant does not have to invent one. */
function slug(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'post'
  );
}
