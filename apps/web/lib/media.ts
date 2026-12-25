/**
 * Web · lib/media.ts
 * The media library as the admin sees it: what the API returns, how a library
 * view is spelled in a URL, and how a size or an address is written.
 *
 * No directive, so the page (server) and the screens (client) share one copy.
 * Layer: web/lib.
 */

import {
  LIST_QUERY_PARAMS,
  availableModuleIds,
  settingsPaths,
  storePaths,
  type StoreModuleAccess,
} from '@deservefirst/contracts';

import type { FolderDto } from './file-folders';
import type { FileDto } from './types';

export const USAGE_KINDS = [
  'post', 'blog', 'page', 'policy', 'metaobject', 'product', 'collection', 'theme', 'preferences', 'shop', 'other',
] as const;
export type UsageKind = (typeof USAGE_KINDS)[number];

export interface FileUsageDto {
  readonly kind: UsageKind;
  readonly id: string;
  /** What the address needs besides the id: an entry's definition. */
  readonly parentId: string | null;
  /** Null where this person may not read the thing; then there is no way to it either. */
  readonly title: string | null;
}

export interface FileDetailDto extends FileDto {
  readonly usedIn: readonly FileUsageDto[];
  /** Shown on the site, and this person may not publish. */
  readonly locked: boolean;
}

