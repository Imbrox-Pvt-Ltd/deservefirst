/**
 * Content · application/menu-blog-service.ts
 * Creating and editing menus and blogs. Posts are in `blog-post-service.ts`.
 *
 * Thin on purpose. The rules that matter — tree depth, cycles, `javascript:`
 * links, what "published" means when the date is in the future — are in the
 * domain, and these two services do ordering and identity around them.
 * Layer: application.
 */

import { randomUUID } from 'node:crypto';

import { cleanTranslatedHandle } from './body';

import { freeHandle, handleFrom, sanitiseRichText, type Connection, type ListQuery } from '@deservefirst/contracts';

import { blogResource } from '../contracts';

import {
  assertMayChangeLive,
  assertSeoValid,
  BY_PLATFORM,
  EMPTY_SEO,
  readSeo,
  writeSeo,
  type SeoFields,
  type SeoPort,
  markTranslationsOutdated,
  readTranslations,
  isDuplicateKey,
  writeNamed,
  writeTranslations,
  type EntityTranslations,
  type PublishRight,
  type TranslationRevisions,
  type StoreLocalesPort,
  type ToolkitPorts,
  type TranslationPort,
  type TranslationSubject,
} from '../../../core/entity-toolkit';
import {
  assertBlogValid,
  assertHandleMayChange,
  assertMenuDeletable,
  assertMenuValid,
  cleanTemplateSuffix,
  ContentInvariantError,
  DEFAULT_MENUS,
  firstMenuWords,
  isDefaultMenu,
  linkReports,
  menuLabels,
  subjectsOf,
  withResolvedLinks,
  type Blog,
  type Menu,
  type MenuLinkReport,
  type MenuLinkTarget,
  type MenuLinkTargets,
  type MenuSubjectTarget,
} from '../domain';
// The module's existing not-found error, so both halves of content answer the
// same way and the transport keeps one mapping.
import { CONTENT_EVENTS } from '../events';
import type { ListExtras, ListRefinement } from '../../../core/list-engine';
import { NO_INDEX, type FieldIndex } from './content-type-ports';
import type { FieldReader, FieldValues, RecordFields } from './custom-field-values';
import { rememberHandle, type EarlierHandlesPort } from './earlier-handles';
import { ContentNotFoundError } from './index';

/**
 * What both services need from storage — matching the aggregate repository
 * exactly, rather than a shape it happens to satisfy. `update` takes the
 * expected version and throws on a mismatch; it does not return a boolean.
 */
export interface Store<T> {
  list(query: ListQuery, conditions?: ListRefinement['conditions'], extras?: ListExtras): Promise<Connection<T>>;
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
  readonly translations?: TranslationPort;
  readonly storeLocales?: StoreLocalesPort;
  readonly earlier?: EarlierHandlesPort;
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
  async searchTargets(term: string, only?: string): Promise<readonly MenuLinkTarget[]> {
    if (!this.ports) return [];
    const { targets } = this.ports;
    const offered = (await targets.offered()).filter((type) => !only || type === only);
    return (await Promise.all(offered.map((type) => targets.search(type, term)))).flat();
  }

  /** The kinds of record this store can link to, in the order a picker shows them. */
  async linkKinds(): Promise<readonly MenuSubjectTarget[]> {
    return (await this.ports?.targets.offered()) ?? [];
  }

  /**
   * Gives the store in context the two menus every theme names. Safe to repeat.
   *
   * With a blog, the main menu leads to it: a new site whose first post nobody
   * can reach from the home page looks unpublished.
   *
   * In the store's own language, for its readers. A menu that exists is never
   * reworded: the owner may have chosen its words.
   */
  async ensureDefaults(blog?: Pick<Blog, 'id' | 'handle'>, locale?: string | null): Promise<void> {
    const words = firstMenuWords(locale);
    const toBlog: Menu['items'] = blog
      ? [{ id: 'mi-blog', title: words.blog, target: 'blog', url: `/blogs/${blog.handle}`, subjectId: blog.id, children: [] }]
      : [];
    for (const menu of DEFAULT_MENUS) {
      if ((await this.menus.takenHandles(menu.handle)).has(menu.handle)) continue;
      await this.create({
        title: words[menu.name],
        handle: menu.handle,
        items:
          menu.handle === 'main-menu'
            ? [{ id: 'mi-home', title: words.home, target: 'home', url: '/', subjectId: null, children: [] }, ...toBlog]
            : [{ id: 'mi-search', title: words.search, target: 'search', url: '/search', subjectId: null, children: [] }],
      }, BY_PLATFORM);
    }
  }

