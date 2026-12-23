/**
 * Web · lib/media.ts
 * The media library as the admin sees it: what the API returns, how a library
 * view is spelled in a URL, and how a size or an address is written.
 *
 * No directive, so the page (server) and the screens (client) share one copy.
 * Layer: web/lib.
 */

import { settingsPaths, storePaths } from '@deservefirst/contracts';

import type { FileDto } from './types';

export type UsageKind = 'post' | 'page' | 'policy' | 'product' | 'collection' | 'theme' | 'other';

export interface FileUsageDto {
  readonly kind: UsageKind;
  readonly id: string;
  /** The blog a post is in. */
  readonly parentId: string | null;
  readonly title: string;
}

export interface FileDetailDto extends FileDto {
  readonly usedIn: readonly FileUsageDto[];
}

export interface FilePageDto {
  readonly items: readonly FileDto[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
}

export interface FileLimitsDto {
  readonly maxBytes: number;
  readonly types: readonly string[];
  readonly resizesImages: boolean;
  readonly usedBytes: number;
  readonly quotaBytes: number | null;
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
export const USED_IN = ['any', 'none', 'post', 'page', 'product', 'collection', 'theme'] as const;
export const ALTS = ['present', 'missing'] as const;

export interface LibraryView {
  readonly status: 'ready' | 'archived';
  readonly query: string;
  readonly kind: (typeof KINDS)[number] | '';
  readonly size: keyof typeof SIZES | '';
  readonly usedIn: (typeof USED_IN)[number] | '';
  readonly alt: (typeof ALTS)[number] | '';
  readonly sort: (typeof SORTS)[number];
  readonly layout: 'list' | 'grid';
  readonly page: number;
}

/** Reads a view out of a URL. An unknown value falls back: a stale link still lands. */
export function viewFrom(params: Readonly<Record<string, string | string[] | undefined>>): LibraryView {
  const text = (name: string) => (typeof params[name] === 'string' ? (params[name] as string) : '');
  const one = <T extends string>(name: string, allowed: readonly T[]): T | '' =>
    allowed.find((value) => value === text(name)) ?? '';
  return {
    status: text('status') === 'archived' ? 'archived' : 'ready',
    query: text('query').trim(),
    kind: one('kind', KINDS),
    size: one('size', Object.keys(SIZES) as (keyof typeof SIZES)[]),
    usedIn: one('usedIn', USED_IN),
    alt: one('alt', ALTS),
    sort: one('sort', SORTS) || 'newest',
    layout: text('layout') === 'grid' ? 'grid' : 'list',
    page: Math.max(1, Math.trunc(Number(text('page'))) || 1),
  };
}

/** The admin URL's query for a view, with the defaults left out. */
export function searchOf(view: LibraryView): string {
  const search = new URLSearchParams();
  if (view.status !== 'ready') search.set('status', view.status);
  for (const name of ['query', 'kind', 'size', 'usedIn', 'alt'] as const) {
    if (view[name]) search.set(name, view[name]);
  }
  if (view.sort !== 'newest') search.set('sort', view.sort);
  if (view.layout !== 'list') search.set('layout', view.layout);
  if (view.page > 1) search.set('page', String(view.page));
  return search.toString();
}

/** The API's query for a view. */
export function apiSearchOf(view: LibraryView, pageSize?: number): string {
  const search = new URLSearchParams({ status: view.status, sort: view.sort, page: String(view.page) });
  for (const name of ['query', 'kind', 'usedIn', 'alt'] as const) {
    if (view[name]) search.set(name, view[name]);
  }
  if (view.size) {
    for (const [name, value] of Object.entries(SIZES[view.size])) search.set(name, String(value));
  }
  if (pageSize) search.set('pageSize', String(pageSize));
  return search.toString();
}

/** A size in the reader's own units: "1.2 MB" in English, "1,2 Mo" in French. */
export function sizeText(bytes: number, locale: string): string {
  const [value, unit] =
    bytes < 1024 ? [bytes, 'byte'] : bytes < MB ? [bytes / 1024, 'kilobyte'] : [bytes / MB, 'megabyte'];
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit,
    unitDisplay: unit === 'byte' ? 'long' : 'short',
    maximumFractionDigits: unit === 'megabyte' ? 1 : 0,
  }).format(value);
}

/** Formats a browser draws that the server can also make a smaller copy of. */
export const isRaster = (mimeType: string) => /^image\/(png|jpeg|gif|webp)$/.test(mimeType);
export const isPicture = (mimeType: string) => mimeType.startsWith('image/');

/** A small copy for a tile. A server without an image library sends the original. */
export function thumbnailOf(file: { url: string; mimeType: string }, width: number): string {
  if (!isRaster(file.mimeType)) return file.url;
  return `${file.url}${file.url.includes('?') ? '&' : '?'}width=${width}`;
}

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
  switch (usage.kind) {
    case 'post':
      return usage.parentId ? storePaths.blogPost(handle, usage.parentId, usage.id) : null;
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
