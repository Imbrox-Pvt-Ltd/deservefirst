/**
 * Web · lib/theme-messages.ts
 * What a refused theme change says, in the reader's language.
 *
 * The API answers with a code and an English sentence. The code picks a
 * translated sentence; the API's own is used only where none exists.
 * Layer: web.
 */

import type { Translator } from '@deservefirst/ui';

const KEYS: Readonly<Record<string, string>> = {
  unreachable: 'themes.error.unreachable',
  not_found: 'themes.error.notFound',
  name_required: 'themes.error.nameRequired',
  name_too_long: 'themes.error.nameTooLong',
  theme_is_live: 'themes.error.isLive',
  archive_too_large: 'themes.error.tooLarge',
  would_break: 'themes.error.wouldBreak',
  nothing_to_publish: 'themes.error.nothingToSave',
  exists: 'themes.error.templateExists',
  invalid: 'themes.error.invalid',
  limit_reached: 'themes.error.limit',
  not_allowed_here: 'themes.error.notHere',
  conflict: 'themes.editor.conflictBody',
  forbidden: 'themes.error.forbidden',
  held: 'themes.editor.held',
  too_large: 'error.requestTooLarge',
};

export interface ThemeRefusal {
  readonly code?: string;
  readonly error?: string;
  /** A catalogue key, with what fills it in. */
  readonly reason?: string;
  readonly params?: Readonly<Record<string, string | number>>;
}

export function themeMessage(
  t: Translator,
  result: ThemeRefusal,
): string {
  // More exact than the code, when the answer came with one.
  if (result.reason) {
    const text = t(result.reason, result.params);
    if (text !== result.reason) return text;
  }
  const key = result.code ? KEYS[result.code] : undefined;
  return key ? t(key) : (result.error ?? t('themes.error.generic'));
}

interface Problem {
  readonly detail: string;
  /** A file of the theme and its line, `sections/hero.liquid:12`, or a file, or a field. */
  readonly pointer?: string;
  readonly reason?: string;
  readonly params?: Readonly<Record<string, string | number>>;
}

/** The refusal of a theme that has broken files, which whoever publishes it may accept. */
export const hasErrors = (result: ThemeRefusal): boolean => result.reason === 'themes.error.hasErrors';

/** One thing that is wrong, with the file and the line it is in. */
export function problemText(t: Translator, { detail, pointer, reason, params }: Problem): string {
  const said = reason ? t(reason, params) : detail;
  const what = said === reason ? detail : said;
  if (!pointer) return what;
  const line = /^(.+\.(?:liquid|json)):(\d+)$/.exec(pointer);
  return line ? t('themes.problem.at', { file: line[1]!, line: line[2]!, what }) : `${pointer}: ${what}`;
}

const TYPE_KEYS: Readonly<Record<string, string>> = {
  index: 'index',
  product: 'product',
  collection: 'collection',
  'list-collections': 'listCollections',
  gift_card: 'giftCard',
  page: 'page',
  cart: 'cart',
  blog: 'blog',
  article: 'article',
  metaobject: 'entry',
  'metaobject-list': 'entryList',
  search: 'search',
  password: 'password',
  '404': 'notFound',
};

/** `templates/page.contact.json` as its kind and its alternate name. */
export function readTemplatePath(path: string): {
  readonly type: string;
  readonly suffix: string | null;
  readonly code: boolean;
} {
  // A content type's own template is an alternate of the one for every type.
  const file = path.replace(/^templates\//, '').replace(/^(metaobject(?:-list)?)\//, '$1.');
  const [type = '', ...rest] = file.replace(/\.(json|liquid)$/, '').split('.');
  return { type, suffix: rest.length ? rest.join('.') : null, code: file.endsWith('.liquid') };
}

export function templateTypeLabel(t: Translator, type: string): string {
  const key = TYPE_KEYS[type];
  if (key) return t(`themes.editor.type.${key}`);
  const words = type.replace(/[-_/]/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A kind with alternates says which is the default; one without does not. */
export function templateLabel(t: Translator, path: string, all: readonly string[]): string {
  const { type, suffix, code } = readTemplatePath(path);
  const kind = templateTypeLabel(t, type);
  const alternates = all.some((other) => {
    const read = readTemplatePath(other);
    return read.type === type && read.suffix !== null;
  });
  const name = suffix
    ? t('themes.editor.template.alternate', { type: kind, name: suffix.replace(/[-_.]/g, ' ') })
    : alternates
      ? t('themes.editor.template.default', { type: kind })
      : kind;
  return code ? t('themes.editor.template.code', { name }) : name;
}

/** Who sees the theme of a private store: whoever has its password, or nobody while it has none. */
export type Audience = 'nobody' | 'invited';
export const AUDIENCE: Readonly<Record<Audience, string>> = {
  nobody: 'themes.library.publishNobody',
  invited: 'themes.library.publishPrivate',
};