  async remove(id: string, right: PublishRight): Promise<void> {
    assertMayChangeLive(right, 'always');
    const menu = await this.get(id);
    assertMenuDeletable(menu);
    await this.ports?.remove(menu);
    await this.ports?.changed();
  }

  /** The menu's title and every item's label, in one of the store's other languages. */
  async translationsFor(id: string, locale?: string | null): Promise<EntityTranslations> {
    return readTranslations(this.translationSubject(await this.get(id)), id, locale);
  }

  async saveTranslations(
    id: string,
    locale: string,
    values: Readonly<Record<string, string>>,
    right: PublishRight,
    revisions?: TranslationRevisions,
  ): Promise<EntityTranslations> {
    assertMayChangeLive(right, 'always');
    const saved = await writeTranslations(this.translationSubject(await this.get(id)), id, locale, values, revisions);
    await this.ports?.changed();
    return saved;
  }

  private translationSubject(menu: Menu): TranslationSubject {
    const labels = menuLabels(menu);
    return {
      port: this.ports?.translations,
      storeLocales: this.ports?.storeLocales,
      // Top to bottom, as the menu reads.
      fields: [...labels.keys()],
      source: (field) => labels.get(field) ?? '',
      entity: 'menus',
    };
  }

  private async resolved(items: Menu['items'], before: Menu['items']): Promise<Menu['items']> {
    if (!this.ports) return items;
    return withResolvedLinks(items, before, await this.ports.targets.resolve(subjectsOf(items)));
  }

