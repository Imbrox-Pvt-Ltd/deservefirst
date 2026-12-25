/**
 * Web · lib/content-admin.ts
 * What the blog and page screens share: records, visibility, search listing.
 *
 * Pure, so the rules a merchant would notice being wrong — which moment a
 * schedule means, what an unchanged date sends — can be tested without a page.
 * Layer: web/lib.
 */

import { instantFromStoreTime, storeTimeFrom, type ContentToShow, type SortSpec, stripTags } from '@deservefirst/contracts';

import type { FieldValues } from './custom-field-form';

export interface PostImage {
  readonly fileId: string;
  readonly url: string;
  readonly alt: string;
}

export interface Listing {
  readonly title: string | null;
  readonly description: string | null;
}

export interface PostRecord {
  readonly id: string;
  readonly title: string;
  readonly handle: string;
  readonly body: string;
  readonly excerpt: string | null;
  readonly blogId: string;
  readonly authorName: string | null;
  readonly authorUserId: string | null;
  readonly tags: readonly string[];
  readonly image: PostImage | null;
  readonly status: 'draft' | 'published';
  readonly publishedAt: string | null;
  readonly templateSuffix: string | null;
  readonly seo: Listing;
  readonly version: number;
  readonly updatedAt?: string | null;
  readonly previewUrl?: string | null;
  readonly removedFromBody?: readonly string[];
  /** The store's own fields, by `namespace.key`. */
  readonly fields?: FieldValues;
  /** After a restore: fields that kept what they hold now. */
  readonly fieldsKept?: readonly string[];
}

export interface BlogRecord {
  readonly id: string;
  readonly title: string;
  readonly handle: string;
  readonly commentPolicy: 'disabled' | 'moderated' | 'open';
  readonly templateSuffix: string | null;
  readonly seo: Listing;
  readonly version: number;
  readonly updatedAt?: string;
  readonly fields?: FieldValues;
  /** Where readers see it. Only a blog read by itself says so. */
  readonly previewUrl?: string | null;
}

export interface PostAuthor {
  readonly authorName: string;
  readonly authorUserId: string | null;
}

/** How posts and pages come when the address names no order: what was changed last is first. */
export const CONTENT_ORDER: SortSpec = { field: 'updatedAt', direction: 'desc' };

/** The store's clock and the reader's language, for every date on a screen. */
export interface StoreClock {
  readonly timeZone: string;
  readonly locale: string;
}

/** What a write answered. `data` with `ok: false` means part of it was saved. */
export interface ContentResult<T> {
  readonly ok: boolean;
  readonly data?: T;
  readonly error?: string;
  readonly reason?: string;
  readonly params?: Readonly<Record<string, string | number>>;
  readonly field?: string;
  readonly conflict?: boolean;
}

// --- redirects ---------------------------------------------------------------

/**
 * Whether the screens offer `createRedirect` and `createPostRedirects`.
 *
 * On, because the API reads both. Off, every changed address leaves a redirect
 * and the screens say so in a sentence.
 */
export const REDIRECT_CHOICE_READY = true;

// --- visibility --------------------------------------------------------------

/**
 * Visible or hidden, and the moment beside it on the STORE's clock.
 *
 * A date in the future sits beside Hidden, because that is what a reader gets
 * until it arrives.
 */
export interface VisibilityValue {
  readonly state: 'visible' | 'hidden';
  readonly at: string;
}

export function postVisibility(
  post: { readonly status: 'draft' | 'published'; readonly publishedAt: string | null },
  timeZone: string,
  now: number,
): VisibilityValue {
  if (post.status !== 'published') return { state: 'hidden', at: '' };
  const at = storeTimeFrom(post.publishedAt, timeZone);
  const future = post.publishedAt !== null && new Date(post.publishedAt).getTime() > now;
  return { state: future ? 'hidden' : 'visible', at };
}

export function pageVisibility(
  page: { readonly status: 'draft' | 'published'; readonly scheduledAt?: string | null },
  timeZone: string,
): VisibilityValue {
  if (page.status === 'published') return { state: 'visible', at: '' };
  return { state: 'hidden', at: storeTimeFrom(page.scheduledAt, timeZone) };
}

const same = (a: VisibilityValue, b: VisibilityValue) => a.state === b.state && a.at === b.at;

/**
 * The part of a post's save that touches who can see it.
 *
 * Empty when nothing about it changed. A field shows minutes and the stored
 * moment has seconds, so sending an untouched date back would move it.
 */
