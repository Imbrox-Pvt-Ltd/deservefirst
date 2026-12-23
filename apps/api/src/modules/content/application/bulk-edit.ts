/**
 * Content · application/bulk-edit.ts
 * One change to many entries, posts or pages, each at the version it was seen.
 *
 * Every item goes through the save it would have had on its own screen, so it
 * is allowed, refused, versioned and announced exactly as one is.
 * Layer: application.
 */

import { assertMayChangeLive, mayPublish, StaleWriteError, type Reach } from '../../../core/entity-toolkit';
import { ContentInvariantError, shownValues } from '../domain';
import { publishNotAllowed, type Actor, type BlogPostService } from './blog-post-service';
import { eachOf, type BulkResult } from './bulk';
import type { MetaobjectService, PageService } from './index';

export const BULK_EDITS = ['set', 'publish', 'hide', 'delete'] as const;
export const BULK_EDIT_KINDS = ['entry', 'article', 'page'] as const;

export interface BulkEdit {
  readonly kind: (typeof BULK_EDIT_KINDS)[number];
  readonly action: (typeof BULK_EDITS)[number];
  readonly items: readonly { readonly id: string; readonly version: number }[];
  /** An entry's own key, or `namespace.key` on a post or page. Null empties it. */
  readonly field?: string;
  readonly value?: unknown;
}

/** Whether they may publish is always stated, never assumed. */
type BulkActor = Actor & { readonly canPublish: boolean };

export interface BulkEditServices {
  readonly metaobjects: MetaobjectService;
  readonly blogPosts: BlogPostService;
  readonly pages: PageService;
  readonly now?: () => Date;
}

export async function bulkEdit(services: BulkEditServices, edit: BulkEdit, actor: BulkActor): Promise<BulkResult> {
  const versions = new Map(edit.items.map(({ id, version }) => [id, version]));
  const field = edit.field?.trim() ?? '';
  if (edit.action === 'set' && field === '') {
    throw new ContentInvariantError('field', 'say which field', 'content.error.bulkField');
  }
  const act = actions[edit.kind](services, edit, field, actor);
  return eachOf([...versions.keys()], (id) => act(id, versions.get(id)!));
}

type Act = (id: string, version: number) => Promise<void>;

/** Deleting asks for no version of its own, and what is deleted should be what was seen. */
function assertSeen(name: string, id: string, seen: number, now: number): void {
  if (seen !== now) throw new StaleWriteError(name, id, seen, now);
}

/** What readers see, or will by itself, takes the right to publish. Entries ask this of themselves. */
const assertMayChange = (actor: BulkActor, reach: Reach): void =>
  assertMayChangeLive(actor, reach);

const actions: Record<BulkEdit['kind'], (services: BulkEditServices, edit: BulkEdit, field: string, actor: BulkActor) => Act> = {
  entry: ({ metaobjects, now }, { action, value }, field, actor) => async (id, version) => {
    const { definition, entry } = await metaobjects.getEntry(id);
    assertSeen('MetaobjectEntry', id, version, entry.version);
    if (action === 'delete') return metaobjects.deleteEntry(id, actor);
    if (action === 'publish' && metaobjects.isLive(entry)) return;
    if (action === 'hide' && entry.status === 'draft') return;
    await metaobjects.updateEntry(
      id,
      version,
      action === 'set'
        ? { values: { ...shownValues(definition, entry.values), [field]: value ?? null } }
        : visibility(action, now),
      actor,
    );
  },

  article: ({ blogPosts, now }, { action, value }, field, actor) => async (id, version) => {
    const post = await blogPosts.get(id);
    assertSeen('BlogPost', id, version, post.version);
    assertMayChange(actor, blogPosts.isLive(post) ? 'live' : post.status === 'published' ? 'scheduled' : 'draft');
    if (action === 'delete') return blogPosts.delete(id);
    if (action === 'publish' && blogPosts.isLive(post)) return;
    if (action === 'hide' && post.status === 'draft') return;
    await blogPosts.save(id, version, action === 'set' ? { fields: { [field]: value ?? null } } : visibility(action, now), actor);
  },

  page: ({ pages }, { action, value }, field, actor) => async (id, version) => {
    const page = await pages.get(id);
    assertSeen('Page', id, version, page.version);
    assertMayChange(actor, page.status === 'published' ? 'live' : page.scheduledAt ? 'scheduled' : 'draft');
    if (action === 'delete') return pages.delete(id);
    if (action === 'set') {
      await pages.update(id, version, { fields: { [field]: value ?? null } }, actor.userId, actor);
      return;
    }
    // A page's status has a route of its own, which asks for this before the service is reached.
    if (!mayPublish(actor)) throw publishNotAllowed();
    const status = action === 'publish' ? 'published' : 'draft';
    if (page.status !== status) await pages.setStatus(id, version, status);
    // A scheduled page is a draft already. Hiding it means it stays hidden.
    else if (status === 'draft' && page.scheduledAt) await pages.schedule(id, version, null);
  },
};

const visibility = (action: 'publish' | 'hide', now = () => new Date()) =>
  action === 'publish' ? { status: 'published' as const, publishedAt: now() } : { status: 'draft' as const };
