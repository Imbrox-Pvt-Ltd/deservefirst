'use server';

/**
 * Web · app/actions/content-admin.ts
 * Every write the blog, page and entry screens make.
 *
 * Each answers with the refusal's own key, its values and the field it is
 * about, so a form can say what to fix, beside the thing to fix, in the
 * reader's language. A save that takes two requests returns the record as it
 * then stood even when the second is refused: the version has moved, and a
 * retry that did not know that would be told somebody else changed it.
 *
 * None of them revalidates a path. That would draw the route the form is on
 * again, in the same answer: a dozen reads, and an error page in place of the
 * form if one failed. The screens ask for what changed instead.
 * Layer: web/actions.
 */

import { ApiError, apiFetch } from '../../lib/api';
import { menuItemsLeadingTo, type LinkedMenu, type MenuLinkKind } from '../../lib/menu-items-to';
import type {
  BlogRecord, ContentResult, ListingForm, PageHistoryEntry, PostRecord, SavedRevision,
} from '../../lib/content-admin';
import type { EntryNames } from '../../lib/custom-field-form';
import { entryVersion, type EntryRevision } from '../../lib/entry-versions';
import { storeNavigation, type StoreNavigation } from '../../lib/navigation-read';
import { readSession } from '../../lib/stores';
import type { BlogPostSeoDto, MetaobjectEntryDto, PageDto, ProductTranslationsDto } from '../../lib/types';

/**
 * An ended session is answered like a store that was never chosen, so ask.
 * When that has no answer either, the server is busy, and nobody is signed out.
 */
async function aboutTheSession(error: ApiError): Promise<Pick<ContentResult<never>, 'reason' | 'params'>> {
  if (error.status === 401) return { reason: 'cms.save.signedOut' };
  if (error.code !== 'validation_failed' || error.pointer) return {};
  const read = await readSession();
  if (read.kind === 'signedOut') return { reason: 'cms.save.signedOut' };
  if (read.kind === 'session') return {};
  return read.error instanceof ApiError && read.error.reason
    ? { reason: read.error.reason, params: read.error.params }
    : { reason: 'cms.save.unreachable' };
}

async function refused(error: unknown): Promise<ContentResult<never>> {
  // Not the API's envelope: it could not be reached, or something in between answered.
  if (!(error instanceof ApiError)) return { ok: false, reason: 'cms.save.unreachable' };
  const { reason, params } = error.reason ? error : await aboutTheSession(error);
  return {
    ok: false,
    error: error.message,
    reason: reason ?? (error.status >= 500 ? 'cms.save.serverError' : undefined),
    params: params ?? error.params,
    field: error.pointer,
    conflict: error.code === 'conflict',
  };
}

/**
 * A new record goes to the store the session is on, and signing in again in
 * another tab can change which one that is. Creating is refused until they agree,
 * and while nobody can say.
 */
async function otherStore(handle: string): Promise<ContentResult<never> | null> {
  const read = await readSession();
  // Nothing was sent, so nothing about it is uncertain.
  if (read.kind === 'failed') {
    return read.error instanceof ApiError ? refused(read.error) : { ok: false, reason: 'error.unreachable' };
  }
  const session = read.kind === 'session' ? read.session : null;
  const current = session?.stores.find((store) => store.id === session.storeId);
  return current && current.handle !== handle ? { ok: false, reason: 'cms.save.otherStore' } : null;
}

async function send<T>(path: string, method: string, body?: unknown): Promise<T> {
  const response = await apiFetch<T>(path, {
    method,
    // An empty JSON body is refused by the API; a write with nothing to say sends `{}`.
    body: JSON.stringify(body ?? {}),
  });
  return response.data;
}

const orNull = (text: string): string | null => (text.trim() === '' ? null : text.trim());

const listingBody = (listing: Partial<ListingForm>) =>
  Object.fromEntries(
    Object.entries(listing).map(([name, value]) => [name, typeof value === 'string' ? orNull(value) : value]),
  );

/** The record, then the fields of its listing that were changed. The listing never costs the record. */
async function withListing<T extends { readonly id: string }>(
  saved: T,
  path: string,
  listing: Partial<ListingForm> | null,
): Promise<ContentResult<T>> {
  if (!listing) return { ok: true, data: saved };
  try {
    await send(`${path}/${saved.id}/seo`, 'PATCH', listingBody(listing));
    return { ok: true, data: saved };
  } catch (error) {
    const refusal = await refused(error);
    return { ...refusal, field: refusal.field ? `seo.${refusal.field}` : 'seo', data: saved };
  }
}