export function postVisibilityPatch(
  before: VisibilityValue | null,
  next: VisibilityValue,
  timeZone: string,
): { status?: 'draft' | 'published'; publishedAt?: string | null } {
  if (before && same(before, next)) return {};
  if (next.at !== '') {
    return { status: 'published', publishedAt: instantFromStoreTime(next.at, timeZone) };
  }
  if (next.state === 'hidden') return { status: 'draft' };
  // Null asks the server for its own "now", which is what replaces a schedule.
  return before && before.at !== ''
    ? { status: 'published', publishedAt: null }
    : { status: 'published' };
}

// --- what this person may do ---------------------------------------------------

/** Read from the session the server issued. The API refuses again, whatever this says. */
export interface ContentRights {
  /** Write, delete, restore. */
  readonly manage: boolean;
  /** Decide what readers see, and when. */
  readonly publish: boolean;
  /** Decide which fields records have. */
  readonly define?: boolean;
  /** Add files to the library. */
  readonly upload?: boolean;
  /** Set for one record only: readers have it, and this person may not publish. */
  readonly locked?: LockedReach;
}

/** How a record that is not a draft reaches readers. `always` never has a draft. */
export type LockedReach = 'live' | 'scheduled' | 'always';

/** What somebody may do to one record. Whoever may not publish changes drafts only. */
export const rightsOver = (rights: ContentRights, reach: LockedReach | 'draft'): ContentRights =>
  reach === 'draft' || !rights.manage || rights.publish
    ? rights
    : { manage: false, publish: false, locked: reach };

export const contentRightsFrom = (permissions: readonly string[] = []): ContentRights => {
  const manage = permissions.includes('content.manage');
  return {
    manage,
    publish: manage && permissions.includes('content.publish'),
    ...(permissions.includes('content.definitions.manage') ? { define: true } : {}),
    ...(permissions.includes('files.write') ? { upload: true } : {}),
  };
};

/** One saved version of a page's, a post's or an entry's content. */
export interface SavedRevision {
  readonly id: string;
  /** The record's version it was saved at, under the name its kind gives it. */
  readonly postVersion?: number;
  readonly pageVersion?: number;
  readonly entryVersion?: number;
  readonly title: string;
  readonly body: string;
  readonly excerpt?: string | null;
  readonly authorName: string | null;
  readonly reason: 'saved' | 'restored';
  readonly restoredFromVersion: number | null;
  readonly fields?: FieldValues;
  readonly createdAt: string;
}

export interface PageHistoryEntry {
  readonly id: string;
  readonly message: string;
  readonly at: string;
  readonly changes: readonly { readonly field: string }[];
}

// --- search listing ----------------------------------------------------------

export interface ListingForm {
  readonly title: string;
  readonly description: string;
  readonly canonicalUrl: string;
  readonly noIndex: boolean;
  readonly noFollow: boolean;
}

/** The search fields somebody changed, and no others: a value nobody touched is never sent back. */
export function changedListing(form: ListingForm, was: ListingForm): Partial<ListingForm> | null {
  const changed = Object.entries(form).filter(([name, value]) => value !== was[name as keyof ListingForm]);
  return changed.length > 0 ? (Object.fromEntries(changed) as Partial<ListingForm>) : null;
}

/** The two of them that are saved with the record itself. */
export function listingWords({ title, description }: Partial<ListingForm>): { seo?: Record<string, string | null> } {
  const seo = {
    ...(title === undefined ? {} : { title: title.trim() || null }),
    ...(description === undefined ? {} : { description: description.trim() || null }),
  };
  return Object.keys(seo).length > 0 ? { seo } : {};
}

export const EMPTY_LISTING: ListingForm = {
  title: '', description: '', canonicalUrl: '', noIndex: false, noFollow: false,
};

export function listingForm(
  seo: Partial<{ title: string | null; description: string | null; canonicalUrl: string | null; noIndex: boolean; noFollow: boolean }> | null | undefined,
): ListingForm {
  return {
    title: seo?.title ?? '',
    description: seo?.description ?? '',
    canonicalUrl: seo?.canonicalUrl ?? '',
    noIndex: seo?.noIndex ?? false,
    noFollow: seo?.noFollow ?? false,
  };
}

/** The words a reader would see, without the markup, for a preview. */
export function plainText(html: string, limit = 320): string {
  const text = stripTags(html, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, '’')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

/** What a form holds, as the shared rule about showing it asks. */
export const contentToShow = (
  form: { readonly body: string; readonly visibility: VisibilityValue; readonly templateSuffix?: string | null },
  image: unknown = null,
): ContentToShow => ({
  body: form.body,
  hasImage: Boolean(image),
  hasTemplate: Boolean(form.templateSuffix),
  visibility: form.visibility.state === 'visible' ? 'visible' : form.visibility.at ? 'scheduled' : 'hidden',
});

/** An address as the platform will store it, so the preview does not lie. */
export { handleFrom } from '@deservefirst/contracts';