export interface FilePageDto {
  readonly items: readonly FileDto[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  /** The folders in the open one, or those a search found. */
  readonly folders: readonly FolderDto[];
  /** From the library down to the open folder. */
  readonly path: readonly { readonly id: string; readonly name: string }[];
}

export interface FileLimitsDto {
  readonly maxBytes: number;
  readonly maxVideoBytes: number;
  readonly types: readonly string[];
  readonly resizesImages: boolean;
  readonly usedBytes: number;
  readonly quotaBytes: number | null;
  /** A private store hides its pages, not its files, and the library says so. */
  readonly storeIsPrivate: boolean;
}

export interface MediaFailure {
  readonly ok: false;
  readonly error: string;
  /** A catalogue key, when the API gave one. */
  readonly reason?: string;
  readonly params?: Readonly<Record<string, string | number>>;
}

export type MediaResult<T> = { readonly ok: true; readonly data: T } | MediaFailure;

/** A call to the library that says so when nothing answered, and never throws. */
export const answered = <T>(work: Promise<MediaResult<T>>): Promise<MediaResult<T>> =>
  work.catch(() => ({ ok: false, error: '', reason: 'cms.save.unreachable' }));

type Translate = (key: string, values?: Readonly<Record<string, string | number>>) => string;

/** A refusal in the reader's language, or the server's own words for one without a key. */
export function failureText(t: Translate, failure: Omit<MediaFailure, 'ok'>): string {
  if (failure.reason) {
    const text = t(failure.reason, failure.params);
    if (text !== failure.reason) return text;
  }
  return failure.error || t('files.failed');
}

const MB = 1024 * 1024;

/** The size filter's three ranges. */
export const SIZES = {
  small: { maxBytes: MB },
  medium: { minBytes: MB, maxBytes: 5 * MB },
  large: { minBytes: 5 * MB },
} as const satisfies Record<string, { minBytes?: number; maxBytes?: number }>;

export const KINDS = ['image', 'video', 'document'] as const;
export const SORTS = ['newest', 'oldest', 'name', 'name-desc', 'largest', 'smallest'] as const;
/** What files can be sorted by, with each direction's own word in an address. */
export const SORT_FIELDS = [
  { id: 'date', asc: 'oldest', desc: 'newest' },
  { id: 'name', asc: 'name', desc: 'name-desc' },
  { id: 'size', asc: 'smallest', desc: 'largest' },
] as const;
type Sort = (typeof SORTS)[number];

export function sortParts(sort: Sort): { readonly selected: string; readonly direction: 'asc' | 'desc' } {
  const field = SORT_FIELDS.find(({ asc, desc }) => asc === sort || desc === sort)!;
  return { selected: field.id, direction: field.asc === sort ? 'asc' : 'desc' };
}

export const sortOf = (id: string, direction: 'asc' | 'desc'): Sort =>
  (SORT_FIELDS.find((field) => field.id === id) ?? SORT_FIELDS[0])[direction];

export const USED_IN = ['any', 'none', 'post', 'page', 'product', 'collection', 'theme'] as const;

/** Whose content each choice is about. The rest are the library's own. */
const USED_IN_MODULE: Readonly<Record<string, string>> = {
  post: 'content',
  page: 'content',
  product: 'catalog',
  collection: 'catalog',
  theme: 'storefront',
};

/** The places worth asking about: a store without products is not offered them. */
export function usedInChoices(access: readonly StoreModuleAccess[]): readonly (typeof USED_IN)[number][] {
  const available = availableModuleIds(access);
  return USED_IN.filter((value) => !USED_IN_MODULE[value] || available.has(USED_IN_MODULE[value]));
}

export const ALTS = ['present', 'missing'] as const;

export interface LibraryView {
  readonly status: 'ready' | 'archived';
  /** The open folder, or '' for the library itself. */
  readonly folder: string;
  /** The person's own view these filters came from, or ''. */
  readonly ownView: string;
  readonly query: string;
  readonly kind: (typeof KINDS)[number] | '';
  readonly size: keyof typeof SIZES | '';
  readonly usedIn: (typeof USED_IN)[number] | '';
  readonly alt: (typeof ALTS)[number] | '';
  readonly sort: (typeof SORTS)[number];
  readonly layout: 'list' | 'grid';
  readonly page: number;
  /** The columns of the list that are shown, as every list has them. Empty is all. */
  readonly columns: readonly string[];
}

/** Reads a view out of a URL. An unknown value falls back: a stale link still lands. */
export function viewFrom(params: Readonly<Record<string, string | string[] | undefined>>): LibraryView {
  const text = (name: string) => (typeof params[name] === 'string' ? (params[name] as string) : '');
  const one = <T extends string>(name: string, allowed: readonly T[]): T | '' =>
    allowed.find((value) => value === text(name)) ?? '';
  return {
    status: text('status') === 'archived' ? 'archived' : 'ready',
    folder: /^[\w-]{1,64}$/.test(text('folder')) ? text('folder') : '',
    ownView: /^[\w-]{1,64}$/.test(text('view')) ? text('view') : '',
    query: text('query').trim(),
    kind: one('kind', KINDS),
    size: one('size', Object.keys(SIZES) as (keyof typeof SIZES)[]),
    usedIn: one('usedIn', USED_IN),
    alt: one('alt', ALTS),
    sort: one('sort', SORTS) || 'newest',
    layout: text('layout') === 'grid' ? 'grid' : 'list',
    page: Math.max(1, Math.trunc(Number(text('page'))) || 1),
    columns: text(LIST_QUERY_PARAMS.columns).split(',').filter(Boolean),
  };
}

/** The admin URL's query for a view, with the defaults left out. */
export function searchOf(view: LibraryView): string {
  const search = new URLSearchParams();
  if (view.status !== 'ready') search.set('status', view.status);
  for (const name of ['folder', 'query', 'kind', 'size', 'usedIn', 'alt'] as const) {
    if (view[name]) search.set(name, view[name]);
  }
  if (view.ownView) search.set('view', view.ownView);
  if (view.sort !== 'newest') search.set('sort', view.sort);
  if (view.layout !== 'list') search.set('layout', view.layout);
  if (view.page > 1) search.set('page', String(view.page));
  if (view.columns.length > 0) search.set(LIST_QUERY_PARAMS.columns, view.columns.join(','));
  return search.toString();
}

/** The API's query for a view. */
export function apiSearchOf(view: LibraryView, pageSize?: number, only?: LibraryView['kind']): string {
  const search = new URLSearchParams({
    folder: view.folder || 'root',
    status: view.status,
    sort: view.sort,
    page: String(view.page),
  });
  for (const name of ['query', 'kind', 'usedIn', 'alt'] as const) {
    if (view[name]) search.set(name, view[name]);
  }
  if (view.size) {
    for (const [name, value] of Object.entries(SIZES[view.size])) search.set(name, String(value));
  }
  // What a picker is for limits the files and is no search, so the folders stay.
  if (only) search.set('only', only);
  if (pageSize) search.set('pageSize', String(pageSize));
  return search.toString();
}

/**
 * Why this file is not worth sending, or null. The server decides from the
 * bytes; this only saves somebody the wait.
 */
export function sizeRefusal(
  file: { readonly size: number; readonly type: string },
  limits: Pick<FileLimitsDto, 'maxBytes' | 'maxVideoBytes'>,
): Omit<MediaFailure, 'ok'> | null {
  const limit = file.type.startsWith('video/') ? limits.maxVideoBytes : limits.maxBytes;
  if (file.size <= limit) return null;
  return { error: '', reason: 'files.error.tooLarge', params: { megabytes: Math.floor(limit / MB) } };
}

/** Which form a counted word takes. French treats 0 and 1.5 as one; English only 1. */
export function pluralOf(count: number, locale: string): 'one' | 'many' {
  return new Intl.PluralRules(locale, { maximumFractionDigits: 1 }).select(count) === 'one' ? 'one' : 'many';
}

const UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte'] as const;

function measured(bytes: number): { readonly value: number; readonly unit: (typeof UNITS)[number]; readonly digits: number } {
  const step = bytes < 1024 ? 0 : bytes < MB ? 1 : bytes < 1024 * MB ? 2 : 3;
  const digits = step >= 2 ? 1 : 0;
  return { value: Number((bytes / 1024 ** step).toFixed(digits)), unit: UNITS[step]!, digits };
}

/** A size in the reader's own units: "1.2 MB" in English, "1,2 Mo" in French. */
export function sizeText(bytes: number, locale: string): string {
  const { value, unit, digits } = measured(bytes);
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit,
    unitDisplay: unit === 'byte' ? 'long' : 'short',
    maximumFractionDigits: digits,
  })
    .format(value)
    // Browsers and the server disagree about which space French puts here, and
    // a page that differs by one character is drawn twice.
    .replace(/\s/g, '\u00a0');
}

