/**
 * Storefront · domain/drops/content.ts
 * Pages, blogs, articles and comments.
 *
 * The one rule worth stating: a drop never decides whether something is
 * publishable, it only reports what it was handed. `page.published_at` is here
 * because themes render it; the decision that an unpublished page is not served
 * belongs to the route that loaded it, where it can be made once instead of
 * hoped for in every template.
 *
 * A theme that could reach a draft would be a content leak, and the reason it
 * cannot is that the loader never returns one — not that every theme remembers
 * to check.
 * Layer: domain (pure).
 */

import { publicName, withParagraphs } from '@deservefirst/contracts';

import { defineDrop, dropList, type DropContext } from './define';
import { imageDrop, type ImageRow } from './catalog';
import { ownFields } from './custom-fields';
import { escapeVisitorText, visitorTextToHtml } from '../comment-form';
import { openingOf, plainText } from '../plain-text';
import { asSent } from '../redirects';
import { storeMoment } from '../store-moment';

export interface PageRow {
  readonly id: string;
  readonly handle: string;
  readonly title: string;
  readonly body?: string | null;
  /** Its address, when it is not a page's own: an entry shown as a page. */
  readonly url?: string | null;
  readonly templateSuffix?: string | null;
  readonly author?: string | null;
  readonly createdAt?: string | Date | null;
  readonly publishedAt?: string | Date | null;
  readonly updatedAt?: string | Date | null;
}

export interface BlogRow {
  readonly id: string;
  readonly handle: string;
  readonly title: string;
  readonly commentPolicy?: string | null;
  readonly updatedAt?: string | Date | null;
  /**
   * The post currently being read, when this blog is in scope beside one.
   *
   * Carried on the blog rather than looked up from the article, because
   * `blog.next_article` is asked OF the blog — the drop has no other way to
   * know which post the page is about.
   */
  readonly currentArticleId?: string | null;
  readonly templateSuffix?: string | null;
  /** The tags this page is narrowed to, as the merchant spells them. */
  readonly currentTags?: readonly string[] | null;
}

export interface ArticleRow {
  readonly id: string;
  readonly blogId: string;
  readonly handle: string;
  readonly title: string;
  readonly body?: string | null;
  readonly excerpt?: string | null;
  readonly author?: string | null;
  readonly imageId?: string | null;
  /** The post's own image, carried on its row. */
  readonly image?: ImageRow | null;
  readonly templateSuffix?: string | null;
  readonly tags?: readonly string[] | null;
  readonly createdAt?: string | Date | null;
  readonly publishedAt?: string | Date | null;
  readonly updatedAt?: string | Date | null;
  readonly commentCount?: number | null;
}

export interface CommentRow {
  readonly id: string;
  readonly author: string;
  readonly content: string;
  readonly status?: string | null;
  readonly createdAt?: string | Date | null;
  readonly updatedAt?: string | Date | null;
  /** The post this is under, which only the article can say. */
  readonly articleUrl?: string | null;
}

/** `closed`, `disabled` and anything unrecognised all mean no comments. */
function takesComments(policy: string | null | undefined): boolean {
  return policy === 'open' || policy === 'moderated';
}

export const pageDrop = defineDrop<PageRow>('page', {
  object_type: () => 'page',
  id: (page) => page.id,
  handle: (page) => page.handle,
  title: (page) => page.title,
  content: (page) => page.body ?? '',
  author: (page, context) => publicName(page.author) ?? context.shopName ?? '',
  url: (page, context) => `${context.rootPath ?? ''}${asSent(page.url ?? `/pages/${page.handle}`)}`,
  template_suffix: (page) => page.templateSuffix ?? null,
  published_at: (page, context) => storeMoment(page.publishedAt, context.timeZone),
  created_at: (page, context) => storeMoment(page.createdAt, context.timeZone),
  updated_at: (page, context) => storeMoment(page.updatedAt, context.timeZone),
  metafields: (page, context) => ownFields('Page', page.id, context),
});

export const commentDrop = defineDrop<CommentRow>('comment', {
  id: (comment) => comment.id,
  // Both written by a stranger and printed bare by themes, so both leave here safe.
  // A visitor who typed an address as their name did not mean to publish it.
  author: (comment) => escapeVisitorText(publicName(comment.author) ?? ''),
  content: (comment) => visitorTextToHtml(comment.content),
  /**
   * No email address, ever.
   *
   * A comment carries the address its author submitted, and a theme rendering a
   * comment list would publish every one of them to anybody who reads the page.
   * Themes have never needed it; the merchant sees it in the admin.
   */
  status: (comment) => comment.status ?? 'published',
  created_at: (comment, context) => storeMoment(comment.createdAt, context.timeZone),
  updated_at: (comment, context) => storeMoment(comment.updatedAt ?? comment.createdAt, context.timeZone),
  url: (comment) => `${comment.articleUrl ?? ''}#${comment.id}`,
});