// --- posts -------------------------------------------------------------------

export async function savePost(
  handle: string,
  target: { readonly id: string; readonly version: number } | null,
  patch: Readonly<Record<string, unknown>>,
  listing: Partial<ListingForm> | null,
): Promise<ContentResult<PostRecord>> {
  const elsewhere = target ? null : await otherStore(handle);
  if (elsewhere) return elsewhere;
  try {
    const saved = target
      ? await send<PostRecord>(`/content/blog_posts/${target.id}`, 'PATCH', {
          version: target.version,
          ...patch,
        })
      : await send<PostRecord>('/content/blog_posts', 'POST', patch);
    return await withListing(saved, '/content/blog_posts', listing);
  } catch (error) {
    return await refused(error);
  }
}

export async function duplicatePost(id: string): Promise<ContentResult<PostRecord>> {
  try {
    const data = await send<PostRecord>(`/content/blog_posts/${id}/duplicate`, 'POST');
    return { ok: true, data };
  } catch (error) {
    return await refused(error);
  }
}

export async function deletePost(id: string): Promise<ContentResult<true>> {
  try {
    await send(`/content/blog_posts/${id}`, 'DELETE');
    return { ok: true, data: true };
  } catch (error) {
    return await refused(error);
  }
}

/** The server decides what comes back: never the address, the visibility or the date. */
export async function restorePost(
  id: string,
  revisionId: string,
): Promise<ContentResult<PostRecord>> {
  try {
    const data = await send<PostRecord>(
      `/content/blog_posts/${id}/revisions/${revisionId}/restore`,
      'POST',
    );
    return { ok: true, data };
  } catch (error) {
    return await refused(error);
  }
}

export interface BulkOutcome {
  readonly succeeded: readonly string[];
  readonly failed: readonly { readonly id: string; readonly reason: string | null; readonly message: string }[];
}

export async function bulkPosts(
  action: 'publish' | 'unpublish' | 'delete' | 'add_tags' | 'remove_tags',
  ids: readonly string[],
  tags: readonly string[] = [],
): Promise<ContentResult<BulkOutcome>> {
  try {
    const data = await send<BulkOutcome>('/content/blog_posts/bulk', 'POST', { action, ids, tags });
    return { ok: true, data };
  } catch (error) {
    return await refused(error);
  }
}

// --- blogs -------------------------------------------------------------------

export async function saveBlog(
  handle: string,
  target: { readonly id: string; readonly version: number } | null,
  patch: Readonly<Record<string, unknown>>,
  listing: Partial<ListingForm> | null,
): Promise<ContentResult<BlogRecord>> {
  const elsewhere = target ? null : await otherStore(handle);
  if (elsewhere) return elsewhere;
  try {
    const saved = target
      ? await send<BlogRecord>(`/content/blogs/${target.id}`, 'PATCH', {
          version: target.version,
          ...patch,
        })
      : await send<BlogRecord>('/content/blogs', 'POST', patch);
    return await withListing(saved, '/content/blogs', listing);
  } catch (error) {
    return await refused(error);
  }
}

/** `moveTo` files the posts under another blog first; without it they block the delete. */
export async function deleteBlog(
  id: string,
  moveTo?: string,
): Promise<ContentResult<true>> {
  try {
    const query = moveTo ? `?moveTo=${encodeURIComponent(moveTo)}` : '';
    await send(`/content/blogs/${id}${query}`, 'DELETE');
    return { ok: true, data: true };
  } catch (error) {
    return await refused(error);
  }
}

// --- pages -------------------------------------------------------------------

/** What to do about who can see a page, after its content is saved. */
export type PageVisibilityChange =
  | { readonly kind: 'visible' }
  | { readonly kind: 'hidden' }
  | { readonly kind: 'scheduled'; readonly at: string };

type SavedPage = PageDto & { readonly removedFromBody?: readonly string[] };

