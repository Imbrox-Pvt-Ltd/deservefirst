/**
 * Contracts · connected-settings.ts
 * A theme setting that takes its value from a field instead of holding one.
 *
 * It is stored as the words a theme would write, so a theme made elsewhere
 * already speaks it:
 *
 *   {{ article.metafields.custom.subtitle.value }}   a field of the page's own post
 *   {{ metaobject.cooking_time.value }}              a field of the page's own entry
 *   {{ metaobjects.recipe.apple-pie.title.value }}   a field of one entry, on any page
 *
 * Only these paths are read. It is not a template: there is no logic in it and
 * nothing else it can reach. Text settings may hold several, with words around
 * them; every other kind holds one and nothing else.
 *
 * Shared because the API refuses by these rules, the storefront reads by them
 * and the editor offers only what fits.
 * Layer: contracts (pure).
 */

import { itemKind, isListKind } from './field-index';

export const CONNECTED_LIMITS = {
  /** In one template, or in one header or footer. */
  template: 100,
  /** In one setting. */
  setting: 50,
} as const;

/** Entries or posts one list setting may hold. */
export const LIST_SETTING_LIMIT = 50;

const TEXT = [
  'single_line_text', 'list.single_line_text', 'integer', 'decimal', 'date', 'date_time', 'rating',
] as const;
const INLINE = [...TEXT, 'link'] as const;

/** The kinds of field each kind of setting can show. A setting not named here is never connected. */
const FITS: Readonly<Record<string, readonly string[]>> = {
  text: TEXT,
  inline_richtext: INLINE,
  richtext: [...INLINE, 'multi_line_text', 'rich_text'],
  url: ['url'],
  color: ['color'],
  image_picker: ['file_reference'],
  video: ['file_reference'],
  page: ['page_reference'],
  article: ['article_reference'],
  article_list: ['list.article_reference'],
  blog: ['blog_reference'],
  metaobject: ['metaobject_reference'],
  metaobject_list: ['list.metaobject_reference'],
};

/** Settings that print words, and so may have words around what they show. */
const WORDS: ReadonlySet<string> = new Set(['text', 'inline_richtext', 'richtext']);

export const canConnect = (setting: string): boolean => Object.hasOwn(FITS, setting);
export const isTextSetting = (setting: string): boolean => WORDS.has(setting);
export const fieldKindsFor = (setting: string): readonly string[] => (canConnect(setting) ? FITS[setting]! : []);

/** `number_integer` and `single_line_text_field` are what themes call the same kinds. */
export const plainKind = (type: string): string => {
  const item = itemKind(type).replace(/_field$/, '').replace(/^number_/, '');
  return isListKind(type) ? `list.${item}` : item;
};

export const fieldFits = (setting: string, fieldType: string): boolean =>
  fieldKindsFor(setting).includes(plainKind(fieldType));

/** What a page may be about, as a theme calls it. */
const RECORDS: ReadonlySet<string> = new Set(['article', 'page', 'blog', 'product', 'collection']);

/** What themes made elsewhere read of a record itself, and which kind of field each is like. */
const ATTRIBUTES: Readonly<Record<string, string>> = {
  title: 'single_line_text',
  author: 'single_line_text',
  vendor: 'single_line_text',
  url: 'url',
  content: 'rich_text',
  description: 'rich_text',
  excerpt: 'rich_text',
  comments_count: 'integer',
  image: 'file_reference',
  featured_image: 'file_reference',
};

export type SettingSource =
  /** A field of the post, page or blog the page is about. */
  | { readonly from: 'record'; readonly record: string; readonly namespace: string; readonly key: string }
  /** Something the record has without a field, such as its title. */
  | { readonly from: 'attribute'; readonly record: string; readonly name: string; readonly kind: string }
  /** A field of the entry the page is about. */
  | { readonly from: 'entry'; readonly key: string }
  /** A field of one named entry. */
  | { readonly from: 'named'; readonly type: string; readonly handle: string; readonly key: string };

const WORD = /[A-Za-z0-9_][\w-]{0,254}/y;

