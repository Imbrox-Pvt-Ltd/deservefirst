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

import { formatStoreTime } from '@deservefirst/contracts';

import type { StorefrontData } from '../api/storefront-ports';
import {
  entryAsPage,
  listTitleOf,
  metaDescriptionFrom,
  safeUrl,
  type ContentTypeRow,
  type LibraryFileRow,
  type MetafieldRow,
  type PageRow,
  type PublicEntry,
} from '../domain';
import { escapeHtml } from '../engine/markup';

type Reader = Pick<StorefrontData, 'libraryFiles' | 'publishedEntries'>;

/** One entry of a feed or one page may name many files; this is where reading them stops. */
const MOST_REFERENCES = 250;

const textIn = (field: MetafieldRow | undefined): string =>
  typeof field?.value === 'string' ? field.value : '';

const idsIn = (value: unknown): readonly string[] =>
  Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : typeof value === 'string' && value !== '' ? [value] : [];

/** What a search listing says of an entry nobody wrote one for. */
export function entryListing(type: ContentTypeRow, entry: PublicEntry): { title: string; description: string } {
  const { seoTitleKey, seoDescriptionKey } = type.settings;
  const chosen = (key: string | null) => (key === null ? '' : metaDescriptionFrom(textIn(entry.fields[key])));
  // Failing the field that was chosen, the first one long enough to be prose.
  const prose = type.fields.find(({ key, type: kind }) => (kind === 'rich_text' || kind === 'multi_line_text') && textIn(entry.fields[key]) !== '');
  return {
    title: chosen(seoTitleKey) || entry.name,
    description: chosen(seoDescriptionKey) || (prose ? metaDescriptionFrom(textIn(entry.fields[prose.key])) : ''),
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

const link = (href: string, words: string): string => `<a href="${escapeHtml(href)}">${escapeHtml(words)}</a>`;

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
  const wanted = (kinds: readonly string[]) =>
    [...new Set(shown.filter((field) => kinds.includes(field.type)).flatMap(({ key }) => idsIn(entry.fields[key]!.value)))].slice(0, MOST_REFERENCES);
  const [files, entries] = await Promise.all([
    data.libraryFiles(wanted(['file_reference', 'list.file_reference'])),
    data.publishedEntries(wanted(['metaobject_reference', 'list.metaobject_reference'])),
  ]);

  const one = (kind: string, value: unknown): string => {
    const text = typeof value === 'object' ? '' : String(value);
    switch (kind) {
      case 'single_line_text':
      case 'integer':
      case 'decimal':
      case 'date':
        return escapeHtml(text);
      case 'date_time':
        return escapeHtml(formatStoreTime(text, { timeZone: reading.timeZone, locale: reading.locale, withTime: true }) ?? '');
      case 'url':
        return text === '' ? '' : link(text, text);
      case 'link': {
        const { text: words, url } = value as { text?: unknown; url?: unknown };
        const href = typeof url === 'string' ? safeUrl(url) : '';
        return href === '' ? '' : link(href, typeof words === 'string' && words !== '' ? words : href);
      }
      case 'rating': {
        const { value: given, scale_max: of } = value as { value?: unknown; scale_max?: unknown };
        return escapeHtml(`${String(given)}/${String(of)}`);
      }
      case 'file_reference': {
        const file = files.find(({ id }) => id === text);
        if (!file) return '';
        const size = file.width && file.height ? ` width="${file.width}" height="${file.height}"` : '';
        return file.mimeType.startsWith('image/')
          ? `<img src="${escapeHtml(file.src)}" alt="${escapeHtml(file.alt)}"${size} loading="lazy">`
          : link(file.src, file.name);
      }
      case 'metaobject_reference': {
        const other = entries.find(({ id }) => id === text);
        if (!other) return '';
        return other.url === null ? escapeHtml(other.name) : link(`${reading.prefix}${other.url}`, other.name);
      }
      default:
        return '';
    }
  };
  const draw = ({ key, type: kind }: { key: string; type: string }): string => {
    const { value } = entry.fields[key]!;
    if (kind === 'multi_line_text') return paragraphs(String(value));
    // Cleaned where it was read.
    if (kind === 'rich_text') return String(value);
    if (!kind.startsWith('list.')) return wrapped('p', one(kind, value));
    const items = (Array.isArray(value) ? value : []).map((item) => wrapped('li', one(kind.slice('list.'.length), item)));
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
  words: { readonly previous: string; readonly next: string },
): PageRow {
  const url = `/pages/${type.settings.address ?? ''}`;
  const at = (page: number) => `${prefix}${url}${page > 1 ? `?page=${page}` : ''}`;
  const turn = [
    list.page > 1 ? link(at(list.page - 1), words.previous) : '',
    list.page < list.pages ? link(at(list.page + 1), words.next) : '',
  ].filter((part) => part !== '');
  const items = list.entries.map((entry) => `<li>${link(`${prefix}${entry.url ?? url}`, entry.name)}</li>`).join('');
  return {
    id: type.id,
    handle: type.settings.address ?? '',
    title: listTitleOf(type),
    url,
    updatedAt: type.updatedAt,
    body: `${items === '' ? '' : `<ul>${items}</ul>`}${turn.length > 0 ? `<p>${turn.join(' ')}</p>` : ''}`,
  };
}