export async function savePageRecord(
  handle: string,
  target: { readonly id: string; readonly version: number } | null,
  patch: Readonly<Record<string, unknown>>,
  listing: Partial<ListingForm> | null,
  visibility: PageVisibilityChange | null,
): Promise<ContentResult<SavedPage>> {
  const elsewhere = target ? null : await otherStore(handle);
  if (elsewhere) return elsewhere;
  let saved: SavedPage | undefined;
  try {
    let current = target;
    if (!current) {
      saved = await send<SavedPage>('/content/pages', 'POST', patch);
      current = saved;
    }
    // Creating reads the title, body and address; the template is a second write.
    if (target || patch.templateSuffix) {
      const next = await send<SavedPage>(`/content/pages/${current.id}`, 'PATCH', {
        version: current.version,
        ...(target ? patch : { templateSuffix: patch.templateSuffix }),
      });
      saved = { ...next, removedFromBody: next.removedFromBody ?? saved?.removedFromBody };
    }

    const removedFromBody = saved?.removedFromBody;
    const keep = (page: PageDto): SavedPage => ({ ...page, removedFromBody });
    const step = async (path: string, body: Record<string, unknown>) => {
      saved = keep(
        await send<PageDto>(`/content/pages/${saved!.id}/${path}`, 'POST', {
          version: saved!.version,
          ...body,
        }),
      );
    };

    if (visibility?.kind === 'visible' && saved!.status !== 'published') {
      await step('status', { status: 'published' });
    } else if (visibility && visibility.kind !== 'visible') {
      if (saved!.status === 'published') await step('status', { status: 'draft' });
      if (visibility.kind === 'scheduled') await step('schedule', { scheduledAt: visibility.at });
      else if (saved!.scheduledAt) await step('schedule', { scheduledAt: null });
    }

    return await withListing(saved!, '/content/pages', listing);
  } catch (error) {
    return { ...(await refused(error)), data: saved };
  }
}

export async function duplicatePage(id: string): Promise<ContentResult<PageDto>> {
  try {
    return { ok: true, data: await send<PageDto>(`/content/pages/${id}/duplicate`, 'POST') };
  } catch (error) {
    return await refused(error);
  }
}

/** The server decides what comes back: never the address, the visibility or the date. */
export async function restorePage(id: string, revisionId: string): Promise<ContentResult<PageDto>> {
  try {
    const data = await send<PageDto>(`/content/pages/${id}/revisions/${revisionId}/restore`, 'POST');
    return { ok: true, data };
  } catch (error) {
    return await refused(error);
  }
}

export async function deletePage(id: string): Promise<ContentResult<true>> {
  try {
    await send(`/content/pages/${id}`, 'DELETE');
    return { ok: true, data: true };
  } catch (error) {
    return await refused(error);
  }
}

export async function bulkPages(
  action: 'publish' | 'unpublish' | 'delete',
  ids: readonly string[],
): Promise<ContentResult<BulkOutcome>> {
  try {
    const data = await send<BulkOutcome>('/content/pages/bulk', 'POST', { action, ids });
    return { ok: true, data };
  } catch (error) {
    return await refused(error);
  }
}

// --- entries -----------------------------------------------------------------

export async function saveEntry(
  handle: string,
  target: { readonly id: string; readonly version: number } | null,
  patch: Readonly<Record<string, unknown>>,
  listing: Partial<ListingForm> | null,
): Promise<ContentResult<MetaobjectEntryDto>> {
  const elsewhere = target ? null : await otherStore(handle);
  if (elsewhere) return elsewhere;
  try {
    const saved = target
      ? await send<MetaobjectEntryDto>(`/content/metaobjects/${target.id}`, 'PATCH', { version: target.version, ...patch })
      : await send<MetaobjectEntryDto>('/content/metaobjects', 'POST', patch);
    return await withListing(saved, '/content/metaobjects', listing);
  } catch (error) {
    return await refused(error);
  }
}

/** `name` is what the copy is called, in the reader's language. */
export async function duplicateEntry(id: string, name: string): Promise<ContentResult<MetaobjectEntryDto>> {
  try {
    return { ok: true, data: await send<MetaobjectEntryDto>(`/content/metaobjects/${id}/duplicate`, 'POST', { name }) };
  } catch (error) {
    return await refused(error);
  }
}

/** What somebody typed over an entry they may no longer change, as a draft of its own. */
export async function copyTypedEntry(
  handle: string,
  id: string,
  typed: Readonly<Record<string, unknown>>,
): Promise<ContentResult<MetaobjectEntryDto>> {
  const elsewhere = await otherStore(handle);
  if (elsewhere) return elsewhere;
  try {
    return { ok: true, data: await send<MetaobjectEntryDto>(`/content/metaobjects/${id}/duplicate`, 'POST', typed) };
  } catch (error) {
    return await refused(error);
  }
}

