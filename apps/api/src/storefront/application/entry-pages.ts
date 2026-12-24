/**
 * Storefront · application/entry-pages.ts
 * An entry, and the list of a content type, as pages.
 *
 * A theme with a template for them draws its own. Every other theme was
 * written before content types and has only a `page` template, so what it is
 * given here is a page: a title, and a body made of the entry's own fields.
 * The same body is what a feed carries.
 * Layer: application.
 */

import { formatStoreTime, isListKind, itemKind, referencesIn, storefrontPaths, type ReferenceKind } from '@deservefirst/contracts';

import type { StorefrontData } from '../api/storefront-ports';
import {
  asSent,
  entryAsPage,
  listTitleOf,
  descriptionOfWords,
  metaDescriptionFrom,
  safeUrl,
  type ContentTypeRow,
  type LibraryFileRow,
  type MetafieldRow,
  type PageRow,
  type PublicEntry,
} from '../domain';
import { escapeHtml } from '../engine/markup';
import { shopperMessage } from './shopper-messages';

type Reader = Pick<
  StorefrontData,
  'libraryFiles' | 'publishedEntries' | 'referencedPages' | 'referencedArticles' | 'referencedBlogs'
>;

/** One entry of a feed or one page may name many files; this is where reading them stops. */
const MOST_REFERENCES = 250;

const textIn = (field: MetafieldRow | undefined): string =>
  typeof field?.value === 'string' ? field.value : '';

/** What a search listing says of an entry nobody wrote one for. */
export function entryListing(type: ContentTypeRow, entry: PublicEntry): { title: string; description: string } {
  const { seoTitleKey, seoDescriptionKey } = type.settings;
  const words = (field: MetafieldRow | undefined) =>
    field?.type === 'rich_text_field' ? metaDescriptionFrom(textIn(field)) : descriptionOfWords(textIn(field));
  const chosen = (key: string | null) => (key === null ? '' : words(entry.fields[key]));
  // Failing the field that was chosen, the first one long enough to be prose.
  const prose = type.fields.find(({ key, type: kind }) => (kind === 'rich_text' || kind === 'multi_line_text') && textIn(entry.fields[key]) !== '');
  return {
    title: chosen(seoTitleKey) || entry.name,
    description: chosen(seoDescriptionKey) || (prose ? words(entry.fields[prose.key]) : ''),
  };
}

/** The picture of an entry, when its type names a field for one and it holds an image. */
export async function entryImage(type: ContentTypeRow, entry: PublicEntry, data: Reader): Promise<LibraryFileRow | null> {
  const { thumbnailKey } = type.settings;
  const id = thumbnailKey === null ? '' : textIn(entry.fields[thumbnailKey]);
  if (id === '') return null;
  const [file] = await data.libraryFiles([id]);
  return file && file.mimeType.startsWith('image/') ? file : null;
}

/** Where, and in whose language and time, a body is being read. */
export interface Reading {
  /** What comes before a path: a language, or a whole origin in a feed. */
  readonly prefix: string;
  readonly locale: string;
  readonly timeZone: string;
}

const wrapped = (tag: string, html: string): string => (html === '' ? '' : `<${tag}>${html}</${tag}>`);

const paragraphs = (text: string): string =>
  text
    .split(/\n{2,}/)
    .filter((part) => part.trim() !== '')
    .map((part) => `<p>${escapeHtml(part.trim()).replace(/\n/g, '<br>')}</p>`)
    .join('');

const link = (href: string, words: string): string => `<a href="${escapeHtml(asSent(href))}">${escapeHtml(words)}</a>`;

/**
 * The fields of an entry as markup, in the order of its type.
 *
 * The field that names it is the page's title, so it is not said twice. What
 * this does not know how to draw is left out rather than printed as code.
 */