/** An article's address. See the note on `url` for why this awaits. */
async function urlOfArticle(article: ArticleRow, context: DropContext): Promise<string> {
  const load = context.load.blogOfArticle as
    | ((id: string) => BlogRow | null | Promise<BlogRow | null>)
    | undefined;
  const handle = (await load?.(article.blogId))?.handle;
  const root = context.rootPath ?? '';
  return `${root}${asSent(handle ? `/blogs/${handle}/${article.handle}` : `/articles/${article.handle}`)}`;
}

async function commentPolicyOf(article: ArticleRow, context: DropContext): Promise<string | null> {
  const load = context.load.commentPolicyOfArticle as
    | ((blogId: string) => string | Promise<string>)
    | undefined;
  return (await load?.(article.blogId)) ?? null;
}

/**
 * Never an address, whatever the row holds: the second line of defence behind
 * the service that refuses to store one. The shop speaks for the unnamed.
 */
function bylineOf(article: ArticleRow, context: DropContext): string {
  return publicName(article.author) ?? context.shopName ?? '';
}

export const articleDrop = defineDrop<ArticleRow>('article', {
  object_type: () => 'article',

  /**
   * The person who wrote it, as a record rather than a string.
   *
   * Themes read `article.user.name`, so a bare string answers `.name` with
   * nothing and the byline disappears. `author` stays a string beside it,
   * because themes read that too.
   */
  user: (article, context) => {
    const name = bylineOf(article, context);
    const [first = '', ...rest] = publicName(article.author) === null ? [name] : name.split(' ');
    return { name, first_name: first, last_name: rest.join(' ') };
  },
  id: (article) => article.id,
  metafields: (article, context) => ownFields('Article', article.id, context),
  handle: (article) => article.handle,
  title: (article) => article.title,
  content: (article) => article.body ?? '',
  /**
   * A written excerpt if there is one, otherwise the opening of the body.
   *
   * `excerpt_or_content` is what themes actually use in a card, and having it
   * here means one behaviour rather than each theme's own truncation.
   */
  excerpt: (article) => article.excerpt ?? '',
  excerpt_or_content: (article) =>
    article.excerpt && article.excerpt.trim() !== '' ? article.excerpt : (article.body ?? ''),
  author: bylineOf,
  /**
   * Read when a theme asks. A blog page that prints no tags should not pay a
   * query per post to find them.
   */
  tags: async (article, context) => {
    if (article.tags) return article.tags;
    const load = context.load.tagsOfArticle as
      | ((id: string) => readonly string[] | Promise<readonly string[]>)
      | undefined;
    return (await load?.(article.id)) ?? [];
  },
  template_suffix: (article) => article.templateSuffix ?? null,

  /**
   * The post's own image.
   *
   * Built with `imageDrop` directly rather than through an injected builder.
   * The builder was never wired, so this returned the loader's raw promise and
   * a theme reading `article.image.src` got a database row rather than an
   * image — and because the loader is a promise, the `if (!image)` guard above
   * it could never be false either.
   *
   * The post carries its image on its own row, address included. `imageId` is
   * the older shape, for a source that only knows which image it is.
   */
  image: async (article, context) => {
    if (article.image) return imageDrop(article.image, context);
    if (!article.imageId) return null;
    const load = context.load.image as
      | ((id: string) => ImageRow | null | Promise<ImageRow | null>)
      | undefined;
    const image = await load?.(article.imageId);
    return image ? imageDrop(image, context) : null;
  },

  comments: async (article, context) => {
    const load = context.load.commentsOfArticle as
      | ((id: string) => readonly CommentRow[] | Promise<readonly CommentRow[]>)
      | undefined;
    const rows = (await load?.(article.id)) ?? [];
    if (rows.length === 0) return dropList(commentDrop, [], context);
    const articleUrl = await urlOfArticle(article, context);
    return dropList(commentDrop, rows.map((row) => ({ ...row, articleUrl })), context);
  },
  comments_count: async (article, context) => {
    const load = context.load.commentCountOfArticle as
      | ((blogId: string, id: string) => number | Promise<number>)
      | undefined;
    return (await load?.(article.blogId, article.id)) ?? article.commentCount ?? 0;
  },
  comments_enabled: async (article, context) => takesComments(await commentPolicyOf(article, context)),
  moderated: async (article, context) => (await commentPolicyOf(article, context)) === 'moderated',
  /** Where a comment form posts. */
  comment_post_url: async (article, context) => `${await urlOfArticle(article, context)}/comments`,

  /**
   * An article's address, which comes from its blog rather than from itself.
   *
   * Awaited, because the loaders are promises behind a synchronous signature.
   * Reading `.handle` straight off the returned value took the property off a
   * Promise, got `undefined` and fell through to `/articles/<handle>` — a route
   * that does not exist — so every link to a post, from a blog index or from
   * search, was a 404.
   */
  url: urlOfArticle,
  /**
   * When the post was written, as distinct from when it went live.
   *
   * Themes date a post with whichever they can get; falling back to the
   * publish date is better than a blank byline on every article.
   */
  created_at: (article, context) => storeMoment(article.createdAt ?? article.publishedAt, context.timeZone),
  published_at: (article, context) => storeMoment(article.publishedAt, context.timeZone),
  updated_at: (article, context) => storeMoment(article.updatedAt, context.timeZone),

  /**
   * The excerpt as words, or the opening of the body where nothing was written.
   *
   * Text and not markup, so a theme escapes it once, like a title.
   */
  summary: (article) =>
    openingOf(plainText(article.excerpt ?? '') || plainText(article.body ?? ''), 320),
});