/** The server decides what comes back: never the address, the visibility or the date. */
export async function restoreEntry(
  id: string,
  revisionId: string,
): Promise<ContentResult<MetaobjectEntryDto & { readonly fieldsKept: readonly string[] }>> {
  try {
    const data = await send<MetaobjectEntryDto & { readonly fieldsKept: readonly string[] }>(
      `/content/metaobjects/${id}/revisions/${revisionId}/restore`,
      'POST',
    );
    return { ok: true, data };
  } catch (error) {
    return await refused(error);
  }
}

/** Names for what an entry points at, after something other than the form changed it. */
export async function readEntryNames(id: string): Promise<ContentResult<EntryNames>> {
  try {
    const { data } = await apiFetch<EntryNames>(`/content/metaobjects/${id}/detail`);
    return { ok: true, data: { entries: data.entries, files: data.files, records: data.records } };
  } catch (error) {
    return await refused(error);
  }
}

// --- before a delete ---------------------------------------------------------

/** The menu items that lead to these records. Null when the menus cannot be read. */
export async function menuItemsTo(
  target: MenuLinkKind,
  ids: readonly string[],
): Promise<{ readonly count: number; readonly menus: readonly string[] } | null> {
  try {
    const { data } = await apiFetch<readonly LinkedMenu[]>('/content/menus?limit=250');
    return menuItemsLeadingTo(data, target, ids);
  } catch {
    return null;
  }
}

// --- after a save ------------------------------------------------------------

/** What a save changes on the screen besides the form itself. */
export interface AfterSave {
  readonly previewUrl?: string | null;
  readonly revisions?: readonly SavedRevision[];
  readonly history?: readonly PageHistoryEntry[];
}

export async function readAfterSave(
  kind: 'pages' | 'blog_posts' | 'metaobjects',
  id: string,
  link: boolean,
): Promise<ContentResult<AfterSave>> {
  const path = `/content/${kind}/${id}`;
  try {
    const [revisions, history, record] = await Promise.all([
      kind === 'metaobjects'
        ? apiFetch<readonly EntryRevision[]>(`${path}/revisions`).then(({ data }) => ({ data: data.map(entryVersion) }))
        : apiFetch<readonly SavedRevision[]>(`${path}/revisions`),
      kind === 'pages' ? apiFetch<readonly PageHistoryEntry[]>(`${path}/history`) : null,
      link ? apiFetch<{ previewUrl?: string | null }>(`${path}/detail`) : null,
    ]);
    return {
      ok: true,
      data: {
        revisions: revisions.data,
        ...(history ? { history: history.data } : {}),
        ...(record ? { previewUrl: record.data.previewUrl ?? null } : {}),
      },
    };
  } catch (error) {
    return await refused(error);
  }
}

/** A record's listing alone, for a screen that opened without it. */
export async function readListing(
  kind: 'pages' | 'blog_posts' | 'blogs' | 'metaobjects',
  id: string,
): Promise<ContentResult<BlogPostSeoDto>> {
  try {
    return { ok: true, data: (await apiFetch<BlogPostSeoDto>(`/content/${kind}/${id}/seo`)).data };
  } catch (error) {
    return await refused(error);
  }
}

/** The menu alone, for a frame that was drawn without it. */
export async function readNavigation(): Promise<ContentResult<StoreNavigation>> {
  try {
    return { ok: true, data: await storeNavigation() };
  } catch (error) {
    return await refused(error);
  }
}

/** One record in another of the store's languages, saved beside a form that may be unsaved. */
export async function saveTranslations(
  kind: 'pages' | 'blog_posts' | 'blogs' | 'menus' | 'metaobjects',
  id: string,
  locale: string,
  values: Record<string, string>,
  revisions?: Record<string, string>,
): Promise<ContentResult<ProductTranslationsDto>> {
  try {
    const data = await send<ProductTranslationsDto>(`/content/${kind}/${id}/translations`, 'PATCH', {
      locale,
      values,
      revisions,
    });
    return { ok: true, data };
  } catch (error) {
    return await refused(error);
  }
}

/** The same, read. A language that is not named is the store's first other one. */
export async function readTranslations(
  kind: 'pages' | 'blog_posts' | 'blogs' | 'menus' | 'metaobjects',
  id: string,
  locale?: string,
): Promise<ContentResult<ProductTranslationsDto>> {
  try {
    const { data } = await apiFetch<ProductTranslationsDto>(
      `/content/${kind}/${id}/translations${locale ? `?locale=${encodeURIComponent(locale)}` : ''}`,
    );
    return { ok: true, data };
  } catch (error) {
    return await refused(error);
  }
}
