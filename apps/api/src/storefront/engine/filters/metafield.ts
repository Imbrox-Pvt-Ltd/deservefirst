/**
 * Storefront · engine/filters/metafield.ts
 * Rendering a metafield without the theme knowing its type.
 *
 * A metafield is a typed value a merchant attached to a product — a care
 * instruction, a size chart, a rating. The theme writes
 * `{{ product.metafields.custom.care | metafield_tag }}` and gets markup
 * appropriate to whatever type the merchant chose, which is the only way a
 * theme can render fields it was not written for.
 *
 * `metafield_text` is the same value as words. Only rich text holds markup, so
 * only rich text loses it: `<cream>` in any other field is what somebody typed,
 * and is given escaped, which `escape` then leaves as it is. Both take the type
 * from the value rather than guessing from its shape.
 *
 * Every element names its kind in a class, `metafield-date`, and a list in
 * `metafield-date-array`, for stylesheets to reach.
 * Layer: engine.
 */

import type { RenderContext } from '../context';
import { shownDate } from '../dates';
import { attributes, escapeHtml } from '../markup';
import { stringify, type FilterGroup } from '../types';

export interface MetafieldValue {
  readonly type?: string;
  readonly value?: unknown;
}

function asMetafield(value: unknown): MetafieldValue | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object' && ('type' in value || 'value' in value)) {
    return value as MetafieldValue;
  }
  // A bare value still renders; a theme reading `.value` directly then piping
  // it here is common enough that refusing would be unhelpful.
  return { type: 'single_line_text_field', value };
}

/**
 * A field that points at an entry or a file has to be fetched first. Every
 * other kind is answered at once, as the engine's other filters are.
 */
function rendered(value: unknown, render: (field: MetafieldValue) => string | Promise<string>): string | Promise<string> {
  const field = asMetafield(value);
  if (!field) return '';
  const held = field.value;
  const { type } = field;
  return held instanceof Promise
    ? held.then((found: unknown) => render({ type, value: found }))
    : render({ type, value: held });
}

/** A file from the library: a picture, or a link to anything else. */
function fileTag(value: unknown): string {
  if (!value || typeof value !== 'object') return '';
  const file = value as { src?: unknown; url?: unknown; alt?: unknown; name?: unknown; width?: unknown; height?: unknown };
  if (typeof file.src === 'string') {
    const size = file.width && file.height ? ` width="${Number(file.width)}" height="${Number(file.height)}"` : '';
    return `<img src="${escapeHtml(file.src)}" alt="${escapeHtml(stringify(file.alt))}"${size} loading="lazy" class="metafield-file_reference">`;
  }
  return linkTag('file_reference', file.url, file.name);
}

const linkTag = (type: string, url: unknown, words: unknown): string =>
  `<a${attributes({ href: stringify(url), class: `metafield-${type}` })}>${escapeHtml(stringify(words))}</a>`;

/** How one value is held: an item of a list says its kind itself. `html` is markup already. */
type Hold = (type: string, html: string) => string;
const inItem: Hold = (_type, html) => html;
const inElement: Hold = (type, html) => {
  const tag = type === 'rich_text_field' ? 'div' : 'span';
  return html === '' ? '' : `<${tag}${attributes({ class: `metafield-${type}` })}>${html}</${tag}>`;
};

/** Something with a name and, when it has one, a page: an entry, a post, a page or a blog. */
interface Named {
  readonly title?: unknown;
  readonly url?: unknown;
  readonly system?: { readonly url?: unknown };
}

const itemType = (type: string | undefined): string => (type ?? '').replace(/^list\./, '');
const listed = (value: unknown): readonly unknown[] | null => (Array.isArray(value) ? value : null);
const isEntry = (value: unknown): boolean => typeof (value as Named | null)?.system === 'object';

/** What a field of any content points at may be a file, which has a name and no title. */
const isFile = (value: unknown): boolean => {
  const { src, name, title } = value as { src?: unknown; name?: unknown; title?: unknown };
  return !isEntry(value) && (typeof src === 'string' || (typeof name === 'string' && !title));
};

/** An entry is named by its text; a post, a page or a blog by its title. */
const nameOf = (value: unknown): string => stringify(isEntry(value) ? value : ((value as Named).title ?? value));

async function recordTag(type: string, value: unknown, hold: Hold): Promise<string> {
  // Another record's address can need its blog, which is read when it is asked.
  const url = stringify(await (isEntry(value) ? (value as Named).system?.url : (value as Named).url));
  return url === '' ? hold(type, escapeHtml(nameOf(value))) : linkTag(type, url, nameOf(value));
}