  async create(
    input: { title: string; handle: string; items?: Menu['items'] },
    right: PublishRight,
  ): Promise<Menu> {
    assertMayChangeLive(right, 'always');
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

  async save(
    id: string,
    version: number,
    patch: Partial<Pick<Menu, 'title' | 'handle' | 'items'>>,
    right: PublishRight,
  ): Promise<Menu> {
    assertMayChangeLive(right, 'always');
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
    if (saved.handle !== current.handle) {
      await rememberHandle(this.ports?.earlier, right, { kind: 'menu', was: current.handle, subjectId: id });
    }
    const before = menuLabels(current);
    const changed = [...menuLabels(saved)].filter(([field, label]) => before.has(field) && before.get(field) !== label);
    await markTranslationsOutdated(
      { port: this.ports?.translations, fields: changed.map(([field]) => field) },
      id,
      changed.map(([field]) => field),
    );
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

/** What a create or a save of a blog may carry. Absent means unchanged. */
export interface BlogInput {
  readonly title?: string;
  readonly handle?: string;
  readonly commentPolicy?: Blog['commentPolicy'];
  readonly templateSuffix?: string | null;
  readonly seo?: { readonly title?: string | null; readonly description?: string | null };
  /** Only the store's own fields that changed, by `namespace.key`. Null clears one. */
  readonly fields?: FieldValues;
  /**
   * Whether a moved handle leaves redirects: for the blog's own address, and
   * separately for its posts. Neither is on unless it is asked for.
   */
  readonly createRedirect?: boolean;
  readonly createPostRedirects?: boolean;
}

/** The posts underneath a blog, as far as deleting that blog is concerned. */
export interface BlogPostsPort {
  countIn(blogId: string): Promise<number>;
  moveTo(blogId: string, targetBlogId: string, right: PublishRight): Promise<void>;
}

export interface BlogExtras {
  readonly seo?: SeoPort;
  readonly toolkit?: Pick<ToolkitPorts, 'emit'>;
  readonly remove?: (blogId: string) => Promise<void>;
  readonly posts?: BlogPostsPort;
  readonly fields?: RecordFields;
  readonly index?: FieldIndex;
  readonly earlier?: EarlierHandlesPort;
}

/**
 * A blog that still has posts, which cannot be deleted yet.
 *
 * Always refused, with the count. Deleting a container is not the moment to
 * lose what is in it: the posts are moved, or deleted, on purpose first.
 */
export class BlogNotEmptyError extends Error {
  readonly status = 409;
  readonly code = 'conflict';
  readonly reason: string;
  readonly params: Readonly<Record<string, string | number>>;
  constructor(count: number) {
    super(
      count === 1
        ? 'This blog still has 1 post. Move it to another blog or delete it first.'
        : `This blog still has ${count} posts. Move them to another blog or delete them first.`,
    );
    this.name = 'BlogNotEmptyError';
    this.reason = count === 1 ? 'blog.delete.hasPost' : 'blog.delete.hasPosts';
    this.params = { count };
  }
}

/** Somebody else changed this blog first. */
export class BlogConflictError extends Error {
  readonly status = 409;
  readonly code = 'conflict';
  readonly reason = 'blog.conflict';
  readonly pointer = 'version';
  readonly params: Readonly<Record<string, string | number>>;
  constructor(id: string, expected: number, current: number) {
    super(`Blog ${id} was changed by someone else since version ${expected}; it is now ${current}.`);
    this.name = 'BlogConflictError';
    this.params = { expected, current };
  }
}

/** The typed half of a listing over the stored one; blank means "not set". */
export function mergeListing(
  current: SeoFields,
  typed: { readonly title?: string | null; readonly description?: string | null },
): SeoFields {
  return {
    ...current,
    ...(typed.title === undefined ? {} : { title: typed.title?.trim() || null }),
    ...(typed.description === undefined ? {} : { description: typed.description?.trim() || null }),
  };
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
    private readonly extras: BlogExtras = {},
  ) {}

  list(query: ListQuery): Promise<Connection<Blog>> {
    return this.blogs.list(query);
  }

  async get(id: string): Promise<Blog> {
    const blog = await this.blogs.findById(id);
    if (!blog) throw new ContentNotFoundError('Blog', id);
    return blog;
  }

  /** What a blog holds in the store's own fields, by `namespace.key`. */
  async fieldsOf(id: string): Promise<FieldValues> {
    return this.extras.fields ? this.extras.fields.read(id) : {};
  }

  /** The search listing; empty when never set. */
  async seoFor(id: string): Promise<SeoFields> {
    await this.get(id);
    return readSeo(this.extras.seo, id);
  }

  async saveSeo(id: string, fields: SeoFields, right: PublishRight): Promise<SeoFields> {
    assertMayChangeLive(right, 'always');
    const blog = await this.get(id);
    const saved = await writeSeo(this.extras.seo, id, fields, 'blogs');
    await this.changed(blog, blog);
    return saved;
  }

  async create(input: BlogInput & { title: string }, right: PublishRight & FieldReader): Promise<Blog> {
    assertMayChangeLive(right, 'always');
    const base = blogHandleFrom(input.handle?.trim() || input.title);
    const wanted = { base, taken: await this.blogs.takenHandles(base) };
    const listing = input.seo ? mergeListing(EMPTY_SEO, input.seo) : null;
    if (listing) assertSeoValid(listing);

    const blog: Blog = {
      id: randomUUID(),
      title: titleOf(input.title),
      handle: freeHandle(wanted.base, wanted.taken),
      // New blogs take no comments until somebody decides to moderate them.
      commentPolicy: input.commentPolicy ?? 'closed',
      templateSuffix: cleanTemplateSuffix(input.templateSuffix),
      version: 1,
    };
    assertBlogValid(blog);
    const fields = await this.extras.fields?.prepare(null, input.fields, right);
    const saved = await writeNamed(wanted, (handle) =>
      this.index.saving({ kind: 'blog' }, blog.id, async () => {
        const inserted = await this.blogs.insert({ ...blog, handle });
        if (fields) await this.extras.fields!.write(blog.id, fields);
        if (listing) await writeSeo(this.extras.seo, blog.id, listing, 'blogs');
        return inserted;
      }),
    );
    await this.extras.toolkit?.emit(CONTENT_EVENTS.blogCreated, {
      blogId: saved.id,
      handle: saved.handle,
    });
    return saved;
  }

  /** Renames a blog. The title alone; see `update` for the rest. */
  rename(id: string, version: number, title: string, right: PublishRight): Promise<Blog> {
    return this.update(id, version, { title }, right);
  }

  /**
   * Saves a blog.
   *
   * Its handle is a segment of every address underneath it. The redirects are
   * written by whoever listens to `content.blog.updated`, which carries both
   * handles and what the merchant chose; writing them here too would be two
   * writers for one rule. Unlike a new blog's, a handle asked for here is
   * refused when it is taken: `news-2` is not what somebody who typed `news`
   * into an existing blog meant.
   */
  async update(
    id: string,
    version: number,
    patch: BlogInput,
    right: PublishRight & FieldReader,
  ): Promise<Blog> {
    assertMayChangeLive(right, 'always');
    const current = await this.get(id);
    const listing = patch.seo
      ? mergeListing(await readSeo(this.extras.seo, id), patch.seo)
      : null;
    if (listing) assertSeoValid(listing);

    let handle = current.handle;
    // An address that is not touched is never spelled again.
    const typed = patch.handle?.trim() ?? '';
    const asked = typed !== '' && typed !== current.handle ? blogHandleFrom(typed) : current.handle;
    const taken = () =>
      new ContentInvariantError('handle', `another blog already lives at ${asked}`, 'blog.handle.taken', { handle: asked });
    if (asked !== current.handle) {
      if ((await this.blogs.takenHandles(asked)).has(asked)) {
        throw taken();
      }
      handle = asked;
    }

    const next: Blog = {
      ...current,
      handle,
      title: patch.title === undefined ? current.title : titleOf(patch.title),
      commentPolicy: patch.commentPolicy ?? current.commentPolicy,
      templateSuffix:
        patch.templateSuffix === undefined
          ? (current.templateSuffix ?? null)
          : cleanTemplateSuffix(patch.templateSuffix),
      version: version + 1,
    };
    assertBlogValid(next);
    const fields = await this.extras.fields?.prepare(id, patch.fields, right);
    const saved = await this.index.saving({ kind: 'blog' }, id, async () => {
      const updated = await this.write(next, version);
      if (fields) await this.extras.fields!.write(id, fields);
      if (listing) await writeSeo(this.extras.seo, id, listing, 'blogs');
      return updated;
    }).catch((error: unknown) => {
      // The database may hold two spellings to be one.
      throw handle !== current.handle && isDuplicateKey(error) ? taken() : error;
    });
    if (saved.handle !== current.handle) {
      await rememberHandle(this.extras.earlier, right, { kind: 'blog', was: current.handle, subjectId: id });
    }

    /** A translation is only as current as its source (**B53-005**). */
    await markTranslationsOutdated(
      { port: this.translations, fields: BLOG_TRANSLATABLE_FIELDS },
      saved.id,
      [
        ...(current.title !== saved.title ? ['title'] : []),
        ...(current.handle !== saved.handle ? ['handle'] : []),
      ],
    );

    await this.changed(current, saved, patch);
    return saved;
  }

  /**
   * Deletes a blog that has no posts.
   *
   * A post cannot be reached without its blog, so one with posts is refused and
   * never cascades. `moveTo` files them under another blog first; a failure half
   * way leaves a blog with fewer posts, which can be tried again, and never
   * posts with no blog.
   */
  async delete(
    id: string,
    options: { readonly moveTo?: string },
    right: PublishRight,
  ): Promise<void> {
    assertMayChangeLive(right, 'always');
    const blog = await this.get(id);
    if (!this.extras.remove || !this.extras.posts) {
      throw Object.assign(new Error('This store cannot delete blogs.'), {
        status: 500,
        code: 'internal_error',
      });
    }

    if (options.moveTo) {
      if (options.moveTo === id) {
        throw new ContentInvariantError(
          'moveTo',
          'choose a different blog',
          'blog.move.sameBlog',
        );
      }
      await this.get(options.moveTo);
      await this.extras.posts.moveTo(id, options.moveTo, right);
    }
    // Counted after a move as well: a post written meanwhile is still a post.
    const count = await this.extras.posts.countIn(id);
    if (count > 0) throw new BlogNotEmptyError(count);

    const { remove } = this.extras;
    await this.index.removing({ kind: 'blog' }, id, () => remove(id));
    // Its posts moved, and a theme still names them by this blog.
    await rememberHandle(this.extras.earlier, right, { kind: 'blog', was: blog.handle, subjectId: id });
    await this.extras.toolkit?.emit(CONTENT_EVENTS.blogDeleted, {
      blogId: id,
      handle: blog.handle,
    });
  }

  private async changed(before: Blog, after: Blog, choice: BlogInput = {}): Promise<void> {
    await this.extras.toolkit?.emit(CONTENT_EVENTS.blogUpdated, {
      blogId: after.id,
      handle: after.handle,
      previousHandle: before.handle,
      createRedirect: choice.createRedirect === true,
      createPostRedirects: choice.createPostRedirects === true,
    });
  }

  private get index(): FieldIndex {
    return this.extras.index ?? NO_INDEX;
  }

  private async write(next: Blog, expected: number): Promise<Blog> {
    try {
      return await this.blogs.update(next, expected);
    } catch (error) {
      if (!(error instanceof Error) || error.name !== 'StaleWriteError') throw error;
      const current = await this.blogs.findById(next.id);
      throw new BlogConflictError(next.id, expected, current?.version ?? expected);
    }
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
    right: PublishRight,
    revisions?: TranslationRevisions,
  ): Promise<BlogTranslations> {
    assertMayChangeLive(right, 'always');
    const blog = await this.get(id);

    const before = this.translations ? await this.translations.forOwner(id, locale) : {};

    const saved = await writeTranslations(
      this.translationSubject(blog), id, locale, { ...values, ...cleanTranslatedHandle(values) }, revisions,
    );
    await this.changed(blog, blog);

    const was = before.handle?.value?.trim() ?? '';
    const now = saved.entries.find((entry) => entry.field === 'handle')?.value.trim() ?? '';
    if (!this.recordRedirect || was === '' || now === '' || was === now) return saved;

    return {
      ...saved,
      addressFanOut: await this.fanOut(locale.trim().toLowerCase(), was, now, id, locale),
    };
  }

  /** One rule for the index and one per live post, counted. */
  private async fanOut(
    prefix: string,
    was: string,
    now: string,
    id: string,
    locale: string,
  ): Promise<BlogAddressFanOut> {
    const root = prefix === '' ? '' : `/${prefix}`;
    const addresses = this.postAddresses ? await this.postAddresses(id, locale) : [];
    const moves: readonly (readonly [string, string])[] = [
      [`${root}/blogs/${was}`, `${root}/blogs/${now}`],
      ...addresses.map(
        (post) => [`${root}/blogs/${was}/${post}`, `${root}/blogs/${now}/${post}`] as const,
      ),
    ];

    let written = 0;
    const skipped: string[] = [];
    for (const [from, to] of moves) {
      try {
        if (!this.recordRedirect) throw new Error('nowhere to record a redirect');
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
    return { written, skipped };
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

function titleOf(raw: string): string {
  const title = raw.trim();
  if (title.length === 0) {
    throw new ContentInvariantError('title', 'is required', 'blog.title.required');
  }
  if (title.length > BLOG_TITLE_MAX) {
    throw new ContentInvariantError(
      'title',
      `must be ${BLOG_TITLE_MAX} characters or fewer`,
      'blog.title.tooLong',
      { max: BLOG_TITLE_MAX },
    );
  }
  return title;
}

/** `Summer & Linen` answers at `summer-linen`. */
function blogHandleFrom(raw: string): string {
  return handleFrom(raw) || 'blog';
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
export function defined<T extends object>(patch: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(patch).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
}