export async function entryBody(
  type: ContentTypeRow,
  entry: PublicEntry,
  data: Reader,
  reading: Reading,
): Promise<string> {
  const shown = type.fields.filter(({ key }) => key !== entry.nameKey && (entry.fields[key]?.value ?? null) !== null);
  const pointed = shown.flatMap(({ key, type: kind }) => referencesIn(kind, entry.fields[key]!.value)).slice(0, MOST_REFERENCES);
  const wanted = (kind: ReferenceKind) => [...new Set(pointed.filter((one) => one.kind === kind).map(({ id }) => id))];
  const [files, entries, pages, articles] = await Promise.all([
    data.libraryFiles(wanted('file')),
    data.publishedEntries(wanted('entry')),
    data.referencedPages(wanted('page')),
    data.referencedArticles(wanted('article')),
  ]);
  // A post is found under its blog, whether or not a field names that blog too.
  const blogs = await data.referencedBlogs([...new Set([...wanted('blog'), ...articles.map(({ blogId }) => blogId)])]);
  const blogOf = new Map(blogs.map(({ id, handle }) => [id, handle]));
  const places = new Map<string, { readonly name: string; readonly url: string | null }>([
    ...entries.map(({ id, name, url }) => [`entry:${id}`, { name, url }] as const),
    ...pages.map(({ id, title, handle }) => [`page:${id}`, { name: title, url: storefrontPaths.page(handle) }] as const),
    ...articles.flatMap(({ id, title, blogId, handle }) =>
      blogOf.has(blogId) ? [[`article:${id}`, { name: title, url: storefrontPaths.blogPost(blogOf.get(blogId)!, handle) }] as const] : []),
    ...blogs.map(({ id, title, handle }) => [`blog:${id}`, { name: title, url: storefrontPaths.blog(handle) }] as const),
  ]);
  /** An address inside the store is read in the language of the page. One that only looks inside it leads nowhere. */
  const here = (url: string): string => {
    const safe = /^[\\/]{2}/.test(url) ? '' : safeUrl(url);
    return safe.startsWith('/') ? `${reading.prefix}${safe}` : safe;
  };

  /** What a value points at, by name; nothing for what a visitor could not open. */
  const referred = (kind: string, value: unknown): string => {
    const [target] = referencesIn(kind, value);
    if (!target) return '';
    if (target.kind !== 'file') {
      const place = places.get(`${target.kind}:${target.id}`);
      if (!place) return '';
      return place.url === null ? escapeHtml(place.name) : link(here(place.url), place.name);
    }
    const file = files.find(({ id }) => id === target.id);
    if (!file) return '';
    const size = file.width && file.height ? ` width="${file.width}" height="${file.height}"` : '';
    return file.mimeType.startsWith('image/')
      ? `<img src="${escapeHtml(file.src)}" alt="${escapeHtml(file.alt)}"${size} loading="lazy">`
      : link(file.src, file.name);
  };

  const one = (kind: string, value: unknown): string => {
    const text = typeof value === 'object' ? '' : String(value);
    switch (kind) {
      case 'single_line_text':
      case 'integer':
      case 'decimal':
      case 'color':
        return escapeHtml(text);
      case 'boolean':
        return escapeHtml(shopperMessage(reading.locale, value === true ? 'storefront.value.yes' : 'storefront.value.no'));
      case 'date':
        // A day, not a moment: the same one everywhere.
        return escapeHtml(formatStoreTime(text, { timeZone: 'UTC', locale: reading.locale }) ?? '');
      case 'date_time':
        return escapeHtml(formatStoreTime(text, { timeZone: reading.timeZone, locale: reading.locale, withTime: true }) ?? '');
      case 'url':
        return here(text) === '' ? '' : link(here(text), text);
      case 'link': {
        const { text: words, url } = value as { text?: unknown; url?: unknown };
        const href = typeof url === 'string' ? here(url) : '';
        return href === '' ? '' : link(href, typeof words === 'string' && words !== '' ? words : href);
      }
      case 'rating': {
        const { value: given, scale_max: of } = value as { value?: unknown; scale_max?: unknown };
        return escapeHtml(`${String(given)}/${String(of)}`);
      }
      default:
        return referred(kind, value);
    }
  };
  const draw = ({ key, type: kind }: { key: string; type: string }): string => {
    const { value } = entry.fields[key]!;
    if (kind === 'multi_line_text') return paragraphs(String(value));
    // Cleaned where it was read.
    if (kind === 'rich_text') return String(value);
    if (!isListKind(kind)) return wrapped('p', one(kind, value));
    const items = (Array.isArray(value) ? value : []).map((item) => wrapped('li', one(itemKind(kind), item)));
    return wrapped('ul', items.join(''));
  };

  return shown
    .map((field) => ({ name: field.name, html: draw(field) }))
    .filter(({ html }) => html !== '')
    .map(({ name, html }) => `<h2>${escapeHtml(name)}</h2>${html}`)
    .join('\n');
}

export async function entryPage(type: ContentTypeRow, entry: PublicEntry, data: Reader, reading: Reading): Promise<PageRow> {
  return { ...entryAsPage(entry), body: await entryBody(type, entry, data, reading) };
}

/** A type's entries as a page: their names, each a link, and the way to the rest. */
export function listPage(
  type: ContentTypeRow,
  list: { readonly entries: readonly PublicEntry[]; readonly page: number; readonly pages: number },
  prefix: string,
  words: { readonly previous: string; readonly next: string; readonly first: string; readonly empty: string; readonly nothing: string },
): PageRow {
  const url = `/pages/${type.settings.address ?? ''}`;
  const at = (page: number) => `${prefix}${url}${page > 1 ? `?page=${page}` : ''}`;
  const past = list.page > Math.max(1, list.pages);
  const turn = [
    // Past the end the way back is to the start, and to no page that is not there.
    past ? link(at(1), words.first) : list.page > 1 ? link(at(list.page - 1), words.previous) : '',
    list.page < list.pages ? link(at(list.page + 1), words.next) : '',
  ].filter((part) => part !== '');
  const items = list.entries.map((entry) => `<li>${entry.url === null ? escapeHtml(entry.name) : link(`${prefix}${entry.url}`, entry.name)}</li>`).join('');
  return {
    id: type.id,
    handle: type.settings.address ?? '',
    title: listTitleOf(type),
    url,
    updatedAt: type.updatedAt,
    body: `${items === '' ? `<p>${escapeHtml(past ? words.nothing : words.empty)}</p>` : `<ul>${items}</ul>`}${turn.length > 0 ? `<p>${turn.join(' ')}</p>` : ''}`,
  };
}