/** One value as plain text. */
function textOfOne(type: string, value: unknown): string {
  if (value === null || value === undefined) return '';
  if (type === 'file_reference' || (type === 'mixed_reference' && isFile(value))) {
    const file = value as { alt?: unknown; name?: unknown };
    return stringify(file.name ?? file.alt);
  }
  if (type === 'rich_text_field') {
    // slow-pattern: on a render thread, which is stopped when a page takes too long.
    return stringify(value).replace(/<[^>]*>/g, '');
  }
  if (type === 'money' && typeof value === 'object') {
    const money = value as { amount?: unknown; currency_code?: unknown };
    return `${stringify(money.amount)} ${stringify(money.currency_code)}`.trim();
  }
  if (type === 'rating' && typeof value === 'object') return stringify((value as { rating?: unknown }).rating);
  if (type === 'link' && typeof value === 'object') return stringify((value as { text?: unknown }).text);
  if (type.endsWith('_reference')) return nameOf(value);
  return stringify(value);
}

/** The plain text of a metafield, whatever its type. Not escaped. */
export function textOf(field: MetafieldValue): string {
  const type = itemType(field.type);
  const values = listed(field.value);
  return values ? values.map((one) => textOfOne(type, one)).join(', ') : textOfOne(type, field.value);
}

/** One value as markup. Everything is escaped but rich text, which is already markup. */
function tagOfOne(type: string, value: unknown, locale: string, hold: Hold): string | Promise<string> {
  if (value === null || value === undefined || value === '') return '';
  switch (type) {
    case 'file_reference':
      return fileTag(value);
    /**
     * It arrives as HTML the merchant authored through a controlled editor, so
     * it is emitted as-is — escaping it would show tags on the page. That makes
     * the editor's own sanitising the boundary, which is where it belongs: this
     * filter cannot tell safe markup from unsafe.
     */
    case 'rich_text_field':
      return hold(type, stringify(value));
    case 'multi_line_text_field':
      return hold(type, escapeHtml(stringify(value)).replace(/\r\n|\r|\n/g, '<br />\n'));
    case 'url':
      return linkTag(type, value, value);
    case 'link': {
      const { url, text } = value as { url?: unknown; text?: unknown };
      return linkTag(type, url, text);
    }
    case 'date':
    case 'date_time':
      return `<time${attributes({ datetime: stringify(value), class: `metafield-${type}` })}>${escapeHtml(shownDate(stringify(value), type, locale))}</time>`;
    case 'mixed_reference':
      return isFile(value) ? fileTag(value) : recordTag(type, value, hold);
    case 'metaobject_reference':
    case 'page_reference':
    case 'article_reference':
    case 'blog_reference':
      return recordTag(type, value, hold);
    default:
      return hold(type, escapeHtml(textOfOne(type, value)));
  }
}

export interface TagOptions {
  /** Whose way of writing a date. */
  readonly locale: string;
  /** A list whose order says something is numbered. */
  readonly ordered?: boolean;
}

export function tagOf(field: MetafieldValue, { locale, ordered = false }: TagOptions): string | Promise<string> {
  const type = itemType(field.type);
  const values = listed(field.value);
  if (!values) return tagOfOne(type, field.value, locale, inElement);
  if (values.length === 0) return '';
  const items = values.map((one) => tagOfOne(type, one, locale, inItem));
  const tag = ordered ? 'ol' : 'ul';
  const kind = attributes({ class: `metafield-${type}` });
  const list = (all: readonly string[]) =>
    `<${tag}${attributes({ class: `metafield-${type}-array` })}>${all.map((one) => `<li${kind}>${one}</li>`).join('')}</${tag}>`;
  return items.some((one) => one instanceof Promise) ? Promise.all(items).then(list) : list(items as string[]);
}

/** Words for a page: never markup, and marked so that `escape` does not do it again. */
function wordsFor(context: Pick<RenderContext, 'escaped'>, field: MetafieldValue): string {
  const text = textOf(field);
  if (!/[<>]/.test(text)) return text;
  // Quotes as the engine writes them: `escape_once` knows no other way and would escape it again.
  const safe = escapeHtml(text).replaceAll('&quot;', '&#34;');
  context.escaped?.add(safe);
  return safe;
}

export const metafieldFilters: FilterGroup = {
  name: 'metafield',
  filters: [
    {
      name: 'metafield_tag',
      returnsHtml: true,
      apply: (context, value, { named }) =>
        rendered(value, (field) => tagOf(field, { locale: context.locale, ordered: named.list_format === 'ordered' })),
    },
    { name: 'metafield_text', apply: (context, value) => rendered(value, (field) => wordsFor(context, field)) },
  ],
};