/** The neighbours of the article being read, or none if there is not one. */
async function adjacentOf(
  blog: BlogRow,
  context: DropContext,
): Promise<{ previous: ArticleRow | null; next: ArticleRow | null }> {
  if (!blog.currentArticleId) return { previous: null, next: null };
  const load = context.load.adjacentArticles as
    | ((blogId: string, articleId: string) => Promise<{
        previous: ArticleRow | null;
        next: ArticleRow | null;
      }>)
    | undefined;
  return (await load?.(blog.id, blog.currentArticleId)) ?? { previous: null, next: null };
}

export interface PolicyRow {
  readonly id: string;
  /** Which policy this is — themes address them by kind, not by handle. */
  readonly policyType: string;
  readonly handle: string;
  readonly title: string;
  readonly body?: string | null;
}

export const policyDrop = defineDrop<PolicyRow>('policy', {
  id: (policy) => policy.id,
  title: (policy) => policy.title,
  /** The rendered policy. Themes test it for blank before linking. */
  body: (policy) => withParagraphs(policy.body ?? ''),
  handle: (policy) => policy.handle,
  url: (policy, context) => `${context.rootPath ?? ''}/policies/${policy.handle}`,
});

export const blogDrop = defineDrop<BlogRow>('blog', {
  id: (blog) => blog.id,
  metafields: (blog, context) => ownFields('Blog', blog.id, context),
  handle: (blog) => blog.handle,
  title: (blog) => blog.title,
  url: (blog, context) => `${context.rootPath ?? ''}${asSent(`/blogs/${blog.handle}`)}`,
  comments_enabled: (blog) => takesComments(blog.commentPolicy),
  template_suffix: (blog) => blog.templateSuffix ?? null,
  moderated: (blog) => blog.commentPolicy === 'moderated',

  /**
   * The blog's posts. Awaited for the same reason `article.url` is — a
   * `dropList` built over a Promise is a list of nothing, which is what a blog
   * index rendered: its title, its layout, and no posts.
   */
  articles: async (blog, context) => {
    const load = context.load.articlesOfBlog as
      | ((
          id: string,
          tags?: readonly string[],
        ) => readonly ArticleRow[] | Promise<readonly ArticleRow[]>)
      | undefined;
    const tags = blog.currentTags ?? [];
    const rows = tags.length > 0 ? await load?.(blog.id, tags) : await load?.(blog.id);
    return dropList(articleDrop, rows ?? [], context);
  },
  articles_count: async (blog, context) => {
    const load = context.load.articleCountOfBlog as
      | ((id: string) => number | Promise<number>)
      | undefined;
    return (await load?.(blog.id)) ?? 0;
  },
  /**
   * The posts either side of the one being read.
   *
   * Only meaningful on an article page — a blog index has no "current" post —
   * so the article's id travels on the blog row the article page puts in
   * scope. Null everywhere else, which is what the theme's guard expects.
   */
  previous_article: async (blog, context) => {
    const neighbours = await adjacentOf(blog, context);
    return neighbours.previous ? articleDrop(neighbours.previous, context) : null;
  },
  next_article: async (blog, context) => {
    const neighbours = await adjacentOf(blog, context);
    return neighbours.next ? articleDrop(neighbours.next, context) : null;
  },

  all_tags: async (blog, context) => {
    const load = context.load.tagsOfBlog as
      | ((id: string) => readonly string[] | Promise<readonly string[]>)
      | undefined;
    return (await load?.(blog.id)) ?? [];
  },
});