/** The form of a word that agrees with a size as it is written. */
export const sizePlural = (bytes: number, locale: string) => pluralOf(measured(bytes).value, locale);

/** A type as people say it: `image/svg+xml` is SVG. */
export const formatOf = (mimeType: string): string =>
  (mimeType.replace(/^.*\//, '').split('+')[0] ?? '').replace('quicktime', 'mov').replace('mpeg', 'mp3').replace('plain', 'txt').toUpperCase();

/** Formats a browser draws that the server can also make a smaller copy of. */
export const isRaster = (mimeType: string) => /^image\/(png|jpeg|gif|webp)$/.test(mimeType);
export const isPicture = (mimeType: string) => mimeType.startsWith('image/');

const LIBRARY_ADDRESS = /\/files\/[A-Za-z0-9_-]+\/files\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})-/;

/** The file of a library an address names, or null when it is an address elsewhere. */
export const libraryFileId = (address: string): string | null => LIBRARY_ADDRESS.exec(address)?.[1] ?? null;

/** A small copy for a tile. A server without an image library sends the original. */
export function thumbnailOf(file: { url: string; mimeType: string }, width: number): string {
  if (!isRaster(file.mimeType)) return file.url;
  return `${file.url}${file.url.includes('?') ? '&' : '?'}width=${width}`;
}

/** The same for a picture known by its address alone, which may lead to another site. */
export const smallCopyOf = (address: string, width: number): string =>
  libraryFileId(address) && /\.(png|jpe?g|gif|webp)(\?|$)/i.test(address)
    ? thumbnailOf({ url: address, mimeType: 'image/jpeg' }, width)
    : address;

/** The file itself, to keep: the server names it an attachment, so the page stays. */
export const downloadOf = ({ url }: { url: string }): string =>
  `${url}${url.includes('?') ? '&' : '?'}download=1`;

/** Whether a type matches an `accept` list such as `image/*` or `image/png,application/pdf`. */
export function isAccepted(mimeType: string, accept: string | undefined): boolean {
  if (!accept) return true;
  return accept.split(',').some((entry) => {
    const wanted = entry.trim().toLowerCase();
    return wanted.endsWith('/*') ? mimeType.startsWith(wanted.slice(0, -1)) : wanted === mimeType;
  });
}

/** The screen a use is edited on. Null when it has none of its own. */
export function usagePath(handle: string, usage: FileUsageDto): string | null {
  if (usage.title === null) return null;
  switch (usage.kind) {
    case 'post':
      return storePaths.article(handle, usage.id);
    case 'blog':
      return storePaths.blog(handle, usage.id);
    case 'metaobject':
      return usage.parentId ? storePaths.metaobjectEntry(handle, usage.parentId, usage.id) : null;
    case 'shop':
      return settingsPaths.general(handle);
    case 'preferences':
      return storePaths.preferences(handle);
    case 'page':
      return storePaths.page(handle, usage.id);
    case 'policy':
      return settingsPaths.policies(handle);
    case 'product':
      return storePaths.product(handle, usage.id);
    case 'collection':
      return storePaths.collection(handle, usage.id);
    case 'theme':
      return storePaths.themeEditor(handle, usage.id);
    default:
      return null;
  }
}