/** `a.b['c d'].e` as its parts, or null when it is anything else. */
function pathIn(text: string): readonly string[] | null {
  const path: string[] = [];
  let at = 0;
  for (;;) {
    if (text[at] === '[' && path.length > 0) {
      const quote = text[at + 1];
      if (quote !== '"' && quote !== "'") return null;
      const end = text.indexOf(quote, at + 2);
      if (end <= at + 2 || text[end + 1] !== ']') return null;
      path.push(text.slice(at + 2, end));
      at = end + 2;
    } else {
      if (path.length > 0) {
        if (text[at] !== '.') return null;
        at += 1;
      }
      WORD.lastIndex = at;
      const word = WORD.exec(text)?.[0];
      if (!word) return null;
      path.push(word);
      at += word.length;
    }
    if (at === text.length) return path;
    if (path.length > 6) return null;
  }
}

/** The filters a theme writes to print a field. The kind of setting decides that here. */
const PRINTS: ReadonlySet<string> = new Set(['metafield_tag', 'metafield_text', 'escape']);

/** What stands between `{{` and `}}`, or null when it names nothing a setting may show. */
export function readSource(inside: string): SettingSource | null {
  const [path, ...filters] = inside.replace(/^-|-$/g, '').split('|').map((part) => part.trim());
  if (!path || filters.some((filter) => !PRINTS.has(filter))) return null;
  const parts = pathIn(path);
  if (!parts) return null;
  const valued = parts.length > 2 && parts.at(-1) === 'value' ? parts.slice(0, -1) : parts;
  const [root, ...rest] = valued as readonly [string, ...string[]];

  if (root === 'metaobject') return rest.length === 1 ? { from: 'entry', key: rest[0]! } : null;
  if (root === 'metaobjects') {
    return rest.length === 3 ? { from: 'named', type: rest[0]!, handle: rest[1]!, key: rest[2]! } : null;
  }
  if (!RECORDS.has(root)) return null;
  if (rest.length === 3 && rest[0] === 'metafields') {
    return { from: 'record', record: root, namespace: rest[1]!, key: rest[2]! };
  }
  if (rest.length === 1 && Object.hasOwn(ATTRIBUTES, rest[0]!)) {
    return { from: 'attribute', record: root, name: rest[0]!, kind: ATTRIBUTES[rest[0]!]! };
  }
  return null;
}

const step = (name: string): string => (/^[A-Za-z0-9_][\w-]*$/.test(name) ? `.${name}` : `['${name}']`);

/** The words a source is stored as. */
export function writeSource(source: SettingSource): string {
  switch (source.from) {
    case 'record':
      return `{{ ${source.record}.metafields${step(source.namespace)}${step(source.key)}.value }}`;
    case 'attribute':
      return `{{ ${source.record}.${source.name} }}`;
    case 'entry':
      return `{{ metaobject${step(source.key)}.value }}`;
    case 'named':
      return `{{ metaobjects${step(source.type)}${step(source.handle)}${step(source.key)}.value }}`;
  }
}

/** The longest name of a source, so that text with many brackets is read once. */
const LONGEST = 800;

/** A stored value as the words and the sources it is made of. */
export function partsOfSetting(value: string): readonly (string | SettingSource)[] {
  const parts: (string | SettingSource)[] = [];
  let words = '';
  let at = 0;
  let close = 0;
  while (at < value.length) {
    const open = value.indexOf('{{', at);
    // Looked for again only once it is behind, so that many openings are read once.
    if (open !== -1 && close < open + 2) close = value.indexOf('}}', open + 2);
    if (open === -1) break;
    if (close === -1) break;
    const source = close - open <= LONGEST ? readSource(value.slice(open + 2, close).trim()) : null;
    if (!source) {
      // The next opening may stand inside this one.
      words += value.slice(at, open + 2);
      at = open + 2;
      continue;
    }
    words += value.slice(at, open);
    if (words !== '') parts.push(words);
    words = '';
    parts.push(source);
    at = close + 2;
  }
  words += value.slice(at);
  if (words !== '') parts.push(words);
  return parts;
}

export const sourcesIn = (value: unknown): readonly SettingSource[] =>
  typeof value === 'string' && value.includes('{{')
    ? partsOfSetting(value).filter((part): part is SettingSource => typeof part !== 'string')
    : [];

/** Whether this setting shows a field rather than what was typed into it. */
export const isConnected = (setting: string, value: unknown): boolean =>
  canConnect(setting) && sourcesIn(value).length > 0;

/**
 * Where the value a setting had before it was connected is kept, beside it.
 * It is shown while the field is empty, and comes back on disconnecting. A
 * setting's own name never holds a colon.
 */
export const fixedKey = (settingId: string): string => `${settingId}:fixed`;
export const settingOfFixedKey = (key: string): string | null =>
  key.endsWith(':fixed') ? key.slice(0, -':fixed'.length) : null;
