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
 * `metafield_text` is the same value with the markup stripped, for a `<title>`
 * or a meta description. Both take the type from the value rather than guessing
 * from its shape: a `rating` and a `number_decimal` are both numbers and are
 * not rendered the same way.
 * Layer: engine.
 */

import { escapeHtml } from '../markup';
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
    return `<img src="${escapeHtml(file.src)}" alt="${escapeHtml(stringify(file.alt))}"${size} loading="lazy">`;
  }
  return `<a href="${escapeHtml(stringify(file.url))}">${escapeHtml(stringify(file.name))}</a>`;
}

/** Something with a name and, when it has one, a page: an entry, a post, a page or a blog. */
interface Named {
  readonly title?: unknown;
  readonly url?: unknown;
  readonly system?: { readonly url?: unknown };
}

const itemType = (type: string | undefined): string => (type ?? '').replace(/^list\./, '');
const listed = (value: unknown): readonly unknown[] | null => (Array.isArray(value) ? value : null);
const isEntry = (value: unknown): boolean => typeof (value as Named | null)?.system === 'object';

/** An entry is named by its text; a post, a page or a blog by its title. */
const nameOf = (value: unknown): string => stringify(isEntry(value) ? value : ((value as Named).title ?? value));

async function recordTag(value: unknown): Promise<string> {
  const name = escapeHtml(nameOf(value));
  // Another record's address can need its blog, which is read when it is asked.
  const url = stringify(await (isEntry(value) ? (value as Named).system?.url : (value as Named).url));
  return url === '' ? name : `<a href="${escapeHtml(url)}">${name}</a>`;
}

/** One value as plain text. */
function textOfOne(type: string, value: unknown): string {
  if (value === null || value === undefined) return '';
  if (type === 'file_reference') {
    const file = value as { alt?: unknown; name?: unknown };
    return stringify(file.name ?? file.alt);
  }
  if (type === 'rich_text_field' || type === 'multi_line_text_field') {
    // slow-pattern: on a render thread, which is stopped when a page takes too long.
    return stringify(value).replace(/<[^>]*>/g, '');
  }
  if (type === 'money' && typeof value === 'object') {
    const money = value as { amount?: unknown; currency_code?: unknown };
    return `${stringify(money.amount)} ${stringify(money.currency_code)}`.trim();
  }
  if (type === 'rating' && typeof value === 'object') {
    const { rating, scale_max: max } = value as { rating?: unknown; scale_max?: unknown };
    return max === null || max === undefined ? stringify(rating) : `${stringify(rating)} / ${stringify(max)}`;
  }
  if (type === 'link' && typeof value === 'object') return stringify((value as { text?: unknown }).text);
  if (type.endsWith('_reference')) return nameOf(value);
  return stringify(value);
}

/** The plain text of a metafield, whatever its type. */
export function textOf(field: MetafieldValue): string {
  const type = itemType(field.type);
  const values = listed(field.value);
  return values ? values.map((one) => textOfOne(type, one)).join(', ') : textOfOne(type, field.value);
}

/** One value as markup. Everything is escaped but rich text, which is already markup. */
function tagOfOne(type: string, value: unknown): string | Promise<string> {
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
      return stringify(value);
    case 'multi_line_text_field':
      return stringify(value)
        .split('\n')
        .map((line) => `<p>${escapeHtml(line)}</p>`)
        .join('');
    case 'url':
      return `<a href="${escapeHtml(stringify(value))}">${escapeHtml(stringify(value))}</a>`;
    case 'link': {
      const { url, text } = value as { url?: unknown; text?: unknown };
      return `<a href="${escapeHtml(stringify(url))}">${escapeHtml(stringify(text))}</a>`;
    }
    case 'date':
    case 'date_time':
      return `<time datetime="${escapeHtml(stringify(value))}">${escapeHtml(stringify(value))}</time>`;
    case 'metaobject_reference':
    case 'mixed_reference':
    case 'page_reference':
    case 'article_reference':
    case 'blog_reference':
      return recordTag(value);
    default:
      return escapeHtml(textOfOne(type, value));
  }
}

export function tagOf(field: MetafieldValue): string | Promise<string> {
  const type = itemType(field.type);
  const values = listed(field.value);
  if (!values) return tagOfOne(type, field.value);
  if (values.length === 0) return '';
  const items = values.map((one) => tagOfOne(type, one));
  const list = (all: readonly string[]) => `<ul>${all.map((one) => `<li>${one}</li>`).join('')}</ul>`;
  return items.some((one) => one instanceof Promise) ? Promise.all(items).then(list) : list(items as string[]);
}

export const metafieldFilters: FilterGroup = {
  name: 'metafield',
  filters: [
    { name: 'metafield_tag', returnsHtml: true, apply: (_context, value) => rendered(value, tagOf) },
    { name: 'metafield_text', apply: (_context, value) => rendered(value, textOf) },
  ],
};
